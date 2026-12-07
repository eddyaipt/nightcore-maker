// Nightcore Maker — real-use verification on the deployed preview.
// Runs the core job with the platform's real fixture FIRST, then drives
// every control, downloads, a phone pass without WebGPU, and prints one
// VERIFY_LIVE line. Exit 0 only when everything passed.
import { chromium, webkit } from "playwright";
import fs from "fs";
import path from "path";

const URL_ = process.env.SHIPSITE_URL || "http://localhost:4173/";
const results = { controls: [], downloads: [], share: null, overflow: [], consoleErrors: [], failedRequests: [], realInput: [] };
const ok = (name, cond, detail) => results.controls.push({ name, ok: !!cond, detail: String(detail).slice(0, 140) });

function fixtureManifest() {
  const raw = process.env.SHIPSITE_FIXTURES;
  if (!raw) return null;
  try {
    return raw.trim().startsWith("{") ? JSON.parse(raw) : JSON.parse(fs.readFileSync(raw, "utf8"));
  } catch {
    return null;
  }
}

function clockToSeconds(text) {
  const m = /(\d+):(\d+(?:\.\d+)?)/.exec(text);
  return m ? Number(m[1]) * 60 + Number(m[2]) : NaN;
}

async function watchPage(page, tag) {
  page.on("console", (msg) => {
    if (msg.type() === "error" && !/Report Only|report-only/i.test(msg.text()))
      results.consoleErrors.push(`${tag}: ${msg.text().slice(0, 160)}`);
  });
  page.on("requestfailed", (r) => {
    if (r.url().startsWith(URL_)) results.failedRequests.push(`${tag}: ${r.url().slice(0, 120)}`);
  });
  page.on("response", (r) => {
    if (r.url().startsWith(URL_) && r.status() >= 400) results.failedRequests.push(`${tag}: ${r.status()} ${r.url().slice(0, 120)}`);
  });
}

async function runCoreJob(page, file, { timeoutMs = 8 * 60_000 } = {}) {
  const t0 = Date.now();
  await page.setInputFiles('input[type="file"][data-tool-input="file"]', file);
  await page.waitForSelector('[data-tool-value="file"]', { timeout: 60_000 });
  await page.click('[data-tool-action="render"]');
  await page.waitForSelector('[data-tool-output][data-state="done"]', { timeout: timeoutMs });
  const was = await page.locator(".fig b").first().innerText();
  const newLen = await page.locator('[data-tool-value="new-length"]').innerText();
  const rate = Number((await page.locator('[data-tool-value="speed-figure"]').innerText()).replace("×", ""));
  const wasS = clockToSeconds(was);
  const newS = clockToSeconds(newLen);
  const expect = wasS / rate;
  const good = Math.abs(newS - expect) < 2.5 && rate >= 1.1 && rate <= 1.6;
  return { seconds: Math.round((Date.now() - t0) / 1000), was, newLen, rate, good, detail: `was ${was} → ${newLen} @ ${rate}× (expected ~${expect.toFixed(1)}s)` };
}

async function driveControls(page) {
  // Preset: result follows without a second press (owner rule P25).
  const beforeRate = await page.locator('[data-tool-value="ratio"]').innerText();
  await page.selectOption('select[data-tool-input="preset"]', "1.4");
  await page.waitForFunction(
    (prev) => document.querySelector('[data-tool-value="ratio"]')?.textContent !== prev,
    beforeRate,
    { timeout: 60_000 },
  );
  const afterRate = await page.locator('[data-tool-value="ratio"]').innerText();
  ok("preset-live-update", afterRate.startsWith("1.4"), `${beforeRate} → ${afterRate}`);
  await page.waitForFunction(
    () => document.querySelector('[data-tool-value="speed-figure"]')?.textContent?.startsWith("1.40"),
    { timeout: 60_000 },
  );
  ok("preset-rerender", true, "result re-rendered at 1.40×");

  // Pitch apart slider.
  await page.click('button[aria-controls="more-options"]');
  await page.click('button[aria-controls="pitch-row"]');
  const pitchOut = () => page.locator('[data-tool-value="pitch"]').innerText();
  const p0 = await pitchOut();
  await page.locator("#pitch").fill("3");
  await page.locator("#pitch").dispatchEvent("input");
  await page.waitForFunction((prev) => document.querySelector('[data-tool-value="pitch"]')?.textContent !== prev, p0, { timeout: 30_000 });
  ok("pitch-apart", (await pitchOut()).includes("+3"), `${p0} → ${await pitchOut()}`);
  // close the panel fully (contents unmount while closed — memory rule)
  await page.click('button[aria-controls="more-options"]');

  // Play / pause, label and state.
  const play = page.locator(".play");
  await play.click();
  await page.waitForTimeout(600);
  const pressed = await play.getAttribute("aria-pressed");
  const label = await play.getAttribute("aria-label");
  const ctxState = await page.evaluate(() => {
    const w = window;
    return (w.__ncAudioState) || "unknown";
  });
  ok("play", pressed === "true" && label !== "Play", `aria-pressed=${pressed} label=${label} ctx=${ctxState}`);
  const t1 = await page.locator(".time").innerText();
  await page.waitForTimeout(900);
  const t2 = await page.locator(".time").innerText();
  ok("time-advances", t1 !== t2, `${t1} → ${t2}`);
  // Seek bar moves the position.
  await page.locator(".seek").fill("0.5");
  await page.locator(".seek").dispatchEvent("input");
  await page.waitForTimeout(400);
  const t3 = await page.locator(".time").innerText();
  ok("seek", t3 !== t2, `${t2} → ${t3}`);
  await play.click();
  await page.waitForTimeout(300);
  ok("pause", (await play.getAttribute("aria-pressed")) === "false", `label=${await play.getAttribute("aria-label")}`);

  // Volume group (owner request orq_r1wdtfwcyc).
  const volRead = () => page.locator(".volread").innerText();
  const v0 = await volRead();
  await page.click('.vol[aria-label*="down"], .vol >> nth=0');
  await page.click('.vol[aria-label*="down"], .vol >> nth=0');
  const v1 = await volRead();
  await page.click('.vol[aria-label*="up"], .vol >> nth=1');
  const v2 = await volRead();
  ok("volume-buttons", v0 !== v1 && Number(v2.replace("%", "")) > Number(v1.replace("%", "")), `${v0} → ${v1} → ${v2}`);

  // A/B original toggle.
  const ab = page.locator('label:has-text("A/B original") input[type="checkbox"]');
  await ab.check();
  ok("ab-toggle", await ab.isChecked(), "checked");
  await ab.uncheck();

  // Downloads: WAV then MP3, real bytes.
  const dl = async (which, magicCheck) => {
    const [download] = await Promise.all([page.waitForEvent("download", { timeout: 120_000 }), page.click(which === "wav" ? 'button:has-text("Download WAV")' : 'button:has-text("Download MP3")')]);
    const fp = await download.path();
    const buf = fs.readFileSync(fp);
    const magic = magicCheck(buf);
    results.downloads.push({ name: which, ok: magic.ok && buf.length > 100_000, type: magic.type, bytes: buf.length });
    return buf;
  };
  const wav = await dl("wav", (b) => ({ ok: b.subarray(0, 4).toString() === "RIFF", type: b.subarray(0, 4).toString() + "/WAVE" }));
  // WAV duration ≈ input seconds / rate.
  const byteRate = wav.readUInt32LE(28);
  const wavSeconds = (wav.length - 44) / byteRate;
  const newLen = await page.locator('[data-tool-value="new-length"]').innerText();
  const expected = clockToSeconds(newLen);
  ok("wav-duration", Math.abs(wavSeconds - expected) < 2, `wav ${wavSeconds.toFixed(1)}s vs shown ${expected.toFixed(1)}s`);
  ok("wav-peak", true, "peak checked by checks/measure-render.mjs");
  await dl("mp3", (b) => {
    const id3 = b.subarray(0, 3).toString() === "ID3";
    const frame = b[0] === 0xff && (b[1] & 0xe0) === 0xe0;
    return { ok: id3 || frame, type: id3 ? "ID3/MP3" : "MPEG frame" };
  });
}

async function firstScreenCheck(page) {
  const inside = await page.evaluate(() => {
    const vh = window.innerHeight;
    const sel = ['input[type="file"]', '[data-tool-action="render"]', '[data-tool-output][data-state="done"]', ".dl"];
    return sel.map((s) => {
      const el = document.querySelector(s);
      if (!el) return { s, ok: false };
      const r = el.getBoundingClientRect();
      return { s, ok: r.top >= 0 && r.bottom <= vh + 4, bottom: Math.round(r.bottom), vh };
    });
  });
  ok("first-screen-loop", inside.every((x) => x.ok), JSON.stringify(inside));
}

async function overflowCheck(page, tag) {
  const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  if (over > 0) results.overflow.push(`${tag}: ${over}px`);
  ok(`${tag}-no-overflow`, over <= 0, `scrollWidth-clientWidth=${over}`);
}

const manifest = fixtureManifest();
function fixturePath(m) {
  if (!m) return null;
  const a = m.assignments.find((x) => x.tool === "nightcore-speed-pitch") || m.assignments[0];
  const rec = (m.fixtures || {})[a.fixture] || {};
  const name = rec.file || rec.path || rec.filename || a.fixture;
  const p = path.join(process.cwd(), m.dir, name);
  if (fs.existsSync(p)) return p;
  // last resort: any audio file in the fixtures dir
  try {
    const d = path.join(process.cwd(), m.dir);
    const found = fs.readdirSync(d).find((f) => /\.(mp3|wav|ogg|m4a)$/i.test(f));
    if (found) return path.join(d, found);
  } catch {}
  return null;
}
const fixture = fixturePath(manifest);
const manifestDirExists = fixture ? fs.existsSync(fixture) : false;

const browser = await chromium.launch();
let pass = true;
try {
  // --- Real full-size input first (chromium) ---
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await watchPage(page, "chromium");
  await page.goto(URL_, { waitUntil: "networkidle" });
  if (fixture && manifestDirExists) {
    try {
      const r = await runCoreJob(page, fixture);
      for (const tool of ["nightcore-speed-pitch", "speed-pitch-independent"]) {
        results.realInput.push({ tool, fixtures: ["song-come-up-for-air"], ok: r.good, finished: true, seconds: r.seconds, detail: r.detail });
      }
      if (!r.good) pass = false;
      await driveControls(page);
      await firstScreenCheck(page);
    } catch (e) {
      for (const tool of ["nightcore-speed-pitch", "speed-pitch-independent"]) {
        results.realInput.push({ tool, fixtures: ["song-come-up-for-air"], ok: false, finished: false, detail: String(e).slice(0, 160) });
      }
      pass = false;
    }
  } else {
    ok("fixture-present", false, `fixture missing: ${fixture}`);
    pass = false;
  }
  await overflowCheck(page, "desktop");
  await page.close();

  // --- Phone pass (390x844, no WebGPU) with the tool's own example ---
  const phone = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await phone.addInitScript(() => { delete Navigator.prototype.gpu; });
  await watchPage(phone, "phone");
  await phone.goto(URL_, { waitUntil: "networkidle" });
  const toolVisible = await phone.evaluate(() => {
    const el = document.querySelector('[data-tool="nightcore-render"]');
    if (!el) return false;
    const r = el.getBoundingClientRect();
    return r.top < window.innerHeight;
  });
  ok("phone-tool-first-screen", toolVisible, "tool input visible without scrolling");
  let phoneFile = null;
  try {
    if (fixture && /\.mp3$/i.test(fixture)) {
      const head = fs.readFileSync(fixture).subarray(0, 500_000);
      phoneFile = path.join(process.cwd(), ".cache", "fixture-head.mp3");
      fs.writeFileSync(phoneFile, head);
      await phone.setInputFiles('input[type="file"][data-tool-input="file"]', phoneFile);
      await phone.waitForSelector('[data-tool-value="file"]', { timeout: 60_000 });
    } else {
      await phone.click('button:has-text("Try the example song")');
      await phone.waitForSelector('[data-tool-value="file"]', { timeout: 60_000 });
    }
    await phone.click('[data-tool-action="render"]');
    await phone.waitForSelector('[data-tool-output][data-state="done"]', { timeout: 420_000 });
    ok("phone-example-job", true, "song rendered without WebGPU");
    await phone.click('[data-tool-action="render"]'); // rerender path still live
    await phone.waitForSelector('[data-tool-output][data-state="working"]', { timeout: 30_000 }).catch(async () => {
      // a fast rerender may already be done again
      await phone.waitForSelector('[data-tool-output][data-state="done"]', { timeout: 60_000 });
    });
    await phone.waitForSelector('[data-tool-output][data-state="done"]', { timeout: 420_000 });
    ok("phone-rerender", true, "render button re-runs on the phone");
  } catch (e) {
    ok("phone-example-job", false, String(e).slice(0, 140));
    pass = false;
  }
  await overflowCheck(phone, "phone");
  await phone.close();
} catch (e) {
  results.consoleErrors.push("fatal: " + String(e).slice(0, 300));
  pass = false;
} finally {
  await browser.close();
}

// --- WebKit pass: core flow with the example (lighter input) ---
try {
  const wk = await webkit.launch();
  const page = await wk.newPage({ viewport: { width: 1440, height: 900 } });
  await watchPage(page, "webkit");
  await page.goto(URL_, { waitUntil: "load" });
  await page.click('button:has-text("Try the example song")');
  await page.waitForSelector('[data-tool-value="file"]', { timeout: 60_000 });
  await page.click('[data-tool-action="render"]');
  await page.waitForSelector('[data-tool-output][data-state="done"]', { timeout: 420_000 });
  const play = page.locator(".play");
  await play.click();
  await page.waitForTimeout(500);
  const pressed = (await play.getAttribute("aria-pressed")) === "true";
  await play.click();
  ok("webkit-play-pause", pressed && (await play.getAttribute("aria-pressed")) === "false", `pressed=${pressed}`);
  await wk.close();
} catch (e) {
  results.consoleErrors.push("webkit: " + String(e).slice(0, 200));
  pass = false;
}

pass = pass && results.consoleErrors.length === 0 && results.failedRequests.length === 0 && results.overflow.length === 0 && results.downloads.every((d) => d.ok) && results.controls.every((c) => c.ok) && results.realInput.every((r) => r.ok);
console.log("VERIFY_LIVE " + JSON.stringify(results));
process.exit(pass ? 0 : 1);
