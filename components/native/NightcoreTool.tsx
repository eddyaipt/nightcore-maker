"use client";

import { useEffect, useRef, useState } from "react";

import { encodeMp3Async } from "@/lib/mp3-encode";
import {
  MAX_FILE_BYTES,
  PRESET_LABELS,
  PRESET_ORDER,
  PRESET_RATES,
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

type Rendered = {
  buffer: AudioBuffer;
  wav: Blob;
  url: string;
  seconds: number;
  semitones: number;
  treble: boolean;
};

type ShareState = Parameters<typeof shareHref>[1];

/** Short clips read better with a decimal than as a rounded clock. */
function formatLength(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return "0:00";
  if (seconds < 10) return `${(Math.round(seconds * 10) / 10).toFixed(1)} s`;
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

function nearestPreset(rate: number): PresetId {
  let best: PresetId = "classic";
  let distance = Infinity;
  for (const id of PRESET_ORDER) {
    const gap = Math.abs(PRESET_RATES[id] - rate);
    if (gap < distance) {
      distance = gap;
      best = id;
    }
  }
  return distance < 0.03 ? best : "classic";
}

export function NightcoreTool({ ui }: { ui: UiStrings }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);

  const [file, setFile] = useState<File | null>(null);
  const [source, setSource] = useState<AudioBuffer | null>(null);
  const [sourceUrl, setSourceUrl] = useState<string | null>(null);
  const [sourceSeconds, setSourceSeconds] = useState(0);
  const [presetId, setPresetId] = useState<PresetId>("classic");
  const [rate, setRate] = useState<number>(PRESET_RATES.classic);
  const [pitchApart, setPitchApart] = useState(false);
  const [pitch, setPitch] = useState(0);
  const [treble, setTreble] = useState(false);
  const [status, setStatus] = useState<{ tone: "info" | "error"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [stage, setStage] = useState<RenderStage>("decode");
  const [result, setResult] = useState<Rendered | null>(null);
  const [mode, setMode] = useState<"nightcore" | "original">("nightcore");
  const [playing, setPlaying] = useState(false);
  const [current, setCurrent] = useState(0);
  const [mp3Busy, setMp3Busy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [over, setOver] = useState(false);

  useEffect(() => {
    const shared = readShare(window.location.search) as (ShareState & { treble?: boolean }) | null;
    if (!shared) return;
    setRate(shared.rate);
    setPresetId(nearestPreset(shared.rate));
    if (shared.semitones) {
      setPitchApart(true);
      setPitch(shared.semitones);
    }
    if (shared.treble) setTreble(true);
  }, []);

  const stageText =
    stage === "decode" ? ui.workingDecode : stage === "render" ? ui.workingRender : ui.workingEncode;

  const pendingStartRef = useRef(false);
  const [decoding, setDecoding] = useState(false);

  async function loadFile(next: File) {
    setStatus(null);
    if (next.size > MAX_FILE_BYTES) {
      setStatus({ tone: "error", text: ui.tooBigError });
      return;
    }
    if (!/\.(mp3|wav)$/i.test(next.name) && !(next.type || "").startsWith("audio/")) {
      setStatus({ tone: "error", text: ui.notAudioError });
      return;
    }
    setFile(next);
    setBusy(true);
    setDecoding(true);
    setStage("decode");
    setProgress(0.05);
    let decoded: AudioBuffer | null = null;
    try {
      const bytes = await next.arrayBuffer();
      const buffer = await decodeAudioBytes(bytes);
      if (!buffer || buffer.length === 0) throw new Error("empty");
      decoded = buffer;
      setSource(buffer);
      setSourceSeconds(buffer.duration);
      if (sourceUrl) URL.revokeObjectURL(sourceUrl);
      setSourceUrl(URL.createObjectURL(next));
      setResult(null);
      setMode("nightcore");
      setCurrent(0);
    } catch {
      setFile(null);
      setSource(null);
      setStatus({ tone: "error", text: ui.unreadableError });
    } finally {
      setBusy(false);
      setDecoding(false);
      setProgress(0);
      // A start pressed while the song was still being read runs now, with the
      // song the visitor already chose, instead of reporting that none was added.
      if (decoded && pendingStartRef.current) {
        pendingStartRef.current = false;
        void render(decoded);
      }
    }
  }

  async function render(sourceBuffer: AudioBuffer) {
    setStatus(null);
    setBusy(true);
    setProgress(0.08);
    setStage("decode");
    try {
      const buffer = await renderNightcore(sourceBuffer, {
        rate,
        semitoneOffset: pitchApart ? pitch : 0,
        treble,
        onProgress: (fraction, nextStage) => {
          setProgress(fraction);
          setStage(nextStage);
        },
      });
      const blob = wavBlob(buffer);
      const url = URL.createObjectURL(blob);
      setResult({
        buffer,
        wav: blob,
        url,
        seconds: buffer.duration,
        semitones: semitonesFor(rate) + (pitchApart ? pitch : 0),
        treble,
      });
      setMode("nightcore");
      setCurrent(0);
      setPlaying(false);
      setProgress(1);
    } catch {
      setStatus({ tone: "error", text: ui.exportFailedError });
    } finally {
      setBusy(false);
    }
  }

  async function start() {
    if (!source) {
      if (decoding) {
        pendingStartRef.current = true;
        setStatus({ tone: "info", text: ui.loadingSong });
        return;
      }
      setStatus({ tone: "error", text: ui.noSongError });
      inputRef.current?.focus();
      return;
    }
    await render(source);
  }

  async function togglePlay() {
    const element = audioRef.current;
    if (!element) return;
    if (element.paused) {
      try {
        await element.play();
      } catch {
        setStatus({ tone: "error", text: ui.playbackFailed });
      }
    } else {
      element.pause();
    }
  }

  async function downloadMp3() {
    if (!result) return;
    setMp3Busy(true);
    setStatus({ tone: "info", text: ui.preparingMp3 });
    await new Promise((resolve) => window.setTimeout(resolve, 40));
    try {
      const encoded = await encodeMp3Async(result.buffer, 320);
      const copy = new Uint8Array(encoded.byteLength);
      copy.set(encoded);
      saveBlob(new Blob([copy], { type: "audio/mpeg" }), `${baseName(file?.name)}-nightcore.mp3`);
      setStatus(null);
    } catch {
      setStatus({ tone: "error", text: ui.exportFailedError });
    } finally {
      setMp3Busy(false);
    }
  }

  async function copyLink() {
    const state: ShareState = { rate, semitones: pitchApart ? pitch : 0, treble };
    const href = window.location.origin + shareHref(window.location.pathname, state);
    try {
      await navigator.clipboard.writeText(href);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2400);
    } catch {
      setStatus({ tone: "error", text: ui.copyFailed });
    }
  }

  const playSeconds = mode === "original" ? sourceSeconds : result?.seconds ?? 0;
  const peaks = result ? peaksFor(result.buffer, 140) : [];
  const played = playSeconds > 0 ? current / playSeconds : 0;
  const ready = Boolean(source) && !busy;

  return (
    <div
      className="tool-card"
      data-tool-root
      data-capability="nightcore-maker"
      data-operation="nightcore-render"
      data-state={status?.tone === "error" ? "error" : result ? "success" : busy ? "running" : "idle"}
    >
      <div className="tool">
        <div
          className={`dropzone${over ? " is-over" : ""}`}
          data-tool-dropzone="song"
          onClick={() => inputRef.current?.click()}
          onDragOver={(event) => {
            event.preventDefault();
            setOver(true);
          }}
          onDragLeave={() => setOver(false)}
          onDrop={(event) => {
            event.preventDefault();
            setOver(false);
            const dropped = event.dataTransfer.files?.[0];
            if (dropped) void loadFile(dropped);
          }}
        >
          <span className="dropzone__icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 16V4" />
              <path d="m7 9 5-5 5 5" />
              <path d="M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3" />
            </svg>
          </span>
          <span className="dropzone__title">{ui.dropSong}</span>
          <span className="dropzone__meta">{ui.formats}</span>
          <button
            type="button"
            className="dropzone__browse btn btn--secondary"
            onClick={(event) => {
              event.stopPropagation();
              inputRef.current?.click();
            }}
          >
            {ui.chooseFile}
          </button>
          <span className="dropzone__privacy">{ui.fileStays}</span>
          <input
            ref={inputRef}
            id="nc-song-input"
            className="visually-hidden"
            type="file"
            aria-label={ui.chooseSong}
            accept="audio/mpeg,audio/mp3,audio/wav,audio/x-wav,.mp3,.wav"
            data-tool-input="song"
            onChange={(event) => {
              const chosen = event.target.files?.[0];
              if (chosen) void loadFile(chosen);
              event.target.value = "";
            }}
          />
        </div>

        <div className="dropzone__demo-row">
          <button type="button" className="btn btn--secondary" disabled title={ui.comingSoon}>
            {ui.demoSong}
          </button>
          <span className="tiny">{ui.comingSoon}</span>
        </div>

        {file && source ? (
          <div className="file-card">
            <div className="file-card__head">
              <span className="file-card__name">{file.name}</span>
              <button
                type="button"
                className="quiet-link file-card__remove"
                onClick={() => inputRef.current?.click()}
              >
                {ui.changeSong}
              </button>
            </div>
            <p className="file-card__facts">
              <span>
                <b>{formatLength(sourceSeconds)}</b> {ui.sourceLength}
              </span>
              <span>
                <b>{formatLength(sourceSeconds / rate)}</b> {ui.newLength}
              </span>
              <span>
                <b>+{semitonesFor(rate).toFixed(1)}</b> {ui.shift}
              </span>
            </p>
          </div>
        ) : null}

        <fieldset className="presets" data-tool-input="preset">
          <legend className="visually-hidden">{ui.presetsLabel}</legend>
          {PRESET_ORDER.map((id) => {
            const on = presetId === id && Math.abs(rate - PRESET_RATES[id]) < 0.001;
            return (
              <label key={id} className={on ? "pill is-on" : "pill"} data-tool-preset={id}>
                <input
                  type="radio"
                  name="preset"
                  value={String(PRESET_RATES[id])}
                  checked={on}
                  onChange={() => {
                    setPresetId(id);
                    setRate(PRESET_RATES[id]);
                  }}
                />
                <span>{PRESET_LABELS[id]}</span>
              </label>
            );
          })}
        </fieldset>

        <div className="more" data-tool-options>
          <p className="more__label">{ui.moreOptions}</p>
          <div className="more__body">
            <div className="option-row">
              <label className="option-row__label" htmlFor="nc-speed">
                {ui.speed}
              </label>
              <output className="option-row__value" htmlFor="nc-speed">
                {rate.toFixed(2)}×
              </output>
              <input
                id="nc-speed"
                className="range"
                type="range"
                min={1}
                max={1.6}
                step={0.05}
                value={rate}
                data-tool-input="speed"
                onChange={(event) => {
                  const next = Number(event.target.value);
                  setRate(next);
                  setPresetId(nearestPreset(next));
                }}
              />
            </div>

            <label className="check-row">
              <input
                type="checkbox"
                checked={pitchApart}
                data-tool-input="pitch-separate"
                onChange={(event) => setPitchApart(event.target.checked)}
              />
              <span>{ui.pitchSeparate}</span>
            </label>
            <div className="option-row">
                <label className="option-row__label" htmlFor="nc-pitch">
                  {ui.pitch}
                </label>
                <output className="option-row__value" htmlFor="nc-pitch">
                  {pitch > 0 ? `+${pitch}` : pitch} st
                </output>
                <input
                  id="nc-pitch"
                  className="range"
                  type="range"
                  min={-6}
                  max={6}
                  step={1}
                  value={pitch}
                  data-tool-input="semitone-offset"
                  onChange={(event) => {
                    const next = Number(event.target.value);
                    setPitch(next);
                    if (next !== 0) setPitchApart(true);
                  }}
                />
              </div>

            <label className="check-row">
              <input
                type="checkbox"
                checked={treble}
                data-tool-input="treble"
                onChange={(event) => setTreble(event.target.checked)}
              />
              <span>
                {ui.trebleLift} <span className="tag">{ui.plusTag}</span>
              </span>
            </label>
          </div>
        </div>

        <button
          type="button"
          className={"btn btn--lg btn--block start" + (ready ? "" : " start--waiting")}
          data-tool-start
          data-ready={ready ? "true" : "false"}
          data-jtbd-action=""
          onClick={() => {
            if (busy) return;
            void start();
          }}
        >
          {busy ? stageText : source ? ui.makeNightcore : ui.addSong}
        </button>

        {busy ? (
          <div className="progress" data-tool-progress>
            <div className="progress__head">
              <span>{stageText}</span>
              <span>{Math.round(progress * 100)}%</span>
            </div>
            <div
              className="progress__track"
              role="progressbar"
              aria-label={ui.progressLabel}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(progress * 100)}
            >
              <span className="progress__fill" style={{ width: `${Math.max(4, progress * 100)}%` }} />
            </div>
            <p className="tiny">
              {ui.newLength}: {formatLength(sourceSeconds / rate)}
            </p>
          </div>
        ) : null}

        <p
          className="status-line"
          data-tool-status
          data-tone={status?.tone ?? "info"}
          data-tool-error={status?.tone === "error" ? "" : undefined}
          role="status"
          aria-live="polite"
        >
          {status?.text ?? ""}
        </p>

        {result ? (
          <section className="result" data-tool-output="result" aria-label={ui.resultTitle}>
            <p className="result__facts">
              <span>
                <b>{rate.toFixed(2)}×</b> {ui.speed}
              </span>
              <span>
                <b>{formatLength(sourceSeconds)}</b> {ui.sourceLength}
              </span>
              <span>
                <b>{formatLength(result.seconds)}</b> {ui.newLength}
              </span>
              <span>
                <b>+{result.semitones.toFixed(1)}</b> {ui.shift}
              </span>
            </p>

            <div className="player">
              <button
                type="button"
                className="play-btn"
                data-tool-play
                aria-pressed={playing}
                aria-label={playing ? ui.pause : ui.play}
                onClick={() => void togglePlay()}
              >
                {playing ? (
                  <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true">
                    <rect x="6" y="5" width="4" height="14" rx="1" />
                    <rect x="14" y="5" width="4" height="14" rx="1" />
                  </svg>
                ) : (
                  <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true">
                    <path d="M8 5.5v13l11-6.5z" />
                  </svg>
                )}
              </button>
              <span className="player__time">{formatClock(current)}</span>
              <input
                className="range player__scrub"
                data-tool-seek
                type="range"
                min={0}
                max={Math.max(0.1, playSeconds)}
                step={0.01}
                value={Math.min(current, playSeconds)}
                aria-label={ui.seek}
                onChange={(event) => {
                  const next = Number(event.target.value);
                  setCurrent(next);
                  if (audioRef.current) audioRef.current.currentTime = next;
                }}
                onKeyDown={(event) => {
                  const step = event.key === "ArrowRight" ? 5 : event.key === "ArrowLeft" ? -5 : 0;
                  if (!step) return;
                  event.preventDefault();
                  const from = audioRef.current?.currentTime ?? current;
                  const next = Math.max(0, Math.min(playSeconds, from + step));
                  setCurrent(next);
                  if (audioRef.current) audioRef.current.currentTime = next;
                }}
              />
              <span className="player__time">{formatLength(playSeconds)}</span>
            </div>

            <div className="ab" role="group" aria-label={ui.abLabel}>
              <button
                type="button"
                className="ab__btn"
                aria-pressed={mode === "original"}
                onClick={() => {
                  audioRef.current?.pause();
                  setMode("original");
                  setCurrent(0);
                }}
              >
                {ui.original}
              </button>
              <button
                type="button"
                className="ab__btn"
                aria-pressed={mode === "nightcore"}
                onClick={() => {
                  audioRef.current?.pause();
                  setMode("nightcore");
                  setCurrent(0);
                }}
              >
                {ui.nightcore}
              </button>
            </div>

            <div className="wave" aria-hidden="true">
              {peaks.map((peak, index) => (
                <i
                  key={index}
                  style={{
                    height: `${Math.max(6, Math.round(peak * 100))}%`,
                    opacity: index / Math.max(1, peaks.length) <= played ? 1 : 0.42,
                  }}
                />
              ))}
            </div>

            <div className="downloads">
              <button type="button" className="btn btn--secondary" data-tool-download="wav" onClick={() => saveBlob(result.wav, `${baseName(file?.name)}-nightcore.wav`)}>
                {ui.downloadWav}
              </button>
              <button
                type="button"
                className="btn btn--secondary"
                data-tool-download="mp3"
                aria-busy={mp3Busy}
                aria-disabled={mp3Busy}
                onClick={() => void downloadMp3()}
              >
                {mp3Busy ? ui.preparingMp3 : ui.downloadMp3}
              </button>
              <button type="button" className="quiet-link" data-tool-share onClick={() => void copyLink()}>
                {copied ? ui.copied : ui.copyLink}
              </button>
            </div>

            <p className="tiny">{ui.freeNote}</p>
          </section>
        ) : null}

        <audio
          ref={audioRef}
          hidden
          preload="metadata"
          src={mode === "original" ? sourceUrl ?? undefined : result?.url}
          onTimeUpdate={(event) => setCurrent(event.currentTarget.currentTime)}
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onEnded={() => {
            setPlaying(false);
            setCurrent(0);
          }}
        />
      </div>
    </div>
  );
}
