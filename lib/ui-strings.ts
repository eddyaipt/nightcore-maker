/** Every word the site's own code writes for a visitor, by key. */
export type Language = "en";

export interface UiStrings {
  /* chrome */
  navLabel: string;
  skipToContent: string;
  signIn: string;
  account: string;
  signOut: string;
  footerPages: string;
  /* tool — before any input */
  toolTitle: string;
  chooseSong: string;
  chooseFile: string;
  dropSong: string;
  formats: string;
  fileStays: string;
  demoSong: string;
  demoUnavailable: string;
  addSong: string;
  makeNightcore: string;
  changeSong: string;
  /* tool — presets and options */
  speed: string;
  presetsLabel: string;
  moreOptions: string;
  pitch: string;
  pitchSeparate: string;
  trebleLift: string;
  plusTag: string;
  trebleNeedsPlus: string;
  semitoneUnit: string;
  /* tool — working */
  workingDecode: string;
  workingRender: string;
  workingEncode: string;
  progressLabel: string;
  /* tool — result */
  resultTitle: string;
  sourceLength: string;
  newLength: string;
  shift: string;
  play: string;
  pause: string;
  seek: string;
  original: string;
  nightcore: string;
  downloadWav: string;
  downloadMp3: string;
  preparingMp3: string;
  copyLink: string;
  copied: string;
  copyFailed: string;
  freeNote: string;
  waveLabel: string;
  /* errors */
  notAudioError: string;
  tooBigError: string;
  unreadableError: string;
  noSongError: string;
  exportFailedError: string;
  playbackFailed: string;
  /* contact */
  contactSending: string;
  contactStored: string;
  contactFailed: string;
  contactEmailInvalid: string;
  contactMessageMissing: string;
  emailLabel: string;
  messageLabel: string;
  emailPlaceholder: string;
  messagePlaceholder: string;
  sendMessage: string;
  /* billing */
  monthly: string;
  yearly: string;
  questions: string;
  abLabel: string;
  continueWithGoogle: string;
  checkoutCta: string;
  freePlan: string;
  perYear: string;
  currentPlan: string;
  upgrade: string;
  perMonth: string;
  onThisPage: string;
  contactSend: string;
  contactSuccess: string;
  signedInAs: string;
  planLabel: string;
  signInUnavailable: string;
  checkoutUnavailable: string;
  comingSoon: string;
  accountChecking: string;
  manageBilling: string;
  noSetups: string;
  notSignedIn: string;
  savedSetups: string;
  setupDeleteFailed: string;
  setupDeleted: string;
  signInForSetups: string;
  signInPitch: string;
  signInFailed: string;
  signedOut: string;
  billingNoteYearly: string;
  loadingSong: string;
  lastUpdated: string;
  billedMonthly: string;
  accountsSoon: string;
  choosePlan: string;
  accountLoading: string;
  accountSignInFirst: string;
  accountNoSetups: string;
  thenPrice: string;
  billedYearly: string;
  savePercent: string;
  mostPopular: string;
  /* account */
  setupsTitle: string;
  setupsEmpty: string;
  saveSetup: string;
  setupName: string;
  deleteSetup: string;
  loading: string;
  signedOutNotice: string;
}

const en: UiStrings = {
  navLabel: "Main",
  skipToContent: "Skip to content",
  signIn: "Sign in",
  account: "Account",
  signOut: "Sign out",
  footerPages: "Pages",

  toolTitle: "Make a nightcore",
  chooseSong: "Choose a song to speed up",
  chooseFile: "Choose file",
  dropSong: "Drop your song here",
  formats: "MP3 or WAV, up to 100 MB",
  fileStays: "The file stays on this device",
  demoSong: "Demo song",
  demoUnavailable: "Demo song coming soon",
  addSong: "Add your song",
  makeNightcore: "Make my nightcore",
  changeSong: "Change song",

  speed: "Speed",
  presetsLabel: "Speed and pitch together",
  moreOptions: "More options",
  pitch: "Pitch",
  pitchSeparate: "Set speed and pitch separately",
  trebleLift: "Treble lift",
  plusTag: "Plus",
  trebleNeedsPlus: "The treble lift is a Plus effect. The free export is the plain nightcore.",
  semitoneUnit: "st",

  workingDecode: "Reading the song",
  workingRender: "Rendering the nightcore",
  workingEncode: "Finishing the file",
  progressLabel: "Making the nightcore",

  resultTitle: "Your nightcore",
  sourceLength: "source",
  newLength: "nightcore",
  shift: "pitch",
  play: "Play",
  pause: "Pause",
  seek: "Seek through the song",
  original: "Original",
  nightcore: "Nightcore",
  downloadWav: "Download WAV",
  downloadMp3: "Download 320 kbps MP3",
  preparingMp3: "Preparing MP3",
  copyLink: "Copy link to this setup",
  copied: "Link copied",
  copyFailed: "Could not copy the link",
  freeNote: "First song free, no account, no watermark.",
  waveLabel: "Waveform of the nightcore",

  notAudioError: "That file is not an MP3 or WAV. Choose an audio file.",
  tooBigError: "That file is over 100 MB. Choose a shorter song or a lower bitrate copy.",
  unreadableError: "That file could not be read. Choose another MP3 or WAV.",
  noSongError: "No song has been added yet, so it could not be read. Choose an MP3 or WAV file first.",
  exportFailedError: "The file could not be finished. Your preview is still here; try the download again.",
  playbackFailed: "Playback was blocked. Press play again.",

  contactSending: "Sending",
  contactStored: "Message received. A reply comes to the address you gave.",
  contactFailed: "The message did not send. Try again, or write to the address above.",
  contactEmailInvalid: "That email address looks incomplete.",
  contactMessageMissing: "Write a message first.",
  emailLabel: "Your email",
  messageLabel: "Message",
  emailPlaceholder: "you@example.com",
  messagePlaceholder: "What happened, and which song or plan it was",
  sendMessage: "Send message",

  monthly: "Monthly",
  yearly: "Yearly",
  questions: "Questions",
  abLabel: "Compare the original and the nightcore",
  continueWithGoogle: "Continue with Google",
  checkoutCta: "Continue to checkout",
  freePlan: "Free",
  perYear: "/yr",
  currentPlan: "Your plan",
  upgrade: "See plans",
  perMonth: "/mo",
  onThisPage: "On this page",
  contactSend: "Send message",
  contactSuccess: "Message stored. We reply to the address you gave.",
  signedInAs: "Signed in as",
  planLabel: "Plan",
  signInUnavailable: "Sign-in is not connected yet, so accounts open soon.",
  checkoutUnavailable: "Payments are not connected yet. Nothing has been charged.",
  comingSoon: "Coming soon",
  accountChecking: "Checking your account…",
  manageBilling: "Manage billing",
  noSetups: "No saved setups yet. Save one from the tool after you make a nightcore.",
  notSignedIn: "You are not signed in.",
  savedSetups: "Saved setups",
  setupDeleteFailed: "That setup could not be deleted. Try again.",
  setupDeleted: "Setup deleted.",
  signInForSetups: "Your saved setups and paid effects live with your account.",
  signInPitch: "Sign in with Google to keep saved setups and paid effects on every device. The first song stays free without an account.",
  signInFailed: "That sign-in did not finish. Try again.",
  signedOut: "You are signed out.",
  billingNoteYearly: "Billed once a year, cancel whenever you like.",
  loadingSong: "Reading the song…",
  lastUpdated: "Last updated",
  billedMonthly: "Billed monthly, cancel whenever you like.",
  accountsSoon: "Accounts open with the paid plans. The tool on the home page needs no account.",
  choosePlan: "Choose this plan",
  accountLoading: "Loading your account…",
  accountSignInFirst: "Sign in to see your saved setups.",
  accountNoSetups: "No saved setups yet.",
  thenPrice: "then",
  billedYearly: "billed yearly",
  savePercent: "save",
  mostPopular: "Most popular",

  setupsTitle: "Saved setups",
  setupsEmpty: "No saved setups yet. Save one from the tool to keep a rate and pitch for next time.",
  saveSetup: "Save this setup",
  setupName: "Setup name",
  deleteSetup: "Delete",
  loading: "Loading",
  signedOutNotice: "Sign in to see saved setups. Downloads stay free without an account.",
};

const strings: Record<Language, UiStrings> = { en };

export function uiStringsFor(language: string): UiStrings {
  return strings[(language as Language) in strings ? (language as Language) : "en"];
}

export type { UiStrings as default };
