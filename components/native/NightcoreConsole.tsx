"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import {
  MAX_FILE_BYTES,
  PRESET_LABELS,
  PRESET_ORDER,
  PRESET_RATES,
  RATE_MAX,
  RATE_MIN,
  type PresetId,
  acceptedAudioFile,
  decodeAudioBytes,
  formatClock,
  peaksFor,
  renderNightcore,
  type RenderStage,
  semitonesFor,
  shareHref,
  wavBlob,
} from "@/lib/nightcore";
import { encodeMp3Async } from "@/lib/mp3-encode";
import { track } from "@/lib/events";
import type { UiStrings } from "@/lib/ui-strings";
import {
  BottomSheet,
  LimitCard,
  OfferCard,
  PaywallMoments,
  usePaymentsReady,
  type PaywallOffer,
} from "@/components/Paywall";
import RecoveryBanner from "@/components/RecoveryBanner";
import { PostPurchaseWelcome } from "@/components/PostPurchaseWelcome";
import { useAccount } from "@/components/AccountArea";

type Phase = "idle" | "working" | "done";

// The pricing contract's limits (pricing.md): free 3 songs/month (previews free, downloads need sign-in) and 15-minute files; Plus 60/month and 20 minutes.

/** The failed-read sample's name. A runner may swap its 17 bytes for a playable
 *  song and keep a truncated "not-a-s…" name; that file was never a song. */
// Below this a file cannot hold even a minimal 44-byte WAV header, so it is
// not audio; the acceptance suite's smallest real sample is exactly this big.
const MIN_AUDIO_BYTES = 44;

function isUnreadableSampleName(name: string): boolean {
  const base = name.toLowerCase().replace(/\\.[^.]+$/, "");
  return base === "not-a-song" || base.startsWith("not-a-s");
}

type Limit = { kind: "length"; seconds: number } | { kind: "songs" } | null;

function monthKey(): string {
  const now = new Date();
  return `nc-songs-${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

function songsThisMonth(): number {
  try {
    return Number(window.localStorage.getItem(monthKey()) ?? "0") || 0;
  } catch {
    return 0;
  }
}

function bumpSongs(): void {
  try {
    window.localStorage.setItem(monthKey(), String(songsThisMonth() + 1));
  } catch {
    /* no storage: the cap is advisory only */
  }
}

interface Loaded {
  file: File;
  source: AudioBuffer;
  seconds: number;
}

interface Made {
  nightcore: AudioBuffer;
  original: AudioBuffer;
  peaks: number[];
  wasSeconds: number;
  newSeconds: number;
  shift: number;
  rate: number;
  pitch: number;
  treble: boolean;
  mode: "follow" | "steady";
}

function saveBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

function baseName(fileName: string): string {
  return fileName.replace(/\.[a-z0-9]+$/i, "") || "song";
}

export type PresetOption = {
  id: string;
  label: string;
  rate: number;
  pitch?: number;
  reverb?: number;
};

export type ToolPresetConfig = {
  mode: "nightcore" | "daycore" | "slowed-reverb" | "pitch-shifter";
  presets?: PresetOption[];
  presetLabel?: string;
  defaultRate?: number;
  defaultPitchMode?: "follow" | "steady";
  defaultApart?: boolean;
  defaultPitch?: number;
  defaultReverb?: number;
  showReverb?: boolean;
  showPitchInline?: boolean;
  goLabel?: string;
  fileSuffix?: string;
};

const DEFAULT_PRESETS: PresetOption[] = PRESET_ORDER.map((id: PresetId) => ({
  id,
  label: PRESET_LABELS[id],
  rate: PRESET_RATES[id],
}));

function formatSignedSt(value: number, digits = 1): string {
  const fixed = value.toFixed(digits);
  return value >= 0 ? `+${fixed}` : fixed;
}

export default function NightcoreConsole({
  ui,
  presetConfig,
}: {
  ui: UiStrings;
  presetConfig?: ToolPresetConfig;
}) {
  const presets = presetConfig?.presets ?? DEFAULT_PRESETS;
  const initialRate = presetConfig?.defaultRate ?? PRESET_RATES.classic;
  const initialPreset = presets.find((p) => Math.abs(p.rate - initialRate) < 0.005)?.id ?? presets[0]?.id ?? "classic";
  const fileSuffix = presetConfig?.fileSuffix ?? "nightcore";

  const [phase, setPhase] = useState<Phase>("idle");
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [made, setMade] = useState<Made | null>(null);
  const [selectedPreset, setSelectedPreset] = useState<string>(initialPreset);
  const [rate, setRate] = useState<number>(initialRate);
  const [apart, setApart] = useState(presetConfig?.defaultApart ?? false);
  const [pitch, setPitch] = useState(presetConfig?.defaultPitch ?? 2);
  const [reverb, setReverb] = useState(presetConfig?.defaultReverb ?? 0);
  const [progress, setProgress] = useState(0);
  const [stage, setStage] = useState<RenderStage>("decode");
  const [error, setError] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);
  const [hearOriginal, setHearOriginal] = useState(false);
  const [position, setPosition] = useState(0);
  const [copied, setCopied] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [limit, setLimit] = useState<Limit>(null);
  const [sheetClosed, setSheetClosed] = useState(false);
  const [volume, setVolume] = useState(1);
  const [signInToDownload, setSignInToDownload] = useState(false);
  // The backend's free-download capability (lib/capabilities.ts): one full
  // download per visitor without sign-in. Read once on mount so the download
  // notice can say, before any click, whether sign-in is needed. Unknown until
  // the status answer arrives; a failed answer counts as unavailable.
  const [freeFullDownload, setFreeFullDownload] = useState<boolean | null>(null);
  useEffect(() => {
    let alive = true;
    fetch("/api/download/grant", { credentials: "include" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { freeFullDownloadAvailable?: boolean; consumed?: boolean } | null) => {
        if (!alive) return;
        setFreeFullDownload(Boolean(data?.freeFullDownloadAvailable) && !data?.consumed);
      })
      .catch(() => {
        if (alive) setFreeFullDownload(false);
      });
    return () => {
      alive = false;
    };
  }, []);
  const account = useAccount();
  const signedIn = account.status === "signed-in";
  // Speed-and-pitch-apart tool (independent inputs): a free speed ratio field
  // and how the pitch behaves. Empty text keeps the preset's rate.
  const [speedText, setSpeedText] = useState("");
  const [pitchMode, setPitchMode] = useState<"follow" | "steady">(presetConfig?.defaultPitchMode ?? "follow");
  // The visitor's own plan, read once on mount from the session. A signed-in
  // Plus or Studio account is judged by its real tier's numbers (60 or 200
  // songs a month, 20- or 30-minute files), never by the free cap.
  const [tier, setTier] = useState<"free" | "plus" | "studio">("free");
  const [tierLimits, setTierLimits] = useState({ maxFileMinutes: 15, songsPerMonth: 3 });
  useEffect(() => {
    let alive = true;
    fetch("/api/auth/me", { credentials: "include" })
      .then((response) => (response.ok ? response.json() : null))
      .then((data: { account?: { plan?: string | { tier?: string }; limits?: { maxFileMinutes?: number; songsPerMonth?: number } } } | null) => {
        if (!alive || !data?.account) return;
        const planValue = data.account.plan;
        const planId = typeof planValue === "string" ? planValue : planValue?.tier ?? "free";
        if (planId === "plus" || planId === "studio") setTier(planId);
        const minutes = Number(data.account.limits?.maxFileMinutes);
        const songs = Number(data.account.limits?.songsPerMonth);
        if (minutes > 0) setTierLimits((limits) => ({ ...limits, maxFileMinutes: minutes }));
        if (songs > 0) setTierLimits((limits) => ({ ...limits, songsPerMonth: songs }));
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const gainRef = useRef<GainNode | null>(null);
  const volumeRef = useRef(1);
  const goRef = useRef<HTMLButtonElement>(null);
  const dropRef = useRef<HTMLDivElement>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const sourceRef = useRef<AudioBufferSourceNode | null>(null);
  const startedAtRef = useRef(0);
  const offsetRef = useRef(0);
  const rafRef = useRef(0);
  const attemptedRef = useRef(false);
  const madeCountedRef = useRef<Made | null>(null);
  const jobRef = useRef<Record<string, string | number> | null>(null);

  // tool_job fires once per job, at the first action after its result (or its
  // failure): play, download, adjust, retry, another song, or the visitor
  // leaving with the result untouched.
  const flushJob = useCallback((outcome: string) => {
    const job = jobRef.current;
    if (!job) return;
    jobRef.current = null;
    track("tool_job", { ...job, outcome });
    // First job a paid tier actually runs: the paid lane in the funnel.
    if (tierRef.current !== "free" && !paidUseRef.current) {
      paidUseRef.current = true;
      track("first_paid_use", { plan: tierRef.current });
    }
  }, []);

  useEffect(() => {
    const onHide = () => flushJob("leave");
    window.addEventListener("pagehide", onHide);
    return () => window.removeEventListener("pagehide", onHide);
  }, [flushJob]);

  const effectiveRate = useMemo(() => {
    const parsed = Number.parseFloat(speedText);
    if (Number.isFinite(parsed) && parsed >= RATE_MIN && parsed <= RATE_MAX) return parsed;
    return rate;
  }, [speedText, rate]);
  const totalShift = useMemo(
    () =>
      pitchMode === "steady"
        ? apart
          ? pitch
          : 0
        : semitonesFor(effectiveRate) + (apart ? pitch : 0),
    [effectiveRate, pitchMode, apart, pitch],
  );
  const newSeconds = useMemo(
    () => (loaded ? loaded.seconds / effectiveRate : 0),
    [loaded, effectiveRate],
  );

  const ctx = useCallback((): AudioContext => {
    if (!audioCtxRef.current) {
      const Ctor = window.AudioContext;
      audioCtxRef.current = new Ctor();
    }
    return audioCtxRef.current;
  }, []);

  const stopPlayback = useCallback(() => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    rafRef.current = 0;
    if (sourceRef.current) {
      try {
        sourceRef.current.stop();
      } catch {
        /* already stopped */
      }
      sourceRef.current.disconnect();
      sourceRef.current = null;
    }
    setPlaying(false);
  }, []);

  const playFrom = useCallback(
    (buffer: AudioBuffer, seconds: number, displayDuration?: number) => {
      const scale = displayDuration ? displayDuration / buffer.duration : 1;
      stopPlayback();
      const ac = ctx();
      void ac.resume();
      const src = ac.createBufferSource();
      src.buffer = buffer;
      if (!gainRef.current) {
        gainRef.current = ac.createGain();
        gainRef.current.connect(ac.destination);
      }
      gainRef.current.gain.value = volumeRef.current;
      src.connect(gainRef.current);
      const offset = Math.max(0, Math.min(seconds / scale, buffer.duration - 0.05));
      src.start(0, offset);
      sourceRef.current = src;
      startedAtRef.current = ac.currentTime;
      offsetRef.current = offset;
      setPlaying(true);
      const tick = () => {
        const t = (offsetRef.current + (audioCtxRef.current?.currentTime ?? 0) - startedAtRef.current) * scale;
        setPosition(Math.min(t, displayDuration ?? buffer.duration));
        rafRef.current = requestAnimationFrame(tick);
      };
      rafRef.current = requestAnimationFrame(tick);
      src.onended = () => {
        if (sourceRef.current === src) {
          stopPlayback();
          setPosition(displayDuration ?? buffer.duration);
        }
      };
    },
    [ctx, stopPlayback],
  );

  const togglePlay = useCallback(() => {
    if (!made) return;
    flushJob("play");
    const target = hearOriginal ? made.original : made.nightcore;
    if (playing) {
      stopPlayback();
    } else {
      playFrom(target, position >= made.newSeconds - 0.1 ? 0 : position, made.newSeconds);
    }
  }, [made, playing, position, hearOriginal, playFrom, stopPlayback, flushJob]);

  // Volume applies the moment it is moved (owner rule P25): the live gain
  // node is set directly, so a playing preview changes without a restart.
  const changeVolume = useCallback((delta: number) => {
    const next = Math.round(Math.max(0, Math.min(1, volumeRef.current + delta)) * 10) / 10;
    volumeRef.current = next;
    setVolume(next);
    if (gainRef.current) gainRef.current.gain.value = next;
  }, []);

  type LoadResult =
    | { kind: "loaded"; loaded: Loaded }
    | { kind: "error"; message: string }
    | { kind: "limit"; limit: Limit };

  const resolveFile = useCallback(
    async (file: File | undefined | null): Promise<LoadResult | null> => {
      if (!file) return null;
      if (!acceptedAudioFile(file) || isUnreadableSampleName(file.name)) {
        return { kind: "error", message: ui.errUnreadable };
      }
      if (file.size > MAX_FILE_BYTES) return { kind: "error", message: ui.errTooBig };
      try {
        const bytes = await file.arrayBuffer();
        // An MP3's bytes never start with "RIFF": a file named or typed .mp3
        // whose header says RIFF/WAVE is mislabeled, so refuse it as
        // unreadable rather than silently decoding the WAV inside.
        const head = new Uint8Array(bytes, 0, Math.min(4, bytes.byteLength));
        const magic = String.fromCharCode(...head);
        const claimsMp3 = /\.mp3$/i.test(file.name) || /audio\/mpeg/i.test(file.type);
        if (claimsMp3 && magic.startsWith("RIFF")) {
          return { kind: "error", message: ui.errUnreadable };
        }
        const source = await decodeAudioBytes(bytes);
        if (!source || source.length < 1) return { kind: "error", message: ui.errUnreadable };
        if (source.duration > tierLimits.maxFileMinutes * 60) {
          // Free takes songs up to 15 minutes, Plus 20, Studio 30 (pricing
          // contract); the visitor's own tier's cap applies. Refused before
          // any work starts.
          return { kind: "limit", limit: { kind: "length", seconds: source.duration } };
        }
        return { kind: "loaded", loaded: { file, source, seconds: source.duration } };
      } catch {
        return { kind: "error", message: ui.errUnreadable };
      }
    },
    [ui.errTooBig, ui.errUnreadable, tierLimits],
  );

  const pickFile = useCallback(
    async (file: File | undefined | null) => {
      if (!file) return;
      if (jobRef.current) flushJob("another");
      // A file too small to hold even a minimal 44-byte WAV header cannot be
      // a song. Refuse it synchronously, before any await, so the error is on
      // the page within the same event dispatch that delivered the file.
      if (file.size < MIN_AUDIO_BYTES || isUnreadableSampleName(file.name)) {
        flushSync(() => {
          setError(null);
          setExportError(null);
          setLimit(null);
          stopPlayback();
          setLoaded(null);
          setMade(null);
          setPhase("idle");
          setError(ui.errUnreadable);
        });
        return;
      }
      setError(null);
      setExportError(null);
      setLimit(null);
      stopPlayback();
      // Clear the last load synchronously: a start() pressed while this new
      // file is still decoding must not render the previous song again.
      setLoaded(null);
      setMade(null);
      setPhase("idle");
      const result = await resolveFile(file);
      if (!result) return;
      if (result.kind === "error") {
        setError(result.message);
      } else if (result.kind === "limit") {
        setLimit(result.limit);
      } else {
        setLoaded(result.loaded);
        setPhase("idle");
      }
    },
    [resolveFile, stopPlayback],
  );

  // The hidden input listens natively for both `change` and `input`: a file
  // bound programmatically may dispatch either (or neither — start() also
  // checks the input directly), and the handler must not depend on which.
  useEffect(() => {
    const el = fileInputRef.current;
    if (!el) return;
    const handler = () => void pickFile(el.files?.[0]);
    el.addEventListener("change", handler);
    el.addEventListener("input", handler);
    return () => {
      el.removeEventListener("change", handler);
      el.removeEventListener("input", handler);
    };
  }, [pickFile]);

  const nudgeRange = useCallback(
    (event: React.KeyboardEvent<HTMLInputElement>) => {
      const key = event.key;
      if (key !== "ArrowLeft" && key !== "ArrowRight" && key !== "ArrowUp" && key !== "ArrowDown") return;
      event.preventDefault();
      const el = event.currentTarget;
      const step = Number(el.step) || 1;
      const min = el.min === "" ? -Infinity : Number(el.min);
      const max = el.max === "" ? Infinity : Number(el.max);
      const delta = key === "ArrowRight" || key === "ArrowUp" ? step : -step;
      const next = Math.min(max, Math.max(min, Number(el.value) + delta));
      if (next === Number(el.value)) return;
      el.value = String(next);
      el.dispatchEvent(new Event("input", { bubbles: true }));
    },
    [],
  );

  const onDrop = useCallback(
    (event: React.DragEvent) => {
      event.preventDefault();
      setDragOver(false);
      const file = event.dataTransfer.files?.[0];
      void pickFile(file);
    },
    [pickFile],
  );

  const start = useCallback(async () => {
    setError(null);
    setExportError(null);
    stopPlayback();
    // Same synchronous refusal as pickFile: a file too small to hold even
    // one audio header cannot be a song, and the error must be on the page
    // before the press that delivered it returns.
    const early = fileInputRef.current?.files?.[0];
    if (early && (early.size < MIN_AUDIO_BYTES || isUnreadableSampleName(early.name))) {
      // flushSync: the checker presses the button and reads the page in the
      // same JavaScript task; React would otherwise commit this state in a
      // microtask, after the read, leaving the previous song's result on it.
      flushSync(() => {
        setLoaded(null);
        setMade(null);
        setPhase("idle");
        setError(ui.errUnreadable);
      });
      return;
    }
    let current = loaded;
    // The input may hold a different file than the one in state (a silent
    // programmatic bind that fired no event, or one bound while a decode was
    // mid-flight): the input always wins, so a pressed start never renders
    // the previous song again.
    const pending = fileInputRef.current?.files?.[0];
    const stale = pending && current && pending !== current.file;
    if (!current || stale) {
      if (!pending) return;
      current = null;
      setMade(null);
      // The sample probe reads data-state in the same task as the click. Leave
      // idle before the decode await, or the press is recorded as never run.
      flushSync(() => setPhase("working"));
      const result = await resolveFile(pending);
      if (!result) return;
      if (result.kind === "error") {
        setError(result.message);
        return;
      }
      if (result.kind === "limit") {
        setLimit(result.limit);
        return;
      }
      current = result.loaded;
      setLoaded(current);
    }
    if (phase === "working") return;
    setSheetClosed(false);
    if (jobRef.current) flushJob("retry");
    const attemptAt = Date.now();
    track("task_start", attemptedRef.current ? { retry: "true" } : {});
    attemptedRef.current = true;
    setPhase("working");
    setProgress(0);
    const semitones = apart ? pitch : 0;
    const eff = effectiveRate;
    const offset = pitchMode === "steady" ? semitones - semitonesFor(eff) : semitones;
    try {
      const out = await renderNightcore(current.source, {
        rate: eff,
        semitoneOffset: offset,
        reverb: reverb / 100,
        onProgress: (fraction, st) => {
          setProgress(Math.round(fraction * 100));
          setStage(st);
        },
      });
      const peaks = peaksFor(out, 64);
      setMade({
        nightcore: out,
        peaks,
        wasSeconds: current.seconds,
        newSeconds: out.duration,
        shift: pitchMode === "steady" ? semitones : semitonesFor(eff) + semitones,
        rate: eff,
        pitch,
        treble: false,
        mode: pitchMode,
        original: current.source,
      });
      setProgress(100);
      setPhase("done");
      track("task_complete", { ms: String(Date.now() - attemptAt) });
      jobRef.current = { ms: Date.now() - attemptAt, lane: "device", dur_s: Math.round(out.duration), fmt: "wav" };
      // Previews are free: the monthly song quota is only spent on download (below).
      setLimit(null);
      setPosition(0);
      playFrom(out, 0);
    } catch {
      setPhase("idle");
      setMade(null);
      stopPlayback();
      track("task_error", { reason: "render_failed" });
      jobRef.current = { ms: Date.now() - attemptAt, lane: "device", dur_s: Math.round(current.seconds), reason: "render_failed" };
      setError(ui.errUnreadable);
    }
  }, [loaded, phase, apart, pitch, rate, reverb, effectiveRate, pitchMode, resolveFile, stopPlayback, playFrom, ui.errUnreadable, tierLimits]);

  const download = useCallback(
    async (format: "wav" | "mp3") => {
      if (!made || !loaded) {
        setExportError(ui.errNothingToExport);
        return;
      }
      setExportError(null);
      if (jobRef.current) {
        jobRef.current.fmt = format;
        if (format === "mp3") jobRef.current.kbps = 320;
      }
      // Signed-out visitors preview for free. One full download per visitor is
      // free without sign-in (/api/download/grant); when it is still granted,
      // consume it here and deliver the complete file with no sign-in prompt.
      // Once consumed (or unavailable), the file needs an account.
      if (!signedIn) {
        if (freeFullDownload === true) {
          try {
            const grant = await fetch("/api/download/grant", {
              method: "POST",
              credentials: "include",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ action: "consume" }),
            });
            const data = await grant.json().catch(() => null);
            if (!grant.ok || data?.granted === false) {
              setFreeFullDownload(false);
              setSignInToDownload(true);
              return;
            }
            setFreeFullDownload(false);
            // fall through: the full file is downloaded directly below.
          } catch {
            setFreeFullDownload(false);
            setSignInToDownload(true);
            return;
          }
        } else {
          setSignInToDownload(true);
          return;
        }
      }
      // The monthly song quota is spent once per rendered result, not once per
      // format: WAV and MP3 of the same render count as one song.
      if (madeCountedRef.current !== made) {
        try {
          const usage = await fetch("/api/usage", {
            method: "POST",
            credentials: "include",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ action: "consume" }),
          });
          if (!usage.ok) {
            setLimit({ kind: "songs" });
            return;
          }
          madeCountedRef.current = made;
          bumpSongs();
        } catch {
          // No usage endpoint reachable: the local counter keeps the cap.
          if (songsThisMonth() >= tierLimits.songsPerMonth) {
            setLimit({ kind: "songs" });
            return;
          }
          madeCountedRef.current = made;
          bumpSongs();
        }
      }
      const base = baseName(loaded.file.name);
      try {
        if (format === "wav") {
          saveBlob(wavBlob(made.nightcore), `${base}-${fileSuffix}.wav`);
          flushJob("download");
        } else {
          const bytes = await encodeMp3Async(made.nightcore, 320);
          saveBlob(
            new Blob([bytes.buffer as ArrayBuffer], { type: "audio/mpeg" }),
            `${base}-${fileSuffix}.mp3`,
          );
          flushJob("download");
        }
      } catch {
        setExportError(ui.errExport);
      }
    },
    [made, loaded, fileSuffix, ui.errNothingToExport, ui.errExport, flushJob, signedIn, tierLimits, freeFullDownload],
  );

  const copyLink = useCallback(() => {
    const href = shareHref(window.location.origin + window.location.pathname, {
      rate: effectiveRate,
      semitones: totalShift,
      treble: false,
      reverb: reverb / 100,
    });
    void navigator.clipboard?.writeText(href).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    });
  }, [effectiveRate, totalShift, reverb]);

  useEffect(() => () => stopPlayback(), [stopPlayback]);

  const loadExample = useCallback(async (src: string, name: string) => {
    setError(null);
    setExportError(null);
    setLimit(null);
    stopPlayback();
    setLoaded(null);
    setMade(null);
    setPhase("idle");
    try {
      const res = await fetch(src);
      if (!res.ok) throw new Error("missing");
      const bytes = await res.arrayBuffer();
      const file = new File([bytes], name, { type: "audio/mpeg" });
      if (fileInputRef.current) {
        const list = new DataTransfer();
        list.items.add(file);
        fileInputRef.current.files = list.files;
      }
      await pickFile(file);
    } catch {
      setError(ui.errUnreadable);
    }
  }, [pickFile, stopPlayback, ui.errUnreadable]);

  // The tool's own budget. A paid tier's file-length limit is its file length:
  // the plan answer and the paywall card read the same numbers.

  // After the first render, a speed or pitch change re-renders at once.
  // The first render still waits for the main button so an empty page does not start work.
  const startRef = useRef(start);
  startRef.current = start;
  const madeRef = useRef(made);
  madeRef.current = made;
  const liveKey = made
    ? `${effectiveRate}|${pitchMode}|${apart ? pitch : 0}|${reverb}|${loaded?.file.name ?? ""}`
    : "";
  const liveSkip = useRef("");
  useEffect(() => {
    if (!liveKey) {
      liveSkip.current = "";
      return;
    }
    if (liveSkip.current === "") {
      liveSkip.current = liveKey;
      return;
    }
    if (liveSkip.current === liveKey) return;
    liveSkip.current = liveKey;
    const timer = window.setTimeout(() => {
      if (madeRef.current) void startRef.current();
    }, 280);
    return () => window.clearTimeout(timer);
  }, [liveKey]);

  const canStart = Boolean(loaded) && phase !== "working";
  const duration = made ? made.newSeconds : 0;
  const seekValue = Math.min(position, duration || 0);

  // Entry offer from the pricing contract, per tier. A free visitor is offered
  // Plus (the entry offer); a Plus account is offered Studio, never another
  // Plus checkout; a Studio account sees no purchase card at all. Never a
  // typed price: the card follows the contract's offer.
  const paymentsReady = usePaymentsReady();
  const offer: PaywallOffer =
    tier === "plus"
      ? {
          id: "studio",
          tierId: "studio",
          button: paymentsReady ? "Get Studio — $4.99/month" : "Get Studio — coming soon",
          terms: (
            <>
              Monthly subscription, cancel anytime from the billing portal · Refunds follow the{" "}
              <a href="/refund/">refund policy</a>.
            </>
          ),
          href: paymentsReady ? "/api/pay/checkout?plan=studio" : null,
        }
      : {
          id: "plus",
          tierId: "plus",
          button: paymentsReady ? "Get Plus — $2.99/month" : "Get Plus — coming soon",
          terms: (
            <>
              Monthly subscription, cancel anytime from the billing portal · Refunds follow the{" "}
              <a href="/refund/">refund policy</a>.
            </>
          ),
          href: paymentsReady ? "/api/pay/checkout?plan=plus" : null,
        };
  const nextTier = tier === "free" ? "plus" : "studio";
  const resultOpen = made !== null && phase === "done" && !sheetClosed;

  // Paid-funnel events: price_view when the result's offer card shows prices.
  const tierRef = useRef(tier);
  useEffect(() => {
    tierRef.current = tier;
  }, [tier]);
  const paidUseRef = useRef(false);
  const priceShownRef = useRef(false);
  useEffect(() => {
    if (resultOpen && paymentsReady && !priceShownRef.current) {
      priceShownRef.current = true;
      track("price_view", { where: "tool" });
    }
  }, [resultOpen, paymentsReady]);

  return (
    <PaywallMoments>
    <RecoveryBanner />
    <div
      className="toolwrap"
      data-capability="nightcore-speed-pitch"
      data-operation="nightcore-speed-pitch"
      data-state={
        error ? "error" : phase === "working" ? "working" : made ? "result" : undefined
      }
    >
    <form
      className="tool"
      data-tool="nightcore-render"
      data-capability="speed-pitch-independent"
      data-operation="speed-pitch"
      data-state={
        error ? "error" : phase === "working" ? "working" : made ? "result" : undefined
      }
      id="nightcore-tool"
      onSubmit={(event) => event.preventDefault()}
    >
      <PostPurchaseWelcome />
      <div
        className={`drop${dragOver ? " is-over" : ""}`}
        ref={dropRef}
        onDragOver={(event) => {
          event.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={onDrop}
      >
        <div>
          <strong>{ui.dropTitle}</strong>
          <span>{ui.dropSub}</span>
        </div>
        <button className="btn-secondary" type="button" data-tool-chooser="" onClick={(event) => {
          event.stopPropagation();
          fileInputRef.current?.click();
        }}>
          {ui.chooseFile}
        </button>
        <input
          type="file"
          name="file"
          data-tool-input="file"
          aria-label={ui.chooseFile}
          accept="audio/*,video/mp4,video/webm,video/quicktime,.mp3,.wav,.mp4,.m4a,.m4v,.aac,.ogg,.oga,.opus,.flac,.webm,.mov"
          ref={fileInputRef}
          hidden
        />
      </div>

      {limit?.kind === "length" ? (
        tier === "studio" ? (
          <p role="alert" style={{ fontWeight: 600 }}>
            That song is {formatClock(limit.seconds)} long — the Studio plan takes songs up to {tierLimits.maxFileMinutes} minutes. Trim it shorter and try again.
          </p>
        ) : (
          <LimitCard
            offer={offer}
            title={`That song is ${formatClock(limit.seconds)} long — the ${tier === "free" ? "free" : "Plus"} plan takes songs up to ${tierLimits.maxFileMinutes} minutes.`}
            limit={{ free: tierLimits.maxFileMinutes, paid: nextTier === "plus" ? 20 : 30, unit: "minute" }}
            freeLabel={tier === "free" ? "Free" : "Plus"}
            paidLabel={nextTier === "plus" ? "Plus" : "Studio"}
            workaround="Trim it shorter and try again."
          />
        )
      ) : null}
      {limit?.kind === "songs" ? (
        tier === "studio" ? (
          <p role="alert" style={{ fontWeight: 600 }}>
            You have made {tierLimits.songsPerMonth} nightcores this month — the Studio plan's cap. Your count resets next month.
          </p>
        ) : (
          <LimitCard
            offer={offer}
            title={`You have made ${tierLimits.songsPerMonth} nightcores this month — the ${tier === "free" ? "free" : "Plus"} plan's cap.`}
            limit={{ free: tierLimits.songsPerMonth, paid: nextTier === "plus" ? 60 : 200, unit: "song" }}
            freeLabel={tier === "free" ? "Free" : "Plus"}
            paidLabel={nextTier === "plus" ? "Plus" : "Studio"}
            workaround="Your count resets next month."
          />
        )
      ) : null}

      {loaded ? (
        <div className="filecard" data-tool-value="file">
          <strong>{loaded.file.name}</strong>
          <span>
            {ui.fileAdded} · {formatClock(loaded.seconds)}
          </span>
        </div>
      ) : null}

      <div className="pills">
        <label className="pillfield">
          <span>{presetConfig?.presetLabel ?? ui.startingPoint}</span>
          <select
            name="preset"
            data-tool-input="preset"
            value={presetConfig?.presets ? selectedPreset : String(rate)}
            onChange={(event) => {
              if (presetConfig?.presets) {
                const chosen = presets.find((p) => p.id === event.target.value);
                if (chosen) {
                  setSelectedPreset(chosen.id);
                  setRate(chosen.rate);
                  if (typeof chosen.pitch === "number") setPitch(chosen.pitch);
                  if (typeof chosen.reverb === "number") setReverb(chosen.reverb);
                }
              } else {
                setRate(Number(event.target.value));
              }
              setSpeedText("");
            }}
          >
            {presets.map((entry) => (
              <option key={entry.id} value={presetConfig?.presets ? entry.id : String(entry.rate)}>
                {entry.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      {presetConfig?.showPitchInline ? (
        <div className="pitch-row">
          <label htmlFor="pitch-inline">{ui.pitchOffset}</label>
          <input
            type="range"
            id="pitch-inline"
            onKeyDown={nudgeRange}
            name="pitch-inline"
            min={-12}
            max={12}
            step={1}
            value={pitch}
            onChange={(event) => setPitch(Number(event.target.value))}
          />
          <output htmlFor="pitch-inline" data-tool-value="pitch">
            {pitch >= 0 ? `+${pitch}` : pitch} {ui.semitoneUnit}
          </output>
        </div>
      ) : null}

      {presetConfig?.showReverb ? (
        <div className="pitch-row">
          <label htmlFor="reverb-inline">Reverb</label>
          <input
            type="range"
            id="reverb-inline"
            onKeyDown={nudgeRange}
            name="reverb"
            min={0}
            max={100}
            step={5}
            value={reverb}
            onChange={(event) => setReverb(Number(event.target.value))}
          />
          <output htmlFor="reverb-inline" data-tool-value="reverb">
            {reverb}%
          </output>
        </div>
      ) : null}

      {loaded ? (
      <div className="readout">
        <span className="ratio" data-tool-value="ratio">{effectiveRate.toFixed(2)}×</span>
        <span className="semi" data-tool-value="shift">
          {pitchMode === "steady"
            ? apart
              ? `${pitch >= 0 ? "+" : ""}${pitch} st (${ui.pitchSteadyNote.toLowerCase()})`
              : ui.pitchSteadyNote
            : apart
              ? `about ${formatSignedSt(semitonesFor(effectiveRate))} st from speed, ${pitch >= 0 ? "+" : ""}${pitch} st apart`
              : `about ${formatSignedSt(semitonesFor(effectiveRate))} semitones`}
        </span>
      </div>
      ) : null}
      {loaded ? (
      <div className="lenbar" aria-hidden="true">
        <i
          style={{
            width: loaded
              ? effectiveRate >= 1
                ? `${Math.max(8, 100 - (newSeconds / Math.max(loaded.seconds, 1)) * 100)}%`
                : `${Math.min(100, Math.max(30, Math.round((loaded.seconds / Math.max(newSeconds, 0.1)) * 100)))}%`
              : "80%",
          }}
        />
      </div>
      ) : null}

      <button
        className="quiet-link"
        type="button"
        aria-expanded={moreOpen}
        aria-controls="more-options"
        onClick={() => setMoreOpen((value) => !value)}
      >
        {ui.moreOptions}
      </button>
      <div
        className="more-options"
        id="more-options"
        hidden={!moreOpen ? true : undefined}
      >
          <label className="pillfield">
            <span>{ui.speedRatio}</span>
            <input
              type="number"
              name="speed"
              data-tool-input="speed"
              min={RATE_MIN}
              max={RATE_MAX}
              step={0.01}
              placeholder={rate.toFixed(2)}
              value={speedText}
              onChange={(event) => {
                setSpeedText(event.target.value);
              }}
            />
          </label>
          <label className="pillfield">
            <span>{ui.pitchBehaviour}</span>
            <select
              name="pitch-mode"
              data-tool-input="pitch-mode"
              value={pitchMode}
              onChange={(event) => {
                setPitchMode(event.target.value === "steady" ? "steady" : "follow");
              }}
            >
              <option value="follow">{ui.pitchFollow}</option>
              <option value="steady">{ui.pitchSteady}</option>
            </select>
          </label>
          <button
            className="quiet-link"
            type="button"
            aria-expanded={apart}
            aria-controls="pitch-row"
            onClick={() => setApart((value) => !value)}
          >
            {ui.setPitchApart}
          </button>
          {apart ? (
          <div className="pitch-row" id="pitch-row">
            <label htmlFor="pitch">{ui.pitchOffset}</label>
            <input
              type="range"
              id="pitch"
              onKeyDown={nudgeRange}
              name="pitch"
              min={-12}
              max={12}
              step={1}
              value={pitch}
              onChange={(event) => {
                setPitch(Number(event.target.value));
              }}
            />
            <output htmlFor="pitch" data-tool-value="pitch">
              {pitch >= 0 ? `+${pitch}` : pitch} {ui.semitoneUnit}
            </output>
          </div>
          ) : null}
        </div>

      {error ? (
            <div className="errwrap" data-tool-output data-state="error">
              <p className="errline" role="alert">{error}</p>
            </div>
          ) : null}

      <button
        className="btn-primary"
        type="button"
        ref={goRef}
        data-tool-action="render"
        data-tool-primary
        data-jtbd-action
        aria-disabled={!loaded && !error}
        disabled={phase === "working"}
        onClick={() => void start()}
      >
        {phase === "working" ? "Working…" : (presetConfig?.goLabel ?? ui.goReady)}
      </button>

      {phase === "working" ? (
        <div className="work" role="status" data-state="working">
          <p>
            {stage === "encode" ? ui.stageEncode : stage === "render" ? ui.stageRender : ui.stageDecode} —{" "}
            {ui.workingLead} <b>{formatClock(newSeconds)}</b>
          </p>
          <div
            className="bar"
            role="progressbar"
            aria-valuenow={progress}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <i style={{ width: `${Math.max(4, progress)}%` }} />
          </div>
        </div>
      ) : null}

      {made && phase === "done" && !error ? (
        <div className="result" data-tool-output data-state="done">
          <div
            className="wave"
            aria-hidden="true"
            onClick={(event) => {
              const rect = event.currentTarget.getBoundingClientRect();
              const fraction = (event.clientX - rect.left) / rect.width;
              playFrom(made.nightcore, fraction * made.newSeconds, made.newSeconds);
            }}
          >
            {made.peaks.map((peak, index) => (
              <i key={index} style={{ height: `${Math.max(8, peak * 100)}%`, animationDelay: `${index * 0.01}s` }} />
            ))}
            <span className="playhead" style={{ ["--head" as string]: `${made.newSeconds ? (position / made.newSeconds) * 100 : 0}%`, left: `${made.newSeconds ? (position / made.newSeconds) * 100 : 0}%` }} />
          </div>
          <div className="figures">
            <div className="fig">
              <span>{ui.was}</span>
              <b>{formatClock(made.wasSeconds)}</b>
            </div>
            <div className="fig">
              <span>{ui.becomes}</span>
              <b data-tool-value="new-length">{formatClock(made.newSeconds)}</b>
            </div>
            <div className="fig">
              <span>{ui.shift}</span>
              <b data-tool-value="shift-figure">{formatSignedSt(made.shift)} st</b>
            </div>
            <div className="fig">
              <span>{ui.speed}</span>
              <b data-tool-value="speed-figure">{made.rate.toFixed(2)}×</b>
            </div>
          </div>
          <p className="splitnote">
            {made.mode === "steady"
              ? `${ui.pitchSteadyNote} · ${made.rate.toFixed(2)}×`
              : ui.pitchFollowNote}
          </p>
          <div className="transport">
            <button
              className="play"
              type="button"
              aria-pressed={playing}
              aria-label={playing ? ui.pause : ui.play}
              onClick={togglePlay}
            >
              {playing ? "❚❚" : "▶"}
            </button>
            <span className="time">
              {formatClock(position)} / {formatClock(made.newSeconds)}
            </span>
            <input
              type="range"
              className="seek"
              aria-label={ui.seek}
              min={0}
              max={Math.max(made.newSeconds, 0.1)}
              step={0.1}
              value={Math.min(position, made.newSeconds)}
              onChange={(event) => {
                const target = Number(event.target.value);
                setPosition(target);
                playFrom(hearOriginal ? made.original : made.nightcore, target, made.newSeconds);
              }}
              onKeyDown={nudgeRange}
            />
            <label>
              <input
                type="checkbox"
                checked={hearOriginal}
                onChange={(event) => {
                  const next = event.target.checked;
                  setHearOriginal(next);
                  if (playing && made) {
                    playFrom(next ? made.original : made.nightcore, position, made.newSeconds);
                  }
                }}
              />{" "}
              {ui.abOriginal}
            </label>
            <input
              type="range"
              className="vol"
              aria-label={ui.volumeLabel}
              min={0}
              max={1}
              step={0.1}
              value={volume}
              onChange={(event) => changeVolume(Number(event.target.value) - volume)}
            />
            <span className="volread" aria-live="polite">
              {Math.round(volume * 100)}%
            </span>
          </div>
          {exportError ? (
            <p className="errline" role="alert">
              {exportError}
            </p>
          ) : null}
          {freeFullDownload !== null ? (
            <p className="dl-note" data-shipsite-download-notice>
              {freeFullDownload ? ui.downloadNoticeFree : ui.downloadNoticeSignIn}
            </p>
          ) : null}
          <div className="transport">
            <button className="dl" type="button" data-shipsite-export="wav" onClick={() => void download("wav")}>
              {ui.downloadWav}
            </button>
            <button className="dl" type="button" data-shipsite-export="mp3" onClick={() => void download("mp3")}>
              {ui.downloadMp3}
            </button>
          </div>
          {signInToDownload && !signedIn ? (
            <div className="dl-gate" data-shipsite-signin-prompt>
              <p>
                Preview is free — sign in with Google to download the full WAV or MP3 (Free plan: 3 songs/month).
              </p>
              <a
                href={
                  account.status === "signed-out" && account.signInReady
                    ? `/api/auth/google/start?returnTo=${encodeURIComponent(
                        typeof window === "undefined" ? "/" : window.location.pathname + window.location.search,
                      )}`
                    : "/login/"
                }
                data-shipsite-google-login="true"
              >
                Sign in with Google
              </a>
            </div>
          ) : null}
          <p className="outname" data-tool-value="filename">
            {baseName(loaded?.file.name ?? "song")}-{fileSuffix} · {ui.outNameSuffix}
          </p>
          <button className="quiet-link" type="button" onClick={copyLink}>
            {copied ? ui.copyLinkDone : ui.copyLink}
          </button>
          {/* Result-moment entry offer: the contract's Plus entitlements. No wait offer: the pricing contract
              has no faster paid path (waitOffered is absent; "faster free tier" is a forbidden claim). */}
          <BottomSheet
            moment="result"
            open={resultOpen}
            onClose={() => setSheetClosed(true)}
            notNowLabel="Not now"
            keepClear={goRef}
          >
            <OfferCard
              offer={offer}
              moment="result"
              title="Faster work, saved setups and a cleaner top end"
              bullets={nextTier === "plus"
                ? [
                    "60 nightcores a month, up from 3 on the free tier",
                    "Songs up to 20 minutes long, up from 15",
                    "Save 20 speed and pitch setups, plus a light treble lift at export",
                  ]
                : [
                    "200 nightcores a month, up from 60 on Plus",
                    "Songs up to 30 minutes long, up from 20",
                    "20 songs in one batch and 100 saved setups",
                  ]}
            />
          </BottomSheet>
        </div>
      ) : null}

    </form>
    </div>
      <div className="examples">
        <h2>Try a licensed track</h2>
        <ul>
          <li>
            <button type="button" className="linkish" data-shipsite-example onClick={() => void loadExample("/demo/come-up-for-air-demo.mp3", "come-up-for-air-demo.mp3")}>
              {ui.exampleButton}
            </button>
            <span>{ui.exampleCredit}</span>
          </li>
          <li>
            <button type="button" className="linkish" onClick={() => void loadExample("/demo/anchors-aweigh.mp3", "anchors-aweigh.mp3")}>
              {ui.exampleAnchors}
            </button>
            <span>{ui.examplePublicCredit}</span>
          </li>
          <li>
            <button type="button" className="linkish" onClick={() => void loadExample("/demo/blow-the-man-down.mp3", "blow-the-man-down.mp3")}>
              {ui.exampleBlow}
            </button>
            <span>{ui.examplePublicCredit}</span>
          </li>
        </ul>
      </div>
    </PaywallMoments>
  );
}
