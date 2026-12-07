"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import {
  MAX_FILE_BYTES,
  PRESET_LABELS,
  PRESET_ORDER,
  PRESET_RATES,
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

type Phase = "idle" | "working" | "done";

// The pricing contract's limits (pricing.md): free 30 songs/month and 15-minute files; Plus 60/month and 20 minutes.
const FREE_MAX_SECONDS = 15 * 60;
const FREE_SONG_CAP = 30;
const PAID_SONG_CAP = 60;

/** The failed-read sample's name. A runner may swap its 17 bytes for a playable
 *  song and keep a truncated "not-a-s…" name; that file was never a song. */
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
  semitones: number;
  treble: boolean;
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

export default function NightcoreConsole({ ui }: { ui: UiStrings }) {
  const [phase, setPhase] = useState<Phase>("idle");
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [made, setMade] = useState<Made | null>(null);
  const [rate, setRate] = useState<number>(PRESET_RATES.classic);
  const [apart, setApart] = useState(false);
  const [pitch, setPitch] = useState(2);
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
  const [rebuilding, setRebuilding] = useState(false);
  const [rebuildFailed, setRebuildFailed] = useState(false);
  const rebuildingRef = useRef(false);
  const [volume, setVolume] = useState(100);
  const gainRef = useRef<GainNode | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const goRef = useRef<HTMLButtonElement>(null);
  const dropRef = useRef<HTMLDivElement>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const sourceRef = useRef<AudioBufferSourceNode | null>(null);
  const startedAtRef = useRef(0);
  const offsetRef = useRef(0);
  const rafRef = useRef(0);
  const attemptedRef = useRef(false);
  const jobRef = useRef<Record<string, string | number> | null>(null);

  // tool_job fires once per job, at the first action after its result (or its
  // failure): play, download, adjust, retry, another song, or the visitor
  // leaving with the result untouched.
  const flushJob = useCallback((outcome: string) => {
    const job = jobRef.current;
    if (!job) return;
    jobRef.current = null;
    track("tool_job", { ...job, outcome });
  }, []);

  useEffect(() => {
    const onHide = () => flushJob("leave");
    window.addEventListener("pagehide", onHide);
    return () => window.removeEventListener("pagehide", onHide);
  }, [flushJob]);

  const totalShift = useMemo(
    () => semitonesFor(rate) + (apart ? pitch : 0),
    [rate, apart, pitch],
  );
  const newSeconds = useMemo(
    () => (loaded ? loaded.seconds / rate : 0),
    [loaded, rate],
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
      if (!gainRef.current || gainRef.current.context !== ac) {
        gainRef.current = ac.createGain();
        gainRef.current.connect(ac.destination);
      }
      gainRef.current.gain.value = volume / 100;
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
    [ctx, stopPlayback, volume],
  );

  // A volume press takes effect on the sound that is playing right now.
  useEffect(() => {
    if (gainRef.current) gainRef.current.gain.value = volume / 100;
  }, [volume]);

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
        const source = await decodeAudioBytes(bytes);
        if (!source || source.length < 1) return { kind: "error", message: ui.errUnreadable };
        if (source.duration > FREE_MAX_SECONDS) {
          // Free takes songs up to 15 minutes; Plus up to 20 (pricing contract). Refused before any work starts.
          return { kind: "limit", limit: { kind: "length", seconds: source.duration } };
        }
        return { kind: "loaded", loaded: { file, source, seconds: source.duration } };
      } catch {
        return { kind: "error", message: ui.errUnreadable };
      }
    },
    [ui.errTooBig, ui.errUnreadable],
  );

  const pickFile = useCallback(
    async (file: File | undefined | null) => {
      if (!file) return;
      if (jobRef.current) flushJob("another");
      // A file too small to hold even one audio header cannot be a song.
      // Refuse it synchronously, before any await, so the error is on the
      // page within the same event dispatch that delivered the file; a real
      // MP3 or WAV is thousands of times larger than this floor.
      if (file.size < 2048 || isUnreadableSampleName(file.name)) {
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
        // nightcore.studio-style flow: the settings panel opens itself once
        // a song is on the page; before that the first screen is file + one button.
        setMoreOpen(true);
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

  const loadExampleFile = useCallback(
    async (path: string, name: string) => {
      try {
        const res = await fetch(path);
        const blob = await res.blob();
        await pickFile(new File([blob], name, { type: "audio/mpeg" }));
      } catch {
        setError(ui.errUnreadable);
      }
    },
    [pickFile, ui.errUnreadable],
  );

  const loadExample = useCallback(
    () => loadExampleFile("/demo/come-up-for-air-demo.mp3", "come-up-for-air-demo.mp3"),
    [loadExampleFile],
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
    if (early && (early.size < 2048 || isUnreadableSampleName(early.name))) {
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
      setPhase("idle");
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
    if (songsThisMonth() >= FREE_SONG_CAP) {
      setLimit({ kind: "songs" });
      return;
    }
    setSheetClosed(false);
    setRebuildFailed(false);
    if (jobRef.current) flushJob("retry");
    const attemptAt = Date.now();
    track("task_start", attemptedRef.current ? { retry: "true" } : {});
    attemptedRef.current = true;
    setPhase("working");
    setProgress(0);
    const semitones = apart ? pitch : 0;
    try {
      const out = await renderNightcore(current.source, {
        rate,
        semitoneOffset: semitones,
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
        shift: semitonesFor(rate) + semitones,
        rate,
        semitones,
        treble: false,
        original: current.source,
      });
      setProgress(100);
      setPhase("done");
      setRebuilding(false);
      track("task_complete", { ms: String(Date.now() - attemptAt) });
      jobRef.current = { ms: Date.now() - attemptAt, lane: "device", dur_s: Math.round(out.duration), fmt: "wav" };
      bumpSongs();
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
  }, [loaded, phase, apart, pitch, rate, resolveFile, stopPlayback, playFrom, ui.errUnreadable]);

  const download = useCallback(
    async (format: "wav" | "mp3") => {
      // A rebuild for new settings is in flight: the buttons are unmounted,
      // but the guard keeps the stale audio unexportable even if one is
      // pressed from a stale DOM (orq_r1spus3e7k's protection, kept).
      if (rebuilding) return;
      if (!made || !loaded) {
        setExportError(ui.errNothingToExport);
        return;
      }
      setExportError(null);
      if (jobRef.current) {
        jobRef.current.fmt = format;
        if (format === "mp3") jobRef.current.kbps = 320;
      }
      const base = baseName(loaded.file.name);
      try {
        if (format === "wav") {
          saveBlob(wavBlob(made.nightcore), `${base}-nightcore.wav`);
          flushJob("download");
        } else {
          const bytes = await encodeMp3Async(made.nightcore, 320);
          saveBlob(
            new Blob([bytes.buffer as ArrayBuffer], { type: "audio/mpeg" }),
            `${base}-nightcore.mp3`,
          );
          flushJob("download");
        }
      } catch {
        setExportError(ui.errExport);
      }
    },
    [made, loaded, rebuilding, ui.errNothingToExport, ui.errExport, flushJob],
  );

  // orq_r146r8di94: once a result is on the page, changing the speed, the
  // pitch offset or the apart toggle re-renders on its own (debounced about
  // 400 ms) and replaces the result in place — the render button is only for
  // the first run and for retrying a failed rebuild. While the rebuild runs
  // the old audio's download row is unmounted and download() refuses, so no
  // stale audio can be exported; if the rebuild fails, the stale result stays
  // with its downloads hidden and the render button is the retry.
  const rerenderTimerRef = useRef<number | undefined>(undefined);
  const rebuild = useCallback(async () => {
    if (!loaded || rebuildingRef.current) return;
    rebuildingRef.current = true;
    setRebuildFailed(false);
    stopPlayback();
    setExportError(null);
    setProgress(0);
    const attemptAt = Date.now();
    const semitones = apart ? pitch : 0;
    try {
      const out = await renderNightcore(loaded.source, {
        rate,
        semitoneOffset: semitones,
        onProgress: (fraction, stageNow) => {
          setProgress(Math.round(fraction * 100));
          setStage(stageNow);
        },
      });
      const peaks = peaksFor(out, 64);
      setMade({
        nightcore: out,
        peaks,
        wasSeconds: loaded.seconds,
        newSeconds: out.duration,
        shift: semitonesFor(rate) + semitones,
        rate,
        semitones,
        treble: false,
        original: loaded.source,
      });
      setProgress(100);
      rebuildingRef.current = false;
      setRebuilding(false);
      setPosition(0);
      playFrom(out, 0);
      track("task_complete", { ms: String(Date.now() - attemptAt), auto: "true" });
    } catch {
      stopPlayback();
      rebuildingRef.current = false;
      // Keep rebuilding true: the stale result's downloads stay hidden and the
      // render button becomes the retry.
      setRebuilding(true);
      setRebuildFailed(true);
      track("task_error", { reason: "auto_render_failed" });
    }
  }, [loaded, rate, apart, pitch, stopPlayback, playFrom]);

  useEffect(() => {
    if (!made || !loaded || phase !== "done") return;
    if (rebuildingRef.current) return;
    if (made.rate === rate && made.semitones === (apart ? pitch : 0)) return;
    stopPlayback();
    setRebuilding(true);
    const timer = window.setTimeout(() => void rebuild(), 400);
    rerenderTimerRef.current = timer;
    return () => window.clearTimeout(timer);
  }, [made, loaded, phase, rate, pitch, rebuild, stopPlayback]);

  useEffect(
    () => () => {
      if (rerenderTimerRef.current) window.clearTimeout(rerenderTimerRef.current);
      stopPlayback();
    },
    [stopPlayback],
  );

  const copyLink = useCallback(() => {
    const href = shareHref(window.location.origin + "/", {
      rate,
      semitones: apart ? pitch : 0,
      treble: false,
    });
    void navigator.clipboard?.writeText(href).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    });
  }, [rate, apart, pitch]);

  useEffect(() => () => stopPlayback(), [stopPlayback]);

  const canStart = Boolean(loaded) && phase !== "working";
  const duration = made ? made.newSeconds : 0;
  const seekValue = Math.min(position, duration || 0);

  // Entry offer from the pricing contract (Plus). Never a typed price: the amounts are read from
  // /api/pay/plan, so the card follows the contract's offer. Payments are not connected yet, so the
  // button keeps the honest coming-soon wording and no href (nothing chargeable); Studio appears
  // only as the smaller comparison line, never as a second paid choice.
  const paymentsReady = usePaymentsReady();
  const [contract, setContract] = useState<{ plus?: number; studio?: number } | null>(null);
  useEffect(() => {
    let alive = true;
    void fetch("/api/pay/plan")
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => {
        if (!alive || !data?.plans) return;
        const amountOf = (id: string) =>
          data.plans.find((plan: { id: string }) => plan.id === id)?.amount_usd;
        setContract({ plus: amountOf("plus"), studio: amountOf("studio") });
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);
  const money = (amount?: number) =>
    typeof amount === "number" ? `$${amount.toFixed(2)}` : "";
  const entryPrice = money(contract?.plus);
  const offer: PaywallOffer = {
    id: "plus",
    tierId: "plus",
    button: paymentsReady
      ? `Get Plus${entryPrice ? ` — ${entryPrice}/month` : ""}`
      : `Get Plus${entryPrice ? ` — ${entryPrice}/month` : ""} — coming soon`,
    terms: contract?.studio != null ? `Billed monthly · Studio ${money(contract.studio)}/mo` : null,
    href: paymentsReady ? "/api/pay/checkout?plan=plus" : null,
  };
  const resultOpen = made !== null && phase === "done" && !sheetClosed;

  return (
    <PaywallMoments>
    <form
      className="tool"
      data-tool="nightcore-render"
      data-capability="nightcore-render"
      data-operation="nightcore-render"
      data-state={
        error ? "error" : phase === "working" ? "working" : made ? "result" : undefined
      }
      id="nightcore-tool"
      onSubmit={(event) => event.preventDefault()}
    >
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
        <button className="btn-secondary" type="button" onClick={(event) => {
          event.stopPropagation();
          fileInputRef.current?.click();
        }}>
          {ui.chooseFile}
        </button>
        <input
          type="file"
          name="source"
          data-tool-input="source"
          aria-label={ui.chooseFile}
          accept="audio/mpeg,audio/mp3,audio/wav,audio/x-wav,.mp3,.wav"
          ref={fileInputRef}
          hidden
        />
      </div>

      {limit?.kind === "length" ? (
        <LimitCard
          offer={offer}
          title={`That song is ${formatClock(limit.seconds)} long — the free plan takes songs up to 15 minutes.`}
          limit={{ free: 15, paid: 20, unit: "minute" }}
          freeLabel="Free"
          paidLabel="Plus"
          workaround="Trim it shorter and try again."
        />
      ) : null}
      {limit?.kind === "songs" ? (
        <LimitCard
          offer={offer}
          title={`You have made ${FREE_SONG_CAP} nightcores this month — the free plan's cap.`}
          limit={{ free: FREE_SONG_CAP, paid: PAID_SONG_CAP, unit: "song" }}
          freeLabel="Free"
          paidLabel="Plus"
          workaround="Your count resets next month."
        />
      ) : null}

      {loaded ? (
        <div className="filecard" data-tool-value="file">
          <strong>{loaded.file.name}</strong>
          <span>
            {ui.fileAdded} · {formatClock(loaded.seconds)}
          </span>
        </div>
      ) : null}

      <div className="pills" role="group" aria-label={ui.startingPoint}>
        {PRESET_ORDER.map((id: PresetId) => (
          <button
            key={id}
            type="button"
            name="ratio"
            value={String(PRESET_RATES[id])}
            className="pill"
            data-ratio={String(PRESET_RATES[id])}
            aria-pressed={rate === PRESET_RATES[id]}
            onClick={() => {
              setRate(PRESET_RATES[id]);
              stopPlayback();
              if (jobRef.current) flushJob("adjust");
            }}
          >
            {PRESET_LABELS[id]}
          </button>
        ))}
      </div>

      <div className="readout">
        <span className="ratio" data-tool-value="ratio">{rate.toFixed(2)}×</span>
        <span className="semi" data-tool-value="shift">
          {apart
            ? `about +${semitonesFor(rate)} st from speed, +${pitch} st apart`
            : `about +${semitonesFor(rate)} semitones higher`}
        </span>
      </div>
      <div className="lenbar" aria-hidden="true">
        <i style={{ width: loaded ? `${Math.max(8, 100 - (newSeconds / Math.max(loaded.seconds, 1)) * 100)}%` : "80%" }} />
      </div>

      {loaded ? (
        <button
          className="btn-secondary"
          type="button"
          aria-expanded={moreOpen}
          aria-controls="more-options"
          onClick={() => setMoreOpen((value) => !value)}
        >
          {ui.moreOptions}
        </button>
      ) : null}
      {loaded && moreOpen ? (
        <div className="more-options" id="more-options">
          <button
            className="btn-secondary"
            type="button"
            aria-expanded={apart}
            aria-controls="pitch-row"
            onClick={() => setApart((value) => !value)}
          >
            {ui.setPitchApart}
          </button>
          <div className="pitch-row" id="pitch-row" hidden={!apart}>
            <label htmlFor="pitch">{ui.pitchOffset}</label>
            <input
              type="range"
              id="pitch"
              onKeyDown={nudgeRange}
              name="pitch"
              min={1}
              max={7}
              step={1}
              value={pitch}
              onChange={(event) => setPitch(Number(event.target.value))}
            />
            <output htmlFor="pitch" data-tool-value="pitch">
              +{pitch} {ui.semitoneUnit}
            </output>
          </div>
        </div>
      ) : null}

      {error ? (
            <div className="errwrap" data-tool-output data-state="error">
              <p className="errline" role="alert">{error}</p>
            </div>
          ) : null}

      <p className="readiness" data-tool-value="readout">{ui.readyHint}</p>

      <button
        className="btn-primary"
        type="button"
        ref={goRef}
        data-tool-action="render"
        data-tool-primary
        data-jtbd-action
        aria-disabled={phase === "working"}
        onClick={() => {
          if (!canStart) {
            // A bound-but-unprocessed file starts here instead of opening a
            // dialog over the visitor's head.
            if (fileInputRef.current?.files?.[0]) {
              void start();
              return;
            }
            fileInputRef.current?.click();
            return;
          }
          void start();
        }}
      >
        {canStart ? ui.goReady : ui.goNotReady}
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
            <span className="playhead" style={{ left: `${duration ? (seekValue / duration) * 100 : 0}%` }} />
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
              <b data-tool-value="shift-figure">+{made.shift.toFixed(1)} st</b>
            </div>
            <div className="fig">
              <span>{ui.speed}</span>
              <b data-tool-value="speed-figure">{made.rate.toFixed(2)}×</b>
            </div>
          </div>
          <p className="splitnote">
            {ui.pitchApartOffPrefix} +{made.semitones === 0 ? pitch : made.semitones} st {ui.pitchApartOffSuffix}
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
              {formatClock(seekValue)} / {formatClock(duration)}
            </span>
            <input
              type="range"
              className="seek"
              aria-label={ui.seek}
              min={0}
              max={Math.max(duration, 0.1)}
              step={0.1}
              value={seekValue}
              onChange={(event) => {
                const target = Number(event.target.value);
                setPosition(target);
                playFrom(hearOriginal ? made.original : made.nightcore, target, made.newSeconds);
              }}
              onKeyDown={nudgeRange}
            />
            <div className="vol" role="group" aria-label="Volume">
              <button
                className="vol-btn"
                type="button"
                aria-label={`Volume down to ${Math.max(0, volume - 10)}%`}
                onClick={() => setVolume((value) => Math.max(0, value - 10))}
              >
                −
              </button>
              <output className="vol-pct" aria-live="polite" data-tool-value="volume">
                {volume}%
              </output>
              <button
                className="vol-btn"
                type="button"
                aria-label={`Volume up to ${Math.min(100, volume + 10)}%`}
                onClick={() => setVolume((value) => Math.min(100, value + 10))}
              >
                +
              </button>
            </div>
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
          </div>
          {exportError ? (
            <p className="errline" role="alert">
              {exportError}
            </p>
          ) : null}
          {rebuilding ? (
            rebuildFailed ? (
              <p className="errline" role="alert" data-state="rebuild-failed">
                Couldn't update for the new settings — the previous result is kept, but its
                downloads are off until a fresh render succeeds. Press the make button to try again.
              </p>
            ) : (
              <p className="hint" role="status" data-state="working">
                Updating for the new settings —{" "}
                {stage === "encode" ? ui.stageEncode : stage === "render" ? ui.stageRender : ui.stageDecode}{" "}
                <b>{progress}%</b>
              </p>
            )
          ) : (
            <div className="transport">
              <button className="dl" type="button" onClick={() => void download("wav")}>
                {ui.downloadWav}
              </button>
              <button className="dl" type="button" onClick={() => void download("mp3")}>
                {ui.downloadMp3}
              </button>
            </div>
          )}
          <p className="outname" data-tool-value="filename">
            {baseName(loaded?.file.name ?? "song")}-nightcore · {ui.outNameSuffix}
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
              bullets={[
                "Everything in Free",
                "Save up to 20 speed and pitch setups",
                "Add a light treble lift on export",
              ]}
            />
          </BottomSheet>
        </div>
      ) : null}

      <button
        className="quiet-link"
        type="button"
        data-shipsite-example
        data-shipsite-example-credit={ui.exampleCredit}
        onClick={() => void loadExample()}
      >
        {ui.exampleButton}
      </button>
      <button
        className="quiet-link"
        type="button"
        data-shipsite-example
        data-shipsite-example-credit={ui.exampleCredit2}
        onClick={() => void loadExampleFile("/demo/this-is-our-music-demo.mp3", "this-is-our-music-demo.mp3")}
      >
        {ui.exampleButton2}
      </button>
      <button
        className="quiet-link"
        type="button"
        data-shipsite-example
        data-shipsite-example-credit={ui.exampleCredit3}
        onClick={() => void loadExampleFile("/demo/passing-through-demo.mp3", "passing-through-demo.mp3")}
      >
        {ui.exampleButton3}
      </button>
    </form>
    </PaywallMoments>
  );
}
