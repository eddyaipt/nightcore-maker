/** The site's own words for the tool's labels, states and errors, by key. */

export interface UiStrings {
  dropTitle: string;
  dropSub: string;
  chooseFile: string;
  startingPoint: string;
  setPitchApart: string;
  moreOptions: string;
  pitchOffset: string;
  semitoneUnit: string;
  readyHint: string;
  goNotReady: string;
  goReady: string;
  stageDecode: string;
  stageRender: string;
  stageEncode: string;
  workingLead: string;
  was: string;
  becomes: string;
  shift: string;
  speed: string;
  pitchApartOffPrefix: string;
  pitchApartOffSuffix: string;
  outNameSuffix: string;
  play: string;
  pause: string;
  seek: string;
  volumeLabel: string;
  volumeUp: string;
  volumeDown: string;
  speedRatio: string;
  pitchBehaviour: string;
  pitchFollow: string;
  pitchSteady: string;
  pitchFollowNote: string;
  pitchSteadyNote: string;
  abOriginal: string;
  downloadWav: string;
  downloadMp3: string;
  copyLink: string;
  copyLinkDone: string;
  exampleButton: string;
  exampleCredit: string;
  exampleAnchors: string;
  exampleBlow: string;
  examplePublicCredit: string;
  errTooBig: string;
  errUnreadable: string;
  errExport: string;
  errNothingToExport: string;
  fileAdded: string;
  downloadNoticeFree: string;
  downloadNoticeSignIn: string;
}

const en: UiStrings = {
  dropTitle: "Drop your song here",
  dropSub: "MP3, WAV, MP4, M4A, OGG, FLAC or WebM, up to 100 MB. Nothing is uploaded.",
  chooseFile: "Choose file",
  startingPoint: "Starting point",
  setPitchApart: "Set pitch apart from speed",
  moreOptions: "More options",
  pitchOffset: "Pitch offset",
  semitoneUnit: "st",
  readyHint: "Add your song — a 3:00 file becomes 2:24 here, about +3.9 semitones higher.",
  goNotReady: "Add your song",
  goReady: "Make my nightcore",
  stageDecode: "Reading your song",
  stageRender: "Rendering the nightcore",
  stageEncode: "Encoding the file",
  workingLead: "the new length is already known:",
  was: "Was",
  becomes: "Becomes",
  shift: "Shift",
  speed: "Speed",
  pitchApartOffPrefix: "pitch apart off — More options can add",
  pitchApartOffSuffix: "on top",
  outNameSuffix: "WAV or 320 kbps MP3, no watermark",
  play: "Play",
  pause: "Pause",
  seek: "Seek",
  volumeLabel: "Volume",
  volumeUp: "Volume up",
  volumeDown: "Volume down",
  speedRatio: "Exact speed (1.05–2.0×)",
  pitchBehaviour: "Pitch behaviour",
  pitchFollow: "Rises with speed",
  pitchSteady: "Holds steady",
  pitchFollowNote: "Pitch rises with speed",
  pitchSteadyNote: "Pitch held steady",
  abOriginal: "A/B original",
  downloadWav: "Download WAV",
  downloadMp3: "Download MP3",
  copyLink: "Copy a link back to this tool",
  copyLinkDone: "Link copied",
  exampleButton: "Try the example song",
  exampleCredit: "“Come Up For Air” by SackJo22 feat. Alex, Anchor Mejans, Snowflake and Magic Moon (ccMixter), CC BY 3.0.",
  exampleAnchors: "Anchors Aweigh",
  exampleBlow: "Blow the Man Down",
  examplePublicCredit: "U.S. Navy Band, public domain (Wikimedia Commons).",
  errTooBig: "This file is over the 100 MB a browser can hold. Trim it or use a smaller file.",
  errUnreadable: "This file could not be read — try MP3, WAV, MP4, M4A, OGG, FLAC or WebM.",
  errExport: "The download failed. Your preview is still here.",
  errNothingToExport: "Make a nightcore first, then download it.",
  fileAdded: "Song added",
  downloadNoticeFree: "Your first full download is free — no sign-in needed. After that, the full WAV or MP3 needs a free Google sign-in, which gives you 3 full-quality songs a month.",
  downloadNoticeSignIn: "The full WAV or MP3 needs a free Google sign-in. Signing in unlocks full-quality downloads — 3 songs a month on the free plan.",
};

const strings: Record<string, UiStrings> = { en };

export function uiStringsFor(language: string): UiStrings {
  return strings[language] ?? strings.en!;
}
