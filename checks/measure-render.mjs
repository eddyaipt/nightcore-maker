// MEASURE: the rendered WAV's duration equals input/rate and its peak stays
// under 0 dBFS. Uses the tool's own example song on the deployed site.
import { chromium } from "playwright";
import fs from "fs";

const URL_ = process.env.SHIPSITE_URL || "http://localhost:4173/";
const b = await chromium.launch();
const page = await b.newPage({ viewport: { width: 1440, height: 900 } });
await page.goto(URL_, { waitUntil: "networkidle" });
await page.click('button:has-text("Try the example song")');
await page.waitForSelector('[data-tool-value="file"]', { timeout: 60_000 });
await page.click("[data-tool-primary]");
await page.waitForSelector('[data-tool-output][data-state="done"]', { timeout: 180_000 });
const clock = (s) => { const m = /(\d+):(\d+(?:\.\d+)?)/.exec(s); return m ? +m[1] * 60 + +m[2] : NaN; };
const wasS = clock(await page.locator(".fig b").first().innerText());
const newLen = await page.locator('[data-tool-value="new-length"]').innerText();
const newS = clock(newLen);
const rate = Number((await page.locator('[data-tool-value="speed-figure"]').innerText()).replace("×", ""));
const [download] = await Promise.all([page.waitForEvent("download", { timeout: 120_000 }), page.click('button:has-text("Download WAV")')]);
const buf = fs.readFileSync(await download.path());

// parse WAV: 44-byte canonical header (16-bit PCM stereo or mono)
const fmt = buf.readUInt16LE(20);
const channels = buf.readUInt16LE(22);
const sampleRate = buf.readUInt32LE(24);
const byteRate = buf.readUInt32LE(28);
const bytesPerSample = fmt === 1 ? buf.readUInt16LE(34) / 8 : 2;
const dataLen = buf.length - 44;
const seconds = dataLen / byteRate;
let peak = 0;
const frames = Math.floor(dataLen / (bytesPerSample * channels));
for (let i = 0; i < frames; i += 7) {
  for (let c = 0; c < channels; c++) {
    const off = 44 + (i * channels + c) * bytesPerSample;
    const v = bytesPerSample === 2 ? buf.readInt16LE(off) / 32768 : buf.readUInt8(off) / 255 - 0.5;
    peak = Math.max(peak, Math.abs(v));
  }
}
const peakDb = 20 * Math.log10(peak || 1e-9);
await b.close();

const durOk = Math.abs(seconds - newS) < 1.5 && Math.abs(newS - wasS / rate) < 1.5;
const peakOk = peakDb <= -0.1 && peakDb > -60;
console.log(`MEASURE {"name":"render duration","ok":${durOk},"value":${seconds.toFixed(2)},"unit":"s","detail":"input ${wasS.toFixed(1)}s / ${rate}× = ${(wasS / rate).toFixed(1)}s, shown ${newLen}"}`);
console.log(`MEASURE {"name":"render peak","ok":${peakOk},"value":${peakDb.toFixed(2)},"unit":"dBFS","detail":"bounds -60..-0.1, ${sampleRate}Hz ${channels}ch"}`);
process.exit(durOk && peakOk ? 0 : 1);
