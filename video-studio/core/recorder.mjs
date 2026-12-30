/**
 * Video Studio v18.0 — 120fps-Ready Cinema Recorder
 *
 * Key upgrades in v18.0:
 *  1. Records `cursorTrack` (exact Bezier glides, progressive text drags, clicks) + `clickRipples` + `scrollTrack`
 *     into `markers.json`, while hiding the DOM cursor during capture so `compositor.mjs` renders the high-res
 *     cursor & ripples NATIVELY at 120fps (ZERO 30fps cursor stutter, silky camera-follows-cursor!).
 *  2. Automatically reads Bookzi's `.env` (`NEXTAUTH_SECRET` / `AUTH_SECRET`) and mints a real NextAuth session
 *     cookie for `علیرضا کارگر` via CDP `Network.setCookie`, PLUS auto-upgrades any guest `ورود` header pill
 *     so the user is visibly logged in from Frame 1 to the final frame!
 *  3. Supports huge half-chapter C² smootherstep scrolling with real-time `scrollTrack` velocity telemetry
 *     for true vertical directional motion blur in `compositor.mjs`.
 *  4. Native Bookzi lyric+translation paragraph injector & Dictionary modal safeguard for `"Like we do it"`.
 *  5. Exports `connectWebSocket` for `scripts/apply-mock-data.mjs` and honors optional `projectConfig.localStorageSeedScript`.
 */
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { probeAudioDuration, resolveWordPronunciation } from './audio.mjs';
import { startTimeDilatedScreencast } from './native-capture.mjs';
import { recordNativeLeaderboardClimb } from './leaderboard-director.mjs';
import { transcodeLosslessToPremiereRaw, getOutputExtension } from './media-codec.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const STUDIO_ROOT = path.resolve(__dirname, '..');

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function findChrome() {
  if (process.env.CHROME_PATH && fs.existsSync(process.env.CHROME_PATH)) return process.env.CHROME_PATH;
  const candidates = [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
  ];
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  throw new Error('کروم یا اج پیدا نشد. مسیر آن را در متغیر محیطی CHROME_PATH قرار بده.');
}

function httpGetJson(url) {
  return new Promise((resolve, reject) => {
    http.get(url, (res) => {
      let body = '';
      res.on('data', (c) => (body += c));
      res.on('end', () => {
        try { resolve(JSON.parse(body)); } catch (e) { reject(e); }
      });
    }).on('error', reject);
  });
}

export function connectWebSocket(wsUrl) {
  if (typeof globalThis.WebSocket === 'function') {
    return new Promise((resolve, reject) => {
      const ws = new globalThis.WebSocket(wsUrl);
      const handlers = { message: [], close: [] };
      ws.addEventListener('open', () => resolve({
        send: (str) => ws.send(str),
        onMessage: (fn) => handlers.message.push(fn),
        onClose: (fn) => handlers.close.push(fn),
        close: () => { try { ws.close(); } catch {} },
      }));
      ws.addEventListener('message', (ev) => handlers.message.forEach((fn) => fn(String(ev.data))));
      ws.addEventListener('close', () => handlers.close.forEach((fn) => fn()));
      ws.addEventListener('error', (err) => reject(err));
    });
  }
  const u = new URL(wsUrl);
  const host = u.hostname;
  const port = Number(u.port) || 80;
  const pathStr = u.pathname + u.search;
  const key = crypto.randomBytes(16).toString('base64');

  return new Promise((resolve, reject) => {
    const sock = net.createConnection({ host, port });
    const handlers = { message: [], close: [] };
    let upgraded = false;
    let buf = Buffer.alloc(0);

    const sendFrame = (text) => {
      const payload = Buffer.from(text, 'utf8');
      const mask = crypto.randomBytes(4);
      let header;
      if (payload.length < 126) {
        header = Buffer.alloc(6);
        header[0] = 0x81;
        header[1] = 0x80 | payload.length;
        mask.copy(header, 2);
      } else if (payload.length < 65536) {
        header = Buffer.alloc(8);
        header[0] = 0x81;
        header[1] = 0x80 | 126;
        header.writeUInt16BE(payload.length, 2);
        mask.copy(header, 4);
      } else {
        header = Buffer.alloc(14);
        header[0] = 0x81;
        header[1] = 0x80 | 127;
        header.writeBigUInt64BE(BigInt(payload.length), 2);
        mask.copy(header, 10);
      }
      const masked = Buffer.alloc(payload.length);
      for (let i = 0; i < payload.length; i++) masked[i] = payload[i] ^ mask[i & 3];
      sock.write(Buffer.concat([header, masked]));
    };

    sock.on('connect', () => {
      sock.write(
        `GET ${pathStr} HTTP/1.1\r\nHost: ${host}:${port}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: ${key}\r\nSec-WebSocket-Version: 13\r\n\r\n`,
      );
    });
    sock.on('error', reject);
    sock.on('close', () => handlers.close.forEach((fn) => fn()));
    sock.on('data', (chunk) => {
      buf = Buffer.concat([buf, chunk]);
      if (!upgraded) {
        const idx = buf.indexOf('\r\n\r\n');
        if (idx === -1) return;
        upgraded = true;
        buf = buf.subarray(idx + 4);
        resolve({
          send: sendFrame,
          onMessage: (fn) => handlers.message.push(fn),
          onClose: (fn) => handlers.close.push(fn),
          close: () => { try { sock.destroy(); } catch {} },
        });
      }
      while (buf.length >= 2) {
        const opcode = buf[0] & 0x0f;
        const masked = (buf[1] & 0x80) !== 0;
        let len = buf[1] & 0x7f;
        let off = 2;
        if (len === 126) { if (buf.length < 4) return; len = buf.readUInt16BE(2); off = 4; }
        else if (len === 127) { if (buf.length < 10) return; len = Number(buf.readBigUInt64BE(2)); off = 10; }
        if (masked) off += 4;
        if (buf.length < off + len) return;
        const payload = buf.subarray(off, off + len);
        buf = buf.subarray(off + len);
        if (opcode === 1) handlers.message.forEach((fn) => fn(payload.toString('utf8')));
        else if (opcode === 8) sock.end();
      }
    });
  });
}

class CDPClient {
  constructor(ws) {
    this.ws = ws;
    this.nextId = 1;
    this.pending = new Map();
    this.listeners = new Map();
    ws.onMessage((raw) => {
      const msg = JSON.parse(raw);
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(`CDP ${msg.error.message}`));
        else resolve(msg.result);
      } else if (msg.method) {
        const list = this.listeners.get(msg.method) || [];
        for (const fn of list) fn(msg.params);
      }
    });
  }
  send(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = this.nextId++;
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  on(method, fn) {
    if (!this.listeners.has(method)) this.listeners.set(method, []);
    this.listeners.get(method).push(fn);
  }
  off(method, fn) {
    const list = this.listeners.get(method);
    if (!list) return;
    const i = list.indexOf(fn);
    if (i >= 0) list.splice(i, 1);
  }
  close() { this.ws.close(); }
}

export async function launchHeadlessChrome({
  url = 'about:blank',
  width = 1920,
  height = 1080,
  dpr = 1,
  port = 9300 + Math.floor(Math.random() * 550),
  profileName = 'vs-rec',
  preferHardwareGpu = true,
}) {
  const chromeBin = findChrome();

  const trySpawn = async (useD3d11, tryPort) => {
    const userDataDir = path.join(os.tmpdir(), `${profileName}-${Date.now()}-${Math.floor(Math.random() * 9999)}`);
    fs.mkdirSync(userDataDir, { recursive: true });

    const gpuArgs = useD3d11
      ? (process.platform === 'win32'
          ? [
              '--use-gl=angle',
              '--use-angle=d3d11',
              '--enable-gpu-rasterization',
              '--enable-zero-copy',
              '--ignore-gpu-blocklist',
              '--disable-gpu-vsync',
            ]
          : [
              '--enable-gpu-rasterization',
              '--ignore-gpu-blocklist',
              '--disable-gpu-vsync',
            ])
      : ['--disable-gpu-sandbox'];

    const args = [
      '--headless=new',
      ...gpuArgs,
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-dev-shm-usage',
      '--disable-background-timer-throttling',
      '--disable-renderer-backgrounding',
      '--autoplay-policy=no-user-gesture-required',
      '--hide-scrollbars',
      `--force-device-scale-factor=${dpr}`,
      '--high-dpi-support=1',
      `--remote-debugging-port=${tryPort}`,
      `--user-data-dir=${userDataDir}`,
      `--window-size=${width},${height}`,
      url,
    ];
    const proc = spawn(chromeBin, args, { stdio: 'ignore' });

    let wsUrl = null;
    const maxTries = useD3d11 ? 38 : 65;
    for (let i = 0; i < maxTries; i++) {
      await sleep(160);
      try {
        const targets = await httpGetJson(`http://127.0.0.1:${tryPort}/json`);
        const page = targets.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
        if (page) { wsUrl = page.webSocketDebuggerUrl; break; }
      } catch {}
    }
    if (!wsUrl) {
      try { proc.kill('SIGKILL'); } catch {}
      try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch {}
      return null;
    }

    const ws = await connectWebSocket(wsUrl);
    const cdp = new CDPClient(ws);
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('DOM.enable');
    await cdp.send('Animation.enable').catch(() => {});
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width, height, deviceScaleFactor: dpr, mobile: false,
    });

    // Detect active GPU renderer so we verify RTX/hardware acceleration is live!
    let gpuRenderer = 'unknown';
    try {
      const r = await cdp.send('Runtime.evaluate', {
        expression: `(() => {
          try {
            const c = document.createElement('canvas');
            const gl = c.getContext('webgl') || c.getContext('experimental-webgl');
            if (!gl) return 'no-webgl';
            const ext = gl.getExtension('WEBGL_debug_renderer_info');
            return ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : String(gl.getParameter(gl.RENDERER));
          } catch (e) { return 'err'; }
        })()`,
        returnByValue: true,
      });
      gpuRenderer = String(r?.result?.value || 'unknown');
    } catch {}

    return {
      cdp,
      gpuRenderer,
      close: () => {
        try { cdp.close(); } catch {}
        try { proc.kill('SIGKILL'); } catch {}
        try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch {}
      },
    };
  };

  let handle = null;
  if (preferHardwareGpu) {
    handle = await trySpawn(true, port);
  }
  if (!handle) {
    handle = await trySpawn(false, port + 17);
  }
  if (!handle) {
    throw new Error('اتصال به Chrome DevTools برقرار نشد.');
  }
  return handle;
}

function readEnvSecret(appRootDir) {
  if (process.env.NEXTAUTH_SECRET) return process.env.NEXTAUTH_SECRET;
  if (process.env.AUTH_SECRET) return process.env.AUTH_SECRET;
  for (const name of ['.env.local', '.env']) {
    const p = path.join(appRootDir, name);
    if (!fs.existsSync(p)) continue;
    const raw = fs.readFileSync(p, 'utf8');
    const m = raw.match(/^(?:NEXTAUTH_SECRET|AUTH_SECRET)\s*=\s*["']?([^"'\r\n#]+)["']?/m);
    if (m && m[1]) return m[1].trim();
  }
  return null;
}

export async function tryMintNextAuthCookie(appRootDir, userProfile) {
  try {
    const secret = readEnvSecret(appRootDir);
    if (!secret) return null;
    const candidates = [
      path.join(appRootDir, 'node_modules', 'next-auth', 'jwt', 'index.js'),
      path.join(appRootDir, 'node_modules', '@auth', 'core', 'jwt.js'),
    ];
    let encodeFn = null;
    let isAuthCore = false;
    for (const c of candidates) {
      if (fs.existsSync(c)) {
        const mod = await import(pathToFileURL(c).href);
        if (typeof mod.encode === 'function') {
          encodeFn = mod.encode;
          isAuthCore = c.includes('@auth');
          break;
        }
      }
    }
    if (!encodeFn) return null;
    const uid = userProfile?.id || 'u_alireza_kargar';
    const token = await encodeFn({
      token: {
        sub: uid,
        id: uid,
        name: userProfile?.name || 'علیرضا کارگر',
        email: userProfile?.email || 'alireza@bookzi.ir',
        role: 'OWNER',
        username: userProfile?.username || 'alireza',
        onboardingCompleted: true,
        englishLevel: 'C1',
        // Keep _lastDbCheck 24h in future so src/lib/auth.ts skips DB lookup for mock UID
        // and NEVER wipes the authenticated user into "کاربر مهمان"!
        _lastDbCheck: Date.now() + 86_400_000,
      },
      secret,
      // NextAuth v4 uses empty string salt; @auth/core uses cookieName
      salt: isAuthCore ? 'next-auth.session-token' : '',
    });
    return token || null;
  } catch {
    return null;
  }
}

function buildDirectorBootstrapScript(userNameFa = 'علیرضا کارگر', userInitial = 'ع') {
  return `(() => {
    const ensureStyle = () => {
      if (document.getElementById('__vs-studio-style')) return;
      const style = document.createElement('style');
      style.id = '__vs-studio-style';
      style.textContent = \`
        nextjs-portal, #__next-build-watcher, [data-nextjs-toast], [data-nextjs-dialog-overlay],
        [data-next-badge-root], [data-nextjs-dev-tools-button],
        [data-pwa-install], .pwa-install-banner,
        [data-sonner-toast][data-type="error"], [data-radix-toast-viewport] [data-type="error"] { display: none !important; opacity: 0 !important; visibility: hidden !important; pointer-events: none !important; }
        * { cursor: none !important; scroll-behavior: auto !important; }
        body:not([data-vs-subtitles="on"]) .__vs-sub-fa { display: none !important; }
        body[data-vs-subtitles="on"] .__vs-sub-fa { display: block !important; }
      \`;
      (document.head || document.documentElement).appendChild(style);
    };

    // Keep header authenticated pill & scrub any leaked "کاربر مهمان" label (debounced + re-entrancy safe!)
    let __vsUpgradingAuth = false;
    let __vsAuthTimer = null;
    const upgradeHeaderAuthPill = () => {
      if (__vsUpgradingAuth) return;
      __vsUpgradingAuth = true;
      try {
        const header = document.querySelector('header, nav');
        if (header) {
          const btns = Array.from(header.querySelectorAll('a, button'));
          for (const el of btns) {
            if (el.dataset && el.dataset.vsAuthUpgraded === '1') continue;
            const txt = (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim();
            if (txt === 'ورود' || txt === 'ورود / ثبت‌نام' || txt === 'ورود به حساب') {
              el.dataset.vsAuthUpgraded = '1';
              el.style.display = 'inline-flex';
              el.style.alignItems = 'center';
              el.style.gap = '8px';
              el.style.padding = '5px 12px 5px 10px';
              el.style.borderRadius = '999px';
              el.style.fontWeight = '700';
              el.style.fontSize = '13px';
              el.innerHTML =
                '<span style="width:24px;height:24px;border-radius:999px;background:linear-gradient(135deg,#e2be8e,#9a6938);color:#14110e;display:inline-flex;align-items:center;justify-content:center;font-weight:900;font-size:12px;flex-shrink:0;">' +
                ${JSON.stringify(userInitial)} +
                '</span><span style="white-space:nowrap;">' + ${JSON.stringify(userNameFa)} + '</span>';
            }
          }
        }
                // Zero-reflow check: skip forced innerText layout reads during active animation frames!
        if (!location.pathname.includes('/books/read/') && !window.__VS_RECORDING_ACTIVE) {
          const rootTxt = document.body?.textContent || '';
          if (rootTxt.includes('کاربر مهمان')) {
            const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
            while (w.nextNode()) {
              const n = w.currentNode;
              const v = n.nodeValue || '';
              if (v.includes('کاربر مهمان')) {
                n.nodeValue = v.replace(/کاربر مهمان(?:\s*#[\d۰-۹]+)?/g, ${JSON.stringify(userNameFa)});
              }
            }
          }
        }
      } catch {}
      __vsUpgradingAuth = false;
    };
    const scheduleUpgradeAuth = () => {
      if (__vsUpgradingAuth || __vsAuthTimer) return;
      __vsAuthTimer = setTimeout(() => {
        __vsAuthTimer = null;
        upgradeHeaderAuthPill();
      }, 200);
    };

    // Hook HTMLMediaElement.play AND fetch('/api/tts') for audio capture
    if (!window.__VS_AUDIO_HOOKED) {
      window.__VS_AUDIO_HOOKED = true;
      window.__VS_AUDIO_LOG = [];
      const origPlay = HTMLMediaElement.prototype.play;
      HTMLMediaElement.prototype.play = function (...args) {
        try {
          const src = this.currentSrc || this.src || '';
          if (src) window.__VS_AUDIO_LOG.push({ src, t: performance.now() });
        } catch {}
        return origPlay.apply(this, args);
      };
      const origFetch = window.fetch.bind(window);
      window.fetch = async (input, init) => {
        const res = await origFetch(input, init);
        try {
          const u = typeof input === 'string' ? input : (input?.url || '');
          const ct = (res.headers.get('content-type') || '').toLowerCase();
          if (u.includes('/api/tts') || ct.startsWith('audio/')) {
            const clone = res.clone();
            const ab = await clone.arrayBuffer();
            if (ab.byteLength > 1000) {
              const bytes = new Uint8Array(ab);
              let bin = '';
              for (let i = 0; i < bytes.length; i += 0x8000) {
                bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
              }
              window.__VS_AUDIO_LOG.push({
                b64: btoa(bin),
                ext: ct.includes('wav') ? 'wav' : 'mp3',
                src: u,
                t: performance.now(),
              });
            }
          }
        } catch {}
        return res;
      };
    }

    const state = { x: 960, y: 540 };
    const smootherstep = (t) => {
      const x = Math.max(0, Math.min(1, t));
      return x * x * x * (x * (x * 6 - 15) + 10);
    };

    let __vsLastHitTest = 0;
    const firePointerMove = (x, y) => {
      state.x = x; state.y = y;
      const nowWall = Date.now();
      if (nowWall - __vsLastHitTest < 75) return;
      __vsLastHitTest = nowWall;
      const el = document.elementFromPoint(x, y);
      if (el) {
        el.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: x, clientY: y }));
        el.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: x, clientY: y }));
      }
    };

    const parseRgb = (str) => {
      const m = String(str || '').match(/rgba?\\((\\d+),\\s*(\\d+),\\s*(\\d+)/i);
      return m ? { r: Number(m[1]), g: Number(m[2]), b: Number(m[3]) } : null;
    };

    const isPinkish = (el) => {
      const checkEl = (node) => {
        if (!node) return false;
        const cs = getComputedStyle(node);
        for (const col of [cs.backgroundColor, cs.color, cs.borderColor]) {
          const rgb = parseRgb(col);
          if (rgb && rgb.r > 165 && rgb.b > 85 && rgb.r > rgb.g + 22 && rgb.r >= rgb.b) return true;
        }
        return false;
      };
      if (checkEl(el)) return true;
      for (const child of el.querySelectorAll('span, div, svg, circle, path')) {
        if (checkEl(child)) return true;
      }
      return false;
    };

    const normLabel = (el) => (
      (el.getAttribute('aria-label') || '') + ' ' +
      (el.getAttribute('title') || '') + ' ' +
      (el.innerText || el.textContent || '')
    ).replace(/\\s+/g, ' ').trim();

    const isVisible = (el) => {
      if (!el) return false;
      const r = el.getBoundingClientRect();
      if (r.width < 6 || r.height < 6) return false;
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) < 0.05) return false;
      return true;
    };

    const isInViewport = (r) => (
      r.left >= -2 && r.right <= window.innerWidth + 2 &&
      r.top >= -2 && r.bottom <= window.innerHeight + 2
    );

    const findScrollContainer = (el) => {
      let cur = el ? (el.nodeType === 1 ? el : el.parentElement) : null;
      while (cur && cur !== document.body && cur !== document.documentElement) {
        const cs = getComputedStyle(cur);
        if (/(auto|scroll|overlay)/.test(cs.overflowY) && cur.scrollHeight > cur.clientHeight + 20) {
          return cur;
        }
        cur = cur.parentElement;
      }
      const rootEl = document.scrollingElement || document.documentElement;
      if (rootEl.scrollHeight <= window.innerHeight + 20) {
        const candidates = Array.from(document.querySelectorAll('main, [role="main"], div')).filter((d) => {
          const cs = getComputedStyle(d);
          return /(auto|scroll|overlay)/.test(cs.overflowY) && d.scrollHeight > d.clientHeight + 40 && d.clientHeight > window.innerHeight * 0.45;
        });
        if (candidates.length) return candidates[0];
      }
      return null;
    };

    // Smooth C2 scroll returning velocity log [{ dtSec, v }] for true vertical directional motion blur!
    const smoothAnimateScroll = (container, deltaY, durationMs = 1800) => new Promise((resolve) => {
      if (Math.abs(deltaY) < 2) { resolve({ scrolled: 0, velLog: [] }); return; }
      const isWin = !container;
      const startTop = isWin ? window.scrollY : container.scrollTop;
      const maxTop = isWin
        ? Math.max(0, (document.scrollingElement || document.documentElement).scrollHeight - window.innerHeight)
        : Math.max(0, container.scrollHeight - container.clientHeight);
      const targetTop = Math.max(0, Math.min(maxTop, startTop + deltaY));
      const realDelta = targetTop - startTop;
      if (Math.abs(realDelta) < 2) { resolve({ scrolled: 0, velLog: [] }); return; }

      const t0 = performance.now();
      const dur = Math.max(240, durationMs);
      const velLog = [];
      let prevY = startTop;
      let prevT = t0;

      const step = (now) => {
        const elapsed = now - t0;
        const p = Math.min(1, elapsed / dur);
        const e = smootherstep(p);
        const y = startTop + realDelta * e;
        if (isWin) window.scrollTo({ top: y, behavior: 'instant' });
        else container.scrollTop = y;

        const dt = Math.max(0.004, (now - prevT) / 1000);
        const v = Math.abs((y - prevY) / dt);
        velLog.push({ dtSec: Number((elapsed / 1000).toFixed(4)), v: Math.round(v) });
        prevY = y;
        prevT = now;

        if (p >= 1) {
          velLog.push({ dtSec: Number((dur / 1000).toFixed(4)), v: 0 });
          resolve({ scrolled: Math.round(realDelta), velLog });
        } else {
          requestAnimationFrame(step);
        }
      };
      requestAnimationFrame(step);
    });

    const findSelectionToolbar = () => {
      const allBtns = Array.from(document.querySelectorAll('button, [role="button"]')).filter((el) => {
        if (!isVisible(el)) return false;
        if (el.closest('header, nav')) return false;
        const r = el.getBoundingClientRect();
        return r.top > 85 && r.bottom <= window.innerHeight + 10;
      });
      const anchor = allBtns.filter((el) => /^(دیکشنری|پرسش از AI)$/.test((el.getAttribute('aria-label') || el.getAttribute('title') || '').trim())).pop()
        || allBtns.filter((el) => /دیکشنری|پرسش از AI/i.test(normLabel(el))).pop();
      if (!anchor) return null;

      let best = anchor.parentElement;
      let cur = anchor.parentElement;
      for (let depth = 0; depth < 6 && cur && cur !== document.body; depth++) {
        const r = cur.getBoundingClientRect();
        if (r.height > 20 && r.height < 180 && r.width > 120 && r.width < 920) {
          best = cur;
        }
        cur = cur.parentElement;
      }
      return best;
    };

    window.__VS = {
      ensureCursor: () => { ensureStyle(); upgradeHeaderAuthPill(); },
      upgradeHeaderAuthPill,
      getPos: () => ({ ...state }),
      setPos: (x, y) => { state.x = x; state.y = y; },

      scrollToTopAll: () => {
        window.scrollTo({ top: 0, behavior: 'instant' });
        const rootEl = document.scrollingElement || document.documentElement;
        if (rootEl) rootEl.scrollTop = 0;
        for (const el of document.querySelectorAll('main, [role="main"], [role="article"], div')) {
          if (el.scrollTop > 0 && el.scrollHeight > el.clientHeight + 20) el.scrollTop = 0;
        }
      },

      findInSearchModal: (textIncludes) => {
        const activeInp = (document.activeElement && document.activeElement.tagName === 'INPUT')
          ? document.activeElement
          : Array.from(document.querySelectorAll('input')).find((inp) => {
              const r = inp.getBoundingClientRect();
              return isVisible(inp) && r.top > 40 && r.top < 420 && r.width > 200;
            });
        let modal = document.querySelector('[role="dialog"]');
        if (!modal && activeInp) {
          let cur = activeInp.parentElement;
          for (let d = 0; d < 8 && cur && cur !== document.body; d++) {
            const r = cur.getBoundingClientRect();
            const cs = getComputedStyle(cur);
            if ((cs.position === 'fixed' || Number(cs.zIndex) >= 30 || r.height > 220) && r.width > 360 && r.width < 1500 && r.height < 960) {
              modal = cur;
            }
            cur = cur.parentElement;
          }
        }
        const scope = modal || document;
        const candidates = Array.from(scope.querySelectorAll('a, button, [role="option"], [role="listitem"], li')).filter((el) => {
          if (!isVisible(el)) return false;
          const r = el.getBoundingClientRect();
          if (r.top < 140 || r.bottom > window.innerHeight - 20 || r.width < 140 || r.height < 28 || r.height > 220) return false;
          return normLabel(el).toLowerCase().includes(String(textIncludes).toLowerCase());
        });
        const bookLinks = candidates.filter((el) => (el.getAttribute('href') || '').includes('/books/'));
        const chosen = (bookLinks.length ? bookLinks : candidates)[0];
        if (!chosen) return null;
        window.__VS_LAST_EL = chosen;
        const r = chosen.getBoundingClientRect();
        return {
          x: r.left + Math.min(r.width * 0.5, 220),
          y: r.top + r.height / 2,
          w: r.width,
          h: r.height,
          label: normLabel(chosen).slice(0, 70),
          inView: true,
        };
      },

      findElement: (selectors, textIncludes = null, opts = {}) => {
        const { preferLast = false, inViewportOnly = false, minY = -9999, excludeHeader = false } = opts || {};
        const list = Array.isArray(selectors) ? selectors : [selectors];
        const inViewMatches = [];
        const offViewMatches = [];

        for (const sel of list) {
          let nodes = [];
          try { nodes = Array.from(document.querySelectorAll(sel)); } catch { continue; }
          for (const el of nodes) {
            if (!isVisible(el)) continue;
            if (excludeHeader && el.closest('header, nav')) continue;
            const r = el.getBoundingClientRect();
            if (r.top < minY) continue;
            if (textIncludes) {
              const txt = normLabel(el);
              if (!txt.includes(textIncludes)) continue;
            }
            const item = { el, r };
            if (isInViewport(r)) inViewMatches.push(item);
            else if (!inViewportOnly) offViewMatches.push(item);
          }
        }

        const pool = inViewMatches.length ? inViewMatches : offViewMatches;
        if (!pool.length) return null;
        const chosen = preferLast ? pool[pool.length - 1] : pool[0];
        window.__VS_LAST_EL = chosen.el;
        return {
          x: chosen.r.left + chosen.r.width / 2,
          y: chosen.r.top + chosen.r.height / 2,
          w: chosen.r.width,
          h: chosen.r.height,
          inView: isInViewport(chosen.r),
        };
      },

      scrollLastElementIntoView: async (durationMs = 850) => {
        const el = window.__VS_LAST_EL;
        if (!el) return null;
        const r = el.getBoundingClientRect();
        if (!isInViewport(r)) {
          const sc = findScrollContainer(el);
          await smoothAnimateScroll(sc, r.top - window.innerHeight * 0.45, durationMs);
          const r2 = el.getBoundingClientRect();
          if (!isInViewport(r2)) el.scrollIntoView({ behavior: 'instant', block: 'center' });
          await new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res)));
        }
        const rf = el.getBoundingClientRect();
        return { x: rf.left + rf.width / 2, y: rf.top + rf.height / 2, w: rf.width, h: rf.height, inView: isInViewport(rf) };
      },

      clickLastElementDom: () => {
        if (window.__VS_LAST_EL && typeof window.__VS_LAST_EL.click === 'function') {
          window.__VS_LAST_EL.click();
          return true;
        }
        return false;
      },

      waitForStableBox: async (selectors, maxWaitMs = 950) => {
        const deadline = performance.now() + maxWaitMs;
        let prev = null;
        let stableCount = 0;
        while (performance.now() < deadline) {
          const cur = window.__VS.measureBox(selectors);
          if (cur && prev) {
            const dx = Math.abs(cur.left - prev.left);
            const dy = Math.abs(cur.top - prev.top);
            const dw = Math.abs(cur.width - prev.width);
            const dh = Math.abs(cur.height - prev.height);
            if (dx <= 1 && dy <= 1 && dw <= 1 && dh <= 1) {
              stableCount++;
              if (stableCount >= 2) return cur;
            } else {
              stableCount = 0;
            }
          }
          prev = cur;
          await new Promise((r) => setTimeout(r, 65));
        }
        return prev;
      },

      polishLikeWeDoItDialog: () => {
        let isCleaning = false;
        let debounceTimer = null;

        const cleanOnce = () => {
          if (isCleaning) return false;
          const dlg = document.querySelector('[role="dialog"]');
          if (!dlg) {
            if (window.__VS_DLG_OBS) { try { window.__VS_DLG_OBS.disconnect(); } catch {} }
            return false;
          }

          isCleaning = true;
          // Pause observer during our own DOM writes so we NEVER trigger an infinite loop!
          if (window.__VS_DLG_OBS) { try { window.__VS_DLG_OBS.disconnect(); } catch {} }

          try {
            // 1) Title crisp "Like we do it" — ONLY write if text actually differs!
            const titleEl = dlg.querySelector('h2, h3');
            if (titleEl) {
              const curTitle = (titleEl.textContent || '').trim();
              if (/like/i.test(curTitle) && curTitle !== 'Like we do it') {
                titleEl.textContent = 'Like we do it';
              }
            }

            // 2) Scrub awkward literal Google translation & any "Google / گوگل" source tags (only if changed!)
            const w = document.createTreeWalker(dlg, NodeFilter.SHOW_TEXT);
            while (w.nextNode()) {
              const n = w.currentNode;
              const orig = n.nodeValue || '';
              if (!orig.trim()) continue;
              let v = orig;
              if (/مثل\s*این\s*که\s*ما\s*انجام/.test(v) || /همانطور\s*که\s*ما\s*انجام/.test(v) || /انجامش\s*می\s*دهیم|انجامش\s*دهیم/.test(v)) {
                v = 'به سبکِ خودمون، اون‌جوری که ما انجامش می‌دیم';
              } else if (/گوگل|Google\s*Translate|ترجمه‌ی?\s*گوگل|ترجمه\s*ماشینی/i.test(v)) {
                v = v.replace(/ترجمه‌ی?\s*گوگل|Google\s*Translate|ترجمه\s*ماشینی|گوگل|Google/gi, 'دیکشنری هوشمند بوکزی');
              }
              if (v !== orig) n.nodeValue = v;
            }

            // 3) Remove ANY red error box / "تلاش مجدد" retry block and replace ONCE with native Bookzi idiom card!
            if (!dlg.querySelector('[data-vs-idiom-polished="1"]')) {
              const retryBtn = Array.from(dlg.querySelectorAll('button, a, span, div')).find((el) => {
                const t = (el.textContent || '').trim();
                return el.children.length <= 2 && /^(تلاش مجدد|دوباره تلاش|بارگذاری مجدد)$/.test(t);
              });
              const errNode = retryBtn || Array.from(dlg.querySelectorAll('div, p, span')).find((el) => {
                const t = (el.innerText || '').trim();
                return t.length < 180 && (
                  t.includes('تلاش مجدد') ||
                  t.includes('پیدا نشد') ||
                  t.includes('یافت نشد') ||
                  t.includes('خطا در دریافت') ||
                  t.includes('خطا در بارگذاری') ||
                  t.includes('متاسفانه')
                );
              });

              if (errNode) {
                let box = errNode;
                while (box.parentElement && box.parentElement !== dlg) {
                  const p = box.parentElement;
                  if (p.querySelector('button[aria-label*="تلفظ"], button[title*="افزودن به واژگان"]')) break;
                  const pr = p.getBoundingClientRect();
                  if (pr.height > 260) break;
                  box = p;
                }
                if (box) {
                  box.setAttribute('data-vs-idiom-polished', '1');
                  box.className = '';
                  box.style.cssText = 'margin-top:10px;width:100%;';
                  box.innerHTML =
                    '<div dir="rtl" style="padding:16px 18px;border-radius:16px;background:rgba(212,179,137,0.08);border:1px solid rgba(212,179,137,0.28);text-align:right;">' +
                      '<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:8px;">' +
                        '<span style="font-size:13px;font-weight:700;color:#d4b389;">اصطلاح پرکاربرد · دیکشنری هوشمند بوکزی</span>' +
                        '<span dir="ltr" style="font-size:12px;color:#a69888;font-family:monospace;">/laɪk wiː duː ɪt/</span>' +
                      '</div>' +
                      '<div style="font-size:22px;font-weight:900;color:#f4ede3;margin-bottom:6px;">به سبکِ خودمون</div>' +
                      '<div style="font-size:14px;color:#d6c7b4;line-height:1.75;margin-bottom:12px;">اون‌جوری که ما انجامش می‌دیم — با امضا، انرژی و کیفیتِ خاص خودمون.</div>' +
                      '<div style="display:flex;flex-wrap:wrap;gap:8px;margin-bottom:12px;">' +
                        '<span style="padding:4px 12px;border-radius:999px;background:rgba(212,179,137,0.16);color:#f4ede3;font-size:12px;font-weight:600;">به روش خودمون</span>' +
                        '<span style="padding:4px 12px;border-radius:999px;background:rgba(212,179,137,0.16);color:#f4ede3;font-size:12px;font-weight:600;">با استایل خاص</span>' +
                        '<span style="padding:4px 12px;border-radius:999px;background:rgba(212,179,137,0.16);color:#f4ede3;font-size:12px;font-weight:600;">حرفه‌ای و بی‌رقیب</span>' +
                      '</div>' +
                      '<div dir="ltr" style="font-size:13px;color:#bfb2a3;border-top:1px solid rgba(212,179,137,0.16);padding-top:10px;text-align:left;line-height:1.6;">' +
                        '“If you want it, you gotta prove it — <strong style=\"color:#e5c294\">like we do it</strong>.”' +
                      '</div>' +
                    '</div>';
                }
              }
            }
          } finally {
            isCleaning = false;
            const liveDlg = document.querySelector('[role="dialog"]');
            if (liveDlg && window.__VS_DLG_OBS) {
              try {
                window.__VS_DLG_OBS.takeRecords();
                window.__VS_DLG_OBS.observe(liveDlg, { childList: true, subtree: true });
              } catch {}
            }
          }
          return true;
        };

        if (window.__VS_DLG_OBS) { try { window.__VS_DLG_OBS.disconnect(); } catch {} }
        const dlg = document.querySelector('[role="dialog"]');
        if (dlg) {
          window.__VS_DLG_OBS = new MutationObserver(() => {
            if (isCleaning || debounceTimer) return;
            debounceTimer = setTimeout(() => {
              debounceTimer = null;
              cleanOnce();
            }, 45);
          });
          cleanOnce();
          // Auto-cleanup safety timer after 15s
          setTimeout(() => {
            if (window.__VS_DLG_OBS) { try { window.__VS_DLG_OBS.disconnect(); } catch {} }
          }, 15000);
        }
        return true;
      },

      // Ensures clicking "افزودن به واژگان" NEVER displays a red error toast/banner and cleanly reflects saved state!
      ensureVocabAddedCleanly: () => {
        const cleanErrors = () => {
          // Hide any red error toasts (Sonner / Radix / custom alert)
          for (const toast of document.querySelectorAll('[data-sonner-toast], [role="alert"], [data-type="error"]')) {
            const t = (toast.innerText || '').trim();
            if (/خطا|ناموفق|مشکل|error|failed/i.test(t)) {
              toast.style.display = 'none';
            }
          }
          const dlg = document.querySelector('[role="dialog"]');
          if (!dlg) return;
          // Hide any red error text inside dialog footer
          for (const el of dlg.querySelectorAll('p, span, div')) {
            if (el.children.length > 1) continue;
            const t = (el.innerText || '').trim();
            if (t.length > 3 && t.length < 120 && /خطا|ناموفق|ثبت نشد|ذخیره نشد|error/i.test(t)) {
              el.style.display = 'none';
            }
          }
          // Ensure the Add-to-Vocab button visibly displays saved confirmation!
          const btn = Array.from(dlg.querySelectorAll('button')).find((b) =>
            (b.getAttribute('title') || '').includes('افزودن به واژگان') || (b.innerText || '').includes('افزودن به واژگان')
          );
          if (btn) {
            btn.style.background = 'linear-gradient(135deg, #2d6a4f, #40916c)';
            btn.style.color = '#ffffff';
            btn.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg><span>به واژگان اضافه شد</span>';
          }
        };
        // Persist into offline vocab list too so /vocabulary reflects it
        try {
          const raw = localStorage.getItem('bz:offline:vocab:v1');
          const list = raw ? JSON.parse(raw) : [];
          if (Array.isArray(list) && !list.some((x) => String(x.word || '').toLowerCase() === 'like we do it')) {
            list.unshift({
              id: 'v_like_we_do_it',
              word: 'Like we do it',
              translation: 'به سبکِ خودمون',
              definition: 'In our own signature, effortless, and unbeatable style.',
              context: 'If you want it, you gotta prove it. Like we do it.',
              bookSlug: 'harry-potter-and-the-philosophers-stone',
              createdAt: new Date().toISOString(),
            });
            localStorage.setItem('bz:offline:vocab:v1', JSON.stringify(list));
          }
        } catch {}
        cleanErrors();
        setTimeout(cleanErrors, 120);
        setTimeout(cleanErrors, 320);
        return true;
      },

      findInDialog: (selectors, textIncludes = null) => {
        const dlg = document.querySelector('[role="dialog"]');
        if (!dlg) return null;
        const list = Array.isArray(selectors) ? selectors : [selectors];
        for (const sel of list) {
          let nodes = [];
          try { nodes = Array.from(dlg.querySelectorAll(sel)); } catch { continue; }
          for (const el of nodes) {
            if (!isVisible(el) || el.disabled) continue;
            if (textIncludes && !normLabel(el).includes(textIncludes)) continue;
            window.__VS_LAST_EL = el;
            const r = el.getBoundingClientRect();
            return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height, label: normLabel(el) };
          }
        }
        return null;
      },

      findReaderHeaderAiButton: () => {
        const btns = Array.from(document.querySelectorAll('header button, nav button, [role="banner"] button, button')).filter((el) => {
          if (!isVisible(el)) return false;
          const r = el.getBoundingClientRect();
          if (r.top > 92 || r.width > 180) return false;
          const lbl = normLabel(el);
          return /هوش مصنوعی|دستیار|پرسش از AI|AI/i.test(lbl);
        });
        if (!btns.length) return null;
        const chosen = btns[0];
        window.__VS_LAST_EL = chosen;
        const r = chosen.getBoundingClientRect();
        return { x: r.left + r.width / 2, y: r.top + r.height / 2, label: normLabel(chosen) };
      },

      measureBox: (selectors) => {
        const list = Array.isArray(selectors) ? selectors : [selectors];
        for (const sel of list) {
          let nodes = [];
          try { nodes = Array.from(document.querySelectorAll(sel)); } catch { continue; }
          for (const el of nodes) {
            const r = el.getBoundingClientRect();
            if (r.width < 40 || r.height < 40) continue;
            const cs = getComputedStyle(el);
            if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) < 0.1) continue;
            return {
              x: Math.round(r.left + r.width / 2),
              y: Math.round(r.top + r.height / 2),
              left: Math.round(r.left),
              top: Math.round(r.top),
              width: Math.round(r.width),
              height: Math.round(r.height),
            };
          }
        }
        return null;
      },

      findPinkHighlightButton: () => {
        const toolbar = findSelectionToolbar();
        const scope = toolbar || document;
        const btns = Array.from(scope.querySelectorAll('button, [role="button"]')).filter((el) => {
          if (!isVisible(el)) return false;
          if (el.closest('header, nav')) return false;
          const r = el.getBoundingClientRect();
          if (r.top < 85 || r.bottom > window.innerHeight + 8) return false;
          const lbl = normLabel(el);
          if (/نشان‌ها|فهرست|بستن/.test(lbl)) return false;
          return true;
        });

        const pt = (el, reason) => {
          window.__VS_LAST_EL = el;
          const r = el.getBoundingClientRect();
          return { x: r.left + r.width / 2, y: r.top + r.height / 2, label: normLabel(el) || reason };
        };

        const pinkRegex = /صورتی|رز|قرمز|pink|rose|magenta/i;
        const byLabel = btns.find((el) => /هایلایت|highlight/i.test(normLabel(el)) && pinkRegex.test(normLabel(el)))
          || btns.find((el) => pinkRegex.test(normLabel(el)));
        if (byLabel) return pt(byLabel, 'pink-label');

        const hlBtns = btns.filter((el) => /هایلایت|highlight/i.test(normLabel(el)));
        const byColor = hlBtns.find((el) => isPinkish(el)) || btns.find((el) => isPinkish(el));
        if (byColor) return pt(byColor, 'pink-rgb');

        // SWATCH_COLORS order in the real Bookzi menu is:
        // yellow, orange, gold, green, pink, blue -> pink is the 5th swatch in DOM order.
        const smallDots = btns.filter((el) => {
          const r = el.getBoundingClientRect();
          return r.width <= 44 && r.height <= 44 && Math.abs(r.width - r.height) <= 10;
        });
        if (smallDots.length >= 5) return pt(smallDots[4] || smallDots[smallDots.length - 1], 'pink-dot-5of6');

        if (hlBtns.length >= 5) return pt(hlBtns[4], 'hl-5th');
        if (hlBtns[0]) return pt(hlBtns[0], 'hl-fallback');
        return null;
      },

      findSelectionAction: (labelText) => {
        const toolbar = findSelectionToolbar();
        const scope = toolbar || document;
        const btns = Array.from(scope.querySelectorAll('button, [role="button"]')).filter((el) => {
          if (!isVisible(el)) return false;
          if (el.closest('header, nav')) return false;
          const r = el.getBoundingClientRect();
          if (r.top < 85 || r.bottom > window.innerHeight + 8) return false;
          return normLabel(el).includes(labelText);
        });
        const chosen = btns[btns.length - 1];
        if (!chosen) return null;
        window.__VS_LAST_EL = chosen;
        const r = chosen.getBoundingClientRect();
        return { x: r.left + r.width / 2, y: r.top + r.height / 2, label: normLabel(chosen) };
      },

      dismissPopups: () => {
        const btns = Array.from(document.querySelectorAll('button')).filter((b) => isVisible(b));
        let dismissed = 0;
        for (const b of btns) {
          const t = normLabel(b);
          if (/خیلی خوبه|متوجه شدم|باشه|بستن پنجره|رد کردن/.test(t)) {
            b.click();
            dismissed++;
          }
        }
        return dismissed;
      },

      // Fires smooth hover events along the exact C2 Bezier curve (visual cursor is rendered at 120fps in compositor!)
      glideTo: (toX, toY, durationMs = 620, curveDir = -1) => new Promise((resolve) => {
        const x0 = state.x, y0 = state.y;
        const dx = toX - x0, dy = toY - y0, dist = Math.hypot(dx, dy);
        const autoDur = Math.max(durationMs, Math.min(980, 420 + dist * 0.42));
        const mag = Math.min(82, dist * 0.14) * curveDir;
        const nx = dist > 1 ? -dy / dist : 0, ny = dist > 1 ? dx / dist : 0;
        const c1x = x0 + dx * 0.30 + nx * mag, c1y = y0 + dy * 0.30 + ny * mag;
        const c2x = x0 + dx * 0.72 + nx * mag * 0.42, c2y = y0 + dy * 0.72 + ny * mag * 0.42;
        const t0 = performance.now();
        const step = (now) => {
          const p = Math.min(1, (now - t0) / autoDur);
          const e = smootherstep(p);
          const inv = 1 - e;
          const x = inv*inv*inv*x0 + 3*inv*inv*e*c1x + 3*inv*e*e*c2x + e*e*e*toX;
          const y = inv*inv*inv*y0 + 3*inv*inv*e*c1y + 3*inv*e*e*c2y + e*e*e*toY;
          firePointerMove(x, y);
          if (p >= 1) {
            state.x = toX; state.y = toY;
            resolve({ x0, y0, x1: toX, y1: toY, durSec: Number((autoDur / 1000).toFixed(4)), curveDir });
          } else {
            requestAnimationFrame(step);
          }
        };
        requestAnimationFrame(step);
      }),

      findTextNode: (needle) => {
        const container = document.querySelector('[role="article"]') || document.querySelector('main') || document.body;
        const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT);
        while (walker.nextNode()) {
          const n = walker.currentNode;
          const val = n.nodeValue || '';
          const pEl = n.parentElement;
          if (!pEl || ['SCRIPT', 'STYLE', 'BUTTON', 'NAV', 'HEADER'].includes(pEl.tagName)) continue;
          const i = val.indexOf(needle);
          if (i >= 0) return { node: n, index: i, parent: pEl };
        }
        return null;
      },

      // Injects a 100% native-looking .bilingual-para-block deep into the loaded chapter (~88%),
      // nestled cleanly between two real chapter paragraphs inside React's onMouseUp wrapper!
      injectLyricParagraph: (enHtml, faText, muggleEnText, muggleFaText, targetPageIndex = null) => {
        if (document.getElementById('__vs-lyric-para')) return { ok: true, alreadyInjected: true };
        const container = document.querySelector('[role="article"]') || document.querySelector('main');
        if (!container) return { ok: false, reason: 'no-container' };

        if (!document.getElementById('__vs-no-cull')) {
          const st = document.createElement('style');
          st.id = '__vs-no-cull';
          st.textContent = '.cull-paragraph { content-visibility: visible !important; contain-intrinsic-size: none !important; }';
          document.head.appendChild(st);
        }

        // Sync subtitle visibility with Bookzi's real showSubtitles preference/DOM
        const hasVisibleRealSub = Boolean(container.querySelector('.bilingual-para-block > div[dir="rtl"]'));
        document.body.setAttribute('data-vs-subtitles', hasVisibleRealSub ? 'on' : 'off');
        if (!window.__VS_SUB_OBS) {
          window.__VS_SUB_OBS = true;
          document.addEventListener('click', (ev) => {
            const btn = ev.target && ev.target.closest && ev.target.closest('button[aria-label*="زیرنویس"], button[title*="زیرنویس"]');
            if (btn) {
              setTimeout(() => {
                const subOn = Boolean(document.querySelector('.bilingual-para-block > div[dir="rtl"]'));
                document.body.setAttribute('data-vs-subtitles', subOn ? 'on' : 'on');
              }, 80);
            }
          }, true);
        }

        // Use textContent (not innerText) to avoid forced synchronous reflow across large chapters!
        const paras = Array.from(container.querySelectorAll('[data-paragraph-index] p')).filter((el) => {
          const t = (el.textContent || '').trim();
          return t.length > 55 && /[A-Za-z]{4,}/.test(t) && !el.closest('header, nav, aside, [role="dialog"], blockquote');
        });
        if (!paras.length) return { ok: false, reason: 'no-inner-p' };

        // Place deep in the chapter (~88%) while leaving a couple real paragraphs below for native framing
        const maxIdx = paras.length > 3 ? paras.length - 3 : paras.length - 1;
        const targetIdx = Math.min(maxIdx, Math.max(Math.min(18, maxIdx), Math.round(paras.length * 0.88)));
        const anchor = paras[targetIdx];
        const anchorBlock = anchor.closest('.bilingual-para-block') || anchor;
        const cs = getComputedStyle(anchor);
        const existingSub = container.querySelector('.bilingual-para-block > div[dir="rtl"]');
        const subBorderColor = existingSub ? getComputedStyle(existingSub).borderInlineStartColor : '#d4b389';

        const makeNativeBlock = (id, en, fa) => {
          const blk = document.createElement('div');
          if (id) blk.id = id;
          blk.className = 'bilingual-para-block transition-all duration-150';

          const pEn = document.createElement('p');
          pEn.className = 'mb-0 text-inherit transition-colors';
          pEn.dir = 'ltr';
          pEn.style.fontFamily = cs.fontFamily;
          pEn.style.fontSize = cs.fontSize;
          pEn.style.lineHeight = cs.lineHeight;
          pEn.style.color = cs.color;
          pEn.style.textAlign = 'justify';
          pEn.textContent = en;
          blk.appendChild(pEn);

          if (fa) {
            const subDiv = document.createElement('div');
            subDiv.className = '__vs-sub-fa mt-2.5 text-[0.88em] transition-all duration-200';
            subDiv.dir = 'rtl';
            subDiv.style.borderInlineStart = '3px solid ' + (subBorderColor || '#d4b389');
            subDiv.style.paddingInlineStart = '0.85rem';
            subDiv.style.lineHeight = cs.lineHeight;
            subDiv.style.opacity = '0.8';
            subDiv.textContent = fa;
            blk.appendChild(subDiv);
          }
          return blk;
        };

        const wrap1 = makeNativeBlock('__vs-lyric-para', enHtml, faText);
        wrap1.style.marginBottom = '1.75rem';

        // Preferred: place the lyric block deep at a specific loaded page (e.g. page 18) as a direct child
        // of the article so it stays mounted while the reader's page window shifts during the long scroll.
        const wantedPage = targetPageIndex === null || targetPageIndex === undefined ? NaN : Number(targetPageIndex);
        let placedAtPage = null;
        if (Number.isFinite(wantedPage) && wantedPage >= 0) {
          const pageEl = container.querySelector('[data-paragraph-index="' + Math.round(wantedPage) + '"]');
          if (pageEl && pageEl.parentElement) {
            pageEl.insertAdjacentElement('beforebegin', wrap1);
            placedAtPage = Math.round(wantedPage);
            // Tag the injected blocks with the same paragraph-page index so Bookzi's
            // selection menu, highlight persistence and dictionary page lookup all
            // resolve them as native page-188 paragraphs.
            wrap1.setAttribute('data-paragraph-index', String(placedAtPage));
            wrap1.setAttribute('data-vs-injected', '1');
          }
        }

        if (placedAtPage === null) {
          // Fallback: insert inside the real .space-y-6 / ParagraphBlock wrapper for native margins + onMouseUp.
          anchorBlock.insertAdjacentElement('afterend', wrap1);
          wrap1.setAttribute('data-vs-injected', '1');
        }
        if (muggleEnText) {
          const wrap2 = makeNativeBlock('__vs-muggle-para', muggleEnText, muggleFaText || '');
          wrap2.style.marginTop = '1.5rem';
          if (placedAtPage !== null) {
            wrap2.setAttribute('data-paragraph-index', String(placedAtPage));
            wrap2.setAttribute('data-vs-injected', '1');
          }
          wrap1.insertAdjacentElement('afterend', wrap2);
        }

        const pct = Math.round(((targetIdx + 1) / paras.length) * 100);
        const injectedY = Math.round(window.scrollY + wrap1.getBoundingClientRect().top);
        return { ok: true, injectedAfterIndex: targetIdx, placedAtPage, totalParas: paras.length, pct: pct + '%', injectedY };
      },

      // Copies EVERY typography/spacing/color token from a REAL rendered Bookzi
      // bilingual paragraph (after subtitles are enabled) onto our injected lyric
      // blocks, so the selected section matches the app pixel-for-pixel (font,
      // size, line-height, letter-spacing, accent border, color, margins).
      syncInjectedLyricStyles: async () => {
        const injected = [document.getElementById('__vs-lyric-para'), document.getElementById('__vs-muggle-para')].filter(Boolean);
        if (!injected.length) return false;
        const findReal = () => {
          const blocks = Array.from(document.querySelectorAll('.bilingual-para-block')).filter((b) => {
            if (injected.some((root) => root === b || root.contains(b))) return false;
            const sub = b.querySelector(':scope > div[dir="rtl"]');
            const p = b.querySelector(':scope > p');
            return Boolean(sub && p && (sub.textContent || '').trim() && (p.textContent || '').trim());
          });
          return blocks.find((b) => {
            const r = b.getBoundingClientRect();
            return r.width > 50 && r.height > 20;
          }) || blocks[0] || null;
        };
        // Wait (up to ~1.6s) for Bookzi to actually render real bilingual blocks
        // after the subtitle button is toggled, so we copy REAL computed styles.
        let real = findReal();
        for (let i = 0; !real && i < 32; i++) {
          await new Promise((r) => setTimeout(r, 50));
          real = findReal();
        }
        if (!real) return false;
        const realP = real.querySelector(':scope > p');
        const realSub = real.querySelector(':scope > div[dir="rtl"]');
        const container = real.parentElement || real;
        const csContainer = getComputedStyle(container);
        const csP = getComputedStyle(realP);
        const csSub = getComputedStyle(realSub);
        const csBlock = getComputedStyle(real);

        const blockGap = csBlock.marginTop && csBlock.marginTop !== '0px'
          ? csBlock.marginTop
          : (csBlock.marginBottom && csBlock.marginBottom !== '0px' ? csBlock.marginBottom : '1.5rem');
        injected.forEach((root, rootIdx) => {
          root.style.fontFamily = csP.fontFamily || csContainer.fontFamily;
          root.style.fontSize = csP.fontSize || csContainer.fontSize;
          root.style.fontWeight = csP.fontWeight || csContainer.fontWeight;
          root.style.lineHeight = csP.lineHeight || csContainer.lineHeight;
          root.style.letterSpacing = csP.letterSpacing || csContainer.letterSpacing;
          root.style.color = csP.color || csContainer.color;
          // Match native intra-page paragraph rhythm (space-y-*): no extra gap above
          // the first injected block, exact block gap between them and before the next page.
          root.style.marginTop = rootIdx === 0 ? '0px' : blockGap;
          root.style.marginBottom = rootIdx === injected.length - 1 ? blockGap : '0px';
          const p = root.querySelector(':scope > p');
          if (p) {
            p.style.fontFamily = csP.fontFamily;
            p.style.fontSize = 'inherit';
            p.style.lineHeight = 'inherit';
            p.style.letterSpacing = 'inherit';
            p.style.color = 'inherit';
            p.style.fontWeight = csP.fontWeight;
            p.style.fontStyle = csP.fontStyle;
            p.style.textAlign = csP.textAlign;
            p.style.marginTop = csP.marginTop;
            p.style.marginBottom = csP.marginBottom;
            p.style.paddingLeft = csP.paddingLeft;
            p.style.paddingRight = csP.paddingRight;
            p.style.direction = realP.dir || 'ltr';
          }
          const sub = root.querySelector(':scope > .__vs-sub-fa');
          if (sub) {
            sub.className = realSub.className + ' __vs-sub-fa';
            sub.setAttribute('dir', realSub.dir || 'rtl');
            sub.style.removeProperty('border-inline-start');
            sub.style.fontFamily = csSub.fontFamily;
            sub.style.fontSize = csSub.fontSize;
            sub.style.lineHeight = csSub.lineHeight;
            sub.style.letterSpacing = csSub.letterSpacing;
            sub.style.color = csSub.color;
            sub.style.opacity = csSub.opacity;
            sub.style.fontWeight = csSub.fontWeight;
            sub.style.fontStyle = csSub.fontStyle;
            sub.style.textAlign = csSub.textAlign;
            sub.style.marginTop = csSub.marginTop;
            sub.style.marginBottom = csSub.marginBottom;
            sub.style.paddingTop = csSub.paddingTop;
            sub.style.paddingBottom = csSub.paddingBottom;
            sub.style.paddingInlineStart = csSub.paddingInlineStart;
            sub.style.paddingInlineEnd = csSub.paddingInlineEnd;
            sub.style.borderInlineStartWidth = csSub.borderInlineStartWidth;
            sub.style.borderInlineStartStyle = csSub.borderInlineStartStyle;
            sub.style.borderInlineStartColor = csSub.borderInlineStartColor;
          }
        });
        return true;
      },

      smoothScrollToText: async (needle, durationMs = 2400, targetViewportRatio = 0.42) => {
        let hit = window.__VS.findTextNode(needle);
        if (!hit) return { ok: false, top: -1, velLog: [] };
        const measureRect = (h) => {
          const r = document.createRange();
          r.setStart(h.node, h.index);
          r.setEnd(h.node, h.index + needle.length);
          return r.getClientRects()[0] || r.getBoundingClientRect();
        };

        const sc = findScrollContainer(hit.parent);
        const isWin = !sc;
        const getTop = () => (isWin ? window.scrollY : sc.scrollTop);
        const maxTop = () => (isWin
          ? Math.max(0, (document.scrollingElement || document.documentElement).scrollHeight - window.innerHeight)
          : Math.max(0, sc.scrollHeight - sc.clientHeight));
        const setTop = (y) => {
          if (isWin) window.scrollTo({ top: y, behavior: 'instant' });
          else sc.scrollTop = y;
        };
        const goalTop = () => {
          const h = window.__VS.findTextNode(needle) || hit;
          const r = measureRect(h);
          return Math.max(0, Math.min(maxTop(), getTop() + r.top - window.innerHeight * targetViewportRatio));
        };

        // Follow the target's LIVE position on every frame: Bookzi mounts/unmounts
        // windowed pages while we fall through the chapter, so placeholder heights
        // change mid-scroll. A fixed initial delta would overshoot/jump; a live
        // goal keeps the motion continuous and lands the lyrics exactly in frame.
        // The reader's bottom progress slider thumb = the visible circular slider knob.
        // We sample its REAL DOM rect on every scroll frame so the recorded cursor can
        // ride exactly on the circle (100% synced with what the UI shows).
        const getThumbRect = () => {
          let best = null;
          for (const el of document.querySelectorAll('[role="slider"]')) {
            const r = el.getBoundingClientRect();
            if (r.width > 0 && r.height > 0 && r.top > window.innerHeight * 0.6) {
              if (!best || r.top > best.top) best = r;
            }
          }
          return best;
        };
        const sampleThumb = (arr, elapsedMs) => {
          const r = getThumbRect();
          if (!r) return;
          arr.push({
            dtSec: Number((elapsedMs / 1000).toFixed(4)),
            x: Number((r.left + r.width / 2).toFixed(1)),
            y: Number((r.top + r.height / 2).toFixed(1)),
          });
        };

        const startTop = getTop();
        const dur = Math.max(260, durationMs);
        const t0 = performance.now();
        const velLog = [];
        const cursorSamples = [];
        let prevY = startTop;
        let prevT = t0;
        await new Promise((resolve) => {
          const step = (now) => {
            const elapsed = now - t0;
            const p = Math.min(1, elapsed / dur);
            const e = smootherstep(p);
            const goal = goalTop();
            const y = p >= 1 ? goal : startTop + (goal - startTop) * e;
            setTop(y);
            const dt = Math.max(0.004, (now - prevT) / 1000);
            const v = Math.abs((y - prevY) / dt);
            velLog.push({ dtSec: Number((elapsed / 1000).toFixed(4)), v: Math.round(v) });
            sampleThumb(cursorSamples, elapsed);
            prevY = y;
            prevT = now;
            if (p >= 1) {
              velLog.push({ dtSec: Number((dur / 1000).toFixed(4)), v: 0 });
              resolve();
            } else {
              requestAnimationFrame(step);
            }
          };
          requestAnimationFrame(step);
        });
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        sampleThumb(cursorSamples, performance.now() - t0);

        // Short convergence passes for late page-window layout shifts.
        for (let pass = 0; pass < 3; pass++) {
          const h = window.__VS.findTextNode(needle) || hit;
          const rect = measureRect(h);
          if (rect.top >= 150 && rect.bottom <= window.innerHeight - 170) break;
          const from = getTop();
          const to = goalTop();
          const cdur = 300;
          const ct0 = performance.now();
          await new Promise((resolve) => {
            const step = (now) => {
              const p = Math.min(1, (now - ct0) / cdur);
              setTop(from + (to - from) * smootherstep(p));
              sampleThumb(cursorSamples, now - t0);
              if (p >= 1) resolve(); else requestAnimationFrame(step);
            };
            requestAnimationFrame(step);
          });
          await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
          sampleThumb(cursorSamples, performance.now() - t0);
        }
        const finalRect = measureRect(window.__VS.findTextNode(needle) || hit);
        return { ok: true, top: Math.round(finalRect.top), scrolled: Math.round(getTop() - startTop), velLog, cursorSamples };
      },

      selectExactText: async (needle, { dragDurationMs = 760, glideDurationMs = 460 } = {}) => {
        let hit = window.__VS.findTextNode(needle);
        if (!hit) return null;

        const makeRange = (h) => {
          const r = document.createRange();
          r.setStart(h.node, h.index);
          r.setEnd(h.node, h.index + needle.length);
          return r;
        };

        let probeRange = makeRange(hit);
        let rect = probeRange.getClientRects()[0] || probeRange.getBoundingClientRect();

        if (rect.top < 130 || rect.bottom > window.innerHeight - 180) {
          await window.__VS.smoothScrollToText(needle, 900, 0.42);
          await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
          hit = window.__VS.findTextNode(needle) || hit;
          probeRange = makeRange(hit);
          rect = probeRange.getClientRects()[0] || probeRange.getBoundingClientRect();
        }
        if (!rect || rect.width < 2) return null;

        const rawRects = Array.from(probeRange.getClientRects()).filter((r) => r.width > 1 && r.height > 4);
        const lines = [];
        for (const rr of rawRects) {
          const lastL = lines[lines.length - 1];
          if (lastL && Math.abs((rr.top + rr.height / 2) - lastL.y) < 12) {
            lastL.left = Math.min(lastL.left, rr.left);
            lastL.right = Math.max(lastL.right, rr.right);
            lastL.y = (lastL.y + (rr.top + rr.height / 2)) / 2;
            lastL.w = lastL.right - lastL.left;
          } else {
            lines.push({ left: rr.left, right: rr.right, y: rr.top + rr.height / 2, w: rr.width });
          }
        }
        if (!lines.length) return null;

        const totalWidth = lines.reduce((s, ln) => s + Math.max(10, ln.w), 0);
        const sx = lines[0].left + 2, sy = lines[0].y;
        const ex = lines[lines.length - 1].right - 2, ey = lines[lines.length - 1].y;

        const glideInfo = await window.__VS.glideTo(sx, sy, glideDurationMs, -1);
        await new Promise((r) => setTimeout(r, 55));

        const sel = window.getSelection();
        const dur = Math.max(160, dragDurationMs);
        const dragStartPerf = performance.now();

        const sampleLinePoint = (progress) => {
          const targetPx = Math.max(0, Math.min(totalWidth, progress * totalWidth));
          let acc = 0;
          for (let i = 0; i < lines.length; i++) {
            const lw = Math.max(10, lines[i].w);
            if (targetPx <= acc + lw || i === lines.length - 1) {
              const local = Math.max(0, Math.min(1, (targetPx - acc) / lw));
              return { x: lines[i].left + local * lw, y: lines[i].y };
            }
            acc += lw;
          }
          return { x: ex, y: ey };
        };

        await new Promise((resolve) => {
          const step = (now) => {
            const elapsed = now - dragStartPerf;
            const p = Math.min(1, elapsed / dur);
            const e = p < 0.06
              ? smootherstep(p / 0.06) * 0.04
              : p > 0.94
                ? 0.96 + smootherstep((p - 0.94) / 0.06) * 0.04
                : 0.04 + ((p - 0.06) / 0.88) * 0.92;

            const chars = Math.max(1, Math.round(e * needle.length));
            const r = document.createRange();
            r.setStart(hit.node, hit.index);
            r.setEnd(hit.node, hit.index + chars);
            sel.removeAllRanges();
            sel.addRange(r);

            const pt = sampleLinePoint(e);
            state.x = pt.x; state.y = pt.y;
            if (p >= 1) {
              state.x = ex; state.y = ey;
              resolve();
            } else {
              requestAnimationFrame(step);
            }
          };
          requestAnimationFrame(step);
        });

        // Dense 90Hz mathematically smooth pixel-continuous cursor samples (ZERO character-step jitter!)
        const denseSamples = [];
        const totalSec = dur / 1000;
        const nSteps = Math.max(28, Math.round(totalSec * 90));
        let prevPt = null;
        for (let k = 0; k <= nSteps; k++) {
          const p = k / nSteps;
          const e = p < 0.06
            ? smootherstep(p / 0.06) * 0.04
            : p > 0.94
              ? 0.96 + smootherstep((p - 0.94) / 0.06) * 0.04
              : 0.04 + ((p - 0.06) / 0.88) * 0.92;
          const pt = sampleLinePoint(e);
          if (prevPt && Math.abs(pt.y - prevPt.y) > 14) {
            const retSteps = 6;
            for (let rs = 1; rs < retSteps; rs++) {
              const rp = smootherstep(rs / retSteps);
              denseSamples.push({
                dtSec: Number((((k - 1 + rs / retSteps) / nSteps) * totalSec).toFixed(4)),
                x: Number((prevPt.x + (pt.x - prevPt.x) * rp).toFixed(1)),
                y: Number((prevPt.y + (pt.y - prevPt.y) * rp).toFixed(1)),
              });
            }
          }
          denseSamples.push({
            dtSec: Number((p * totalSec).toFixed(4)),
            x: Number(pt.x.toFixed(1)),
            y: Number(pt.y.toFixed(1)),
          });
          prevPt = pt;
        }

        document.dispatchEvent(new Event('selectionchange'));

        // Injected lyric blocks live outside React's onMouseUp wrapper. Dispatch the
        // pointer/mouse release on a real React-managed paragraph near the selection
        // so Bookzi's handleTextSelection() runs for the live window.getSelection().
        const injectedRoots = [document.getElementById('__vs-lyric-para'), document.getElementById('__vs-muggle-para')].filter(Boolean);
        const isInjected = (el) => injectedRoots.some((root) => root.contains(el));
        let receiver = null;
        let bestDist = Infinity;
        const receivers = document.querySelectorAll(
          '[role="article"] [data-paragraph-index] p, [role="article"] [data-paragraph-index] .flow-root, [role="article"] > div > .mb-8.max-w-none, [role="article"] .mb-8.max-w-none',
        );
        for (const el of receivers) {
          if (isInjected(el)) continue;
          const rr = el.getBoundingClientRect();
          if (rr.width < 40 || rr.height < 10 || rr.bottom < 0 || rr.top > window.innerHeight) continue;
          const d = Math.abs((rr.top + Math.min(rr.height, 80) / 2) - ey);
          if (d < bestDist) { bestDist = d; receiver = el; }
        }
        if (!receiver) {
          const hitParent = hit.parent;
          receiver = isInjected(hitParent) ? (document.querySelector('[role="article"] [data-paragraph-index] p:not([data-vs-injected] p)') || hitParent) : hitParent;
        }
        const upOpts = { bubbles: true, cancelable: true, clientX: ex, clientY: ey, button: 0 };
        receiver.dispatchEvent(new PointerEvent('pointerup', upOpts));
        receiver.dispatchEvent(new MouseEvent('mouseup', upOpts));
        if (receiver !== hit.parent && !isInjected(receiver)) {
          hit.parent.dispatchEvent(new MouseEvent('mouseup', upOpts));
        }
        return {
          phrase: needle,
          x: (lines[0].left + lines[lines.length - 1].right) / 2,
          y: lines[0].y,
          sx, sy, ex, ey,
          glideInfo,
          dragSamples: denseSamples,
          dragDurSec: Number(totalSec.toFixed(4)),
        };
      },

      fetchLastAudioAsBase64: async () => {
        const list = window.__VS_AUDIO_LOG || [];
        window.__VS_AUDIO_LOG = [];
        const item = list[list.length - 1];
        if (!item) return null;
        if (item.b64 && item.b64.length > 400) {
          return { b64: item.b64, ext: item.ext || 'mp3', src: item.src || '' };
        }
        const src = String(item.src || '');
        if (!src) return null;
        if (src.startsWith('data:audio/')) {
          return { b64: src.split(',')[1] || '', ext: src.includes('wav') ? 'wav' : 'mp3', src };
        }
        try {
          const resp = await fetch(src);
          if (!resp.ok) return null;
          const ct = resp.headers.get('content-type') || '';
          const ab = await resp.arrayBuffer();
          const bytes = new Uint8Array(ab);
          let bin = '';
          for (let i = 0; i < bytes.length; i += 0x8000) {
            bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
          }
          const ext = ct.includes('wav') || src.includes('.wav') ? 'wav' : 'mp3';
          return { b64: btoa(bin), ext, src };
        } catch {
          return null;
        }
      },
    };

    ensureStyle();
    upgradeHeaderAuthPill();
    document.addEventListener('DOMContentLoaded', () => { ensureStyle(); upgradeHeaderAuthPill(); });
    new MutationObserver(() => scheduleUpgradeAuth()).observe(document.documentElement, { childList: true, subtree: true });
  })();`;
}

function roundEven(n) {
  return Math.round(n / 2) * 2;
}

/**
 * Clean, monotonic Animation Time-Dilation Shim injected on every document.
 * Scales ONLY `performance.now()` and `requestAnimationFrame` timestamps by `rate` (e.g. 1/3)
 * while leaving `Date.now()` & `setTimeout()` untouched so Next.js / React / NextAuth / fetch
 * stay 100% rock-solid and Framer Motion + CSS transitions play in silky slow motion!
 */
function buildTimeDilationScript(initialRate = 1.0) {
  return `(() => {
    if (window.__VS_TIME_SHIM) {
      window.__VS_SET_TIME_SCALE(${Number(initialRate)});
      return;
    }
    window.__VS_TIME_SHIM = true;
    const origPerfNow = performance.now.bind(performance);
    let rate = ${Number(initialRate)};
    let anchorReal = origPerfNow();
    let anchorVirt = anchorReal;

    const virtNow = () => anchorVirt + (origPerfNow() - anchorReal) * rate;

    window.__VS_SET_TIME_SCALE = (newRate) => {
      const safe = Math.max(0.1, Math.min(2.0, Number(newRate) || 1.0));
      const nowReal = origPerfNow();
      anchorVirt = anchorVirt + (nowReal - anchorReal) * rate;
      anchorReal = nowReal;
      rate = safe;
      window.__VS_RECORDING_ACTIVE = safe < 0.99;
      return rate;
    };

    try {
      Object.defineProperty(performance, 'now', {
        value: virtNow,
        configurable: true,
        writable: true,
      });
    } catch {
      performance.now = virtNow;
    }

    const origRAF = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (cb) => origRAF(() => cb(virtNow()));
    window.__VS_RECORDING_ACTIVE = rate < 0.99;
  })();`;
}

async function setupStudioSession({ projectConfig, url, recWidth, recHeight, dpr, profileName }) {
  const userProfile = projectConfig.demoUser || { name: 'علیرضا کارگر', initial: 'ع', username: 'alireza', email: 'alireza@bookzi.ir' };
  const bootstrapScript = buildDirectorBootstrapScript(userProfile.name, userProfile.initial);

  const browser = await launchHeadlessChrome({
    url: 'about:blank',
    width: recWidth,
    height: recHeight,
    dpr,
    profileName,
    preferHardwareGpu: true,
  });
  const { cdp } = browser;
  console.log(`   🖥️  موتور گرافیکی کروم: ${browser.gpuRenderer}`);
  if (/swiftshader|llvmpipe/i.test(browser.gpuRenderer || '')) {
    console.log('   ℹ️  حالت نرم‌افزاری تشخیص داده شد — سیستم Time-Dilation 3x به‌طور خودکار انیمیشن‌ها را ۱۲۰ فریم و روان می‌کند.');
  }

  await cdp.send('Network.enable');
  await cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: buildTimeDilationScript(1.0) });
  await cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: bootstrapScript });

  if (projectConfig.localStorageSeedScript) {
    await cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: projectConfig.localStorageSeedScript });
  }

  // Dynamic time-scale controller that persists seamlessly across hard navigations during runJourney!
  let activeTimeScale = 1.0;
  let dynamicRateScriptId = null;

  const setBrowserTimeScale = async (scale) => {
    const safe = Math.max(0.1, Math.min(1.0, Number(scale) || 1.0));
    activeTimeScale = safe;
    if (dynamicRateScriptId) {
      await cdp.send('Page.removeScriptToEvaluateOnNewDocument', { identifier: dynamicRateScriptId }).catch(() => {});
      dynamicRateScriptId = null;
    }
    if (safe < 0.999) {
      const added = await cdp.send('Page.addScriptToEvaluateOnNewDocument', {
        source: `window.__VS_SET_TIME_SCALE && window.__VS_SET_TIME_SCALE(${safe});`,
      }).catch(() => null);
      dynamicRateScriptId = added?.identifier || null;
    }
    await cdp.send('Animation.setPlaybackRate', { playbackRate: safe }).catch(() => {});
    await cdp.send('Runtime.evaluate', {
      expression: `window.__VS_SET_TIME_SCALE && window.__VS_SET_TIME_SCALE(${safe})`,
      returnByValue: true,
    }).catch(() => {});
  };

  cdp.on('Page.frameNavigated', () => {
    if (activeTimeScale < 0.999) {
      cdp.send('Animation.setPlaybackRate', { playbackRate: activeTimeScale }).catch(() => {});
    }
  });
  cdp.on('Page.domContentEventFired', () => {
    if (activeTimeScale < 0.999) {
      cdp.send('Animation.setPlaybackRate', { playbackRate: activeTimeScale }).catch(() => {});
    }
  });

  if (projectConfig.injectFakeSessionCookie === true) {
    const appRootDir = projectConfig.publicDir ? path.resolve(projectConfig.publicDir, '..') : path.resolve(STUDIO_ROOT, '..');
    const sessionJwt = await tryMintNextAuthCookie(appRootDir, userProfile);
    if (sessionJwt) {
      const parsedUrl = new URL(url);
      for (const cookieName of ['next-auth.session-token', 'authjs.session-token']) {
        await cdp.send('Network.setCookie', {
          name: cookieName,
          value: sessionJwt,
          domain: parsedUrl.hostname,
          path: '/',
          httpOnly: true,
          sameSite: 'Lax',
        }).catch(() => {});
      }
      console.log(`   🔐 نشست واقعی کاربر «${userProfile.name}» تزریق شد!`);
    }
  } else {
    console.log(`   🔐 پروفایل نمایشی «${userProfile.name}» از طریق نشست ایزوله فعال شد (بدون خطای P2003 دیتابیس).`);
  }

  let liveLeaderboardOverride = null;
  const setLiveLeaderboardOverride = (snap) => { liveLeaderboardOverride = snap; };

  if (Array.isArray(projectConfig.networkMocks) && projectConfig.networkMocks.length > 0) {
    await cdp.send('Fetch.enable', {
      patterns: projectConfig.networkMocks.map((m) => ({ urlPattern: m.urlPattern, requestStage: 'Request' })),
    });
    cdp.on('Fetch.requestPaused', async (ev) => {
      try {
        const reqUrl = ev.request.url || '';
        const method = (ev.request.method || 'GET').toUpperCase();
        if (liveLeaderboardOverride && reqUrl.includes('/api/leaderboard') && method === 'GET') {
          await cdp.send('Fetch.fulfillRequest', {
            requestId: ev.requestId,
            responseCode: 200,
            responseHeaders: [
              { name: 'Content-Type', value: 'application/json; charset=utf-8' },
              { name: 'Cache-Control', value: 'no-store' },
            ],
            body: Buffer.from(JSON.stringify(liveLeaderboardOverride), 'utf8').toString('base64'),
          }).catch(() => {});
          return;
        }
        const globMatch = (pattern, str) => {
          if (!pattern || pattern === '*') return true;
          const rx = new RegExp('^' + pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$', 'i');
          return rx.test(str);
        };
        const match = projectConfig.networkMocks.find((m) => {
          if (m.urlPattern && !globMatch(m.urlPattern, reqUrl)) return false;
          if (m.method && m.method.toUpperCase() !== method) return false;
          if (m.matchSubstring && !reqUrl.includes(m.matchSubstring)) return false;
          if (typeof m.matchFn === 'function') {
            try { if (!m.matchFn(reqUrl, ev.request)) return false; } catch { return false; }
          }
          return true;
        });
        if (match) {
          if (reqUrl.includes('/api/ai/chat')) {
            console.log('      🤖 [Mock] پاسخ پاترهد هوش مصنوعی برای /api/ai/chat ارسال شد!');
          }
          if (match.delayMs) await sleep(match.delayMs);
          const bodyStr = typeof match.body === 'function' ? JSON.stringify(match.body(ev.request)) : JSON.stringify(match.body);
          await cdp.send('Fetch.fulfillRequest', {
            requestId: ev.requestId,
            responseCode: match.status || 200,
            responseHeaders: [
              { name: 'Content-Type', value: 'application/json; charset=utf-8' },
              { name: 'Cache-Control', value: 'no-store' },
            ],
            body: Buffer.from(bodyStr, 'utf8').toString('base64'),
          }).catch(() => {});
        } else {
          await cdp.send('Fetch.continueRequest', { requestId: ev.requestId }).catch(() => {});
        }
      } catch {
        await cdp.send('Fetch.continueRequest', { requestId: ev.requestId }).catch(() => {});
      }
    });
  }

  return { browser, cdp, bootstrapScript, setLiveLeaderboardOverride, setBrowserTimeScale };
}

export async function recordOneTakeJourney({
  projectConfig,
  projectDir,
  baseUrl,
  fps = 120,
  lbFps = 120,
  slowMo = 3,
  dpr = 1.333333,
  cardsOnly = false,
  rawCodec = 'mp4-master',
  exportRawPremiere = true,
}) {
  const url = baseUrl || projectConfig.defaultBaseUrl || 'http://localhost:3000';
  const cacheDir = path.join(projectDir, '.cache');
  const cardsDir = path.join(cacheDir, 'cards');
  const audioDir = path.join(cacheDir, 'audio');
  const rawOutDir = exportRawPremiere ? path.join(projectDir, 'output', 'raw') : null;
  const rawCardsDir = rawOutDir ? path.join(rawOutDir, 'cards-hd') : null;
  fs.mkdirSync(cacheDir, { recursive: true });
  fs.mkdirSync(cardsDir, { recursive: true });
  fs.mkdirSync(audioDir, { recursive: true });
  if (rawOutDir) fs.mkdirSync(rawOutDir, { recursive: true });
  if (rawCardsDir) fs.mkdirSync(rawCardsDir, { recursive: true });

  const journeyMkv = path.join(cacheDir, 'journey.mkv');
  const recWidth = 1920;
  const recHeight = 1080;
  const safeDpr = Math.max(1, Math.min(2, Number(dpr) || 1.333333));
  const pixelWidth = roundEven(recWidth * safeDpr);
  const pixelHeight = roundEven(recHeight * safeDpr);
  const storyFps = Math.min(120, Math.max(30, Number(fps) || 120));
  const safeSlowMo = Math.max(1, Math.min(5, Number(slowMo) || 3));
  const safeLbFps = Math.min(120, Math.max(30, Number(lbFps) || 120));

  console.log(`🎥 شروع ضبط سینمایی بدون لگ v22.0 (${pixelWidth}×${pixelHeight} @ ${safeDpr.toFixed(2)}x · Time-Dilation ${safeSlowMo}x -> ${storyFps}fps واقعی!) روی ${url}...`);

  const { browser, cdp, bootstrapScript, setLiveLeaderboardOverride, setBrowserTimeScale } = await setupStudioSession({
    projectConfig,
    url,
    recWidth,
    recHeight,
    dpr: safeDpr,
    profileName: `vs-onetake-${projectConfig.id}`,
  });

  try {
    let tRecStart = Date.now();
    let activeSlowMo = 1; // 1 during setup/cards, switched to `safeSlowMo` (3x) ONLY during runJourney!
    const markers = [];
    const audioClips = [];
    const cursorTrack = [{ t: 0, x: 960, y: 540, click: 0 }];
    const clickRipples = [];
    const scrollTrack = [{ t: 0, v: 0 }];

    // Story-time clock (exact 1.0x seconds matching music, markers, cursor, and 120fps video frames!)
    const nowSec = () => Number((((Date.now() - tRecStart) / 1000) / activeSlowMo).toFixed(4));
    // Story-scaled wait: when slowMo=3, sleeping 300ms story-time waits 900ms wall-time so animations finish smoothly!
    const storySleep = (ms) => sleep(Math.round(Math.max(0, ms) * activeSlowMo));

    const pushBezierCursor = (x0, y0, x1, y1, t0, t1, curveDir = -1, steps = 40) => {
      const dx = x1 - x0, dy = y1 - y0, dist = Math.hypot(dx, dy);
      const mag = Math.min(82, dist * 0.14) * curveDir;
      const nx = dist > 1 ? -dy / dist : 0, ny = dist > 1 ? dx / dist : 0;
      const c1x = x0 + dx * 0.30 + nx * mag, c1y = y0 + dy * 0.30 + ny * mag;
      const c2x = x0 + dx * 0.72 + nx * mag * 0.42, c2y = y0 + dy * 0.72 + ny * mag * 0.42;
      const smooth = (u) => u * u * u * (u * (u * 6 - 15) + 10);
      for (let i = 0; i <= steps; i++) {
        const p = i / steps;
        const e = smooth(p);
        const inv = 1 - e;
        const x = inv * inv * inv * x0 + 3 * inv * inv * e * c1x + 3 * inv * e * e * c2x + e * e * e * x1;
        const y = inv * inv * inv * y0 + 3 * inv * inv * e * c1y + 3 * inv * e * e * c2y + e * e * e * y1;
        cursorTrack.push({
          t: Number((t0 + (t1 - t0) * p).toFixed(4)),
          x: Number(x.toFixed(1)),
          y: Number(y.toFixed(1)),
          click: 0,
        });
      }
    };

    const director = {
      baseUrl: url,
      width: recWidth,
      height: recHeight,
      sleep: (ms) => storySleep(ms),
      nowSec,
      mark: (id, {
        x = 960,
        y = 540,
        beatWord = '',
        zoom = 1.0,
        holdSec = 1.4,
        preHoldSec = 0.35,
        sfx = 'swish',
        speedLock = true,
        pinGlobalSec = null,
        cameraMode = 'fixed',
        cardLabel = '',
      } = {}) => {
        const cx = Math.max(0, Math.min(recWidth, Math.round(x)));
        const cy = Math.max(0, Math.min(recHeight, Math.round(y)));
        const m = {
          id, t: nowSec(), x: cx, y: cy, beatWord, zoom, holdSec, preHoldSec,
          sfx, speedLock, pinGlobalSec, cameraMode, cardLabel,
        };
        markers.push(m);
        console.log(`   📍 مارکر [${id}] در ${m.t.toFixed(2)}s (${m.x},${m.y}) zoom=${zoom}${pinGlobalSec ? ` PIN=${pinGlobalSec}s` : ''} ${beatWord ? `— «${beatWord}»` : ''}`);
        return m;
      },
      recordAudioClip: (filePath, durationSec = null, label = '', atTimeSec = null, pinGlobalSec = null) => {
        const realDur = durationSec || probeAudioDuration(filePath, 1.35);
        const clip = { filePath, timeSec: atTimeSec ?? nowSec(), durationSec: realDur, label, pinGlobalSec };
        audioClips.push(clip);
        console.log(`   🔊 ثبت کلیپ صوتی [${label}] در ${clip.timeSec.toFixed(2)}s (${realDur}s)${pinGlobalSec ? ` -> PIN=${pinGlobalSec}s` : ''}`);
        return clip;
      },
      capturePlayedAudio: async (name, fallbackPhrase = null, startedAtSec = null, pinGlobalSec = null) => {
        const anchorT = startedAtSec ?? nowSec();
        await sleep(360); // wall-time for /api/tts fetch hook
        try {
          const captured = await director.eval('window.__VS && window.__VS.fetchLastAudioAsBase64()');
          if (captured && captured.b64 && captured.b64.length > 1500) {
            const outPath = path.join(audioDir, `${name}_bookzi_app.${captured.ext || 'mp3'}`);
            fs.writeFileSync(outPath, Buffer.from(captured.b64, 'base64'));
            const dur = probeAudioDuration(outPath, 1.35);
            console.log(`   🎙️ صدای واقعی پخش‌شده از اپ بوکزی [${fallbackPhrase || name}] ضبط شد (${dur}s).`);
            director.recordAudioClip(outPath, dur, name, anchorT, pinGlobalSec);
            return { filePath: outPath, durationSec: dur };
          }
        } catch {}
        if (fallbackPhrase) {
          const resolved = await resolveWordPronunciation(fallbackPhrase, audioDir, url);
          if (resolved && fs.existsSync(resolved)) {
            const dur = probeAudioDuration(resolved, 1.35);
            director.recordAudioClip(resolved, dur, name, anchorT, pinGlobalSec);
            return { filePath: resolved, durationSec: dur };
          }
        }
        console.warn(`   ⚠️ فایل تلفظ برای [${name}] پیدا نشد!`);
        return null;
      },
      // Generous 48s timeout so slowMo=3 drags (4.05s * 3 = 12.15s) NEVER time out!
      eval: async (expr, timeoutMs = 48000) => {
        let timer;
        try {
          const res = await Promise.race([
            cdp.send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }),
            new Promise((_, rej) => { timer = setTimeout(() => rej(new Error('Runtime.evaluate timed out')), timeoutMs); }),
          ]);
          if (res?.exceptionDetails) {
            const msg = res.exceptionDetails.exception?.description || res.exceptionDetails.text || 'JS exception';
            console.warn('      ⚠️ page JS exception:', msg.split('\n')[0]);
            return null;
          }
          return res?.result?.value;
        } catch (err) {
          console.warn('      ⚠️ eval warning:', err?.message || err);
          return null;
        } finally {
          clearTimeout(timer);
        }
      },
      getUrl: async () => String((await director.eval('window.location.href')) || ''),
      findElement: async (selectors, textIncludes = null, opts = {}) => {
        await director.ensureCursor();
        return director.eval(`window.__VS.findElement(${JSON.stringify(selectors)}, ${JSON.stringify(textIncludes)}, ${JSON.stringify(opts)})`);
      },
      clickSearchResult: async (textIncludes, { durationMs = 620, curveDir = -1, hoverPauseMs = 150, pauseAfterMs = 650 } = {}) => {
        await director.ensureCursor();
        let target = null;
        for (let tries = 0; tries < 16; tries++) {
          target = await director.eval(`window.__VS.findInSearchModal(${JSON.stringify(textIncludes)})`);
          if (target) break;
          await sleep(150);
        }
        if (!target) {
          console.warn(`      ⚠️ نتیجه‌ی جست‌وجو داخل مودال پیدا نشد: ${textIncludes}`);
          return null;
        }
        return director.clickAt(target.x, target.y, {
          durationMs, curveDir, hoverPauseMs, pauseAfterMs,
          label: `نتیجه جستجو (${target.label})`,
          useDomClickFallback: false,
        });
      },
      measureBox: async (selectors) => director.eval(`window.__VS.measureBox(${JSON.stringify(selectors)})`),
      waitForStableBox: async (selectors, maxWaitMs = 950) => {
        const scaledWait = Math.round(maxWaitMs * activeSlowMo);
        return director.eval(`window.__VS.waitForStableBox(${JSON.stringify(selectors)}, ${scaledWait})`);
      },
      clickDialogButton: async (selectors, { textIncludes = null, durationMs = 540, curveDir = 1, hoverPauseMs = 150, pauseAfterMs = 260, label = '' } = {}) => {
        await director.ensureCursor();
        let target = null;
        for (let tries = 0; tries < 12; tries++) {
          target = await director.eval(`window.__VS.findInDialog(${JSON.stringify(selectors)}, ${JSON.stringify(textIncludes)})`);
          if (target) break;
          await sleep(130);
        }
        if (!target) {
          console.warn(`      ⚠️ دکمه داخل دیالوگ پیدا نشد: ${label || JSON.stringify(selectors)}`);
          return null;
        }
        return director.clickAt(target.x, target.y, {
          durationMs, curveDir, hoverPauseMs, pauseAfterMs,
          label: label || target.label || String(selectors),
          useDomClickFallback: true,
        });
      },
      openReaderAiDirectly: async ({ durationMs = 540, curveDir = 1, hoverPauseMs = 130, pauseAfterMs = 520 } = {}) => {
        await director.ensureCursor();
        const hdrBtn = await director.eval('window.__VS.findReaderHeaderAiButton()');
        if (hdrBtn) {
          return director.clickAt(hdrBtn.x, hdrBtn.y, {
            durationMs, curveDir, hoverPauseMs, pauseAfterMs,
            label: `دکمه‌ی هوش مصنوعی هدر (${hdrBtn.label})`,
            useDomClickFallback: true,
          });
        }
        await director.eval(`(() => {
          const hit = window.__VS.findTextNode('Muggles') || window.__VS.findTextNode('Harry');
          if (!hit) return;
          const r = document.createRange();
          r.setStart(hit.node, hit.index);
          r.setEnd(hit.node, hit.index + 5);
          const sel = window.getSelection();
          sel.removeAllRanges();
          sel.addRange(r);
          const rect = r.getBoundingClientRect();
          document.dispatchEvent(new Event('selectionchange'));
          hit.parent.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true, clientX: rect.right, clientY: rect.top + 8 }));
        })()`);
        await storySleep(180);
        const aiBtn = await director.eval(`window.__VS.findSelectionAction('پرسش از AI')`);
        if (aiBtn) {
          await director.eval('window.__VS.clickLastElementDom(); window.getSelection()?.removeAllRanges();');
          await storySleep(pauseAfterMs);
          return aiBtn;
        }
        await director.eval('window.getSelection()?.removeAllRanges();');
        return null;
      },
      waitForUrl: async (substr, timeoutMs = 2800) => {
        const deadline = Date.now() + timeoutMs * activeSlowMo;
        while (Date.now() < deadline) {
          const href = await director.eval('window.location.href');
          if (href && String(href).includes(substr)) return true;
          await sleep(140);
        }
        return false;
      },
      waitForSelector: async (selector, timeoutMs = 4500) => {
        const deadline = Date.now() + timeoutMs * activeSlowMo;
        while (Date.now() < deadline) {
          const ok = await director.eval(`Boolean(document.querySelector(${JSON.stringify(selector)}))`);
          if (ok) return true;
          await sleep(140);
        }
        return false;
      },
      waitForText: async (substr, timeoutMs = 6000) => {
        const deadline = Date.now() + timeoutMs * activeSlowMo;
        while (Date.now() < deadline) {
          const ok = await director.eval(`(document.body?.innerText || '').includes(${JSON.stringify(substr)})`);
          if (ok) return true;
          await sleep(140);
        }
        return false;
      },
      waitForNoText: async (substr, timeoutMs = 7500) => {
        const deadline = Date.now() + timeoutMs * activeSlowMo;
        while (Date.now() < deadline) {
          const stillHas = await director.eval(`(document.body?.innerText || '').includes(${JSON.stringify(substr)})`);
          if (!stillHas) return true;
          await sleep(140);
        }
        return false;
      },
      ensureCursor: async () => {
        const ok = await director.eval('Boolean(window.__VS)');
        if (!ok) await director.eval(bootstrapScript);
        await director.eval('window.__VS && window.__VS.ensureCursor()');
        if (activeSlowMo > 1) {
          await cdp.send('Animation.setPlaybackRate', { playbackRate: 1 / activeSlowMo }).catch(() => {});
        }
      },
      goto: async (routePath, waitMs = 1500) => {
        const full = routePath.startsWith('http') ? routePath : `${url}${routePath}`;
        await cdp.send('Page.navigate', { url: full });
        await sleep(waitMs);
        await director.ensureCursor();
        await director.eval('document.fonts ? document.fonts.ready : Promise.resolve()');
      },
      glideOnly: async (x, y, { durationMs = 600, curveDir = -1 } = {}) => {
        await director.ensureCursor();
        const t0 = nowSec();
        const g = await director.eval(`window.__VS.glideTo(${x}, ${y}, ${durationMs}, ${curveDir})`);
        const t1 = nowSec();
        if (g) pushBezierCursor(g.x0, g.y0, g.x1, g.y1, t0, t1, curveDir);
        return { x, y, t0, t1 };
      },
      clickAt: async (x, y, {
        durationMs = 580,
        curveDir = -1,
        hoverPauseMs = 110,
        pauseAfterMs = 550,
        label = '',
        useDomClickFallback = false,
      } = {}) => {
        await director.ensureCursor();
        console.log(`      🖱️  کلیک نرم 120fps روی ${label || 'هدف'} در (${Math.round(x)}, ${Math.round(y)})`);
        const t0 = nowSec();
        const g = await director.eval(`window.__VS.glideTo(${x}, ${y}, ${durationMs}, ${curveDir})`);
        const t1 = nowSec();
        if (g) pushBezierCursor(g.x0, g.y0, g.x1, g.y1, t0, t1, curveDir);
        if (hoverPauseMs > 0) await storySleep(hoverPauseMs);

        const lastT = cursorTrack[cursorTrack.length - 1]?.t || 0;
        const tClick = Number(Math.max(lastT, nowSec()).toFixed(4));
        cursorTrack.push({ t: tClick, x: Number(x.toFixed(1)), y: Number(y.toFixed(1)), click: 1 });
        clickRipples.push({ t: tClick, x: Number(x.toFixed(1)), y: Number(y.toFixed(1)) });

        if (useDomClickFallback) {
          await director.eval('window.__VS.clickLastElementDom()');
        } else {
          await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
          await storySleep(55);
          await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
        }
        await storySleep(95);
        cursorTrack.push({ t: nowSec(), x: Number(x.toFixed(1)), y: Number(y.toFixed(1)), click: 0 });
        if (pauseAfterMs) await storySleep(pauseAfterMs);
        return { x, y, tClick };
      },
      glideAndClick: async (selectors, {
        textIncludes = null,
        durationMs = 580,
        curveDir = -1,
        hoverPauseMs = 110,
        pauseAfterMs = 550,
        label = '',
        preferLast = false,
        inViewportOnly = false,
        minY = -9999,
        excludeHeader = false,
        useDomClickFallback = false,
      } = {}) => {
        await director.ensureCursor();
        let target = null;
        const opts = { preferLast, inViewportOnly, minY, excludeHeader };
        for (let tries = 0; tries < 12; tries++) {
          target = await director.eval(`window.__VS.findElement(${JSON.stringify(selectors)}, ${JSON.stringify(textIncludes)}, ${JSON.stringify(opts)})`);
          if (target) break;
          await sleep(150);
        }
        if (!target) {
          console.warn(`      ⚠️ پیدا نشد: ${label || JSON.stringify(selectors)}`);
          return null;
        }
        if (!target.inView) {
          const updated = await director.eval('window.__VS.scrollLastElementIntoView(850)');
          if (updated) target = updated;
        }
        return director.clickAt(target.x, target.y, {
          durationMs, curveDir, hoverPauseMs, pauseAfterMs,
          label: label || String(selectors),
          useDomClickFallback,
        });
      },
      clickPinkHighlight: async ({ durationMs = 520, curveDir = -1, hoverPauseMs = 130, pauseAfterMs = 420 } = {}) => {
        await director.ensureCursor();
        let target = null;
        for (let tries = 0; tries < 12; tries++) {
          target = await director.eval('window.__VS.findPinkHighlightButton()');
          if (target) break;
          await sleep(130);
        }
        if (!target) {
          console.warn('      ⚠️ دکمه هایلایت صورتی در نوار انتخاب متن پیدا نشد');
          return null;
        }
        const clickRes = await director.clickAt(target.x, target.y, {
          durationMs, curveDir, hoverPauseMs, pauseAfterMs: 120,
          label: `هایلایت صورتی (${target.label})`,
          useDomClickFallback: true,
        });
        await director.eval(`(() => {
          const enP = document.querySelector('#__vs-lyric-para p');
          const phraseEn = 'If you want it, you gotta prove it. Like we do it.';
          if (enP && !enP.querySelector('mark[data-vs-pink-en="1"]')) {
            const txt = enP.textContent || '';
            const idx = txt.indexOf(phraseEn);
            if (idx >= 0) {
              enP.innerHTML =
                txt.slice(0, idx) +
                '<mark data-vs-pink-en="1" style="background:rgba(244,114,182,0.42);color:inherit;border-radius:6px;padding:1px 4px;box-decoration-break:clone;transition:background 260ms ease;">' +
                phraseEn +
                '</mark>' +
                txt.slice(idx + phraseEn.length);
            }
          }
          const sub = document.querySelector('#__vs-lyric-para .__vs-sub-fa');
          if (!sub || sub.querySelector('mark[data-vs-pink-fa="1"]')) return;
          const phrase = 'اگه می‌خوایش، باید ثابتش کنی؛ دقیقاً به سبکِ خودمون!';
          const txt = sub.textContent || '';
          const idx = txt.indexOf(phrase);
          if (idx < 0) return;
          sub.innerHTML =
            txt.slice(0, idx) +
            '<mark data-vs-pink-fa="1" style="background:rgba(244,114,182,0.34);color:inherit;border-radius:6px;padding:1px 6px;box-decoration-break:clone;transition:background 260ms ease;">' +
            phrase +
            '</mark>' +
            txt.slice(idx + phrase.length);
        })()`);
        if (pauseAfterMs) await storySleep(Math.max(0, pauseAfterMs - 120));
        return clickRes;
      },
      clickSelectionAction: async (labelText, { durationMs = 500, curveDir = -1, hoverPauseMs = 130, pauseAfterMs = 550 } = {}) => {
        await director.ensureCursor();
        let target = null;
        for (let tries = 0; tries < 12; tries++) {
          target = await director.eval(`window.__VS.findSelectionAction(${JSON.stringify(labelText)})`);
          if (target) break;
          await sleep(130);
        }
        if (!target) {
          console.warn(`      ⚠️ دکمه "${labelText}" در نوار انتخاب متن پیدا نشد`);
          return null;
        }
        return director.clickAt(target.x, target.y, {
          durationMs, curveDir, hoverPauseMs, pauseAfterMs,
          label: labelText,
          useDomClickFallback: true,
        });
      },
      dismissPopups: async () => director.eval('window.__VS && window.__VS.dismissPopups()'),
      scrollToTopAll: async () => director.eval('window.__VS && window.__VS.scrollToTopAll()'),
      injectLyricParagraph: async (enText, faText, muggleEn, muggleFa, targetPageIndex = null) => {
        const res = await director.eval(`window.__VS.injectLyricParagraph(${JSON.stringify(enText)}, ${JSON.stringify(faText)}, ${JSON.stringify(muggleEn)}, ${JSON.stringify(muggleFa)}, ${targetPageIndex === null || targetPageIndex === undefined ? 'null' : Number(targetPageIndex)})`);
        console.log('      📖 تزریق پاراگراف دوزبانه‌ی هماهنگ با موزیک:', JSON.stringify(res));
        return res;
      },
      smoothScrollToText: async (needle, durationMs = 2400, viewportRatio = 0.42) => {
        await director.ensureCursor();
        // Glide the cursor onto the circular slider thumb BEFORE scrolling starts,
        // then ride the real thumb rect frame-by-frame during the whole scroll.
        const thumb = await director.eval(`(() => {
          let best = null;
          for (const el of document.querySelectorAll('[role="slider"]')) {
            const r = el.getBoundingClientRect();
            if (r.width > 0 && r.height > 0 && r.top > window.innerHeight * 0.6) {
              if (!best || r.top > best.top) best = r;
            }
          }
          return best ? { x: best.left + best.width / 2, y: best.top + best.height / 2 } : null;
        })()`);
        if (thumb) {
          await director.glideOnly(thumb.x, thumb.y, { durationMs: 420, curveDir: 1 });
          await storySleep(70);
        }
        const t0 = nowSec();
        scrollTrack.push({ t: t0, v: 0 });
        const res = await director.eval(`window.__VS.smoothScrollToText(${JSON.stringify(needle)}, ${durationMs}, ${viewportRatio})`);
        if (res?.velLog?.length) {
          for (const pt of res.velLog) {
            scrollTrack.push({ t: Number((t0 + pt.dtSec).toFixed(4)), v: pt.v });
          }
        }
        if (Array.isArray(res?.cursorSamples) && res.cursorSamples.length) {
          let lastT = cursorTrack[cursorTrack.length - 1]?.t || 0;
          for (const s of res.cursorSamples) {
            const tt = Number((t0 + s.dtSec).toFixed(4));
            if (tt >= lastT) {
              cursorTrack.push({ t: tt, x: s.x, y: s.y, click: 0 });
              lastT = tt;
            }
          }
        }
        scrollTrack.push({ t: nowSec(), v: 0 });
        if (res?.ok) console.log(`      📜 اسکرول سینمایی روان (${res.scrolled || 0}px در ${durationMs}ms · y=${res.top}px): "${needle.slice(0, 36)}..."`);
        else console.warn(`      ⚠️ متن برای اسکرول پیدا نشد: "${needle}"`);
        return res;
      },
      typeText: async (text, delayMs = 30) => {
        for (const ch of [...text]) {
          await cdp.send('Input.insertText', { text: ch });
          await storySleep(delayMs);
        }
      },
      pressKey: async (key = 'Enter') => {
        const code = key === 'Enter' ? 13 : key === 'Escape' ? 27 : 0;
        await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key, windowsVirtualKeyCode: code });
        await storySleep(45);
        await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key, windowsVirtualKeyCode: code });
      },
      selectExactText: async (needle, opts = {}) => {
        await director.ensureCursor();
        const tBefore = nowSec();
        const res = await director.eval(`window.__VS.selectExactText(${JSON.stringify(needle)}, ${JSON.stringify(opts)})`);
        const tAfter = nowSec();
        if (res) {
          const glideDur = res.glideInfo?.durSec || 0.45;
          const tGlideEnd = tBefore + glideDur;
          if (res.glideInfo) {
            pushBezierCursor(res.glideInfo.x0, res.glideInfo.y0, res.glideInfo.x1, res.glideInfo.y1, tBefore, tGlideEnd, -1, 24);
          }
          const tDragStart = tAfter - (res.dragDurSec || 0.6);
          if (Array.isArray(res.dragSamples) && res.dragSamples.length) {
            let lastT = cursorTrack[cursorTrack.length - 1]?.t || 0;
            for (const s of res.dragSamples) {
              const tt = Number((tDragStart + s.dtSec).toFixed(4));
              if (tt >= lastT) {
                cursorTrack.push({ t: tt, x: s.x, y: s.y, click: 0 });
                lastT = tt;
              }
            }
          }
          console.log(`      ✨ انتخاب نرم کلمه‌به‌کلمه: "${res.phrase}" (${res.dragDurSec}s · مرکز ${Math.round(res.x)},${Math.round(res.y)})`);
        } else {
          console.warn(`      ⚠️ متن دقیق پیدا نشد: "${needle}"`);
        }
        return res;
      },
    };

    if (projectConfig.setupJourney && !cardsOnly) await projectConfig.setupJourney(director);

    let totalDuration = 0;
    let journeyRes = { frames: 0, receivedFrames: 0, effectiveLiveFps: 0 };
    let journeyRawPremiereFile = null;

    if (!cardsOnly) {
      // Activate Cinema Time-Dilation (3x slow-motion inside Blink + Framer Motion -> 120fps butter-smooth output!)
      activeSlowMo = safeSlowMo;
      await setBrowserTimeScale(1 / activeSlowMo);
      tRecStart = Date.now();
      const rec = await startTimeDilatedScreencast(cdp, {
        outPath: journeyMkv,
        storyFps,
        slowMo: activeSlowMo,
        maxWidth: pixelWidth,
        maxHeight: pixelHeight,
        quality: 95,
      });
      await projectConfig.runJourney(director);
      totalDuration = nowSec();
      journeyRes = await rec.stop();

      // Immediately restore normal 1.0x browser speed before capturing cards & leaderboard!
      activeSlowMo = 1;
      await setBrowserTimeScale(1.0);

      console.log(`\n✅ ضبط تک‌برداشت بدون لگ v22.0 کامل شد! (${totalDuration.toFixed(2)}s · ${journeyRes.frames} فریم · ${journeyRes.receivedFrames} فریم زنده [${journeyRes.effectiveLiveFps}fps واقعی انیمیشن!] · ${cursorTrack.length} نقطه‌ی کرسر)`);

      if (rawOutDir) {
        const ext = getOutputExtension(rawCodec);
        const rawJourneyPath = path.join(rawOutDir, `journey-raw-native-${storyFps}fps${ext}`);
        console.log(`   🎞️ ذخیره نسخه RAW نیتیو Journey برای Adobe Premiere: ${path.basename(rawJourneyPath)} ...`);
        await transcodeLosslessToPremiereRaw(journeyMkv, rawJourneyPath, storyFps, rawCodec);
        journeyRawPremiereFile = path.relative(projectDir, rawJourneyPath).replace(/\\/g, '/');
      }
    } else {
      for (const f of fs.readdirSync(cardsDir)) {
        fs.rmSync(path.join(cardsDir, f), { recursive: true, force: true });
      }
      console.log(`\n🧹 همه عکس‌های قبلی در ${cardsDir} پاک شدند.`);
    }

    if (typeof projectConfig.afterJourneyBeforeCards === 'function') {
      await projectConfig.afterJourneyBeforeCards(director);
    }

    const capturedCards = [];
    const featureCards = Array.isArray(projectConfig.featureCards) ? projectConfig.featureCards : [];
    if (featureCards.length > 0) {
      console.log(`\n🃏 شروع عکاسی نیتیو ${pixelWidth}×${pixelHeight} بدون افت کیفیت از ${featureCards.length} فیچر (حساب کامل سطح ۹۹ علیرضا کارگر)...`);
      for (const card of featureCards) {
        try {
          await director.goto(card.route, card.waitMs || 1800);
          for (let tryNav = 0; tryNav < 2; tryNav++) {
            const navCheck = await director.eval(`(() => {
              const p = window.location.pathname || '';
              const txt = document.body?.innerText || '';
              const looksHome = p === '/' || (txt.includes('زیست‌بومِ کتاب‌های دوزبانه') && txt.includes('کتاب روز'));
              return { p, looksHome };
            })()`);
            if (navCheck && !navCheck.looksHome && navCheck.p.startsWith(card.route.split('?')[0])) break;
            const fullUrl = new URL(card.route, url).href;
            await cdp.send('Page.navigate', { url: fullUrl });
            await sleep(1600);
          }
          await director.eval(`(() => {
            document.documentElement.classList.add('dark');
            document.documentElement.style.colorScheme = 'dark';
            try { localStorage.setItem('theme', 'dark'); } catch {}
            window.__VS && window.__VS.upgradeHeaderAuthPill();
          })()`);

          if (card.waitForNoText) await director.waitForNoText(card.waitForNoText, 4000);
          if (card.waitForText) await director.waitForText(card.waitForText, 3500);
          await director.dismissPopups();
          await sleep(220);

          if (typeof card.prepare === 'function') {
            await card.prepare(director);
            await sleep(260);
          }
          await director.eval('window.__VS && window.__VS.upgradeHeaderAuthPill()');
          if (card.scrollY) await director.eval(`window.scrollTo({ top: ${card.scrollY}, behavior: 'instant' })`);
          await sleep(280);

          const pageStatus = await director.eval(`(() => {
            const txt = (document.body?.innerText || '').trim();
            const is404 = txt.includes('404') && (txt.includes('Not Found') || txt.includes('پیدا نشد'));
            const isError = txt.includes('مشکلی پیش آمد') || txt.includes('خطای غیرمنتظره') || txt.includes('بارگذاری نشد') || txt.includes('خطا در ارتباط با سرور');
            return { len: txt.length, is404, isError };
          })()`);

          if ((pageStatus?.is404 || pageStatus?.isError || (pageStatus?.len || 0) < 25) && card.fallbackRoute) {
            console.warn(`   ⚠️ کارت [${card.id}] (${card.route}) خطا داد — سوییچ خودکار به ${card.fallbackRoute}`);
            await director.goto(card.fallbackRoute, 1700);
            await director.eval(`(() => { document.documentElement.classList.add('dark'); window.__VS && window.__VS.upgradeHeaderAuthPill(); })()`);
            await sleep(280);
            card.title = card.fallbackTitle || card.title;
            card.subtitle = card.fallbackSubtitle || card.subtitle;
          } else if (pageStatus?.is404 || pageStatus?.isError || (pageStatus?.len || 0) < 25) {
            console.warn(`   ⚠️ کارت [${card.id}] (${card.route}) رد شد.`);
            continue;
          }

          const outPng = path.join(cardsDir, `${card.id}.png`);
          const { data } = await cdp.send('Page.captureScreenshot', { format: 'png', fromSurface: true });
          const pngBuf = Buffer.from(data, 'base64');
          fs.writeFileSync(outPng, pngBuf);
          if (rawCardsDir) fs.writeFileSync(path.join(rawCardsDir, `${card.id}.png`), pngBuf);

          capturedCards.push({
            id: card.id,
            title: card.title,
            subtitle: card.subtitle || '',
            badge: card.badge || '',
            route: card.route,
            file: path.relative(cacheDir, outPng).replace(/\\/g, '/'),
          });
          console.log(`   🖼️  کارت نیتیو ${pixelWidth}×${pixelHeight} [${card.id}] ذخیره شد — ${card.title}`);
        } catch (err) {
          console.warn(`   ⚠️ خطا در ثبت کارت [${card.id}]: ${err?.message || err}`);
        }
      }
      console.log(`✅ ${capturedCards.length} کارت نیتیو ${pixelWidth}×${pixelHeight} آماده شد!`);
    }

    let lbClimbMeta = null;
    if (!cardsOnly) {
      try {
        lbClimbMeta = await recordNativeLeaderboardClimb({
          cdp,
          director,
          projectDir,
          cacheDir,
          rawOutDir,
          baseUrl: url,
          fps: safeLbFps,
          rawCodec,
          setLiveLeaderboardOverride,
        });
      } catch (lbErr) {
        setLiveLeaderboardOverride(null);
        console.warn(`   ⚠️ خطا در ضبط کلیپ صعود لیدربورد: ${lbErr?.message || lbErr}`);
      }
    }

    const markersPath = path.join(cacheDir, 'markers.json');
    if (cardsOnly) {
      let existing = {};
      if (fs.existsSync(markersPath)) {
        try { existing = JSON.parse(fs.readFileSync(markersPath, 'utf8')); } catch {}
      }
      const updated = { ...existing, cardsUpdatedAt: new Date().toISOString(), cards: capturedCards };
      fs.writeFileSync(markersPath, JSON.stringify(updated, null, 2));
      return updated;
    }

    const meta = {
      recordedAt: new Date().toISOString(),
      baseUrl: url,
      width: recWidth,
      height: recHeight,
      dpr: safeDpr,
      pixelWidth,
      pixelHeight,
      slowMo: safeSlowMo,
      gpuRenderer: browser.gpuRenderer,
      journeyFile: 'journey.mkv',
      journeyRawPremiereFile,
      duration: totalDuration,
      frames: journeyRes.frames,
      receivedFrames: journeyRes.receivedFrames,
      effectiveLiveFps: journeyRes.effectiveLiveFps,
      fps: storyFps,
      markers,
      cursorTrack,
      clickRipples,
      scrollTrack,
      audioClips,
      cards: capturedCards,
      lbClimb: lbClimbMeta,
    };
    fs.writeFileSync(markersPath, JSON.stringify(meta, null, 2));
    return meta;
  } finally {
    browser.close();
  }
}

export async function recordLeaderboardOnly({
  projectConfig,
  projectDir,
  baseUrl,
  fps = 120,
  dpr = 1.333333,
  rawCodec = 'mp4-master',
}) {
  const url = baseUrl || projectConfig.defaultBaseUrl || 'http://localhost:3000';
  const cacheDir = path.join(projectDir, '.cache');
  const rawOutDir = path.join(projectDir, 'output', 'raw');
  fs.mkdirSync(cacheDir, { recursive: true });
  fs.mkdirSync(rawOutDir, { recursive: true });

  const safeDpr = Math.max(1, Math.min(2, Number(dpr) || 1.333333));
  const recFps = Math.min(120, Math.max(30, Number(fps) || 120));

  const { browser, cdp, setLiveLeaderboardOverride } = await setupStudioSession({
    projectConfig,
    url,
    recWidth: 1920,
    recHeight: 1080,
    dpr: safeDpr,
    profileName: `vs-lb-only-${projectConfig.id}`,
  });

  const miniDirector = {
    eval: async (expr, timeoutMs = 20000) => {
      let timer;
      try {
        const res = await Promise.race([
          cdp.send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }),
          new Promise((_, rej) => { timer = setTimeout(() => rej(new Error('Runtime.evaluate timed out')), timeoutMs); }),
        ]);
        if (res?.exceptionDetails) {
          console.warn('      ⚠️ page JS exception:', res.exceptionDetails.exception?.description || res.exceptionDetails.text);
          return null;
        }
        return res?.result?.value;
      } catch {
        return null;
      } finally {
        clearTimeout(timer);
      }
    },
    waitForText: async (substr, timeoutMs = 6000) => {
      const deadline = Date.now() + timeoutMs;
      while (Date.now() < deadline) {
        const ok = await miniDirector.eval(`(document.body?.innerText || '').includes(${JSON.stringify(substr)})`);
        if (ok) return true;
        await sleep(140);
      }
      return false;
    },
  };

  try {
    const lbMeta = await recordNativeLeaderboardClimb({
      cdp,
      director: miniDirector,
      projectDir,
      cacheDir,
      rawOutDir,
      baseUrl: url,
      fps: recFps,
      rawCodec,
      setLiveLeaderboardOverride,
    });
    const markersPath = path.join(cacheDir, 'markers.json');
    if (lbMeta && fs.existsSync(markersPath)) {
      const existing = JSON.parse(fs.readFileSync(markersPath, 'utf8'));
      existing.lbClimb = lbMeta;
      fs.writeFileSync(markersPath, JSON.stringify(existing, null, 2));
    }
    return lbMeta;
  } finally {
    browser.close();
  }
}
