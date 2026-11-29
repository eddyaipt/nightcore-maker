/**
 * Nightcore render: playback rate and pitch rise together (playbackRate on an
 * OfflineAudioContext), plus an optional independent semitone offset and one
 * light treble lift. No upload. Runs in the browser and in node tests.
 */

export type NightcorePreset = "mild" | "classic" | "extreme";

export const PRESET_RATES: Record<NightcorePreset, number> = {
  mild: 1.15,
  classic: 1.25,
  extreme: 1.4,
};

export const RATE_MIN = 1.1;
export const RATE_MAX = 1.5;

/** Semitone offset the visitor can add on top of the rate's own pitch rise. */
export const SEMITONE_MIN = -6;
export const SEMITONE_MAX = 6;

export function semitoneShift(rate: number, semitoneOffset: number): number {
  const fromRate = 12 * Math.log2(rate);
  const total = fromRate + semitoneOffset;
  return Math.round(total * 10) / 10;
}

export function newDurationSeconds(sourceSeconds: number, rate: number): number {
  if (!(rate > 0) || !(sourceSeconds >= 0)) return 0;
  return sourceSeconds / rate;
}

export function formatClock(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const total = Math.round(seconds);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function formatSemitone(value: number): string {
  const rounded = Math.round(value * 10) / 10;
  const sign = rounded > 0 ? "+" : "";
  const text = Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
  return `${sign}${text} semitones`;
}

/** Filename from the source plus nightcore, extension swapped. */
export function nightcoreFileName(sourceName: string, ext: "wav" | "mp3"): string {
  const base = sourceName.replace(/\.[^.]+$/, "").trim() || "song";
  const safe = base.replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim();
  return `${safe} nightcore.${ext}`;
}

export interface RenderOptions {
  rate: number;
  semitoneOffset: number;
  treble: boolean;
  /** When set, render only the first N seconds of the source (phone time-box). */
  maxSourceSeconds?: number;
  onProgress?: (ratio: number, stage: "decode" | "render" | "encode") => void;
}

export interface RenderedNightcore {
  buffer: AudioBuffer;
  wav: Blob;
  sourceSeconds: number;
  resultSeconds: number;
  semitone: number;
  rate: number;
  peaks: number[];
}

function clampRate(rate: number): number {
  if (!Number.isFinite(rate)) return PRESET_RATES.classic;
  return Math.min(RATE_MAX, Math.max(RATE_MIN, rate));
}

function clampSemitone(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(SEMITONE_MAX, Math.max(SEMITONE_MIN, Math.round(value)));
}

/**
 * Render the nightcore. `decode` is injected so node tests can supply a buffer
 * without a FileReader. The browser path passes the file bytes.
 */
export async function renderNightcore(
  source: AudioBuffer,
  options: RenderOptions,
): Promise<RenderedNightcore> {
  const rate = clampRate(options.rate);
  const offset = clampSemitone(options.semitoneOffset);
  const maxSec = options.maxSourceSeconds;
  const sourceSeconds = source.duration;
  const useSeconds =
    maxSec && maxSec > 0 && maxSec < sourceSeconds ? maxSec : sourceSeconds;
  const resultSeconds = useSeconds / rate;
  const semitone = semitoneShift(rate, offset);

  options.onProgress?.(0.05, "render");

  const sampleRate = source.sampleRate;
  const length = Math.max(1, Math.ceil(resultSeconds * sampleRate));
  const offline = new OfflineAudioContext(2, length, sampleRate);
  const node = offline.createBufferSource();
  node.buffer = source;
  node.playbackRate.value = rate;
  // Independent pitch: detune is cents on top of the rate's own pitch rise.
  node.detune.value = offset * 100;

  let tail: AudioNode = node;
  if (options.treble) {
    const shelf = offline.createBiquadFilter();
    shelf.type = "highshelf";
    shelf.frequency.value = 6500;
    shelf.gain.value = 2.5;
    node.connect(shelf);
    tail = shelf;
  }
  tail.connect(offline.destination);

  const started = offline.startRendering();
  // OfflineAudioContext has no incremental progress in every browser. Tick a
  // coarse bar from elapsed time so a multi-second render never looks frozen.
  const expectedMs = Math.max(400, resultSeconds * 80);
  const tick = setInterval(() => {
    options.onProgress?.(Math.min(0.85, 0.1 + (Date.now() % expectedMs) / expectedMs * 0.6), "render");
  }, 180);
  let rendered: AudioBuffer;
  try {
    node.start(0);
    rendered = await started;
  } finally {
    clearInterval(tick);
  }
  options.onProgress?.(0.9, "encode");

  const peaks = waveformPeaks(rendered, 96);
  const wav = audioBufferToWavBlob(rendered);
  options.onProgress?.(1, "encode");
  return {
    buffer: rendered,
    wav,
    sourceSeconds: useSeconds,
    resultSeconds: rendered.duration,
    semitone,
    rate,
    peaks,
  };
}

export function waveformPeaks(buffer: AudioBuffer, bars: number): number[] {
  const channel = buffer.getChannelData(0);
  const peaks: number[] = [];
  const step = Math.max(1, Math.floor(channel.length / bars));
  for (let i = 0; i < bars; i++) {
    let peak = 0;
    const start = i * step;
    const end = Math.min(channel.length, start + step);
    for (let j = start; j < end; j += 8) {
      const v = Math.abs(channel[j] ?? 0);
      if (v > peak) peak = v;
    }
    peaks.push(Math.min(1, peak));
  }
  return peaks;
}

export function audioBufferToWavBlob(buffer: AudioBuffer): Blob {
  return new Blob([audioBufferToWav(buffer)], { type: "audio/wav" });
}

/** 16-bit PCM stereo WAV. */
export function audioBufferToWav(buffer: AudioBuffer): ArrayBuffer {
  const channels = Math.min(2, buffer.numberOfChannels);
  const frames = buffer.length;
  const bytesPerSample = 2;
  const blockAlign = channels * bytesPerSample;
  const dataSize = frames * blockAlign;
  const out = new ArrayBuffer(44 + dataSize);
  const view = new DataView(out);
  writeString(view, 0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  writeString(view, 8, "WAVE");
  writeString(view, 12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, channels, true);
  view.setUint32(24, buffer.sampleRate, true);
  view.setUint32(28, buffer.sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true);
  writeString(view, 36, "data");
  view.setUint32(40, dataSize, true);

  const left = buffer.getChannelData(0);
  const right = channels > 1 ? buffer.getChannelData(1) : left;
  let offset = 44;
  for (let i = 0; i < frames; i++) {
    view.setInt16(offset, floatTo16(left[i] ?? 0), true);
    offset += 2;
    if (channels > 1) {
      view.setInt16(offset, floatTo16(right[i] ?? 0), true);
      offset += 2;
    }
  }
  return out;
}

function floatTo16(value: number): number {
  const clamped = Math.max(-1, Math.min(1, value));
  return clamped < 0 ? Math.round(clamped * 0x8000) : Math.round(clamped * 0x7fff);
}

function writeString(view: DataView, offset: number, text: string) {
  for (let i = 0; i < text.length; i++) view.setUint8(offset + i, text.charCodeAt(i));
}

export const MAX_FILE_BYTES = 100 * 1024 * 1024;

export function acceptedAudioFile(file: File): "ok" | "type" | "size" | "empty" {
  if (file.size <= 0) return "empty";
  if (file.size > MAX_FILE_BYTES) return "size";
  const name = file.name.toLowerCase();
  const type = (file.type || "").toLowerCase();
  const mp3 = name.endsWith(".mp3") || type === "audio/mpeg" || type === "audio/mp3";
  const wav = name.endsWith(".wav") || type === "audio/wav" || type === "audio/wave" || type === "audio/x-wav";
  if (!mp3 && !wav) return "type";
  return "ok";
}
