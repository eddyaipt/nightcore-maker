/** 320 kbps MP3 from an AudioBuffer, using LAME compiled to JS. */
import { Mp3Encoder } from "@breezystack/lamejs";

function toInt16(input: Float32Array): Int16Array {
  const out = new Int16Array(input.length);
  for (let i = 0; i < input.length; i += 1) {
    const s = Math.max(-1, Math.min(1, input[i]));
    out[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }
  return out;
}

export function encodeMp3(buffer: AudioBuffer, kbps = 320): Uint8Array {
  const channelCount = Math.min(2, Math.max(1, buffer.numberOfChannels));
  const encoder = new Mp3Encoder(channelCount, buffer.sampleRate, kbps);
  const left = toInt16(buffer.getChannelData(0));
  const right = channelCount > 1 ? toInt16(buffer.getChannelData(1)) : left;
  const block = 1152;
  const chunks: Uint8Array[] = [];
  for (let i = 0; i < left.length; i += block) {
    const l = left.subarray(i, i + block);
    const r = right.subarray(i, i + block);
    const encoded = channelCount > 1 ? encoder.encodeBuffer(l, r) : encoder.encodeBuffer(l);
    if (encoded.length > 0) chunks.push(new Uint8Array(encoded));
  }
  const tail = encoder.flush();
  if (tail.length > 0) chunks.push(new Uint8Array(tail));
  const total = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return out;
}

/**
 * A whole song takes tens of seconds to encode, so the page keeps painting:
 * the loop yields to the event loop between blocks.
 */
export async function encodeMp3Async(
  buffer: AudioBuffer,
  kbps = 320,
  onProgress?: (fraction: number) => void,
): Promise<Uint8Array> {
  const channelCount = Math.min(2, Math.max(1, buffer.numberOfChannels));
  const encoder = new Mp3Encoder(channelCount, buffer.sampleRate, kbps);
  const left = toInt16(buffer.getChannelData(0));
  const right = channelCount > 1 ? toInt16(buffer.getChannelData(1)) : left;
  const block = 1152;
  const chunks: Uint8Array[] = [];
  let sinceYield = 0;
  for (let i = 0; i < left.length; i += block) {
    const l = left.subarray(i, i + block);
    const r = right.subarray(i, i + block);
    const encoded = channelCount > 1 ? encoder.encodeBuffer(l, r) : encoder.encodeBuffer(l);
    if (encoded.length > 0) chunks.push(new Uint8Array(encoded));
    sinceYield += 1;
    if (sinceYield >= 60) {
      sinceYield = 0;
      onProgress?.(i / Math.max(1, left.length));
      await new Promise((resolve) => window.setTimeout(resolve, 0));
    }
  }
  const tail = encoder.flush();
  if (tail.length > 0) chunks.push(new Uint8Array(tail));
  const total = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  onProgress?.(1);
  return out;
}
