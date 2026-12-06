"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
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
import type { UiStrings } from "@/lib/ui-strings";

type Phase = "idle" | "working" | "done";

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

  const fileInputRef = useRef<HTMLInputElement>(null);
  const dropRef = useRef<HTMLDivElement>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const sourceRef = useRef<AudioBufferSourceNode | null>(null);
  const startedAtRef = useRef(0);
  const offsetRef = useRef(0);
  const rafRef = useRef(0);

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
      src.connect(ac.destination);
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
    const target = hearOriginal ? made.original : made.nightcore;
    if (playing) {
      stopPlayback();
    } else {
      playFrom(target, position >= made.newSeconds - 0.1 ? 0 : position, made.newSeconds);
    }
  }, [made, playing, position, hearOriginal, playFrom, stopPlayback]);

  const pickFile = useCallback(
    async (file: File | undefined | null) => {
      if (!file) return;
      setError(null);
      setExportError(null);
      stopPlayback();
      setMade(null);
      setPhase("idle");
      if (!acceptedAudioFile(file)) {
        setError(ui.errUnreadable);
        return;
      }
      if (file.size > MAX_FILE_BYTES) {
        setError(ui.errTooBig);
        return;
      }
      try {
        const bytes = await file.arrayBuffer();
        const source = await decodeAudioBytes(bytes);
        if (!source || source.length < 1) {
          setError(ui.errUnreadable);
          return;
        }
        setLoaded({ file, source, seconds: source.duration });
        setPhase("idle");
      } catch {
        setError(ui.errUnreadable);
      }
    },
    [stopPlayback, ui.errTooBig, ui.errUnreadable],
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
    if (!loaded || phase === "working") return;
    setError(null);
    setExportError(null);
    stopPlayback();
    setPhase("working");
    setProgress(0);
    const semitones = apart ? pitch : 0;
    try {
      const out = await renderNightcore(loaded.source, {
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
        wasSeconds: loaded.seconds,
        newSeconds: out.duration,
        shift: semitonesFor(rate) + semitones,
        rate,
        pitch,
        treble: false,
        original: loaded.source,
      });
      setProgress(100);
      setPhase("done");
      setPosition(0);
      playFrom(out, 0);
    } catch {
      setPhase("idle");
      setError(ui.errUnreadable);
    }
  }, [loaded, phase, apart, pitch, rate, stopPlayback, playFrom, ui.errUnreadable]);

  const download = useCallback(
    async (format: "wav" | "mp3") => {
      if (!made || !loaded) {
        setExportError(ui.errNothingToExport);
        return;
      }
      setExportError(null);
      const base = baseName(loaded.file.name);
      try {
        if (format === "wav") {
          saveBlob(wavBlob(made.nightcore), `${base}-nightcore.wav`);
        } else {
          const bytes = await encodeMp3Async(made.nightcore, 320);
          saveBlob(
            new Blob([bytes.buffer as ArrayBuffer], { type: "audio/mpeg" }),
            `${base}-nightcore.mp3`,
          );
        }
      } catch {
        setExportError(ui.errExport);
      }
    },
    [made, loaded, ui.errNothingToExport, ui.errExport],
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

  return (
    <form
      className="tool"
      data-tool="nightcore-render"
      data-capability="nightcore-render"
      data-operation="nightcore-render"
      data-state={
        phase === "done" || (phase !== "working" && error)
          ? "result"
          : undefined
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
          onChange={(event) => void pickFile(event.target.files?.[0])}
        />
      </div>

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

      <button
        className="btn-secondary"
        type="button"
        aria-expanded={moreOpen}
        aria-controls="more-options"
        onClick={() => setMoreOpen((value) => !value)}
      >
        {ui.moreOptions}
      </button>
      {moreOpen ? (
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
        data-tool-action="render"
        data-jtbd-action
        aria-disabled={!canStart && !error}
        onClick={() => {
          if (!canStart) {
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

      {made && phase === "done" ? (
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
            {ui.pitchApartOffPrefix} +{made.pitch} st {ui.pitchApartOffSuffix}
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
                if (playing) {
                  playFrom(hearOriginal ? made.original : made.nightcore, target, made.newSeconds);
                }
              }}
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
          </div>
          {exportError ? (
            <p className="errline" role="alert">
              {exportError}
            </p>
          ) : null}
          <div className="transport">
            <button className="dl" type="button" onClick={() => void download("wav")}>
              {ui.downloadWav}
            </button>
            <button className="dl" type="button" onClick={() => void download("mp3")}>
              {ui.downloadMp3}
            </button>
          </div>
          <p className="outname" data-tool-value="filename">
            {baseName(loaded?.file.name ?? "song")}-nightcore · {ui.outNameSuffix}
          </p>
          <button className="quiet-link" type="button" onClick={copyLink}>
            {copied ? ui.copyLinkDone : ui.copyLink}
          </button>
        </div>
      ) : null}

      {demo ? (
        <button
          className="btn-secondary demo-btn"
          type="button"
          data-shipsite-example="come-up-for-air"
          disabled={demoLoading}
          onClick={() => void loadDemo()}
        >
          {demoLoading ? ui.demoLoading : ui.demoLabel}
        </button>
      ) : (
        <button className="quiet-link" type="button" aria-disabled="true" title={ui.demoDisabled}>
          {ui.demoDisabled}
        </button>
      )}
      <p className="demo-credit" data-shipsite-example-credit="come-up-for-air">
        {ui.demoCredit}
      </p>
    </form>
  );
}
