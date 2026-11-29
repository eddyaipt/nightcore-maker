/**
 * 320 kbps stereo MP3 from an AudioBuffer, via lamejs.
 * lamejs is CJS and reads MPEGMode / Lame at module scope, so the browser
 * bundle must load it only after those globals exist (see ensureLame).
 */

type LameEncoder = {
  encodeBuffer: (left: Int16Array, right: Int16Array) => Int8Array;
  flush: () => Int8Array;
};

type LameModule = {
  Mp3Encoder: new (channels: number, sampleRate: number, kbps: number) => LameEncoder;
};

let loading: Promise<LameModule> | null = null;

export function ensureLame(): Promise<LameModule> {
  if (loading) return loading;
  loading = (async () => {
    const mpeg = await import("lamejs/src/js/MPEGMode.js");
    const lame = await import("lamejs/src/js/Lame.js");
    const bitrate = await import("lamejs/src/js/Bitrate.js");
    const g = globalThis as unknown as Record<string, unknown>;
    g.MPEGMode = (mpeg as { default?: unknown }).default ?? mpeg;
    g.Lame = (lame as { default?: unknown }).default ?? lame;
    g.Bitrate = (bitrate as { default?: unknown }).default ?? bitrate;
    const mod = await import("lamejs/src/js/index.js");
    return ((mod as { default?: LameModule }).default ?? mod) as LameModule;
  })();
  return loading;
}

function floatToI16(channel: Float32Array): Int16Array {
  const out = new Int16Array(channel.length);
  for (let i = 0; i < channel.length; i++) {
    const v = Math.max(-1, Math.min(1, channel[i] ?? 0));
    out[i] = v < 0 ? v * 0x8000 : v * 0x7fff;
  }
  return out;
}

export async function encodeMp3(
  buffer: AudioBuffer,
  onProgress?: (ratio: number) => void,
): Promise<Blob> {
  const lame = await ensureLame();
  const rate = buffer.sampleRate;
  const encoder = new lame.Mp3Encoder(2, rate, 320);
  const left = floatToI16(buffer.getChannelData(0));
  const right = floatToI16(buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : buffer.getChannelData(0));
  const block = 1152;
  const parts: Int8Array[] = [];
  for (let i = 0; i < left.length; i += block) {
    const l = left.subarray(i, i + block);
    const r = right.subarray(i, i + block);
    const chunk = encoder.encodeBuffer(l, r);
    if (chunk.length) parts.push(chunk);
    if (i % (block * 40) === 0) onProgress?.(Math.min(0.98, i / left.length));
    if (i % (block * 80) === 0) await new Promise((resolve) => setTimeout(resolve, 0));
  }
  const tail = encoder.flush();
  if (tail.length) parts.push(tail);
  onProgress?.(1);
  const blobs = parts.map((part) => new Blob([part.buffer.slice(part.byteOffset, part.byteOffset + part.byteLength) as ArrayBuffer]));
  return new Blob(blobs, { type: "audio/mpeg" });
}
