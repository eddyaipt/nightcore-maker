/**
 * Nightcore Maker — the site's own live test.
 *
 * Runs against a deployed copy (SHIPSITE_URL) in Chromium and WebKit, with the
 * platform's real fixture when it gives one (SHIPSITE_FIXTURES). Real input
 * first, then the short path; every control driven by keyboard and mouse; every
 * download opened and measured; the share link replayed in a fresh page.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { chromium, webkit } from "playwright";

const BASE = (process.env.SHIPSITE_URL || "").replace(/\/+$/, "");
if (!BASE) {
  console.log("VERIFY_LIVE {\"error\":\"SHIPSITE_URL is not set\"}");
  process.exit(1);
}
const NAME = process.env.SHIPSITE_BROWSER === "webkit" ? "webkit" : "chromium";
const TYPE = NAME === "webkit" ? webkit : chromium;
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "ncv-"));

const report = {
  controls: [],
  downloads: [],
  share: { ok: false, detail: "not run" },
  realInput: [],
  overflow: [],
  consoleErrors: [],
  failedRequests: [],
};
const failures = [];

function control(name, ok, detail = "") {
  report.controls.push({ name, ok: !!ok, detail: String(detail).slice(0, 150) });
  if (!ok) failures.push(`${name}: ${detail}`);
  return !!ok;
}

function busy(msg) {
  if (process.env.SHIPSITE_VERIFY_QUIET) return;
  process.stderr.write(`[verify ${NAME}] ${msg}\n`);
}

/* ------------------------------------------------------------------ fixtures */

function manifest() {
  if (!process.env.SHIPSITE_FIXTURES) return null;
  try {
    return JSON.parse(fs.readFileSync(process.env.SHIPSITE_FIXTURES, "utf8"));
  } catch {
    return null;
  }
}

function realFixture() {
  const m = manifest();
  if (!m || !m.dir || !m.fixtures) return null;
  const a = (m.assignments || []).find((x) => x.tool === "nightcore-maker");
  const f = a ? m.fixtures[a.fixture] : Object.values(m.fixtures)[0];
  if (!f) return null;
  const file = path.join(process.cwd(), m.dir, f.file);
  if (!fs.existsSync(file)) return null;
  return { id: a ? a.fixture : f.file, file, truth: f.truth || {}, bytes: f.bytes || fs.statSync(file).size };
}

/** A short real audio file (22 s) for the fast path: a stereo WAV with a voice-like tone. */
function shortWav() {
  const file = path.join(TMP, "short-song.wav");
  const rate = 44100;
  const seconds = 22;
  const frames = rate * seconds;
  const data = Buffer.alloc(frames * 4);
  for (let i = 0; i < frames; i += 1) {
    const t = i / rate;
    const env = 0.35 + 0.25 * Math.sin(2 * Math.PI * 0.7 * t);
    const v =
      env * (0.32 * Math.sin(2 * Math.PI * 220 * t) + 0.18 * Math.sin(2 * Math.PI * 440 * t) + 0.09 * Math.sin(2 * Math.PI * 1320 * t));
    const s = Math.max(-1, Math.min(1, v));
    data.writeInt16LE(Math.round(s * 32000), i * 4);
    data.writeInt16LE(Math.round(s * 30000), i * 4 + 2);
  }
  const head = Buffer.alloc(44);
  head.write("RIFF", 0);
  head.writeUInt32LE(36 + data.length, 4);
  head.write("WAVEfmt ", 8);
  head.writeUInt32LE(16, 16);
  head.writeUInt16LE(1, 20);
  head.writeUInt16LE(2, 22);
  head.writeUInt32LE(rate, 24);
  head.writeUInt32LE(rate * 4, 28);
  head.writeUInt16LE(4, 32);
  head.writeUInt16LE(16, 34);
  head.write("data", 36);
  head.writeUInt32LE(data.length, 40);
  fs.writeFileSync(file, Buffer.concat([head, data]));
  return file;
}

/* -------------------------------------------------------------------- pages */

function watch(page) {
  page.on("console", (msg) => {
    if (msg.type() !== "error") return;
    const text = msg.text();
    if (/\[Report Only\]|report-only mode|Content-Security-Policy/i.test(text)) return;
    report.consoleErrors.push(text.slice(0, 220));
  });
  page.on("pageerror", (error) => report.consoleErrors.push(`pageerror: ${String(error.message).slice(0, 200)}`));
  // Anonymous visitors are expected to get "nobody" from the session probes; that is not a failure.
  const AUTH_PROBE = /^\/api\/auth\/(me|status)(\?|$)/;
  page.on("requestfailed", (request) => {
    if (!request.url().startsWith(BASE)) return;
    if (AUTH_PROBE.test(request.url().replace(BASE, ""))) return;
    report.failedRequests.push(`${request.method()} ${request.url().replace(BASE, "")} ${request.failure()?.errorText || ""}`.slice(0, 200));
  });
  page.on("response", (response) => {
    if (!response.url().startsWith(BASE)) return;
    if (AUTH_PROBE.test(response.url().replace(BASE, ""))) return;
    if (response.status() >= 400) report.failedRequests.push(`${response.status()} ${response.request().method()} ${response.url().replace(BASE, "")}`);
  });
}

async function open(browser, opts = {}) {
  const context = await browser.newContext({
    viewport: opts.viewport || { width: 1440, height: 900 },
    isMobile: !!opts.mobile,
    hasTouch: !!opts.mobile,
    deviceScaleFactor: 1,
    acceptDownloads: true,
  });
  if (opts.noGpu) {
    await context.addInitScript(() => {
      try {
        delete Navigator.prototype.gpu;
      } catch {
        /* already gone */
      }
    });
  }
  await context.addInitScript(() => {
    window.__copied = [];
    const patch = () => {
      const clip = navigator.clipboard;
      if (!clip || typeof clip.writeText !== "function") return;
      const original = clip.writeText.bind(clip);
      clip.writeText = async (text) => {
        window.__copied.push(String(text));
        try {
          return await original(text);
        } catch {
          return undefined;
        }
      };
    };
    patch();
  });
  const page = await context.newPage();
  watch(page);
  return { context, page };
}

const pick = async (page, file) => {
  await page.setInputFiles('input[data-tool-input="song"]', file);
  await page.waitForSelector('[data-tool-output="file-card"]', { timeout: 20000 });
};

const texts = (page, selector) => page.evaluate((sel) => (document.querySelector(sel)?.textContent || "").replace(/\s+/g, " ").trim(), selector);

const audioState = (page) =>
  page.evaluate(() => {
    const a = document.querySelector("audio");
    if (!a) return null;
    return { paused: a.paused, time: a.currentTime, duration: a.duration, ended: a.ended };
  });

/** Start the job and wait for its result (or a stated failure). */
async function runTool(page, file, limitMs = 8 * 60 * 1000) {
  await pick(page, file);
  const started = Date.now();
  await page.click("[data-tool-start]");
  let last = "";
  let still = 0;
  while (Date.now() - started < limitMs) {
    await page.waitForTimeout(1000);
    const state = await page.evaluate(() => ({
      result: !!document.querySelector('[data-tool-output="result"]'),
      status: (document.querySelector("[data-tool-status]")?.textContent || "").trim(),
      progress: document.querySelector('[role="progressbar"]')?.getAttribute("aria-valuenow") ?? "",
    }));
    if (state.result) return { ok: true, seconds: Math.round((Date.now() - started) / 1000), status: state.status };
    if (/error|could not|failed|isn't|not able|went wrong/i.test(state.status)) {
      return { ok: false, seconds: Math.round((Date.now() - started) / 1000), status: state.status };
    }
    const key = `${state.status}|${state.progress}`;
    still = key === last ? still + 1 : 0;
    last = key;
    if (still >= 120) return { ok: false, seconds: Math.round((Date.now() - started) / 1000), status: `nothing changed for 2 minutes: ${state.status}` };
  }
  return { ok: false, seconds: Math.round((Date.now() - started) / 1000), status: "no result within 8 minutes" };
}

/* ------------------------------------------------------------------ measured */

function wavInfo(buffer) {
  if (buffer.slice(0, 4).toString("latin1") !== "RIFF" || buffer.slice(8, 12).toString("latin1") !== "WAVE") return null;
  let offset = 12;
  let sampleRate = 44100;
  let channels = 2;
  let bits = 16;
  let dataBytes = 0;
  while (offset + 8 <= buffer.length) {
    const id = buffer.slice(offset, offset + 4).toString("latin1");
    const size = buffer.readUInt32LE(offset + 4);
    if (id === "fmt ") {
      channels = buffer.readUInt16LE(offset + 10);
      sampleRate = buffer.readUInt32LE(offset + 12);
      bits = buffer.readUInt16LE(offset + 22);
    }
    if (id === "data") {
      dataBytes = Math.min(size, buffer.length - offset - 8);
      break;
    }
    offset += 8 + size + (size % 2);
  }
  const seconds = dataBytes / (sampleRate * channels * (bits / 8));
  return { sampleRate, channels, bits, seconds, bytes: buffer.length };
}

function mp3Info(buffer) {
  const head = buffer.slice(0, 3).toString("latin1");
  if (head === "ID3") {
    const size = ((buffer[6] & 0x7f) << 21) | ((buffer[7] & 0x7f) << 14) | ((buffer[8] & 0x7f) << 7) | (buffer[9] & 0x7f);
    return { kind: "ID3+MPEG", seconds: (buffer.length - size - 10) / 40000, bytes: buffer.length };
  }
  if (buffer[0] !== 0xff || (buffer[1] & 0xe0) !== 0xe0) return null;
  return { kind: "MPEG frame sync", seconds: (buffer.length * 8) / 320000, bytes: buffer.length };
}

async function saveDownload(page, selector, ext) {
  const [download] = await Promise.all([page.waitForEvent("download", { timeout: 240000 }), page.click(selector)]);
  const file = path.join(TMP, `out-${Date.now()}.${ext}`);
  await download.saveAs(file);
  return fs.readFileSync(file);
}

/* --------------------------------------------------------------------- runs */

async function driveTool(page, file, label) {
  busy(`${label}: choosing file`);
  await pick(page, file);
  const card = await texts(page, '[data-tool-output="file-card"]');
  control(`${label}: file card`, /nightcore/i.test(card), card.slice(0, 90));

  /* the tool's own example: a real, credited recording, enabled, marked
     data-shipsite-example, that fills the tool without an upload */
  const example = await page.evaluate(() => {
    const el = document.querySelector("[data-shipsite-example]");
    const credit = document.querySelector("[data-shipsite-example-credit]");
    return el
      ? {
          tag: el.tagName,
          enabled: !el.disabled && el.getAttribute("aria-disabled") !== "true",
          label: (el.textContent || "").trim(),
          credit: credit ? (credit.textContent || "").trim() : "",
        }
      : null;
  });
  control("example control", !!example && example.enabled && example.label.length > 0, example ? `${example.tag} “${example.label}” enabled` : "no [data-shipsite-example] control");
  control("example credit", !!example && /public domain|cc0|cc by/i.test(example.credit), example ? example.credit.slice(0, 120) : "no [data-shipsite-example-credit]");

  // presets: each is a filled pill only when selected
  for (const [id, rate] of [["mild", "1.15"], ["classic", "1.25"], ["extreme", "1.40"]]) {
    const selector = `[data-tool-preset="${id}"]`;
    await page.click(selector);
    const state = await page.evaluate((sel) => {
      const el = document.querySelector(sel);
      return el ? { checked: el.querySelector("input")?.checked ? "true" : "false", label: el.textContent.trim() } : null;
    }, selector);
    control(`preset ${id}`, state?.checked === "true" && state.label.includes(rate), JSON.stringify(state));
  }
  await page.click('[data-tool-preset="classic"]');

  // more options: the collapsed control, opened
  await page.click("button.more__toggle");
  const opened = await page.evaluate(() => document.querySelector("button.more__toggle")?.getAttribute("aria-expanded") === "true");
  control("more options opens", opened, "collapsed control expands");

  const speedBefore = await page.inputValue('[data-tool-input="speed"]');
  await page.focus('[data-tool-input="speed"]');
  for (let i = 0; i < 3; i += 1) await page.press('[data-tool-input="speed"]', "ArrowRight");
  const speedAfter = await page.inputValue('[data-tool-input="speed"]');
  const speedOut = await texts(page, '[data-tool-readout="rate"]');
  control("speed slider keyboard", Number(speedAfter) > Number(speedBefore) && speedOut.includes(Number(speedAfter).toFixed(2)), `${speedBefore} -> ${speedAfter} (${speedOut})`);

  // mouse on the slider
  const box = await page.locator('[data-tool-input="speed"]').boundingBox();
  if (box) {
    await page.mouse.click(box.x + box.width * 0.25, box.y + box.height / 2);
    const after = await page.inputValue('[data-tool-input="speed"]');
    control("speed slider mouse", after !== speedAfter, `clicked 25%: ${speedAfter} -> ${after}`);
  }

  await page.click('[data-tool-input="pitch-separate"]');
  const pitchShown = await page.isVisible('[data-tool-input="semitone-offset"]');
  if (pitchShown) {
    const pitchOut = await page.inputValue('[data-tool-input="semitone-offset"]');
    await page.focus('[data-tool-input="semitone-offset"]');
    await page.press('[data-tool-input="semitone-offset"]', "ArrowRight");
    const pitchNext = await page.inputValue('[data-tool-input="semitone-offset"]');
    control("pitch apart slider", pitchNext !== pitchOut, `pitch ${pitchOut} -> ${pitchNext} st`);
    // put it back together for the main job
    await page.click('[data-tool-input="pitch-separate"]');
  } else {
    control("pitch apart slider", false, "semitone slider did not appear");
  }
  await page.click('[data-tool-input="treble"]');
  const trebleOn = await page.isChecked('[data-tool-input="treble"]');
  control("treble switch", trebleOn, "treble lift toggles");
  await page.click('[data-tool-input="treble"]');

  await page.click('[data-tool-preset="classic"]');
  await page.click("button.more__toggle");

  busy(`${label}: rendering`);
  const run = await runTool(page, file);
  control(`${label}: run`, run.ok, run.status || `result in ${run.seconds}s`);
  if (!run.ok) return { run, seconds: 0 };

  // the result
  const facts = await texts(page, '[data-tool-output="result"]');
  control(`${label}: result shown`, facts.length > 0, facts.slice(0, 110));
  const audio = await audioState(page);
  const expected = run.sourceSeconds ? run.sourceSeconds / 1.25 : null;
  if (audio && Number.isFinite(audio.duration) && expected) {
    control(`${label}: new length`, Math.abs(audio.duration - expected) <= 2.5, `${audio.duration.toFixed(1)}s vs ${expected.toFixed(1)}s expected`);
  }
  const shifted = /(\+\s*3\.9|semitones?|pitch)/i.test(facts);
  control(`${label}: shift shown`, shifted, facts.match(/.{0,20}pitch.{0,20}/i)?.[0] || "no pitch readout");

  // play -> pause
  await page.click("[data-tool-play]");
  await page.waitForTimeout(1400);
  const playing = await audioState(page);
  const playLabel = await page.getAttribute("[data-tool-play]", "aria-label");
  control(`${label}: play`, !!playing && !playing.paused && playing.time > 0.2 && /pause/i.test(playLabel || ""), JSON.stringify({ ...playing, playLabel }));
  await page.click("[data-tool-play]");
  await page.waitForTimeout(400);
  const paused = await audioState(page);
  control(`${label}: pause`, !!paused && paused.paused, JSON.stringify(paused));

  // seek with the keyboard, then the mouse
  const before = (await audioState(page)).time;
  await page.focus("[data-tool-seek]");
  for (let i = 0; i < 3; i += 1) await page.keyboard.press("ArrowRight");
  await page.waitForTimeout(200);
  const afterKeys = (await audioState(page)).time;
  const seekJump = afterKeys - before;
  control(`${label}: seek keyboard`, seekJump >= 0.25, `${before.toFixed(1)}s -> ${afterKeys.toFixed(1)}s (+${seekJump.toFixed(1)})`);
  const seekBox = await page.locator("[data-tool-seek]").boundingBox();
  if (seekBox) {
    await page.mouse.click(seekBox.x + seekBox.width * 0.6, seekBox.y + seekBox.height / 2);
    await page.waitForTimeout(300);
    const afterMouse = (await audioState(page)).time;
    control(`${label}: seek mouse`, Math.abs(afterMouse - afterKeys) > 1, `${afterKeys.toFixed(1)}s -> ${afterMouse.toFixed(1)}s`);
  }

  // A/B
  await page.click('[data-tool-ab="original"], .ab button >> nth=0');
  await page.waitForTimeout(400);
  const original = await audioState(page);
  await page.click('.ab button >> nth=1');
  await page.waitForTimeout(400);
  const night = await audioState(page);
  const abOk = Number(original?.duration) > Number(night?.duration) * 1.1;
  control(`${label}: A/B switch`, abOk, `original ${original?.duration?.toFixed(1)}s / nightcore ${night?.duration?.toFixed(1)}s`);

  return { run, seconds: run.seconds, audio };
}

async function main() {
  const fixture = realFixture();
  const browser = await TYPE.launch();
  const startedAll = Date.now();

  /* ---- 1. real input first, Chromium only -------------------------------- */
  if (NAME === "chromium" && fixture) {
    const { context, page } = await open(browser);
    busy("real fixture: loading the page");
    await page.goto(`${BASE}/`, { waitUntil: "load" });
    const t0 = Date.now();
    const run = await runTool(page, fixture.file);
    const seconds = Math.round((Date.now() - t0) / 1000);
    let detail = run.status || "";
    let ok = run.ok;
    let mixes = null;
    if (run.ok) {
      const audio = await audioState(page);
      const truthSeconds = Number(fixture.truth.seconds || fixture.truth.duration || 0);
      const rate = 1.25;
      if (truthSeconds) {
        const expected = truthSeconds / rate;
        const good = Number.isFinite(audio?.duration) && Math.abs(audio.duration - expected) <= 2.5;
        ok = ok && good;
        detail = `${truth(fixture)} source, mix ${fmt(audio?.duration)} at 1.25x`;
      } else {
        detail = `mix ${fmt(audio?.duration)}`;
      }
      // downloads from the real song: type and length against the preview
      const preview = Number.isFinite(audio?.duration) ? audio.duration : null;
      try {
        const wavBytes = await saveDownload(page, '[data-tool-download="wav"]', "wav");
        const wav = wavInfo(wavBytes);
        const okWav = !!wav && preview !== null && Math.abs(wav.seconds - preview) <= 1.5 && wav.bytes !== fixture.bytes;
        report.downloads.push({ name: "wav", ok: okWav, type: wav ? `RIFF/WAVE ${wav.sampleRate}Hz ${wav.channels}ch` : "not a WAV", bytes: wavBytes.length, seconds: wav ? Number(wav.seconds.toFixed(2)) : null });
        if (!okWav) failures.push(`wav download: ${JSON.stringify({ wav, preview, sourceBytes: fixture.bytes })}`);
      } catch (error) {
        report.downloads.push({ name: "wav", ok: false, type: "download failed", bytes: 0, detail: String(error.message).slice(0, 120) });
        failures.push("wav download failed");
      }
      try {
        const mp3Bytes = await saveDownload(page, '[data-tool-download="mp3"]', "mp3");
        const mp3 = mp3Info(mp3Bytes);
        const okMp3 = !!mp3 && preview !== null && Math.abs(mp3.seconds - preview) <= 4 + preview * 0.02 && mp3Bytes.length !== fixture.bytes;
        report.downloads.push({ name: "mp3", ok: okMp3, type: mp3 ? mp3.kind : "no MPEG frame sync", bytes: mp3Bytes.length, seconds: mp3 ? Number(mp3.seconds.toFixed(2)) : null });
        if (!okMp3) failures.push(`mp3 download: ${JSON.stringify({ mp3, preview, sourceBytes: fixture.bytes })}`);
      } catch (error) {
        report.downloads.push({ name: "mp3", ok: false, type: "download failed", bytes: 0, detail: String(error.message).slice(0, 120) });
        failures.push("mp3 download failed");
      }
      // the whole loop on one desktop screen
      const layout = await page.evaluate(() => {
        const pickRect = (sel) => {
          const el = document.querySelector(sel);
          if (!el) return null;
          const r = el.getBoundingClientRect();
          return { top: Math.round(r.top), bottom: Math.round(r.bottom) };
        };
        return {
          height: window.innerHeight,
          input: pickRect('[data-tool-dropzone]'),
          start: pickRect("[data-tool-start]"),
          result: pickRect('[data-tool-output="result"]'),
          play: pickRect("[data-tool-play]"),
          download: pickRect('[data-tool-download="wav"]'),
          status: pickRect("[data-tool-status]"),
        };
      });
      const inView = ["input", "start", "result", "play", "download"].every((key) => layout[key] && layout[key].bottom <= layout.height + 1);
      control("desktop loop on one screen", inView, JSON.stringify(layout));
      mixes = audio?.duration;
    }
    report.realInput.push({
      tool: "nightcore-maker",
      fixtures: [fixture.id],
      ok,
      finished: run.ok,
      seconds,
      detail: detail.slice(0, 140),
    });
    if (fixture.truth.seconds && mixes) {
      const shown = await texts(page, '[data-tool-output="result"]');
      if (!/\d:\d\d/.test(shown)) failures.push("result does not show the new length");
    }
    await context.close();
    busy(`real input done in ${Math.round((Date.now() - startedAll) / 1000)}s`);
  } else if (NAME === "chromium" && !fixture) {
    report.realInput.push({ tool: "nightcore-maker", fixtures: [], ok: false, finished: false, seconds: 0, detail: "no SHIPSITE_FIXTURES manifest" });
    failures.push("no real fixture");
  }

  /* ---- 2. the whole control surface on a short real file ----------------- */
  const short = shortWav();
  const main = await open(browser);
  await main.page.goto(`${BASE}/`, { waitUntil: "load" });
  control("h1 names the job", /nightcore/i.test((await main.page.textContent("h1")) || ""), await main.page.textContent("h1"));
  control("drop zone is a bounded control", await main.page.isVisible('[data-tool-dropzone]'), "choose/drop area visible");
  const idleReady = await main.page.getAttribute("[data-tool-start]", "data-ready");
  control("start waits for a song", idleReady === "false", `data-ready=${idleReady}`);

  /* the tool's own example: a visitor with no file clicks it and gets a song */
  const demo = await open(browser);
  await demo.page.goto(`${BASE}/`, { waitUntil: "load" });
  const demoMarker = await demo.page.evaluate(() => {
    const el = document.querySelector("[data-shipsite-example]");
    return el ? { tag: el.tagName, enabled: !el.disabled, label: (el.textContent || "").trim() } : null;
  });
  if (demoMarker && demoMarker.tag !== "A" && demoMarker.enabled) {
    await demo.page.click("[data-shipsite-example]");
    try {
      await demo.page.waitForSelector('[data-tool-output="file-card"]', { timeout: 180000 });
      const kept = await demo.page.evaluate(() => {
        const input = document.querySelector('[data-tool-input="song"]');
        return (input && input.files && input.files.length) || 0;
      });
      control("example fills the tool", kept > 0, `the input kept ${kept} example file(s)`);
    } catch {
      control("example fills the tool", false, "the example did not fill the tool");
    }
  }
  await demo.context.close();

  const hint = await texts(main.page, '[data-tool-dropzone]');
  control("drop zone states device processing", /device|browser|phone|computer/i.test(hint), hint.slice(0, 120));

  await pick(main.page, short);
  const readyClass = (await main.page.getAttribute("[data-tool-start]", "class")) || "";
  const dataReady = await main.page.getAttribute("[data-tool-start]", "data-ready");
  control("start becomes ready", dataReady === "true" && !readyClass.includes("start--waiting"), `data-ready=${dataReady}`);
  const driven = await driveTool(main.page, short, "desktop");
  const run2 = driven.run;
  control("short run result", run2.ok, run2.status || "result");
  if (run2.ok) {
    // change a setting: the readout follows before any re-render
    const lengthBefore = await texts(main.page, '[data-tool-output="file-card"]');
    await main.page.click('[data-tool-preset="extreme"]');
    await main.page.waitForTimeout(300);
    const lengthAfter = await texts(main.page, '[data-tool-output="file-card"]');
    control("new length follows the preset", /nightcore/i.test(lengthAfter) && lengthBefore !== lengthAfter, `${lengthBefore.match(/\S*\s?nightcore/i)?.[0]} -> ${lengthAfter.match(/\S*\s?nightcore/i)?.[0]}`);
    await main.page.click('[data-tool-preset="classic"]');
    // exports of this short run
    for (const [kind, check, label] of [["wav", wavInfo, "RIFF/WAVE"], ["mp3", mp3Info, "MPEG"]]) {
      try {
        const bytes = await saveDownload(main.page, `[data-tool-download="${kind}"]`, kind);
        const info = check(bytes);
        const audio = await audioState(main.page);
        const ok = !!info && Math.abs(info.seconds - audio.duration) <= 4;
        report.downloads.push({ name: `${kind}-short`, ok, type: info ? (kind === "wav" ? `RIFF/WAVE ${info.sampleRate}Hz` : info.kind) : label, bytes: bytes.length });
        if (!ok) failures.push(`${kind}-short: ${JSON.stringify({ info, duration: audio.duration })}`);
      } catch (error) {
        report.downloads.push({ name: `${kind}-short`, ok: false, type: "download failed", bytes: 0, detail: String(error.message).slice(0, 120) });
        failures.push(`${kind}-short download failed`);
      }
    }
    /* A changed setting makes the render on screen stale: its file must not be
       saved or shared until the song is rendered again with the new speed. */
    await main.page.click('[data-tool-preset="extreme"]');
    await main.page.waitForTimeout(300);
    const staleState = await main.page.evaluate(() => {
      const panel = document.querySelector('[data-tool-output="result"]');
      const read = (sel) => {
        const el = document.querySelector(sel);
        if (!el) return null;
        /* a real disabled state: the keyboard cannot land on it either */
        el.focus();
        return { disabled: !!el.disabled, focusable: document.activeElement === el, hidden: !el.offsetParent };
      };
      return {
        stale: panel ? panel.getAttribute("data-tool-stale") : null,
        notice: (document.querySelector("[data-tool-stale-notice]")?.textContent || "").replace(/\s+/g, " ").trim(),
        wav: read('[data-tool-download="wav"]'),
        mp3: read('[data-tool-download="mp3"]'),
        copy: read("[data-tool-copy]"),
      };
    });
    control(
      "a setting change marks the render stale",
      staleState.stale === "true" && /generate again|regenerat|render again/i.test(staleState.notice),
      JSON.stringify({ stale: staleState.stale, notice: staleState.notice.slice(0, 100) }),
    );
    const offWhenStale = [staleState.wav, staleState.mp3, staleState.copy].every((b) => b && b.disabled && !b.focusable && !b.hidden);
    control("a stale render cannot be saved or shared", offWhenStale, JSON.stringify({ wav: staleState.wav, mp3: staleState.mp3, copy: staleState.copy }));
    let staleDownload = false;
    const staleListener = () => {
      staleDownload = true;
    };
    main.page.on("download", staleListener);
    await main.page.evaluate(() => document.querySelector('[data-tool-download="wav"]')?.click());
    await main.page.waitForTimeout(1200);
    main.page.off("download", staleListener);
    control("a stale render hands out no file", !staleDownload, staleDownload ? "the disabled WAV button still downloaded" : "no download event");

    // generate again: the buttons come back with the settings now on screen
    await main.page.click("[data-tool-start]");
    await main.page.waitForFunction(
      () => {
        const panel = document.querySelector('[data-tool-output="result"]');
        const share = document.querySelector("[data-tool-share]");
        return !!panel && panel.getAttribute("data-tool-stale") !== "true" && !!share && !share.disabled;
      },
      null,
      { timeout: 240000 },
    );
    control("regenerating clears the stale render", true, "notice gone, downloads and share link back");

    // the share link, replayed in a fresh page
    await main.page.click("[data-tool-share]");
    await main.page.waitForTimeout(600);
    const copied = await main.page.evaluate(() => window.__copied || []);
    const link = copied.find((entry) => typeof entry === "string" && entry.startsWith("http"));
    if (link) {
      const fresh = await open(browser);
      await fresh.page.goto(link, { waitUntil: "load" });
      await fresh.page
        .waitForFunction(
          () => document.querySelector('[data-tool-preset="extreme"] input')?.checked === true,
          null,
          { timeout: 15000 },
        )
        .catch(() => {});
      const restored = await fresh.page.evaluate(() => {
        const extreme = document.querySelector('[data-tool-preset="extreme"] input');
        const speed = document.querySelector('[data-tool-input="speed"]');
        return { extreme: extreme?.checked ? "true" : "false", speed: speed?.value ?? null };
      });
      report.share = { ok: restored.extreme === "true", detail: `${link.replace(BASE, "")} -> preset extreme ${restored.extreme} at ${restored.speed}x` };
      if (restored.extreme !== "true") failures.push(`share link did not restore the setup: ${JSON.stringify(restored)}`);
      await fresh.context.close();
    } else {
      report.share = { ok: false, detail: "the share control copied nothing" };
      failures.push("share control copied nothing");
    }
  }
  await main.context.close();

  /* ---- 3. the phone: no WebGPU, real file, thumb-sized ------------------ */
  const phone = await open(browser, { viewport: { width: 390, height: 844 }, mobile: true, noGpu: true });
  await phone.page.goto(`${BASE}/`, { waitUntil: "load" });
  const phoneFile = NAME === "chromium" && fixture ? fixture.file : short;
  const phoneRun = await runTool(phone.page, phoneFile, NAME === "chromium" ? 8 * 60 * 1000 : 120000);
  control(`${NAME} phone run`, phoneRun.ok, phoneRun.status || `result in ${phoneRun.seconds}s`);
  if (phoneRun.ok) {
    const audio = await audioState(phone.page);
    control(`${NAME} phone plays`, !!audio && Number.isFinite(audio.duration) && audio.duration > 5, `duration ${fmt(audio?.duration)}`);
    await phone.page.click("[data-tool-play]");
    await phone.page.waitForTimeout(1200);
    const playing = await audioState(phone.page);
    await phone.page.click("[data-tool-play]");
    control(`${NAME} phone play/pause`, !!playing && !playing.paused, JSON.stringify(playing));
  }
  const phoneOverflow = await phone.page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  if (phoneOverflow > 1) report.overflow.push(`/ at 390: ${phoneOverflow}px wider than the screen`);
  await phone.context.close();

  /* ---- 4. every page, both widths -------------------------------------- */
  /* /refunds/ is the old plural slug, not a route of its own any more: the
     Worker moves it to /refund/ with a permanent redirect. Opening it here
     proves the links in terms, privacy, checkout, contact and account (which
     keep the approved copy's wording) land on the refund page, not a 404. */
  const routes = ["/", "/pricing/", "/privacy/", "/terms/", "/refund/", "/refunds/", "/contact/", "/account/", "/login/", "/checkout/"];
  for (const route of routes) {
    for (const width of [1440, 390]) {
      const { context, page } = await open(browser, { viewport: { width, height: width === 390 ? 844 : 900 }, mobile: width === 390 });
      const response = await page.goto(`${BASE}${route}`, { waitUntil: "load" });
      if (!response || response.status() >= 400) failures.push(`${route} answered ${response?.status()}`);
      await page.waitForTimeout(250);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      if (overflow > 1) report.overflow.push(`${route} at ${width}: ${overflow}px wider than the screen`);
      const chrome = await page.evaluate(() => ({
        header: !!document.querySelector("header"),
        footer: !!document.querySelector("footer"),
        skip: !!document.querySelector('a[href="#main"]'),
        h1: (document.querySelector("h1")?.textContent || "").trim(),
        main: !!document.querySelector("main"),
      }));
      if (!chrome.header || !chrome.footer || !chrome.h1 || !chrome.main) failures.push(`${route}: missing ${JSON.stringify(chrome)}`);
      if (route === "/contact/" && width === 1440) {
        const form = await page.evaluate(() => ({
          form: !!document.querySelector("form[data-shipsite-contact]"),
          message: !!document.querySelector('form[data-shipsite-contact] textarea[name="message"]'),
          email: !!document.querySelector('form[data-shipsite-contact] input[type="email"][name="email"]'),
          status: !!document.querySelector("form[data-shipsite-contact] [data-shipsite-status]"),
        }));
        control("contact form", form.form && form.message && form.email && form.status, JSON.stringify(form));
      }
      if (route === "/pricing/" && width === 1440) {
        /* free first: until payments are connected no tier is buyable, so a
           checkout link here is a dead end a visitor would hit */
        const selling = await page.evaluate(() => ({
          buy: document.querySelectorAll('a[href*="/api/pay/checkout"]').length,
          ctas: Array.from(document.querySelectorAll(".plan__cta")).map((el) => ({
            tag: el.tagName,
            href: el.getAttribute("href") || "",
          })),
        }));
        control(
          "pricing sells nothing before payments are connected",
          selling.buy === 0 &&
            selling.ctas.every(
              (cta) => cta.tag !== "A" || (cta.href.startsWith("/") && !/^\/(api|login|checkout)/.test(cta.href)),
            ),
          `${selling.buy} buy links; CTAs: ${selling.ctas.map((cta) => `${cta.tag}${cta.href}`).join(" / ")}`,
        );
      }
      if (route === "/login/" && width === 1440) {
        const starts = await page.evaluate(() => document.querySelectorAll('a[href*="/api/auth"], a[href*="/api/pay/"]').length);
        control("sign-in waits until Google is connected", starts === 0, `${starts} sign-in links`);
      }
      await context.close();
    }
  }

  await browser.close();

  report.consoleErrors = [...new Set(report.consoleErrors)].slice(0, 20);
  report.failedRequests = [...new Set(report.failedRequests)].slice(0, 20);
  if (report.consoleErrors.length) failures.push(`${report.consoleErrors.length} console errors`);
  if (report.failedRequests.length) failures.push(`${report.failedRequests.length} failed requests to the site`);
  if (report.overflow.length) failures.push(`${report.overflow.length} overflowing pages`);
  busy(`done in ${Math.round((Date.now() - startedAll) / 1000)}s, ${failures.length} failures`);

  console.log(`VERIFY_LIVE ${JSON.stringify(report)}`);
  if (failures.length) {
    for (const line of failures) console.log(`FAIL ${line}`);
    process.exit(1);
  }
  process.exit(0);
}

function fmt(seconds) {
  if (!Number.isFinite(seconds)) return "no duration";
  const total = Math.round(seconds);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}
function truth(fixture) {
  return fmt(Number(fixture.truth.seconds || fixture.truth.duration || 0));
}

main().catch((error) => {
  console.log(`VERIFY_LIVE ${JSON.stringify({ ...report, error: String(error?.stack || error).slice(0, 600) })}`);
  process.exit(1);
});
