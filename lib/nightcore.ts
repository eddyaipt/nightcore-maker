/** The nightcore engine: decode, resample with a treble lift, stretch, WAV. */

export type PresetId = "mild" | "classic" | "extreme";

export const PRESET_RATES: Record<PresetId, number> = {
  mild: 1.15,
  classic: 1.25,
  extreme: 1.4,
};

export const PRESET_ORDER: PresetId[] = ["mild", "classic", "extreme"];

export const PRESET_LABELS: Record<PresetId, string> = {
  mild: "Mild 1.15×",
  classic: "Classic 1.25×",
  extreme: "Extreme 1.40×",
};

export const RATE_MIN = 0.6;
export const RATE_MAX = 2;
export const MAX_FILE_BYTES = 100 * 1024 * 1024;
export const SAMPLE_RATE = 44100;

export function clampReverb(value?: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, Math.round(value * 100) / 100));
}

export function clampRate(value: number): number {
  if (!Number.isFinite(value)) return PRESET_RATES.classic;
  return Math.min(RATE_MAX, Math.max(RATE_MIN, Math.round(value * 100) / 100));
}

/** Semitones the speed alone raises the pitch by (1.25× → 3.9). */
export function semitonesFor(rate: number): number {
  return Math.round(12 * Math.log2(clampRate(rate)) * 10) / 10;
}

export function formatClock(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const total = Math.round(seconds);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${s < 10 ? "0" : ""}${s}`;
}

const AUDIO_EXTENSIONS = [
  ".mp3", ".wav", ".mp4", ".m4a", ".m4v", ".aac", ".ogg", ".oga", ".opus",
  ".flac", ".webm", ".mov", ".wma",
];

const AUDIO_MIME_TYPES = new Set([
  "audio/mpeg", "audio/mp3", "audio/wav", "audio/x-wav", "audio/wave",
  "audio/mp4", "audio/aac", "audio/ogg", "audio/opus", "audio/flac",
  "audio/x-m4a", "audio/x-flac", "audio/x-ms-wma",
  "video/mp4", "video/webm", "video/quicktime", "video/x-m4v",
]);

export function acceptedAudioFile(file: File): boolean {
  const name = file.name.toLowerCase();
  const type = (file.type || "").toLowerCase();
  if (AUDIO_EXTENSIONS.some((ext) => name.endsWith(ext))) return true;
  if (type.startsWith("audio/")) return true;
  return AUDIO_MIME_TYPES.has(type);
}

function emptyBuffer(): AudioBuffer {
  const ctx = new OfflineAudioContext(2, 1, SAMPLE_RATE);
  return ctx.createBuffer(2, 1, SAMPLE_RATE);
}

/** A plain 16- or 24-bit PCM WAV, for browsers that refuse decodeAudioData. */
function decodeWavFallback(bytes: ArrayBuffer): AudioBuffer | null {
  const view = new DataView(bytes);
  if (view.byteLength < 44) return null;
  const tag = (offset: number) =>
    String.fromCharCode(
      view.getUint8(offset),
      view.getUint8(offset + 1),
      view.getUint8(offset + 2),
      view.getUint8(offset + 3),
    );
  if (tag(0) !== "RIFF" || tag(8) !== "WAVE") return null;
  let offset = 12;
  let channels = 2;
  let sampleRate = SAMPLE_RATE;
  let bits = 16;
  let dataStart = -1;
  let dataLength = 0;
  while (offset + 8 <= view.byteLength) {
    const id = tag(offset);
    const size = view.getUint32(offset + 4, true);
    if (id === "fmt ") {
      channels = view.getUint16(offset + 10, true) || 1;
      sampleRate = view.getUint32(offset + 12, true) || SAMPLE_RATE;
      bits = view.getUint16(offset + 22, true) || 16;
    } else if (id === "data") {
      dataStart = offset + 8;
      dataLength = Math.min(size, view.byteLength - dataStart);
      break;
    }
    offset += 8 + size + (size % 2);
  }
  if (dataStart < 0) return null;
  const bytesPerSample = bits / 8;
  const frames = Math.floor(dataLength / (bytesPerSample * channels));
  if (frames <= 0) return emptyBuffer();
  const ctx = new OfflineAudioContext(channels, frames, sampleRate);
  const buffer = ctx.createBuffer(channels, frames, sampleRate);
  for (let ch = 0; ch < channels; ch += 1) {
    const data = buffer.getChannelData(ch);
    for (let i = 0; i < frames; i += 1) {
      const p = dataStart + (i * channels + ch) * bytesPerSample;
      if (bits === 16) data[i] = view.getInt16(p, true) / 32768;
      else if (bits === 8) data[i] = (view.getUint8(p) - 128) / 128;
      else data[i] = view.getInt32(p, true) / 2147483648;
    }
  }
  return buffer;
}

export async function decodeAudioBytes(bytes: ArrayBuffer): Promise<AudioBuffer> {
  const slice = () => bytes.slice(0);
  try {
    const ctx = new OfflineAudioContext(2, 1, SAMPLE_RATE);
    const decoded = await ctx.decodeAudioData(slice());
    if (decoded.length > 0) return decoded;
    return emptyBuffer();
  } catch {
    // Some browsers only decode compressed formats on a live AudioContext.
    let temp: AudioContext | null = null;
    try {
      temp = new AudioContext();
      const decoded = await temp.decodeAudioData(slice());
      if (decoded.length > 0) return decoded;
    } catch {
      // fall through to the WAV parser
    } finally {
      temp?.close().catch(() => {});
    }
    const fallback = decodeWavFallback(slice());
    if (fallback) return fallback;
    throw new Error("decode");
  }
}

/** Overlap-add time scale, used only when the visitor parts pitch from speed. */
function timeStretch(buffer: AudioBuffer, ratio: number): AudioBuffer {
  if (Math.abs(ratio - 1) < 0.001) return buffer;
  const frame = 2048;
  const hopOut = frame / 2;
  const hopIn = Math.max(1, Math.round(hopOut / ratio));
  const channels = buffer.numberOfChannels;
  const outLength = Math.max(1, Math.round(buffer.length * ratio));
  const ctx = new OfflineAudioContext(channels, outLength, buffer.sampleRate);
  const out = ctx.createBuffer(channels, outLength, buffer.sampleRate);
  const window = new Float32Array(frame);
  for (let i = 0; i < frame; i += 1) {
    window[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / frame);
  }
  for (let ch = 0; ch < channels; ch += 1) {
    const input = buffer.getChannelData(ch);
    const target = out.getChannelData(ch);
    let inPos = 0;
    let outPos = 0;
    while (outPos + frame < outLength && inPos + frame < input.length) {
      for (let i = 0; i < frame; i += 1) {
        target[outPos + i] += input[inPos + i] * window[i];
      }
      inPos += hopIn;
      outPos += hopOut;
    }
  }
  return out;
}

export type RenderStage = "decode" | "render" | "encode";

export interface RenderOptions {
  rate: number;
  /** Extra semitones moved independently of speed (0 keeps them locked). */
  semitoneOffset?: number;
  treble?: boolean;
  /** Wet/dry reverb mix from 0 (dry) to 1 (lush room tail). */
  reverb?: number;
  onProgress?: (fraction: number, stage: RenderStage) => void;
}

/** Deterministic stereo impulse response for browser-only slowed + reverb rendering. */
function buildReverbImpulse(
  ctx: BaseAudioContext,
  durationSeconds = 2.0,
  decay = 2.8,
): AudioBuffer {
  const length = Math.max(1, Math.round(ctx.sampleRate * durationSeconds));
  const impulse = ctx.createBuffer(2, length, ctx.sampleRate);
  let seed = 0x12345678;
  const nextRand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return (seed / 0xffffffff) * 2 - 1;
  };
  for (let ch = 0; ch < 2; ch += 1) {
    const data = impulse.getChannelData(ch);
    for (let i = 0; i < length; i += 1) {
      const env = Math.pow(1 - i / length, decay);
      data[i] = nextRand() * env;
    }
  }
  return impulse;
}

async function applyReverb(buffer: AudioBuffer, amount: number): Promise<AudioBuffer> {
  const mix = clampReverb(amount);
  if (mix <= 0.01) return buffer;
  const tailFrames = Math.round(buffer.sampleRate * 1.1);
  const channels = Math.min(2, Math.max(1, buffer.numberOfChannels));
  const ctx = new OfflineAudioContext(channels, buffer.length + tailFrames, buffer.sampleRate);
  const src = ctx.createBufferSource();
  src.buffer = buffer;

  const dry = ctx.createGain();
  dry.gain.value = 1 - mix * 0.25;

  const convolver = ctx.createConvolver();
  convolver.buffer = buildReverbImpulse(ctx);

  const wet = ctx.createGain();
  wet.gain.value = mix * 0.65;

  src.connect(dry);
  dry.connect(ctx.destination);
  src.connect(convolver);
  convolver.connect(wet);
  wet.connect(ctx.destination);

  src.start();
  return limitPeak(await ctx.startRendering());
}

export async function renderNightcore(
  source: AudioBuffer,
  options: RenderOptions,
): Promise<AudioBuffer> {
  const rate = clampRate(options.rate);
  const semitones = options.semitoneOffset ?? 0;
  const reverb = clampReverb(options.reverb);
  // Resampling raises pitch and speed together; a separate pitch offset moves
  // the resample factor and is compensated afterwards by the time scale.
  const resample = rate * Math.pow(2, semitones / 12);
  const targetLength = Math.max(1, Math.round(source.length / resample));
  const ctx = new OfflineAudioContext(
    Math.min(2, Math.max(1, source.numberOfChannels)),
    targetLength,
    SAMPLE_RATE,
  );
  const node = ctx.createBufferSource();
  node.buffer = source;
  node.playbackRate.value = resample;
  let tail: AudioNode = node;
  if (options.treble) {
    const shelf = ctx.createBiquadFilter();
    shelf.type = "highshelf";
    shelf.frequency.value = 6000;
    shelf.gain.value = 4;
    node.connect(shelf);
    tail = shelf;
  }
  tail.connect(ctx.destination);
  node.start();
  options.onProgress?.(0.15, "decode");
  const rendered = await ctx.startRendering();
  options.onProgress?.(0.65, "render");
  const scaled = Math.abs(semitones) < 0.05
    ? limitPeak(rendered)
    : limitPeak(timeStretch(rendered, Math.pow(2, semitones / 12)));
  const finalBuffer = reverb > 0.01 ? await applyReverb(scaled, reverb) : scaled;
  options.onProgress?.(1, "encode");
  return finalBuffer;
}

/** Scale the render down when it peaks above the ceiling, so nothing hard-clips. */
function limitPeak(buffer: AudioBuffer, ceiling = 0.98): AudioBuffer {
  let peak = 0;
  for (let ch = 0; ch < buffer.numberOfChannels; ch += 1) {
    const data = buffer.getChannelData(ch);
    for (let i = 0; i < data.length; i += 1) {
      const v = Math.abs(data[i]);
      if (v > peak) peak = v;
    }
  }
  if (peak > ceiling) {
    const gain = ceiling / peak;
    for (let ch = 0; ch < buffer.numberOfChannels; ch += 1) {
      const data = buffer.getChannelData(ch);
      for (let i = 0; i < data.length; i += 1) data[i] *= gain;
    }
  }
  return buffer;
}

export function wavBlob(buffer: AudioBuffer): Blob {
  const channels = Math.min(2, buffer.numberOfChannels);
  const frames = buffer.length;
  const blockAlign = channels * 2;
  const dataBytes = frames * blockAlign;
  const out = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(out);
  const writeText = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i += 1) view.setUint8(offset + i, text.charCodeAt(i));
  };
  writeText(0, "RIFF");
  view.setUint32(4, 36 + dataBytes, true);
  writeText(8, "WAVEfmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, channels, true);
  view.setUint32(24, buffer.sampleRate, true);
  view.setUint32(28, buffer.sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true);
  writeText(36, "data");
  view.setUint32(40, dataBytes, true);
  const data: Float32Array[] = [];
  for (let ch = 0; ch < channels; ch += 1) data.push(buffer.getChannelData(ch));
  let offset = 44;
  for (let i = 0; i < frames; i += 1) {
    for (let ch = 0; ch < channels; ch += 1) {
      const s = Math.max(-1, Math.min(1, data[ch][i]));
      view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
      offset += 2;
    }
  }
  return new Blob([out], { type: "audio/wav" });
}

export function peaksFor(buffer: AudioBuffer, count = 160): number[] {
  const data = buffer.getChannelData(0);
  const step = Math.max(1, Math.floor(data.length / count));
  const peaks: number[] = [];
  for (let i = 0; i < count; i += 1) {
    let peak = 0;
    const start = i * step;
    for (let j = start; j < Math.min(start + step, data.length); j += 8) {
      const v = Math.abs(data[j]);
      if (v > peak) peak = v;
    }
    peaks.push(peak);
  }
  const max = Math.max(...peaks, 0.0001);
  return peaks.map((p) => Math.min(1, p / max));
}

export type ShareState = { rate: number; semitones: number; treble: boolean; reverb?: number };

export function readShare(search: string): ShareState | null {
  if (!search) return null;
  const params = new URLSearchParams(search);
  const rate = Number(params.get("rate"));
  if (!Number.isFinite(rate) || rate <= 0) return null;
  const semitones = Number(params.get("pitch"));
  const reverb = Number(params.get("reverb"));
  return {
    rate: clampRate(rate),
    semitones: Number.isFinite(semitones) ? semitones : 0,
    treble: params.get("treble") === "1",
    reverb: Number.isFinite(reverb) ? clampReverb(reverb / 100) : 0,
  };
}

export function shareHref(base: string, state: ShareState): string {
  const params = new URLSearchParams();
  params.set("rate", state.rate.toFixed(2));
  if (state.semitones) params.set("pitch", state.semitones.toFixed(1));
  if (state.treble) params.set("treble", "1");
  if (state.reverb && state.reverb > 0) params.set("reverb", String(Math.round(state.reverb * 100)));
  return `${base}?${params.toString()}#nightcore-tool`;
}
