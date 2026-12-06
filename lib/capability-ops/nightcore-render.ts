// The nightcore-render capability's runner: resamples a decoded song to raise
// pitch and speed together, with an optional semitone offset held apart.
import type { CapabilityRunner } from "../capability-runtime";
import { paramNumber } from "../capability-runtime";
import {
  decodeAudioBytes,
  renderNightcore,
  clampRate,
  semitonesFor,
} from "../nightcore";

export const run: CapabilityRunner = async (values, context) => {
  const rate = clampRate(paramNumber(context.params, "rate", 1.25));
  const semitones = paramNumber(context.params, "semitoneOffset", 0);
  const file = Object.values(values).find((value) => value instanceof File);
  if (!(file instanceof File)) {
    return {
      status: "error",
      message: "Add a song file (MP3 or WAV) to render.",
    };
  }
  const bytes = await file.arrayBuffer();
  let source;
  try {
    source = await decodeAudioBytes(bytes);
  } catch {
    return {
      status: "error",
      message: `The file “${file.name}” could not be read as audio.`,
    };
  }
  const nightcore = await renderNightcore(source, { rate, semitoneOffset: semitones });
  return {
    status: "success",
    diagnostics: [
      { label: "New length", value: nightcore.duration.toFixed(1) },
      { label: "Semitones", value: (semitones || semitonesFor(rate)).toFixed(1) },
    ],
    value: {
      label: "Nightcore render",
      value: `${file.name.replace(/\.[^.]+$/, "")} nightcore`,
    },
  };
};
