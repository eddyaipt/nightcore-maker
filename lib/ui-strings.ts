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
  abOriginal: string;
  downloadWav: string;
  downloadMp3: string;
  copyLink: string;
  copyLinkDone: string;
  exampleButton: string;
  exampleCredit: string;
  exampleButton2: string;
  exampleCredit2: string;
  exampleButton3: string;
  exampleCredit3: string;
  errTooBig: string;
  errUnreadable: string;
  errExport: string;
  errNothingToExport: string;
  fileAdded: string;
}

const en: UiStrings = {
  dropTitle: "Drop your song here",
  dropSub: "MP3 or WAV, up to 100 MB. It stays on this device.",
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
  abOriginal: "A/B original",
  downloadWav: "Download WAV",
  downloadMp3: "Download MP3",
  copyLink: "Copy a link back to this tool",
  copyLinkDone: "Link copied",
  exampleButton: "Try the example song",
  exampleCredit: "Demo track: “Come Up For Air” by SackJo22 feat. Alex, Anchor Mejans, Snowflake and Magic Moon (ccMixter), CC BY 3.0",
  exampleButton2: "Try “This Is Our Music”",
  exampleCredit2: "Demo track: “This Is Our Music - Instrumental” by gabriel_shelligton (ccMixter), CC BY 3.0",
  exampleButton3: "Try “Passing Through”",
  exampleCredit3: "Demo track: “Passing Through” by BOCrew (ccMixter), CC BY 3.0",
  errTooBig: "This file is over the 100 MB a browser can hold. Trim it or use a smaller file.",
  errUnreadable: "This file could not be read — try an MP3 or WAV.",
  errExport: "The download failed. Your preview is still here.",
  errNothingToExport: "Make a nightcore first, then download it.",
  fileAdded: "Song added",
};

const strings: Record<string, UiStrings> = { en };

export function uiStringsFor(language: string): UiStrings {
  return strings[language] ?? strings.en!;
}
