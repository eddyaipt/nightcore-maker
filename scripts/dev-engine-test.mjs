import { chromium } from 'playwright';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { Mp3Encoder } from '@breezystack/lamejs';

const ROOT = process.cwd();
const OUT = path.join(ROOT, '.cache');
fs.mkdirSync(OUT, { recursive: true });
const SONG = path.join(OUT, 'fixtures', 'dev-song.mp3');

function makeSong() {
  if (fs.existsSync(SONG)) return SONG;
  fs.mkdirSync(path.dirname(SONG), { recursive: true });
  const sr = 44100;
  const seconds = 200;
  const total = sr * seconds;
  const enc = new Mp3Encoder(2, sr, 192);
  const chunks = [];
  const L = new Int16Array(1152);
  const R = new Int16Array(1152);
  for (let start = 0; start < total; start += 1152) {
    for (let i = 0; i < 1152; i++) {
      const n = start + i;
      const t = n / sr;
      const bar = Math.floor(t / 0.5) % 8;
      const bass = Math.sin(2 * Math.PI * (55 * Math.pow(2, bar / 12)) * t) * 0.35;
      const lead = Math.sin(2 * Math.PI * 440 * Math.pow(2, (bar % 4) / 12) * t) * 0.18;
      const hat = (n % 5512 < 300 ? 1 : 0) * (Math.random() * 2 - 1) * 0.12;
      const v = Math.max(-1, Math.min(1, bass + lead + hat));
      L[i] = Math.round(v * 30000);
      R[i] = Math.round((v * 0.8 + lead * 0.2) * 30000);
    }
    const b = enc.encodeBuffer(L, R);
    if (b && b.length) chunks.push(Buffer.from(b.buffer, b.byteOffset, b.length));
  }
  const f = enc.flush();
  if (f && f.length) chunks.push(Buffer.from(f.buffer, f.byteOffset, f.length));
  fs.writeFileSync(SONG, Buffer.concat(chunks));
  return SONG;
}

const MIME = {
  '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
  '.html': 'text/html; charset=utf-8', '.json': 'application/json', '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.woff2': 'font/woff2', '.ico': 'image/x-icon', '.webp': 'image/webp', '.txt': 'text/plain',
};

function serveDist(port) {
  const dist = path.join(ROOT, 'dist');
  const server = http.createServer((req, res) => {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    const candidates = [
      path.join(dist, p),
      path.join(dist, p, 'index.html'),
      path.join(dist, `${p}.html`),
    ];
    for (const c of candidates) {
      if (fs.existsSync(c) && fs.statSync(c).isFile()) {
        res.writeHead(200, { 'content-type': MIME[path.extname(c)] ?? 'application/octet-stream' });
        fs.createReadStream(c).pipe(res);
        return;
      }
    }
    res.writeHead(404, { 'content-type': 'text/plain' });
    res.end('not found');
  });
  return new Promise((r) => server.listen(port, () => r(server)));
}

function wavDuration(buf) {
  // find 'data' chunk, read frames from blockAlign/sampleRate in 'fmt '
  let fmtAt = buf.indexOf('fmt ');
  const channels = buf.readUInt16LE(fmtAt + 10);
  const sampleRate = buf.readUInt32LE(fmtAt + 12);
  const bits = buf.readUInt16LE(fmtAt + 22);
  const dataAt = buf.indexOf('data');
  const dataSize = buf.readUInt32LE(dataAt + 4);
  const frames = dataSize / (channels * (bits / 8));
  return { seconds: frames / sampleRate, channels, sampleRate, bits };
}

async function main() {
  const song = makeSong();
  let url = process.env.TEST_URL;
  let server = null;
  if (!url) {
    server = await serveDist(Number(process.env.PORT || 4173));
    url = `http://localhost:${process.env.PORT || 4173}/`;
  }
  const browser = await chromium.launch();
  const page = await browser.newPage({ acceptDownloads: true });
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
  const t0 = Date.now();
  await page.setInputFiles('[data-tool-input="song-file"]', song);
  await page.waitForSelector('[data-tool-output], .file-card', { timeout: 30000 });
  const card = await page.locator('[data-tool-output="file-card"], .file-card').first().innerText().catch(() => '');
  console.log('CARD', JSON.stringify(card));
  await page.locator('[data-tool-primary]').first().click();
  await page.waitForSelector('[data-tool-download="wav"]', { timeout: 300000 });
  const seconds = Math.round((Date.now() - t0) / 1000);
  const resultText = await page.locator('[data-tool-output], .result').first().innerText().catch(() => '');
  console.log('RESULT', JSON.stringify(resultText.slice(0, 400)));
  console.log('SECONDS', seconds);
  for (const fmt of ['wav', 'mp3']) {
    const btn = page.locator(`[data-tool-download="${fmt}"]`).first();
    if (!(await btn.count())) { console.log('NO DOWNLOAD', fmt); continue; }
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 180000 }), btn.click()]);
    const file = path.join(OUT, `out.${fmt}`);
    await dl.saveAs(file);
    const buf = fs.readFileSync(file);
    const head = buf.slice(0, 4).toString('latin1');
    let detail = '';
    if (fmt === 'wav') {
      const d = wavDuration(buf);
      detail = `type=${head} bytes=${buf.length} seconds=${d.seconds.toFixed(2)} ${d.sampleRate}Hz ${d.channels}ch ${d.bits}bit`;
    } else {
      detail = `bytes=${buf.length} first=${buf.slice(0, 2).toString('hex')} est_seconds=${(buf.length * 8 / 192000).toFixed(2)}`;
    }
    console.log('DOWNLOAD', fmt, detail);
  }
  // playback
  const play = page.locator('[data-tool-play]').first();
  if (await play.count()) {
    console.log('PLAYLABEL0', await play.getAttribute('aria-label'), await play.innerText().catch(() => ''));
    await play.click();
    await page.waitForTimeout(1200);
    console.log('PLAYING', await page.evaluate(() => {
      const a = document.querySelector('audio');
      return a ? { paused: a.paused, t: a.currentTime, dur: a.duration } : 'no audio';
    }));
    console.log('PLAYLABEL1', await play.getAttribute('aria-label'));
    await play.click();
    await page.waitForTimeout(400);
    console.log('PAUSED', await page.evaluate(() => {
      const a = document.querySelector('audio');
      return a ? { paused: a.paused, t: a.currentTime } : 'no audio';
    }));
  }
  const share = page.locator('[data-tool-share]').first();
  if (await share.count()) {
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }).catch(() => null), share.click()]);
    console.log('SHARELINK', dl ? dl.url() : 'no download', await page.locator('.toast, [role="status"]').first().innerText().catch(() => ''));
  }
  console.log('CONSOLE', JSON.stringify(errors.slice(0, 6)));
  await browser.close();
  if (server) server.close();
}
main().catch((e) => { console.error('FAILED', e.message); process.exit(1); });
