/**
 * Bookzi Video Studio — Generic High-DPI Plate & Isolated DOM Element Extractor (v5.0)
 *
 * Connects to ANY running web app via Chrome CDP and extracts:
 *   1. Crisp full-viewport & full-scroll plates (.cache/plates/*.png)
 *   2. Isolated 2x-Retina DOM UI element crops (.cache/elements/*.png)
 *   3. Exact interactive button coordinates + real captured audio (.cache/manifest.json)
 *
 * Completely app-agnostic: all app-specific routes, auth, mocks, and selectors live in
 * projects/<app>/project.config.mjs.
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import net from 'node:net';

// Zero-dependency RFC-6455 WebSocket client fallback for Node 18/20 (uses global WebSocket on Node 22+)
function connectWebSocket(wsUrl) {
  if (typeof globalThis.WebSocket === 'function') {
    return new Promise((resolve, reject) => {
      const ws = new globalThis.WebSocket(wsUrl);
      ws.onopen = () => resolve(ws);
      ws.onerror = (e) => reject(e);
    });
  }
  return new Promise((resolve, reject) => {
    const u = new URL(wsUrl);
    const key = crypto.randomBytes(16).toString('base64');
    const sock = net.connect(Number(u.port || 80), u.hostname, () => {
      sock.write(
        `GET ${u.pathname}${u.search} HTTP/1.1\r\n` +
        `Host: ${u.host}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n` +
        `Sec-WebSocket-Key: ${key}\r\nSec-WebSocket-Version: 13\r\n\r\n`
      );
    });
    let upgraded = false;
    let buf = Buffer.alloc(0);
    const api = {
      onmessage: null,
      send(str) {
        const payload = Buffer.from(str, 'utf8');
        const mask = crypto.randomBytes(4);
        let header;
        if (payload.length < 126) {
          header = Buffer.from([0x81, 0x80 | payload.length]);
        } else if (payload.length < 65536) {
          header = Buffer.alloc(4);
          header[0] = 0x81; header[1] = 0x80 | 126;
          header.writeUInt16BE(payload.length, 2);
        } else {
          header = Buffer.alloc(10);
          header[0] = 0x81; header[1] = 0x80 | 127;
          header.writeBigUInt64BE(BigInt(payload.length), 2);
        }
        const masked = Buffer.alloc(payload.length);
        for (let i = 0; i < payload.length; i++) masked[i] = payload[i] ^ mask[i & 3];
        sock.write(Buffer.concat([header, mask, masked]));
      },
      close() { try { sock.destroy(); } catch {} },
    };
    sock.on('error', reject);
    sock.on('data', (chunk) => {
      buf = Buffer.concat([buf, chunk]);
      if (!upgraded) {
        const idx = buf.indexOf('\r\n\r\n');
        if (idx === -1) return;
        upgraded = true;
        buf = buf.subarray(idx + 4);
        resolve(api);
      }
      while (buf.length >= 2) {
        const opcode = buf[0] & 0x0f;
        let len = buf[1] & 0x7f;
        let off = 2;
        if (len === 126) { if (buf.length < 4) return; len = buf.readUInt16BE(2); off = 4; }
        else if (len === 127) { if (buf.length < 10) return; len = Number(buf.readBigUInt64BE(2)); off = 10; }
        if (buf.length < off + len) return;
        const payload = buf.subarray(off, off + len);
        buf = buf.subarray(off + len);
        if (opcode === 1 && api.onmessage) api.onmessage({ data: payload.toString('utf8') });
        else if (opcode === 8) sock.end();
      }
    });
  });
}


export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function findChromePath() {
  const candidates = [
    process.env.CHROME_PATH,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
  ].filter(Boolean);
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return 'google-chrome';
}

export class CDPClient {
  constructor(ws) {
    this.ws = ws;
    this.id = 0;
    this.pending = new Map();
    ws.onmessage = (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(JSON.stringify(msg.error)));
        else resolve(msg.result);
      }
    };
  }
  send(method, params = {}) {
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
}

export async function launchHeadlessChrome({ url = 'about:blank', width = 1920, height = 1080, dpr = 1, port = 9300 + Math.floor(Math.random() * 500), profileName = 'vs-cdp' } = {}) {
  const chromePath = findChromePath();
  const userData = path.join(os.tmpdir(), `${profileName}-${Date.now()}`);
  fs.mkdirSync(userData, { recursive: true });

  const chrome = spawn(
    chromePath,
    [
      '--headless=new',
      `--remote-debugging-port=${port}`,
      `--user-data-dir=${userData}`,
      `--window-size=${width},${height}`,
      '--disable-gpu-sandbox',
      '--no-sandbox',
      '--no-first-run',
      '--no-default-browser-check',
      '--hide-scrollbars',
      `--force-device-scale-factor=${dpr}`,
      url,
    ],
    { stdio: 'ignore' },
  );

  let wsUrl = null;
  for (let i = 0; i < 50; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json/list`);
      const list = await res.json();
      const page = list.find((t) => t.type === 'page');
      if (page?.webSocketDebuggerUrl) {
        wsUrl = page.webSocketDebuggerUrl;
        break;
      }
    } catch {}
    await sleep(200);
  }
  if (!wsUrl) {
    chrome.kill();
    throw new Error(`Could not connect to Chrome CDP (${chromePath})`);
  }

  const ws = await connectWebSocket(wsUrl);
  const cdp = new CDPClient(ws);
  await cdp.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: dpr, mobile: false });

  return {
    cdp,
    close: () => {
      try { ws.close(); } catch {}
      try { chrome.kill('SIGKILL'); } catch {}
    },
  };
}

const HIDE_DEV_CSS = `
  nextjs-portal, #__next-build-watcher, [data-nextjs-toast],
  [data-nextjs-dialog-overlay], [data-next-badge-root], [data-nextjs-dev-tools-button] {
    display: none !important; opacity: 0 !important; visibility: hidden !important; pointer-events: none !important;
  }
  * { scroll-behavior: auto !important; }
`;

/**
 * Runs a project's capture plan and populates `.cache/plates/`, `.cache/elements/`, `.cache/audio/`, and `.cache/manifest.json`.
 */
export async function runProjectCapture(projectConfig, projectDir) {
  const cacheDir = path.join(projectDir, '.cache');
  const platesDir = path.join(cacheDir, 'plates');
  const elementsDir = path.join(cacheDir, 'elements');
  const audioDir = path.join(cacheDir, 'audio');
  fs.mkdirSync(platesDir, { recursive: true });
  fs.mkdirSync(elementsDir, { recursive: true });
  fs.mkdirSync(audioDir, { recursive: true });

  const baseUrl = projectConfig.baseUrl || 'http://localhost:3000';
  console.log(`📸 شروع استخراج صفحات و المان‌های واقعی UI از ${baseUrl} ...`);

  const browser = await launchHeadlessChrome({
    url: baseUrl,
    width: 1920,
    height: 1080,
    dpr: 1,
    port: 9226,
    profileName: `vs-cap-${projectConfig.id}`,
  });

  const { cdp } = browser;
  const manifest = {
    projectId: projectConfig.id,
    capturedAt: new Date().toISOString(),
    baseUrl,
    plates: {},
    elements: {},
    points: {},
    audio: {},
  };

  const api = {
    cdp,
    baseUrl,
    manifest,
    async eval(expr) {
      const r = await cdp.send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
      return r?.result?.value;
    },
    async hideDevBadges() {
      await this.eval(`(() => {
        if (document.getElementById('__vs_hide_dev')) return;
        const s = document.createElement('style');
        s.id = '__vs_hide_dev';
        s.textContent = ${JSON.stringify(HIDE_DEV_CSS)};
        document.head.appendChild(s);
      })()`);
    },
    async hookAudio() {
      await this.eval(`(() => {
        if (window.__vs_audio_hooked) return;
        window.__vs_audio_hooked = true;
        window.__vs_audio_log = [];
        const orig = HTMLMediaElement.prototype.play;
        HTMLMediaElement.prototype.play = function (...args) {
          try {
            const src = this.currentSrc || this.src || '';
            if (src) window.__vs_audio_log.push(src);
          } catch {}
          return orig.apply(this, args);
        };
      })()`);
    },
    async saveLastAudio(name) {
      const list = await this.eval(`(() => { const a = window.__vs_audio_log || []; window.__vs_audio_log = []; return a; })()`);
      const url = Array.isArray(list) ? list[list.length - 1] : null;
      if (!url) return null;
      try {
        let buf;
        if (url.startsWith('http://') || url.startsWith('https://')) {
          const res = await fetch(url);
          if (!res.ok) return null;
          buf = Buffer.from(await res.arrayBuffer());
        } else if (url.startsWith('data:audio/')) {
          buf = Buffer.from(url.split(',')[1] || '', 'base64');
        }
        if (buf && buf.length > 500) {
          const ext = url.includes('.wav') ? 'wav' : 'mp3';
          const out = path.join(audioDir, `${name}.${ext}`);
          fs.writeFileSync(out, buf);
          manifest.audio[name] = path.relative(cacheDir, out);
          console.log(`   🔊 audio: ${name}.${ext}`);
          return out;
        }
      } catch (e) {
        console.warn(`   ⚠️ audio capture failed (${name}):`, e.message);
      }
      return null;
    },
    async navigate(route, waitMs = 2000) {
      const fullUrl = route.startsWith('http') ? route : `${baseUrl}${route}`;
      await cdp.send('Page.navigate', { url: fullUrl });
      await sleep(waitMs);
      await this.hideDevBadges();
      await this.hookAudio();
    },
    async waitFor(expr, timeoutMs = 15000) {
      const t0 = Date.now();
      while (Date.now() - t0 < timeoutMs) {
        try {
          if (await this.eval(`(() => { try { return Boolean(${expr}); } catch { return false; } })()`)) return true;
        } catch {}
        await sleep(220);
      }
      return false;
    },
    async setTheme(mode) {
      await this.eval(`(() => {
        if (${JSON.stringify(mode)} === 'dark') {
          document.documentElement.classList.add('dark');
          document.documentElement.style.colorScheme = 'dark';
        } else {
          document.documentElement.classList.remove('dark');
          document.documentElement.style.colorScheme = 'light';
        }
        try { localStorage.setItem('theme', ${JSON.stringify(mode)}); } catch {}
      })()`);
      await sleep(260);
    },
    async capturePlate(name, { fullPage = false, maxHeight = 2400 } = {}) {
      await this.hideDevBadges();
      await sleep(140);
      let params = { format: 'png', fromSurface: true };
      let dims = { width: 1920, height: 1080 };
      if (fullPage) {
        const scrollH = Number(await this.eval(`Math.min(${maxHeight}, Math.max(1080, document.documentElement.scrollHeight))`)) || 1080;
        params = {
          format: 'png',
          fromSurface: true,
          captureBeyondViewport: true,
          clip: { x: 0, y: 0, width: 1920, height: scrollH, scale: 1 },
        };
        dims = { width: 1920, height: scrollH };
      }
      const { data } = await cdp.send('Page.captureScreenshot', params);
      const out = path.join(platesDir, `${name}.png`);
      fs.writeFileSync(out, Buffer.from(data, 'base64'));
      manifest.plates[name] = { file: path.relative(cacheDir, out), ...dims };
      console.log(`   🖼️  plate: ${name}.png (${dims.width}×${dims.height})`);
      return out;
    },
    async captureElement(name, jsSelectorExpr, { pad = 8, scale = 2 } = {}) {
      const box = await this.eval(`(() => {
        const el = (${jsSelectorExpr});
        if (!el) return null;
        el.scrollIntoView({ block: 'center', inline: 'center' });
        const r = el.getBoundingClientRect();
        if (r.width < 12 || r.height < 12) return null;
        return { x: r.left, y: r.top, w: r.width, h: r.height };
      })()`);
      if (!box) {
        console.warn(`   ⚠️ element not found: ${name}`);
        return null;
      }
      await sleep(160);
      const clip = {
        x: Math.max(0, box.x - pad),
        y: Math.max(0, box.y - pad),
        width: Math.min(1920 - Math.max(0, box.x - pad), box.w + pad * 2),
        height: Math.min(1080 - Math.max(0, box.y - pad), box.h + pad * 2),
        scale,
      };
      const { data } = await cdp.send('Page.captureScreenshot', { format: 'png', fromSurface: true, clip });
      const out = path.join(elementsDir, `${name}.png`);
      fs.writeFileSync(out, Buffer.from(data, 'base64'));
      manifest.elements[name] = {
        file: path.relative(cacheDir, out),
        x: Math.round(box.x),
        y: Math.round(box.y),
        w: Math.round(box.w),
        h: Math.round(box.h),
        cx: Math.round(box.x + box.w / 2),
        cy: Math.round(box.y + box.h / 2),
      };
      console.log(`   ✂️  element: ${name}.png (${Math.round(box.w)}×${Math.round(box.h)} @${scale}x)`);
      return manifest.elements[name];
    },
    async recordPoint(name, jsSelectorExpr) {
      const pt = await this.eval(`(() => {
        const el = (${jsSelectorExpr});
        if (!el) return null;
        const r = el.getBoundingClientRect();
        return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2), w: Math.round(r.width), h: Math.round(r.height) };
      })()`);
      if (pt) manifest.points[name] = pt;
      return pt;
    },
  };

  try {
    await sleep(1200);
    if (typeof projectConfig.capturePlan === 'function') {
      await projectConfig.capturePlan(api);
    }
  } finally {
    browser.close();
  }

  const manifestPath = path.join(cacheDir, 'manifest.json');
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));
  console.log(`✅ استخراج کامل شد: ${Object.keys(manifest.plates).length} پلیت و ${Object.keys(manifest.elements).length} المان مجزای UI در ${cacheDir}`);
  return manifest;
}
