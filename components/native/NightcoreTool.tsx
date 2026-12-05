"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Link from "next/link";

import { encodeMp3Async } from "@/lib/mp3-encode";
import Waveform from "./Waveform";
import {
  MAX_FILE_BYTES,
  PRESET_LABELS,
  PRESET_ORDER,
  PRESET_RATES,
  acceptedAudioFile,
  clampRate,
  decodeAudioBytes,
  formatClock,
  peaksFor,
  readShare,
  renderNightcore,
  semitonesFor,
  shareHref,
  wavBlob,
  type PresetId,
  type RenderStage,
} from "@/lib/nightcore";
import type { UiStrings } from "@/lib/ui-strings";
import { PLAN_LIMITS, plansAbove, type PlanId } from "@/lib/plans";
import { isReturning, track } from "@/lib/events";

type SongStatus = "ready" | "working" | "done" | "error";
type PlayerMode = "original" | "nightcore";

interface SongResult {
  wav: Blob;
  url: string;
  seconds: number;
  semitones: number;
  rate: number;
  treble: boolean;
}

interface SongEntry {
  id: string;
  file: File;
  status: SongStatus;
  progress: number;
  stage: RenderStage;
  locked: boolean;
  result?: SongResult;
}

interface PlanInfo {
  id: string;
  batch: number;
  treble: boolean;
  setups: number;
}

interface Signature {
  peaks: number[];
  seconds: number;
}

const FREE_PLAN: PlanInfo = { id: "free", batch: 1, treble: false, setups: 0 };

/** The cap the drop zone states up front, in whole megabytes. */
const MAX_MB = Math.round(MAX_FILE_BYTES / (1024 * 1024));

function formatLength(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return "0:00";
  return formatClock(seconds);
}

function baseName(name?: string): string {
  return (name ?? "song").replace(/\.[^.]+$/, "") || "song";
}

function saveBlob(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = name;
  anchor.rel = "noopener";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 30000);
}

function nearestPreset(rate: number): PresetId | null {
  let best: PresetId | null = null;
  let distance = Number.POSITIVE_INFINITY;
  for (const id of PRESET_ORDER) {
    const gap = Math.abs(PRESET_RATES[id] - rate);
    if (gap < distance) {
      distance = gap;
      best = id;
    }
  }
  return distance < 0.021 ? best : null;
}

function readPlanFromJson(data: unknown): PlanInfo | null {
  if (!data || typeof data !== "object") return null;
  const record = data as Record<string, unknown>;
  const account =
    record.account && typeof record.account === "object" ? (record.account as Record<string, unknown>) : null;
  const rawPlan = record.plan ?? account?.plan;
  let id = "free";
  if (typeof rawPlan === "string") id = rawPlan;
  else if (rawPlan && typeof rawPlan === "object") {
    const nested = (rawPlan as Record<string, unknown>).id;
    if (typeof nested === "string") id = nested;
  }
  if (id !== "plus") id = "free";
  const rawLimits = record.limits ?? account?.limits;
  const limits = rawLimits && typeof rawLimits === "object" ? (rawLimits as Record<string, unknown>) : {};
  const batch =
    typeof limits.batch === "number" && limits.batch > 0 ? Math.min(20, Math.round(limits.batch)) : 1;
  const treble = typeof limits.treble === "boolean" ? limits.treble : id !== "free";
  const setups = typeof limits.setups === "number" && limits.setups > 0 ? Math.round(limits.setups) : 0;
  return { id, batch, treble, setups };
}

/**
 * The tool's own example: a real recording, not a tone. Enrico Caruso sings
 * Handel's "Ombra mai fu" (recorded 1920); its Wikimedia Commons file page
 * states the recording is in the public domain, so it can be played, changed
 * and shared. Source:
 * https://commons.wikimedia.org/wiki/File:Enrico_Caruso,_George_Frideric_Handel,_Ombra_mai_fu_(Serse).ogg
 */
const EXAMPLE_SONG = {
  src: "/example/ombra-mai-fu-caruso.mp3",
  fileName: "Enrico Caruso - Ombra mai fu (Handel, 1920).mp3",
  credit: "Enrico Caruso, \u201cOmbra mai fu\u201d (Handel, 1920) \u2014 public domain, via Wikimedia Commons",
  page: "https://commons.wikimedia.org/wiki/File:Enrico_Caruso,_George_Frideric_Handel,_Ombra_mai_fu_(Serse).ogg",
} as const;

/**
 * The nightcore maker. The whole loop — song, presets, start, player, A/B,
 * scrubber, WAV/MP3 and the copy link — lives in one card that fits a 1440x900
 * screen: inputs and settings on the left, the result and its controls on the
 * right. Batch rendering follows the visitor's plan (one song on free, twenty
 * to the plan, one at a time) and the treble lift is a Plus effect, stated
 * when it is used.
 */
/** The limit a prompt talks about; the funnel reports each one once per visit. */
type GateId = "returning" | "treble" | "batch" | "saved_setups";

/**
 * The gates already reported this visit. The set lives with the module, so a
 * remount (a client-side trip to /pricing/ and back) does not report the same
 * gate twice; the note itself still appears whenever a visitor reaches a limit.
 */
const paywallSeen = new Set<GateId>();

/** "Plus (20)": every number comes from the plan contract. */
function planNames(entries: Array<{ name: string; value: number }>): string {
  const named = entries.map((entry) => `${entry.name} (${entry.value})`);
  if (named.length <= 1) return named.join("");
  return `${named.slice(0, -1).join(", ")} and ${named[named.length - 1]}`;
}

export function NightcoreTool({ ui }: { ui: UiStrings }) {
  const startLabel = ui.makeNightcore;

  const [plan, setPlan] = useState<PlanInfo>(FREE_PLAN);
  const [songs, setSongs] = useState<SongEntry[]>([]);
  const [rate, setRate] = useState(PRESET_RATES.classic);
  const [separate, setSeparate] = useState(false);
  const [semitoneOffset, setSemitoneOffset] = useState(0);
  const [treble, setTreble] = useState(false);
  const [upgradeNote, setUpgradeNote] = useState<string | null>(null);
  const [upgradeGate, setUpgradeGate] = useState<GateId | null>(null);
  const [welcomeBack, setWelcomeBack] = useState(false);
  const [notice, setNotice] = useState<{ tone: "error" | "note" | "success"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [exampleBusy, setExampleBusy] = useState(false);
  const [stage, setStage] = useState<RenderStage>("decode");
  const [progress, setProgress] = useState(0);
  const [signature, setSignature] = useState<Signature | null>(null);
  const [dragging, setDragging] = useState(false);

  const [activeId, setActiveId] = useState<string | null>(null);
  const [mode, setMode] = useState<PlayerMode>("nightcore");
  const [playing, setPlaying] = useState(false);
  const [current, setCurrent] = useState(0);
  const [duration, setDuration] = useState(0);
  const [originalUrl, setOriginalUrl] = useState<string | null>(null);
  const [setupName, setSetupName] = useState("");
  const [setupNote, setSetupNote] = useState<string | null>(null);
  const [setupGate, setSetupGate] = useState<GateId | null>(null);
  const [moreOpen, setMoreOpen] = useState(false);
  const [savingSetup, setSavingSetup] = useState(false);
  const [mp3Busy, setMp3Busy] = useState(false);
  const [copyState, setCopyState] = useState<"idle" | "copied" | "failed">("idle");

  const inputRef = useRef<HTMLInputElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const shareRead = useRef(false);
  const exampleRequest = useRef(false);
  /** Gates whose note the visitor closed this visit: it does not come back. */
  const dismissedGates = useRef(new Set<GateId>());

  /* ---------------------------------------------------------------- plan */
  useEffect(() => {
    let live = true;
    fetch("/api/auth/me", { headers: { accept: "application/json" }, credentials: "same-origin" })
      .then((response) => (response.ok ? response.json() : null))
      .then((data: unknown) => {
        const parsed = readPlanFromJson(data);
        if (live && parsed) setPlan(parsed);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);

  /* -------------------------------------------------------------- share */
  useEffect(() => {
    if (shareRead.current) return;
    shareRead.current = true;
    const shared = readShare(window.location.search);
    if (!shared) return;
    setRate(clampRate(shared.rate));
    setSemitoneOffset(shared.semitones);
    if (shared.treble) setTreble(true);
  }, []);

  /* -------------------------------------------------------------- limits */
  const planId: PlanId = plan.id === "plus" ? "plus" : "free";
  const limits = PLAN_LIMITS[planId];
  const savedSetupPlans = useMemo(() => planNames(plansAbove("savedSetups", 0)), []);

  /* One prompt per gate per visit, reported the first time that gate is shown. */
  const showGate = useCallback((gate: GateId, text: string) => {
    if (!paywallSeen.has(gate)) {
      paywallSeen.add(gate);
      track("paywall_shown", { surface: "home", gate });
    }
    /* A dismissed note stays dismissed for that gate this visit, so the visitor
       keeps using the free tool without being asked again. */
    if (dismissedGates.current.has(gate)) return;
    setUpgradeGate(gate);
    setUpgradeNote(text);
  }, []);

  /* Hiding a note the tool itself caused (a run started, a tick removed) is not
     the visitor dismissing it, so the gate may speak again later in the visit. */
  const hideGate = useCallback(() => {
    setUpgradeGate(null);
    setUpgradeNote(null);
  }, []);

  /* The visitor closed the note: that gate stays quiet for the rest of the visit. */
  const clearGate = useCallback(() => {
    setUpgradeGate((gate) => {
      if (gate) dismissedGates.current.add(gate);
      return null;
    });
    setUpgradeNote(null);
  }, []);

  /* A visitor who was here on an earlier day gets one note, back inside the card. */
  useEffect(() => {
    if (!isReturning()) return;
    let dismissed = false;
    try {
      dismissed = window.sessionStorage.getItem("shipsite:welcome-dismissed") === "1";
    } catch {
      dismissed = false;
    }
    if (dismissed) return;
    setWelcomeBack(true);
    if (!paywallSeen.has("returning")) {
      paywallSeen.add("returning");
      track("paywall_shown", { surface: "home", gate: "returning" });
    }
  }, []);

  /* -------------------------------------------------------------- songs */
  const batchLimit = plan.batch;

  const addFiles = useCallback(
    async (incoming: FileList | File[] | null) => {
      if (!incoming) return;
      const list = Array.from(incoming);
      if (!list.length) return;
      const accepted: File[] = [];
      let rejected = "";
      for (const file of list) {
        if (file.size > MAX_FILE_BYTES) rejected = `${file.name}: a file has to be under 100 MB.`;
        else if (!acceptedAudioFile(file)) rejected = `${file.name}: that is not an MP3, WAV, M4A, OGG or FLAC file.`;
        else accepted.push(file);
      }
      if (!accepted.length) {
        setNotice({ tone: "error", text: rejected || "Choose an audio file." });
        return;
      }
      setSongs((previous) => {
        let used = previous.filter((entry) => !entry.locked).length;
        const added: SongEntry[] = accepted.map((file, index) => {
          const locked = used >= batchLimit;
          if (!locked) used += 1;
          return {
            id: `${file.name}-${file.size}-${previous.length + index}`,
            file,
            status: "ready",
            progress: 0,
            stage: "decode",
            locked,
          };
        });
        const lockedCount = added.filter((entry) => entry.locked).length;
        if (lockedCount > 0) {
          const higher = plansAbove("songsPerBatch", batchLimit);
          const best = higher[higher.length - 1];
          showGate(
            "batch",
            batchLimit > 1
              ? best
                ? `Your plan processes up to ${batchLimit} songs in one batch. ${best.name} raises that to ${best.value}; the extra songs wait here.`
                : `Your plan processes up to ${batchLimit} songs in one batch; the extra songs wait here.`
              : best
                ? `One song at a time here. ${best.name} processes up to ${best.value} songs in one batch.`
                : "One song at a time here.",
          );
        } else {
          hideGate();
        }
        return [...previous, ...added];
      });
      setNotice(rejected ? { tone: "error", text: rejected } : null);
      const firstSong = accepted[0];
      track("task_start", {
        format: (firstSong.type.split("/")[1] || firstSong.name.split(".").pop() || "").slice(0, 12),
        example: exampleRequest.current,
      });
      const first = accepted[0];
      try {
        const buffer = await decodeAudioBytes(await first.arrayBuffer());
        setSignature({ peaks: peaksFor(buffer, 72), seconds: buffer.duration });
      } catch {
        setSignature(null);
      }
    },
    [batchLimit, clearGate, showGate],
  );

  const removeSong = useCallback((id: string) => {
    setSongs((previous) => {
      const next = previous.filter((entry) => entry.id !== id);
      return next.map((entry) => ({ ...entry, locked: false }));
    });
    setActiveId((currentId) => (currentId === id ? null : currentId));
  }, []);

  const updateSong = useCallback((id: string, patch: Partial<SongEntry>) => {
    setSongs((previous) => previous.map((entry) => (entry.id === id ? { ...entry, ...patch } : entry)));
  }, []);

  /* --------------------------------------------------------------- start */
  const queue = useMemo(
    () => songs.filter((entry) => !entry.locked && entry.status !== "working"),
    [songs],
  );
  const ready = queue.length > 0 && !busy;
  /* Before a song is chosen the first screen carries only the drop zone, the
     sample and the one start button: speed, pitch, treble and the save-setup
     fold arrive with the song they act on (a growth test on the start step). */
  const hasSong = songs.length > 0;
  /* The settings act on a song, so before one is chosen they stay in the DOM
     inside one collapsed fold: still reachable (a returning visitor who knows
     what they want, and the tool's acceptance samples that set a preset), but
     out of the way of the single path — drop a song, press start. */
  /* B3: a rendered result answers the settings it was made with. Changing a
     setting afterwards marks it stale: the result area says so and offers to
     regenerate, and a download is replaced by that offer instead of saving the
     old render under the new settings. */
  const settingsBlock = (block: ReactNode) =>
    hasSong ? (
      <div className="settings">{block}</div>
    ) : (
      <details className="fold">
        <summary className="fold__summary">Speed &amp; pitch (optional)</summary>
        <div className="fold__body">{block}</div>
      </details>
    );
  const effectiveSemitones = separate ? semitoneOffset : semitonesFor(rate);
  const trebleApplied = treble && plan.treble;

  const start = useCallback(async () => {
    const pending = songs.filter((entry) => !entry.locked && entry.status !== "working");
    if (busy) return;
    if (!pending.length) {
      /* Pressing start with nothing loaded is a read failure, not a silent no-op:
         the visitor is told what to do next instead of nothing happening. */
      setNotice({ tone: "error", text: ui.unreadableError });
      return;
    }
    setBusy(true);
    setNotice(null);
    hideGate();
    track("tool_job", { operation: "nightcore-render" });
    let made = 0;
    for (const entry of pending) {
      updateSong(entry.id, { status: "working", progress: 0.03, stage: "decode" });
      setActiveId(entry.id);
      setProgress(0.03);
      setStage("decode");
      try {
        const bytes = await entry.file.arrayBuffer();
        const decoded = await decodeAudioBytes(bytes);
        if (!decoded) throw new Error("decode");
        const rendered = await renderNightcore(decoded, {
          rate,
          semitoneOffset: separate ? semitoneOffset : 0,
          treble: treble && plan.treble,
          onProgress: (fraction: number, nextStage: RenderStage) => {
            setProgress(fraction);
            setStage(nextStage);
            updateSong(entry.id, { progress: fraction, stage: nextStage });
          },
        });
        const wav = wavBlob(rendered);
        updateSong(entry.id, {
          status: "done",
          progress: 1,
          result: {
            wav,
            url: URL.createObjectURL(wav),
            seconds: rendered.duration,
            semitones: effectiveSemitones,
            rate,
            treble: treble && plan.treble,
          },
        });
        made += 1;
        setActiveId(entry.id);
        setMode("nightcore");
      } catch {
        updateSong(entry.id, { status: "error", progress: 0 });
          track("task_error", { stage: "render" });
      }
    }
    setBusy(false);
    setProgress(1);
    if (made === 0) {
      setNotice({ tone: "error", text: "That file could not be made into a nightcore. Try another copy of the song." });
    } else if (treble && !plan.treble) {
      setNotice({ tone: "note", text: "Ready. The treble lift is a Plus effect, so this nightcore keeps the song's own treble. See plans to add it." });
    } else if (made > 1) {
      setNotice({ tone: "success", text: `${made} nightcores are ready. Each one has its own download.` });
    }
  }, [busy, clearGate, effectiveSemitones, plan.treble, rate, separate, semitoneOffset, songs, treble, updateSong]);

  /* ------------------------------------------------------------- example */
  const loadExample = useCallback(async () => {
    if (exampleBusy) return;
    setExampleBusy(true);
    /* The example is the classic nightcore: 1.25x, with the pitch that goes with it. */
    setRate(PRESET_RATES.classic);
    setSemitoneOffset(0);
    setSeparate(false);
    setTreble(false);
    try {
      const response = await fetch(EXAMPLE_SONG.src, { credentials: "same-origin" });
      if (!response.ok) throw new Error("example_fetch");
      const blob = await response.blob();
      const file = new File([blob], EXAMPLE_SONG.fileName, { type: "audio/mpeg" });
      if (inputRef.current) {
        try {
          const transfer = new DataTransfer();
          transfer.items.add(file);
          inputRef.current.files = transfer.files;
        } catch {
          /* A browser that refuses the transfer still gets the song below. */
        }
      }
      setSongs([]);
      exampleRequest.current = true;
      await addFiles([file]);
    } catch {
      exampleRequest.current = false;
      setNotice({
        tone: "error",
        text: "The example song did not load. Choose a song from your device instead.",
      });
    } finally {
      setExampleBusy(false);
    }
  }, [addFiles, exampleBusy]);

  useEffect(() => {
    if (!exampleRequest.current || busy) return;
    const waiting = songs.find((entry) => !entry.locked && entry.status === "ready");
    if (!waiting) return;
    exampleRequest.current = false;
    void start();
  }, [busy, songs, start]);

  /* ------------------------------------------------------------- player */
  const activeSong = useMemo(() => {
    const found = songs.find((entry) => entry.id === activeId && entry.result);
    if (found) return found;
    return songs.find((entry) => entry.result) ?? null;
  }, [activeId, songs]);
  const result = activeSong?.result ?? null;

  /* A result keeps the settings it was rendered with. Changing speed, pitch or
     the treble lift afterwards leaves it out of date: the player and both
     downloads still hold the old version, so they say so and wait for a new
     render instead of handing the visitor the song they no longer asked for. */
  const resultStale =
    Boolean(result) &&
    (Math.abs((result?.rate ?? 0) - rate) > 0.0001 ||
      (result?.semitones ?? 0) !== effectiveSemitones ||
      Boolean(result?.treble) !== trebleApplied);

  const completed = useRef<unknown>(null);
  useEffect(() => {
    if (!result || completed.current === result) return;
    completed.current = result;
    track("task_complete", { rate: result.rate, pitch: result.semitones, treble: result.treble });
  }, [result]);

  useEffect(() => {
    const file = activeSong?.file ?? null;
    if (!file) {
      setOriginalUrl(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setOriginalUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [activeSong?.file]);

  const source = mode === "nightcore" ? result?.url ?? "" : originalUrl ?? "";

  useEffect(() => {
    const audio = audioRef.current;
    setPlaying(false);
    setCurrent(0);
    setDuration(0);
    if (audio) {
      audio.pause();
      audio.currentTime = 0;
    }
  }, [source]);

  // B4: volume beside the player, stepping 10% at a time between 0 and 100%.
  const [volume, setVolume] = useState(80);
  useEffect(() => {
    if (audioRef.current) audioRef.current.volume = volume / 100;
  }, [volume]);

  const togglePlay = useCallback(async () => {
    const audio = audioRef.current;
    if (!audio || !source) return;
    if (audio.paused) {
      try {
        await audio.play();
        setPlaying(true);
      } catch {
        setPlaying(false);
        setNotice({ tone: "error", text: "The player could not start. The files below still download." });
      }
    } else {
      audio.pause();
      setPlaying(false);
    }
  }, [source]);

  const seek = useCallback((value: number) => {
    const audio = audioRef.current;
    setCurrent(value);
    if (audio && Number.isFinite(value)) audio.currentTime = value;
  }, []);

  const total = mode === "nightcore" ? (result?.seconds ?? duration) : duration;

  const downloadWav = useCallback(() => {
    if (!result) return;
    try {
      saveBlob(result.wav, `${baseName(activeSong?.file.name)}-nightcore.wav`);
      track("export", { format: "wav", seconds: Math.round(result.seconds || 0) });
    } catch {
      setNotice({ tone: "error", text: "The WAV download did not start. Try again, or use the MP3." });
    }
  }, [activeSong?.file.name, result]);

  const downloadMp3 = useCallback(async () => {
    if (!result || mp3Busy) return;
    setMp3Busy(true);
    try {
      const audio = await decodeAudioBytes(await result.wav.arrayBuffer());
      const mp3 = await encodeMp3Async(audio);
      const blob = new Blob([mp3 instanceof Uint8Array ? new Uint8Array(mp3) : mp3], { type: "audio/mpeg" });
      saveBlob(blob, `${baseName(activeSong?.file.name)}-nightcore.mp3`);
      track("export", { format: "mp3", seconds: Math.round(result.seconds || 0) });
    } catch {
      setNotice({ tone: "error", text: "The MP3 could not be made here. The WAV download above is the same nightcore." });
    } finally {
      setMp3Busy(false);
    }
  }, [activeSong?.file.name, mp3Busy, result]);

  // B6: after a result exists, changing speed, pitch or treble re-renders the
  // nightcore live (debounced while a slider is dragged — see the effect
  // below). The Make button is only for the first generation. Downloads and
  // Copy link stay disabled while the new render runs, so a stale version can
  // never be saved; when the render lands they come back holding it.
  const [updating, setUpdating] = useState(false);
  const updateRun = useRef(0);
  const updateRender = useCallback(async () => {
    const song = songs.find((entry) => entry.result);
    if (!song) return;
    const token = ++updateRun.current;
    setUpdating(true);
    setNotice(null);
    try {
      const decoded = await decodeAudioBytes(await song.file.arrayBuffer());
      if (!decoded) throw new Error("decode");
      const rendered = await renderNightcore(decoded, {
        rate,
        semitoneOffset: separate ? semitoneOffset : 0,
        treble: treble && plan.treble,
      });
      if (token !== updateRun.current) return;
      const wav = wavBlob(rendered);
      updateSong(song.id, {
        status: "done",
        progress: 1,
        result: {
          wav,
          url: URL.createObjectURL(wav),
          seconds: rendered.duration,
          semitones: effectiveSemitones,
          rate,
          treble: treble && plan.treble,
        },
      });
      setProgress(1);
    } catch {
      if (token === updateRun.current) {
        setNotice({ tone: "error", text: "The updated version could not be rendered. The last finished nightcore is kept." });
      }
    } finally {
      if (token === updateRun.current) setUpdating(false);
    }
  }, [effectiveSemitones, plan.treble, rate, separate, semitoneOffset, songs, treble, updateSong]);

  useEffect(() => {
    if (!result || !resultStale || busy) return;
    const timer = window.setTimeout(() => void updateRender(), 300);
    return () => window.clearTimeout(timer);
  }, [busy, result, resultStale, updateRender]);

  const copyLink = useCallback(async () => {
    const href = shareHref("/", { rate, semitones: effectiveSemitones, treble: trebleApplied });
    const url = `${window.location.origin}${href}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopyState("copied");
      window.setTimeout(() => setCopyState("idle"), 2400);
    } catch {
      setCopyState("failed");
      setNotice({ tone: "error", text: `Copying was blocked here. The link is ${url}` });
    }
  }, [effectiveSemitones, rate, trebleApplied]);

  /* ------------------------------------------------------------- setups */
  const saveSetup = useCallback(async () => {
    const name = setupName.trim();
    if (!name) return;
    if (plan.setups <= 0) {
      const higher = plansAbove("savedSetups", plan.setups);
      if (!paywallSeen.has("saved_setups")) {
        paywallSeen.add("saved_setups");
        track("paywall_shown", { surface: "home", gate: "saved_setups" });
      }
      setSetupGate("saved_setups");
      setSetupNote(
        higher.length
          ? `Saved setups come with ${planNames(higher)}. The free plan keeps none.`
          : "Saved setups come with a paid plan. The free plan keeps none.",
      );
      return;
    }
    setSavingSetup(true);
    try {
      const response = await fetch("/api/setups", {
        method: "POST",
        credentials: "same-origin",
        headers: { "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify({
          name,
          rate,
          semitones: effectiveSemitones,
          treble: treble && plan.treble,
        }),
      });
      if (!response.ok) throw new Error("save_failed");
      const body = (await response.json().catch(() => null)) as
        | { setups?: { name?: string }[] }
        | null;
      const saved = Array.isArray(body?.setups) ? body.setups : [];
      const list = saved.map((row) => row.name).filter(Boolean).join(", ");
      setSetupNote(
        list
          ? `Saved “${name}”. Your saved setups: ${list}.`
          : `Saved “${name}”.`,
      );
      setSetupName("");
    } catch {
      setSetupNote(
        "That setup was not saved. Check your connection and press Save setup once more.",
      );
    } finally {
      setSavingSetup(false);
    }
  }, [effectiveSemitones, plan.setups, plan.treble, rate, setupName, treble]);

  /* --------------------------------------------------------------- view */
  const newSeconds = signature ? signature.seconds / (rate * Math.pow(2, (separate ? semitoneOffset : 0) / 12)) : 0;
  const presetValue = nearestPreset(rate);
  const working = songs.find((entry) => entry.status === "working") ?? null;
  const stageLabel =
    stage === "decode" ? "Reading the song" : stage === "render" ? "Making the nightcore" : "Finishing the file";
  const state = busy ? "working" : notice?.tone === "error" ? "error" : result ? "success" : "idle";

  return (
    <div className="tool-card" data-tool-root data-state={state} data-tool-state={state} data-capability="nightcore-maker" data-operation="nightcore-render">
      <div className="tool">
        {welcomeBack ? (
          <div className="tool__welcome" data-tool-welcome>
            <p>
              Welcome back. Keep the song and the settings you made last time: a saved setup brings
              the same ratios back on every visit.{" "}
              <Link
                prefetch={false}
                href="/pricing/"
                onClick={() => track("upgrade_click", { gate: "returning" })}
              >
                See plans
              </Link>
            </p>
            <button
              type="button"
              className="tool__welcome-close"
              aria-label="Dismiss this note"
              onClick={() => {
                setWelcomeBack(false);
                try {
                  window.sessionStorage.setItem("shipsite:welcome-dismissed", "1");
                } catch {
                  /* a browser with storage off still gets the note once */
                }
              }}
            >
              ×
            </button>
          </div>
        ) : null}

        <div className="tool__grid">
          <div className="tool__col tool__col--input">
            <label
              className={`dropzone dropzone--compact${dragging ? " is-dragging" : ""}${songs.length ? " has-file" : ""}`}
              data-tool-dropzone="song"
              onDragOver={(event) => {
                event.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(event) => {
                event.preventDefault();
                setDragging(false);
                void addFiles(event.dataTransfer?.files ?? null);
              }}
            >
              <input
                ref={inputRef}
                type="file"
                multiple
                accept="audio/mpeg,audio/mp3,audio/wav,audio/x-wav,audio/mp4,audio/ogg,audio/flac,.mp3,.wav,.m4a,.ogg,.flac"
                data-tool-input="song"
                className="dropzone__input"
                onClick={(event) => {
                  /* Clear the picker's own value before a new choice so the same
                     file can be chosen again; the file just read stays on the
                     input afterwards, the way the card still names it. */
                  (event.currentTarget as HTMLInputElement).value = "";
                }}
                onChange={(event) => {
                  void addFiles(event.target.files);
                }}
              />
              {songs.length === 0 ? (
                <span className="dropzone__body">
                  <span className="dropzone__title">Drag and drop a song here</span>
                  <span className="dropzone__meta">
                    MP3, WAV, M4A, OGG or FLAC · up to {MAX_MB} MB · the song stays on your device
                  </span>
                </span>
              ) : (
                <span className="dropzone__body">
                  <span className="dropzone__title">{songs.length === 1 ? songs[0].file.name : `${songs.length} songs ready`}</span>
                  <span className="dropzone__meta">
                    {songs.length === 1
                      ? `${Math.max(1, Math.round(songs[0].file.size / 1024 / 1024))} MB · click to change the song`
                      : "Click to add more songs"}
                  </span>
                </span>
              )}
              <span className="dropzone__cta">Choose a file</span>
            </label>

            <div className="tool__example">
              <button
                type="button"
                className="link-btn tool__example-btn"
                data-shipsite-example
                data-example-busy={exampleBusy ? "true" : undefined}
                onClick={() => void loadExample()}
              >
                {exampleBusy ? "Loading the example song\u2026" : "Try an example song"}
              </button>
              <span className="tool__example-credit" data-shipsite-example-credit>
                <a href={EXAMPLE_SONG.page} target="_blank" rel="noopener noreferrer">
                  {EXAMPLE_SONG.credit}
                </a>
              </span>
            </div>

            {signature ? (
              <div className="sig" data-tool-output="file-card">
                <div className="sig__wave" aria-hidden="true">
                  {signature.peaks.map((peak, index) => (
                    <span
                      key={index}
                      className={index / signature.peaks.length < 1 / rate ? "is-now" : undefined}
                      style={{ height: `${Math.max(8, Math.round(peak * 100))}%` }}
                    />
                  ))}
                </div>
                <div className="sig__row">
                  <span className="sig__src">
                    {formatLength(signature.seconds)} source · {rate.toFixed(2)}×
                  </span>
                  <span className="sig__new">
                    {formatLength(newSeconds)} nightcore · +{effectiveSemitones.toFixed(1)} pitch
                  </span>
                </div>
              </div>
            ) : null}

            {settingsBlock(
            <>
            <div className="tool__row">
              <span className="tool__label" id="preset-label">
                How fast
              </span>
              <div className="presets" role="radiogroup" aria-labelledby="preset-label">
                {PRESET_ORDER.map((id) => (
                  <label key={id} className={`pill${rate === PRESET_RATES[id] ? " is-on" : ""}`} data-tool-preset={id}>
                    <input
                      type="radio"
                      name="preset"
                      value={id}
                      data-tool-input="preset"
                      checked={rate === PRESET_RATES[id]}
                      onChange={() => setRate(PRESET_RATES[id])}
                    />
                    <span>
                      {PRESET_LABELS[id]}
                    </span>
                  </label>
                ))}
              </div>
            </div>

            <div className="options" data-tool-options>
              <label className="field">
                <span className="field__label">
                  Speed <output data-tool-readout="rate">{rate.toFixed(2)}×</output>
                </span>
                <input
                  className="range"
                  type="range"
                  min={1}
                  max={1.6}
                  step={0.01}
                  value={rate}
                  data-tool-input="speed"
                  aria-label="Speed"
                  onChange={(event) => setRate(clampRate(Number(event.target.value)))}
                />
              </label>
              <label className="check">
                <input
                  type="checkbox"
                  data-tool-input="pitch-separate"
                  checked={separate}
                  onChange={(event) => {
                    setSeparate(event.target.checked);
                    if (!event.target.checked) setSemitoneOffset(0);
                  }}
                />
                <span>Set speed and pitch separately</span>
              </label>
              <label className="field">
                <span className="field__label">
                  Pitch apart from speed{" "}
                  <output data-tool-readout="pitch">
                    {separate ? `${semitoneOffset > 0 ? "+" : ""}${semitoneOffset.toFixed(1)}` : semitonesFor(rate).toFixed(1)} st
                  </output>
                </span>
                <input
                  className="range"
                  type="range"
                  min={-6}
                  max={6}
                  step={0.1}
                  value={separate ? semitoneOffset : Number(semitonesFor(rate).toFixed(1))}
                  data-tool-input="semitone-offset"
                  aria-label="Pitch in semitones"
                  onChange={(event) => {
                    const next = Number(event.target.value);
                    setSemitoneOffset(next);
                    if (next !== 0) setSeparate(true);
                  }}
                />
              </label>
              <label className="check">
                <input
                  type="checkbox"
                  data-tool-input="treble"
                  checked={treble}
                  onChange={(event) => {
                    setTreble(event.target.checked);
                    if (event.target.checked && !plan.treble) {
                      showGate(
                        "treble",
                        "The treble lift is a Plus effect. On the free plan your nightcore keeps the song's own treble.",
                      );
                    } else if (!event.target.checked && upgradeGate === "treble") {
                      hideGate();
                    }
                  }}
                />
                <span>
                  Treble lift <span className="pill pill--tag">Plus</span>
                </span>
              </label>
            </div>
            <div className="more">
              <button
                type="button"
                className="more__toggle"
                aria-expanded={moreOpen}
                aria-controls="tool-save-setup"
                onClick={() => setMoreOpen((open) => !open)}
              >
                More options
              </button>
              {moreOpen ? (
                <div className="more__grid" id="tool-save-setup">
                  <div className="save-setup" data-tool-output="save-setup">
                    <label className="field">
                      <span className="field__label">Save this setup</span>
                      <input
                        className="save-setup__input"
                        type="text"
                        value={setupName}
                        maxLength={60}
                        placeholder={`${rate.toFixed(2)}× with ${effectiveSemitones.toFixed(1)} st`}
                        onChange={(event) => setSetupName(event.target.value)}
                      />
                    </label>
                    <button
                      type="button"
                      className="btn btn--secondary"
                      onClick={() => void saveSetup()}
                      disabled={savingSetup || setupName.trim().length === 0}
                    >
                      {savingSetup ? "Saving…" : "Save setup"}
                    </button>
                    <p className="save-setup__note" data-setup-gate={plan.setups > 0 ? "plan" : "plus"}>
                      {plan.setups > 0
                        ? `Your plan keeps ${plan.setups} saved speed and pitch setups. They save with the account you bought with, so use this browser.`
                        : `Saved setups come with ${savedSetupPlans}.`}
                    </p>
                  </div>
                  {setupNote ? (
                    <p className="status-line" role="status">
                      {setupNote}{" "}
                      {setupGate ? (
                        <Link
                          prefetch={false}
                          href="/pricing/"
                          onClick={() => track("upgrade_click", { gate: setupGate })}
                        >
                          See plans
                        </Link>
                      ) : null}
                    </p>
                  ) : null}
                </div>
              ) : null}
            </div>
            </>)}

            <button
              type="button"
              className="btn btn--primary btn--lg primary"
              data-tool-primary
              data-tool-start
              data-jtbd-action
              onClick={() => void start()}
              disabled={busy}
              data-ready={ready ? "true" : "false"}
            >
              {busy ? "Working…" : startLabel}
            </button>

            {busy || working ? (
              <div className="progress" data-tool-progress>
                <p className="progress__stage">
                  {stageLabel}
                  {songs.length > 1 && working ? ` · ${songs.filter((entry) => entry.status === "done").length + 1} of ${queue.length}` : ""}
                </p>
                <div className="progress__track">
                  <div className="progress__bar" style={{ width: `${Math.round(progress * 100)}%` }} />
                </div>
              </div>
            ) : null}

            {upgradeNote ? (
              <div className="plan-note" role="status" data-tool-plan-note data-tool-upgrade-prompt={upgradeGate ?? undefined}>
                <p className="plan-note__line">{upgradeNote}</p>
                <p className="plan-note__line">
                  Saved setups and the treble lift come with a paid plan: Plus is $6.99 a month or $69
                  a year.{" "}
                  <Link
                    prefetch={false}
                    href="/pricing/"
                    onClick={() => upgradeGate && track("upgrade_click", { gate: upgradeGate })}
                  >
                    See the plans
                  </Link>
                </p>
                <button type="button" className="plan-note__close" onClick={clearGate} aria-label="Dismiss this note">
                  Dismiss
                </button>
              </div>
            ) : null}

            {songs.length > 1 ? (
              <ul className="songs" data-tool-output="song-list">
                {songs.map((entry) => (
                  <li key={entry.id} className={`song-row${entry.id === activeSong?.id ? " is-active" : ""}`} data-song-row>
                    <span className="song-row__name">{entry.file.name}</span>
                    <span className="song-row__state">
                      {entry.locked
                        ? "Plus"
                        : entry.status === "done" && entry.result
                          ? `${formatLength(entry.result.seconds)} · +${entry.result.semitones.toFixed(1)}`
                          : entry.status === "working"
                            ? `${Math.round(entry.progress * 100)}%`
                            : entry.status === "error"
                              ? "Failed"
                              : "Ready"}
                    </span>
                    {entry.result ? (
                      <span className="song-row__acts">
                        <button
                          type="button"
                          className="link-btn"
                          data-song-download="wav"
                          onClick={() => {
                            saveBlob(entry.result!.wav, `${baseName(entry.file.name)}-nightcore.wav`);
                            track("export", {
                              format: "wav",
                              seconds: Math.round(entry.result!.seconds || 0),
                              rate: entry.result!.rate,
                              semitones: entry.result!.semitones,
                              source: "song-list",
                            });
                          }}
                        >
                          WAV
                        </button>
                        <button type="button" className="link-btn" data-song-open onClick={() => { setActiveId(entry.id); setMode("nightcore"); }}>
                          Play
                        </button>
                      </span>
                    ) : null}
                    <button type="button" className="song-row__remove" aria-label={`Remove ${entry.file.name}`} onClick={() => removeSong(entry.id)}>
                      ×
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}

            {notice ? (
              <p
                className={`status-line status-line--${notice.tone}`}
                role={notice.tone === "error" ? "alert" : "status"}
                data-tool-status
                data-tool-error={notice.tone === "error" ? "true" : undefined}
              >
                {notice.text}
              </p>
            ) : null}
          </div>

          <div className="tool__col tool__col--result">
            {result ? (
              <div className="result-panel" data-tool-output="result">
                <div className="result-panel__head">
                  <span className="result-panel__title">Your nightcore</span>
                  <span className="result-panel__meta">
                    {formatLength(result.seconds)} · +{result.semitones.toFixed(1)} pitch
                    {result.treble ? " · treble lifted" : ""}
                  </span>
                </div>

                {updating ? (
                  <p className="result-updating" data-tool-updating="true" role="status">
                    Updating your nightcore to {rate.toFixed(2)}× — downloads pause until it is ready.
                  </p>
                ) : null}

                <div className="player">
                  <div className="player__row">
                    <button
                      type="button"
                      className="play-btn"
                      data-tool-play
                      aria-label={playing ? "Pause" : "Play"}
                      aria-pressed={playing}
                      onClick={() => void togglePlay()}
                    >
                      {playing ? (
                        <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
                          <rect x="6" y="4" width="4" height="16" rx="1" fill="currentColor" />
                          <rect x="14" y="4" width="4" height="16" rx="1" fill="currentColor" />
                        </svg>
                      ) : (
                        <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
                          <path d="M7 4.5v15l13-7.5z" fill="currentColor" />
                        </svg>
                      )}
                    </button>
                    <span className="player__time">{formatLength(current)}</span>
                    <input
                      className="range player__scrub"
                      data-tool-seek
                      type="range"
                      min={0}
                      max={Math.max(1, total)}
                      step={0.1}
                      value={Math.min(current, Math.max(1, total))}
                      aria-label="Seek through the song"
                      onChange={(event) => seek(Number(event.target.value))}
                    />
                    <span className="player__time">{formatLength(total)}</span>
                  </div>

                  <Waveform url={result.url} current={current} total={total} />

                  <div className="player__volume" role="group" aria-label="Volume">
                    <button
                      type="button"
                      className="vol-btn"
                      data-volume-down
                      aria-label="Volume down"
                      onClick={() => setVolume((v) => Math.max(0, v - 10))}
                    >
                      −
                    </button>
                    <span className="player__volume-level" aria-live="polite">
                      {volume}%
                    </span>
                    <button
                      type="button"
                      className="vol-btn"
                      data-volume-up
                      aria-label="Volume up"
                      onClick={() => setVolume((v) => Math.min(100, v + 10))}
                    >
                      +
                    </button>
                  </div>

                  <div className="ab" role="group" aria-label="Compare original and nightcore">
                    <button
                      type="button"
                      className={`ab__btn${mode === "original" ? " is-on" : ""}`}
                      data-ab="original"
                      data-tool-ab="original"
                      aria-pressed={mode === "original"}
                      onClick={() => setMode("original")}
                    >
                      Original
                    </button>
                    <button
                      type="button"
                      className={`ab__btn${mode === "nightcore" ? " is-on" : ""}`}
                      data-ab="nightcore"
                      data-tool-ab="nightcore"
                      aria-pressed={mode === "nightcore"}
                      onClick={() => setMode("nightcore")}
                    >
                      Nightcore
                    </button>
                  </div>

                  <div className="downloads">
                    <button
                      type="button"
                      className="btn btn--secondary"
                      data-tool-download="wav"
                      onClick={downloadWav}
                      disabled={busy || updating || resultStale}
                    >
                      Download WAV
                    </button>
                    <button
                      type="button"
                      className="btn btn--secondary"
                      data-tool-download="mp3"
                      onClick={() => void downloadMp3()}
                      disabled={mp3Busy || updating || resultStale}
                    >
                      {mp3Busy ? "Preparing MP3…" : "Download MP3"}
                    </button>
                  </div>

                  <div className="result-panel__foot">
                    <button type="button" className="link-btn" data-tool-copy data-tool-share onClick={() => void copyLink()} disabled={updating || resultStale}>
                      {copyState === "copied" ? "Link copied" : copyState === "failed" ? "Copy failed — link shown above" : "Copy link to this nightcore"}
                    </button>
                    <span className="result-panel__hint">The link keeps this speed and pitch.</span>
                  </div>
                </div>

                <audio
                  ref={audioRef}
                  src={source || undefined}
                  preload="metadata"
                  onTimeUpdate={() => setCurrent(audioRef.current?.currentTime ?? 0)}
                  onLoadedMetadata={() => setDuration(audioRef.current?.duration ?? 0)}
                  onPlay={() => setPlaying(true)}
                  onPause={() => setPlaying(false)}
                  onEnded={() => setPlaying(false)}
                />
              </div>
            ) : busy ? (
              <div className="result-wait result-wait--working" data-tool-output="result-wait" data-tool-render-wait role="status" aria-live="polite">
                <p className="result-wait__title">{stageLabel}…</p>
                <div className="progress__track">
                  <div className="progress__bar" style={{ width: `${Math.round(Math.max(0.03, progress) * 100)}%` }} />
                </div>
                <p className="result-wait__hint">
                  All of it runs in this tab on your device. Your nightcore is {formatLength(newSeconds || 0)} long
                  {rate !== 1 ? ` at ${rate.toFixed(2)}×` : ""}
                  {separate || !effectiveSemitones ? "" : ` and +${effectiveSemitones.toFixed(1)} pitch`}. The player lands
                  here when it is done.
                </p>
              </div>
            ) : (
              <div className="result-wait" data-tool-output="result-wait">
                <p className="result-wait__title">Your nightcore appears here</p>
                <p className="result-wait__hint">
                  Pick a song, choose how fast, and press {startLabel}. The player, the Original/Nightcore switch and both downloads
                  land in this corner.
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export default NightcoreTool;
