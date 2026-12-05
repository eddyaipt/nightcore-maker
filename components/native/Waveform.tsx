"use client";

import { useEffect, useRef } from "react";

/**
 * The nightcore's own waveform: bars drawn from the rendered result, with the
 * played portion highlighted. The visitor asked for it (orq_rp5brzp1h1): the
 * result area had only a scrubber and a clock.
 */
const BARS = 140;

export default function Waveform({
  url,
  current,
  total,
}: {
  url: string;
  current: number;
  total: number;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const peaksRef = useRef<number[] | null>(null);

  useEffect(() => {
    peaksRef.current = null;
    let cancelled = false;
    let ctx: AudioContext | null = null;

    (async () => {
      try {
        const buffer = await (await fetch(url)).arrayBuffer();
        const AC =
          window.AudioContext ??
          (window as unknown as { webkitAudioContext: typeof AudioContext })
            .webkitAudioContext;
        ctx = new AC();
        const audio = await ctx.decodeAudioData(buffer);
        if (cancelled) return;
        const data = audio.getChannelData(0);
        const size = Math.max(1, Math.floor(data.length / BARS));
        const peaks: number[] = [];
        for (let i = 0; i < BARS; i += 1) {
          let peak = 0;
          const start = i * size;
          for (let j = start; j < start + size && j < data.length; j += 97) {
            const v = Math.abs(data[j]);
            if (v > peak) peak = v;
          }
          peaks.push(peak);
        }
        const loudest = Math.max(...peaks, 0.01);
        peaksRef.current = peaks.map((p) => p / loudest);
        draw();
      } catch {
        /* no waveform if the blob cannot be decoded; the scrubber still works */
      } finally {
        if (ctx) void ctx.close();
      }
    })();

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url]);

  function draw() {
    const canvas = canvasRef.current;
    const peaks = peaksRef.current;
    if (!canvas || !peaks) return;
    const width = canvas.clientWidth || 320;
    const height = canvas.clientHeight || 48;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    const g = canvas.getContext("2d");
    if (!g) return;
    g.scale(dpr, dpr);
    const styles = getComputedStyle(canvas);
    const quiet = styles.getPropertyValue("--wave-quiet").trim() || "#c9c4bb";
    const loud = styles.getPropertyValue("--wave-loud").trim() || "#e4572e";
    const progress = total > 0 ? Math.min(1, Math.max(0, current / total)) : 0;
    const playedX = progress * width;
    const barW = width / peaks.length;
    const mid = height / 2;
    peaks.forEach((p, i) => {
      const h = Math.max(2, p * (height - 4));
      const x = i * barW;
      g.fillStyle = x + barW / 2 <= playedX ? loud : quiet;
      g.fillRect(x, mid - h / 2, Math.max(1, barW - 1), h);
    });
  }

  useEffect(() => {
    draw();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current, total]);

  return (
    <canvas
      ref={canvasRef}
      className="waveform"
      data-tool-waveform
      role="img"
      aria-label="Waveform of your nightcore"
    />
  );
}
