"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import {
  PRESET_RATES,
  RATE_MAX,
  RATE_MIN,
  SEMITONE_MAX,
  SEMITONE_MIN,
  acceptedAudioFile,
  formatClock,
  formatSemitone,
  newDurationSeconds,
  nightcoreFileName,
  renderNightcore,
  semitoneShift,
  type NightcorePreset,
  type RenderedNightcore,
} from "@/lib/nightcore";
import { encodeMp3 } from "@/lib/mp3-encode";
import type { UiStrings } from "@/lib/ui-strings";

type Props = {
  ui: UiStrings;
  plan?: "free" | "plus" | "studio";
  signedIn?: boolean;
  songsUsed?: number;
};

type Stage = "idle" | "working" | "done" | "error";
type Hear = "nightcore" | "source";

const PRESETS: { id: NightcorePreset; label: string }[] = [
  { id: "mild", label: "Mild 1.15×" },
  { id: "classic", label: "Classic 1.25×" },
  { id: "extreme", label: "Extreme 1.40×" },
];

function downloadBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function NightcoreTool({ ui, plan = "free", signedIn = false, songsUsed = 0 }: Props) {
  const inputId = useId();
  const fileRef = useRef<HTMLInputElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const sourceUrl = useRef<string | null>(null);
  const resultUrl = useRef<string | null>(null);
  const abortRef = useRef(0);

  const [file, setFile] = useState<File | null>(null);
  const [sourceBuffer, setSourceBuffer] = useState<AudioBuffer | null>(null);
  const [sourceSeconds, setSourceSeconds] = useState(0);
  const [preset, setPreset] = useState<NightcorePreset>("classic");
  const [rate, setRate] = useState(PRESET_RATES.classic);
  const [semitoneOffset, setSemitoneOffset] = useState(0);
  const [moreOpen, setMoreOpen] = useState(false);
  const [treble, setTreble] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [stage, setStage] = useState<Stage>("idle");
  const [progress, setProgress] = useState(0);
  const [stageName, setStageName] = useState("");
  const [error, setError] = useState("");
  const [result, setResult] = useState<RenderedNightcore | null>(null);
  const [hear, setHear] = useState<Hear>("nightcore");
  const [playing, setPlaying] = useState(false);
  const [position, setPosition] = useState(0);
  const [duration, setDuration] = useState(0);
  const [linkNote, setLinkNote] = useState("");
  const [mp3Blob, setMp3Blob] = useState<Blob | null>(null);
  const [exportError, setExportError] = useState("");

  const predicted = sourceSeconds > 0 ? newDurationSeconds(sourceSeconds, rate) : 0;
  const predictedShift = sourceSeconds > 0 ? semitoneShift(rate, semitoneOffset) : semitoneShift(rate, semitoneOffset);
  const ready = Boolean(file && sourceBuffer);
  const overQuota = plan === "free" && songsUsed >= 1 && !result;

  const waveform = useMemo(() => result?.peaks ?? [], [result]);

  useEffect(() => {
    return () => {
      if (sourceUrl.current) URL.revokeObjectURL(sourceUrl.current);
      if (resultUrl.current) URL.revokeObjectURL(resultUrl.current);
    };
  }, []);

  function setAudioSrc(url: string) {
    const audio = audioRef.current;
    if (!audio) return;
    audio.pause();
    audio.src = url;
    setPlaying(false);
    setPosition(0);
  }

  async function takeFile(next: File | null) {
    setError("");
    setExportError("");
    setResult(null);
    setMp3Blob(null);
    setStage("idle");
    if (!next) {
      setFile(null);
      setSourceBuffer(null);
      setSourceSeconds(0);
      return;
    }
    const verdict = acceptedAudioFile(next);
    if (verdict === "size") {
      setError(ui.fileTooBig);
      return;
    }
    if (verdict === "type") {
      setError(ui.fileType);
      return;
    }
    if (verdict === "empty") {
      setError(ui.fileEmpty);
      return;
    }
    setFile(next);
    setStage("working");
    setStageName(ui.stageDecode);
    setProgress(0.08);
    try {
      const ctx = new AudioContext();
      const bytes = await next.arrayBuffer();
      const decoded = await ctx.decodeAudioData(bytes.slice(0));
      await ctx.close();
      setSourceBuffer(decoded);
      setSourceSeconds(decoded.duration);
      if (sourceUrl.current) URL.revokeObjectURL(sourceUrl.current);
      sourceUrl.current = URL.createObjectURL(next);
      setStage("idle");
      setProgress(0);
    } catch {
      setFile(null);
      setSourceBuffer(null);
      setError(ui.decodeFailed);
      setStage("error");
    }
  }

  async function make() {
    if (!sourceBuffer || !file) {
      fileRef.current?.focus();
      setError(ui.addSong);
      return;
    }
    if (overQuota) {
      setError(ui.secondSongHint);
      return;
    }
    const token = abortRef.current + 1;
    abortRef.current = token;
    setError("");
    setExportError("");
    setStage("working");
    setProgress(0.12);
    setStageName(ui.stageRender);
    setResult(null);
    setMp3Blob(null);
    const phone = typeof window !== "undefined" && window.innerWidth < 700;
    try {
      const rendered = await renderNightcore(sourceBuffer, {
        rate,
        semitoneOffset,
        treble: plan !== "free" && treble,
        maxSourceSeconds: phone ? 30 : undefined,
        onProgress: (ratio, name) => {
          if (abortRef.current !== token) return;
          setProgress(Math.max(0.12, ratio * 0.9));
          setStageName(name === "encode" ? ui.stageEncode : ui.stageRender);
        },
      });
      if (abortRef.current !== token) return;
      if (resultUrl.current) URL.revokeObjectURL(resultUrl.current);
      resultUrl.current = URL.createObjectURL(rendered.wav);
      setResult(rendered);
      setHear("nightcore");
      setDuration(rendered.resultSeconds);
      setStage("done");
      setProgress(1);
      setAudioSrc(resultUrl.current);
      try {
        sessionStorage.setItem("nm-songs", String(Math.max(1, songsUsed + 1)));
      } catch {
        /* private mode */
      }
    } catch {
      if (abortRef.current !== token) return;
      setStage("error");
      setError(ui.renderFailed);
    }
  }

  function stopRender() {
    abortRef.current += 1;
    setStage(result ? "done" : "idle");
    setProgress(0);
  }

  async function togglePlay() {
    const audio = audioRef.current;
    if (!audio || !audio.src) return;
    if (audio.paused) {
      try {
        await audio.play();
        setPlaying(true);
      } catch {
        setPlaying(false);
      }
    } else {
      audio.pause();
      setPlaying(false);
    }
  }

  function switchHear(next: Hear) {
    setHear(next);
    const url = next === "source" ? sourceUrl.current : resultUrl.current;
    if (url) setAudioSrc(url);
  }

  async function download(kind: "wav" | "mp3") {
    if (!result || !file) return;
    setExportError("");
    try {
      if (kind === "wav") {
        downloadBlob(result.wav, nightcoreFileName(file.name, "wav"));
        return;
      }
      let blob = mp3Blob;
      if (!blob) {
        setStageName(ui.stageEncode);
        blob = await encodeMp3(result.buffer, (ratio) => setProgress(0.9 + ratio * 0.1));
        setMp3Blob(blob);
      }
      if (blob.size < 64) throw new Error("short");
      downloadBlob(blob, nightcoreFileName(file.name, "mp3"));
    } catch {
      setExportError(`${ui.exportFailed} ${ui.previewKept}`);
    }
  }

  async function copyLink() {
    const url = `${window.location.origin}/?rate=${rate.toFixed(2)}&pitch=${semitoneOffset}`;
    try {
      await navigator.clipboard.writeText(url);
      setLinkNote(ui.linkCopied);
    } catch {
      setLinkNote(url);
    }
  }

  function onPreset(id: NightcorePreset) {
    setPreset(id);
    setRate(PRESET_RATES[id]);
  }

  function onRate(next: number) {
    setRate(next);
    const match = (Object.keys(PRESET_RATES) as NightcorePreset[]).find(
      (key) => Math.abs(PRESET_RATES[key] - next) < 0.005,
    );
    if (match) setPreset(match);
  }

  const primaryLabel = stage === "working" ? ui.making : ready ? ui.makeNightcore : ui.addSong;

  return (
    <section
      className="tool-card"
      data-tool="nightcore-maker"
      data-shipsite-tool="nightcore-maker"
      aria-label={ui.makeNightcore}
    >
      <div
        className={`drop-zone${dragOver ? " is-drag" : ""}${file ? " has-file" : ""}`}
        data-tool-input="song"
        onDragOver={(event) => {
          event.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(event) => {
          event.preventDefault();
          setDragOver(false);
          const dropped = event.dataTransfer.files?.[0];
          if (dropped) void takeFile(dropped);
        }}
      >
        <div className="drop-copy">
          <p className="drop-title">{ui.dropSong}</p>
          <p className="drop-hint">{ui.formats}</p>
          <p className="drop-hint">{ui.fileStays}</p>
        </div>
        <div className="drop-actions">
          <label className="file-button" htmlFor={inputId}>
            {ui.chooseSong}
          </label>
          <input
            id={inputId}
            ref={fileRef}
            className="file-input"
            type="file"
            accept="audio/mpeg,audio/wav,audio/wave,audio/x-wav,.mp3,.wav"
            data-tool-input="song-file"
            onChange={(event) => void takeFile(event.target.files?.[0] ?? null)}
          />
          <button type="button" className="demo-button" disabled data-tool-demo>
            {ui.demoSoon}
          </button>
        </div>
      </div>

      {file && sourceSeconds > 0 ? (
        <div className="file-card" data-tool-output="file-card">
          <p>
            <span className="file-kicker">{ui.fileCard}</span>
            <span className="file-name">{file.name}</span>
          </p>
          <p className="file-meta">
            {ui.sourceLength} {formatClock(sourceSeconds)}
            <span aria-hidden="true"> · </span>
            {ui.newLength} {formatClock(predicted)}
            <span aria-hidden="true"> · </span>
            {formatSemitone(predictedShift)}
          </p>
          <button type="button" className="text-link" onClick={() => void takeFile(null)}>
            {ui.removeFile}
          </button>
        </div>
      ) : null}

      <div className="preset-row" role="group" aria-label={ui.speed}>
        {PRESETS.map((item) => (
          <button
            key={item.id}
            type="button"
            className={`pill${preset === item.id && Math.abs(rate - PRESET_RATES[item.id]) < 0.005 ? " is-on" : ""}`}
            aria-pressed={preset === item.id && Math.abs(rate - PRESET_RATES[item.id]) < 0.005}
            data-tool-preset={item.id}
            onClick={() => onPreset(item.id)}
          >
            {item.label}
          </button>
        ))}
      </div>

      <button
        type="button"
        className="primary"
        data-tool-primary
        aria-disabled={!ready || stage === "working"}
        onClick={() => {
          if (stage === "working") return;
          if (!ready) {
            fileRef.current?.focus();
            document.querySelector(".drop-zone")?.scrollIntoView({ block: "nearest" });
            return;
          }
          void make();
        }}
      >
        {primaryLabel}
      </button>

      {stage === "working" ? (
        <div className="working" data-tool-output="progress">
          <div
            className="bar"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(progress * 100)}
            aria-label={ui.progressLabel}
          >
            <span style={{ width: `${Math.round(progress * 100)}%` }} />
          </div>
          <p className="stage-line">
            <span>{stageName}</span>
            {predicted > 0 ? <span>{formatClock(predicted)}</span> : null}
          </p>
          <button type="button" className="text-link" onClick={stopRender}>
            {ui.cancelRender}
          </button>
        </div>
      ) : null}

      {error ? (
        <p className="tool-error" role="alert" data-tool-output="error">
          {error}
        </p>
      ) : null}

      {result ? (
        <div className="result" data-tool-output="result" data-state="answered">
          <svg className="wave" viewBox="0 0 96 32" role="img" aria-label={ui.waveformLabel} data-tool-output="waveform">
            {waveform.map((peak, index) => {
              const h = Math.max(1, peak * 28);
              return <rect key={index} x={index} y={(32 - h) / 2} width="0.72" height={h} rx="0.2" />;
            })}
          </svg>
          <p className="lengths" data-tool-output="lengths">
            <span>
              {ui.sourceLength} {formatClock(result.sourceSeconds)}
            </span>
            <span>
              {ui.newLength} {formatClock(result.resultSeconds)}
            </span>
            <span data-tool-output="semitone">{formatSemitone(result.semitone)}</span>
          </p>
          <div className="player">
            <button
              type="button"
              className={`play${playing ? " is-playing" : ""}`}
              onClick={() => void togglePlay()}
              aria-label={playing ? ui.pause : ui.play}
              data-tool-play
            >
              {playing ? ui.pause : ui.play}
            </button>
            <input
              className="seek"
              type="range"
              min={0}
              max={Math.max(0.01, duration)}
              step={0.01}
              value={Math.min(position, duration || 0)}
              aria-label={ui.seek}
              data-tool-seek
              onChange={(event) => {
                const next = Number(event.target.value);
                if (audioRef.current) audioRef.current.currentTime = next;
                setPosition(next);
              }}
            />
            <span className="clock">
              {formatClock(position)} / {formatClock(duration || result.resultSeconds)}
            </span>
          </div>
          <div className="ab" role="group" aria-label={ui.abLabel} data-tool-output="ab">
            <button
              type="button"
              className={`pill${hear === "source" ? " is-on" : ""}`}
              aria-pressed={hear === "source"}
              onClick={() => switchHear("source")}
            >
              {ui.hearSource}
            </button>
            <button
              type="button"
              className={`pill${hear === "nightcore" ? " is-on" : ""}`}
              aria-pressed={hear === "nightcore"}
              onClick={() => switchHear("nightcore")}
            >
              {ui.hearNightcore}
            </button>
          </div>
          <div className="downloads">
            <button type="button" className="secondary" data-tool-download="wav" onClick={() => void download("wav")}>
              {ui.downloadWav}
            </button>
            <button type="button" className="secondary" data-tool-download="mp3" onClick={() => void download("mp3")}>
              {ui.downloadMp3}
            </button>
            <button type="button" className="text-link" data-tool-share onClick={() => void copyLink()}>
              {linkNote || ui.copyLink}
            </button>
          </div>
          {exportError ? (
            <p className="tool-error" role="alert">
              {exportError}
            </p>
          ) : null}
          <audio
            ref={audioRef}
            preload="auto"
            onTimeUpdate={(event) => setPosition(event.currentTarget.currentTime)}
            onLoadedMetadata={(event) => setDuration(event.currentTarget.duration)}
            onEnded={() => setPlaying(false)}
            onPause={() => setPlaying(false)}
            onPlay={() => setPlaying(true)}
          />
        </div>
      ) : (
        <audio ref={audioRef} preload="none" hidden />
      )}

      <div className="more">
        <button
          type="button"
          className="text-link more-toggle"
          aria-expanded={moreOpen}
          data-tool-more
          onClick={() => setMoreOpen((value) => !value)}
        >
          {moreOpen ? ui.hideOptions : ui.moreOptions}
        </button>
        {moreOpen ? (
          <div className="more-panel">
            <label className="slider-field">
              <span>
                {ui.speed} <output>{rate.toFixed(2)}×</output>
              </span>
              <input
                type="range"
                min={RATE_MIN}
                max={RATE_MAX}
                step={0.01}
                value={rate}
                aria-valuetext={`${rate.toFixed(2)}×`}
                data-tool-input="rate"
                onChange={(event) => onRate(Number(event.target.value))}
              />
            </label>
            <label className="slider-field">
              <span>
                {ui.pitchApart} <output>{semitoneOffset > 0 ? `+${semitoneOffset}` : semitoneOffset}</output>
              </span>
              <input
                type="range"
                min={SEMITONE_MIN}
                max={SEMITONE_MAX}
                step={1}
                value={semitoneOffset}
                aria-valuetext={`${semitoneOffset} semitones`}
                data-tool-input="semitone-offset"
                onChange={(event) => setSemitoneOffset(Number(event.target.value))}
              />
            </label>
            <label className="check-field">
              <input
                type="checkbox"
                checked={treble}
                data-tool-input="treble"
                onChange={(event) => setTreble(event.target.checked)}
              />
              <span>{ui.treble}</span>
            </label>
            <p className="drop-hint">{plan === "free" ? ui.trebleHint : ui.treble}</p>
          </div>
        ) : null}
      </div>
      <p className="free-line">{ui.freeLine}</p>
    </section>
  );
}
