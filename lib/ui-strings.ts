export type Language = "en";

export interface UiStrings {
  navLabel: string;
  openMenu: string;
  closeMenu: string;
  signIn: string;
  account: string;
  signOut: string;
  skipToContent: string;
  chooseSong: string;
  dropSong: string;
  fileStays: string;
  formats: string;
  demoSoon: string;
  addSong: string;
  makeNightcore: string;
  making: string;
  stageDecode: string;
  stageRender: string;
  stageEncode: string;
  fileTooBig: string;
  fileType: string;
  fileEmpty: string;
  decodeFailed: string;
  renderFailed: string;
  exportFailed: string;
  previewKept: string;
  play: string;
  pause: string;
  hearSource: string;
  hearNightcore: string;
  sourceLength: string;
  newLength: string;
  semitoneShift: string;
  downloadWav: string;
  downloadMp3: string;
  copyLink: string;
  linkCopied: string;
  moreOptions: string;
  hideOptions: string;
  speed: string;
  pitchApart: string;
  treble: string;
  trebleHint: string;
  waveformLabel: string;
  seek: string;
  progressLabel: string;
  freeLine: string;
  saveSetup: string;
  setupName: string;
  setupSaved: string;
  setupSaveFailed: string;
  signInToSave: string;
  deleteSetup: string;
  setupDeleted: string;
  noSetups: string;
  loadingSetups: string;
  contactSending: string;
  contactStored: string;
  contactFailed: string;
  contactEmailInvalid: string;
  contactMessageMissing: string;
  billingMonthly: string;
  billingAnnual: string;
  recommended: string;
  thenPrice: string;
  billedYearly: string;
  savePercent: string;
  currentPlan: string;
  manageBilling: string;
  checkoutStart: string;
  signedInAs: string;
  notSignedIn: string;
  perMonth: string;
  perYear: string;
  songsThisMonth: string;
  resetOn: string;
  fileCard: string;
  removeFile: string;
  rateLive: string;
  semitoneLive: string;
  abLabel: string;
  workingHint: string;
  shareTitle: string;
  planFree: string;
  planPlus: string;
  planStudio: string;
  trebleNeedsPlus: string;
  secondSongHint: string;
  cancelRender: string;
}

const en: UiStrings = {
  navLabel: "Primary",
  openMenu: "Open menu",
  closeMenu: "Close menu",
  signIn: "Sign in",
  account: "Account",
  signOut: "Sign out",
  skipToContent: "Skip to content",
  chooseSong: "Choose a song",
  dropSong: "Drop your song here",
  fileStays: "The file stays on this device.",
  formats: "MP3 or WAV, up to 100 MB.",
  demoSoon: "Demo song",
  addSong: "Add a song",
  makeNightcore: "Make nightcore",
  making: "Making nightcore",
  stageDecode: "Reading the song",
  stageRender: "Raising speed and pitch",
  stageEncode: "Writing the file",
  fileTooBig: "That file is over 100 MB. Pick a smaller MP3 or WAV.",
  fileType: "Nightcore Maker reads MP3 and WAV. Pick one of those.",
  fileEmpty: "That file is empty. Pick another song.",
  decodeFailed: "This file could not be read as audio. Try another MP3 or WAV.",
  renderFailed: "The nightcore did not finish. The preview is still here. Try again.",
  exportFailed: "The download did not finish. The preview is still here.",
  previewKept: "The preview is still here.",
  play: "Play",
  pause: "Pause",
  hearSource: "Source",
  hearNightcore: "Nightcore",
  sourceLength: "Source",
  newLength: "Nightcore",
  semitoneShift: "Pitch",
  downloadWav: "Download WAV",
  downloadMp3: "Download MP3",
  copyLink: "Copy link",
  linkCopied: "Link copied",
  moreOptions: "More options",
  hideOptions: "Hide options",
  speed: "Speed",
  pitchApart: "Pitch apart from speed",
  treble: "Light treble lift",
  trebleHint: "Plus adds one light treble lift at export.",
  waveformLabel: "Nightcore waveform",
  seek: "Seek",
  progressLabel: "Nightcore progress",
  freeLine: "The first whole song is free. Plus keeps saved setups, a light treble lift and a second song.",
  saveSetup: "Save this setup",
  setupName: "Setup name",
  setupSaved: "Setup saved.",
  setupSaveFailed: "That setup was not saved.",
  signInToSave: "Sign in to save this setup.",
  deleteSetup: "Delete",
  setupDeleted: "Setup deleted.",
  noSetups: "No saved setups yet.",
  loadingSetups: "Loading saved setups.",
  contactSending: "Sending.",
  contactStored: "Message stored. We will reply by email.",
  contactFailed: "That message was not stored. Try again.",
  contactEmailInvalid: "Enter an email we can reply to.",
  contactMessageMissing: "Write a message first.",
  billingMonthly: "Monthly",
  billingAnnual: "Annual",
  recommended: "Most people pick this",
  thenPrice: "then",
  billedYearly: "billed",
  savePercent: "save",
  currentPlan: "Current plan",
  manageBilling: "Manage billing",
  checkoutStart: "Continue to checkout",
  signedInAs: "Signed in as",
  notSignedIn: "Not signed in",
  perMonth: "/ month",
  perYear: "yearly",
  songsThisMonth: "Songs this month",
  resetOn: "Allowance returns",
  fileCard: "Loaded song",
  removeFile: "Remove song",
  rateLive: "Speed",
  semitoneLive: "Extra pitch",
  abLabel: "Compare",
  workingHint: "A 1.25× nightcore of a three-minute song is about two minutes twenty-four seconds.",
  shareTitle: "Nightcore Maker",
  planFree: "Free",
  planPlus: "Plus",
  planStudio: "Studio",
  trebleNeedsPlus: "Treble lift is a Plus export. The free preview stays as it is.",
  secondSongHint: "The first song is free. A second song this month is on Plus.",
  cancelRender: "Stop",
};

const strings: Record<Language, UiStrings> = { en };

export function uiStringsFor(language: string): UiStrings {
  return strings[(language as Language) in strings ? (language as Language) : "en"];
}
