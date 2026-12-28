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
}) {
  const chromeBin = findChrome();
  const userDataDir = path.join(os.tmpdir(), `${profileName}-${Date.now()}-${Math.floor(Math.random() * 9999)}`);
  fs.mkdirSync(userDataDir, { recursive: true });

  const args = [
    '--headless=new',
    '--disable-gpu-sandbox',
    '--no-sandbox',
    '--disable-setuid-sandbox',
    '--disable-dev-shm-usage',
    '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding',
    '--autoplay-policy=no-user-gesture-required',
    '--hide-scrollbars',
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${userDataDir}`,
    `--window-size=${width},${height}`,
    url,
  ];
  const proc = spawn(chromeBin, args, { stdio: 'ignore' });

  let wsUrl = null;
  for (let i = 0; i < 65; i++) {
    await sleep(160);
    try {
      const targets = await httpGetJson(`http://127.0.0.1:${port}/json`);
      const page = targets.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
      if (page) { wsUrl = page.webSocketDebuggerUrl; break; }
    } catch {}
  }
  if (!wsUrl) {
    proc.kill('SIGKILL');
    throw new Error('اتصال به Chrome DevTools برقرار نشد.');
  }

  const ws = await connectWebSocket(wsUrl);
  const cdp = new CDPClient(ws);
  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');
  await cdp.send('DOM.enable');
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width, height, deviceScaleFactor: dpr, mobile: false,
  });

  return {
    cdp,
    close: () => {
      try { cdp.close(); } catch {}
      try { proc.kill('SIGKILL'); } catch {}
      try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch {}
    },
  };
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
        [data-pwa-install], .pwa-install-banner { display: none !important; opacity: 0 !important; visibility: hidden !important; pointer-events: none !important; }
        * { cursor: none !important; scroll-behavior: auto !important; }
        body:not([data-vs-subtitles="on"]) .__vs-sub-fa { display: none !important; }
        body[data-vs-subtitles="on"] .__vs-sub-fa { display: block !important; }
      \`;
      (document.head || document.documentElement).appendChild(style);
    };

    // Keep header authenticated pill & scrub any leaked "کاربر مهمان #..." label
    const upgradeHeaderAuthPill = () => {
      const header = document.querySelector('header, nav');
      if (header) {
        const btns = Array.from(header.querySelectorAll('a, button'));
        for (const el of btns) {
          if (el.dataset && el.dataset.vsAuthUpgraded === '1') continue;
          const txt = (el.innerText || el.textContent || '').replace(/\\s+/g, ' ').trim();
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
      try {
        const w = document.createTreeWalker(document.body || document.documentElement, NodeFilter.SHOW_TEXT);
        while (w.nextNode()) {
          const n = w.currentNode;
          const v = n.nodeValue || '';
          if (v.includes('کاربر مهمان')) {
            n.nodeValue = v.replace(/کاربر مهمان(?:\\s*#[\\d۰-۹]+)?/g, ${JSON.stringify(userNameFa)});
          }
        }
      } catch {}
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

    const firePointerMove = (x, y) => {
      state.x = x; state.y = y;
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

        const smallDots = btns
          .filter((el) => {
            const r = el.getBoundingClientRect();
            return r.width <= 44 && r.height <= 44 && Math.abs(r.width - r.height) <= 10;
          })
          .sort((a, b) => a.getBoundingClientRect().left - b.getBoundingClientRect().left);
        if (smallDots.length >= 5) return pt(smallDots[2], 'pink-dot-3of5');

        if (hlBtns.length >= 3) return pt(hlBtns[2], 'hl-3rd');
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

      // Injects a 100% native-looking .bilingual-para-block around 20-30% into the chapter,
      // nestled cleanly between two real chapter paragraphs inside React's onMouseUp wrapper!
      injectLyricParagraph: (enHtml, faText, muggleEnText, muggleFaText) => {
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

        // Pick real inner <p> elements inside [data-paragraph-index] around 20% - 30% of the book/chapter
        const paras = Array.from(container.querySelectorAll('[data-paragraph-index] p')).filter((el) => {
          const t = (el.innerText || '').trim();
          return t.length > 55 && /[A-Za-z]{4,}/.test(t) && !el.closest('header, nav, aside, [role="dialog"], blockquote');
        });
        if (!paras.length) return { ok: false, reason: 'no-inner-p' };

        const targetIdx = Math.min(paras.length - 1, Math.max(2, Math.round(paras.length * 0.25)));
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
        // Insert inside the real .space-y-6 / ParagraphBlock wrapper so it inherits exact Bookzi margins + onMouseUp!
        anchorBlock.insertAdjacentElement('afterend', wrap1);
        if (muggleEnText) {
          const wrap2 = makeNativeBlock('__vs-muggle-para', muggleEnText, muggleFaText || '');
          wrap1.insertAdjacentElement('afterend', wrap2);
        }

        const pct = Math.round(((targetIdx + 1) / paras.length) * 100);
        const injectedY = Math.round(window.scrollY + wrap1.getBoundingClientRect().top);
        return { ok: true, injectedAfterIndex: targetIdx, totalParas: paras.length, pct: pct + '%', injectedY };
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

        let rect = measureRect(hit);
        const sc = findScrollContainer(hit.parent);
        const delta = rect.top - window.innerHeight * targetViewportRatio;
        const animRes = await smoothAnimateScroll(sc, delta, durationMs);
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));

        // Up to 2 short convergence passes using the SAME scroll container sc
        for (let pass = 0; pass < 2; pass++) {
          hit = window.__VS.findTextNode(needle) || hit;
          rect = measureRect(hit);
          if (rect.top >= 160 && rect.bottom <= window.innerHeight - 200) break;
          await smoothAnimateScroll(sc, rect.top - window.innerHeight * targetViewportRatio, 480);
          await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        }
        rect = measureRect(hit);
        return { ok: true, top: Math.round(rect.top), scrolled: animRes.scrolled, velLog: animRes.velLog };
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

        const allRects = Array.from(probeRange.getClientRects());
        const firstR = allRects[0] || rect;
        const lastR = allRects[allRects.length - 1] || rect;
        const sx = firstR.left + 3, sy = firstR.top + firstR.height / 2;
        const ex = lastR.right - 3, ey = lastR.top + lastR.height / 2;

        const glideInfo = await window.__VS.glideTo(sx, sy, glideDurationMs, -1);
        await new Promise((r) => setTimeout(r, 60));

        const sel = window.getSelection();
        const dur = Math.max(140, dragDurationMs);
        const dragSamples = [];
        const dragStartPerf = performance.now();

        await new Promise((resolve) => {
          const step = (now) => {
            const elapsed = now - dragStartPerf;
            const p = Math.min(1, elapsed / dur);
            // Slight ease-in-out with smooth readable middle pace for word-by-word lyrics!
            const e = p < 0.08
              ? smootherstep(p / 0.08) * 0.06
              : p > 0.92
                ? 0.94 + smootherstep((p - 0.92) / 0.08) * 0.06
                : 0.06 + ((p - 0.08) / 0.84) * 0.88;
            const chars = Math.max(1, Math.round(e * needle.length));
            const r = document.createRange();
            r.setStart(hit.node, hit.index);
            r.setEnd(hit.node, hit.index + chars);
            sel.removeAllRanges();
            sel.addRange(r);
            const curRects = r.getClientRects();
            const curLast = curRects[curRects.length - 1] || firstR;
            const cx = curLast.right - 2;
            const cy = curLast.top + curLast.height / 2;
            state.x = cx; state.y = cy;
            dragSamples.push({ dtSec: Number((elapsed / 1000).toFixed(4)), x: Number(cx.toFixed(1)), y: Number(cy.toFixed(1)) });
            if (p >= 1) {
              state.x = ex; state.y = ey;
              resolve();
            } else {
              requestAnimationFrame(step);
            }
          };
          requestAnimationFrame(step);
        });

        document.dispatchEvent(new Event('selectionchange'));
        hit.parent.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, cancelable: true, clientX: ex, clientY: ey }));
        hit.parent.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true, clientX: ex, clientY: ey }));
        return {
          phrase: needle,
          x: (sx + ex) / 2,
          y: (sy + ey) / 2,
          sx, sy, ex, ey,
          glideInfo,
          dragSamples,
          dragDurSec: Number((dur / 1000).toFixed(4)),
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
    new MutationObserver(() => upgradeHeaderAuthPill()).observe(document.documentElement, { childList: true, subtree: true });
  })();`;
}

async function startScreencastRecorder(cdp, outMp4Path, fps = 60, width = 1920, height = 1080) {
  let stopped = false;
  let frameCount = 0;
  let receivedFrames = 0;
  let latestBuf = null;
  let stdinDraining = false;

  const ff = spawn(
    'ffmpeg',
    [
      '-y', '-loglevel', 'error',
      '-f', 'image2pipe', '-vcodec', 'mjpeg', '-r', String(fps), '-i', '-',
      '-vf', `scale=${width}:${height}:flags=lanczos`,
      '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '14', '-pix_fmt', 'yuv420p',
      '-r', String(fps),
      outMp4Path,
    ],
    { stdio: ['pipe', 'ignore', 'pipe'] },
  );
  let ffErr = '';
  ff.stderr.on('data', (d) => { ffErr += d.toString(); });
  ff.stdin.on('drain', () => { stdinDraining = false; });

  const onFrame = (ev) => {
    cdp.send('Page.screencastFrameAck', { sessionId: ev.sessionId }).catch(() => {});
    if (stopped) return;
    try {
      latestBuf = Buffer.from(ev.data, 'base64');
      receivedFrames++;
    } catch {}
  };

  try {
    const { data } = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 86, fromSurface: true });
    latestBuf = Buffer.from(data, 'base64');
  } catch {}

  cdp.on('Page.screencastFrame', onFrame);
  await cdp.send('Page.startScreencast', {
    format: 'jpeg', quality: 82, maxWidth: width, maxHeight: height, everyNthFrame: 1,
  });

  const frameIntervalMs = 1000 / fps;
  const t0 = Date.now();
  const pumper = setInterval(() => {
    if (stopped || !latestBuf || stdinDraining) return;
    const expected = Math.floor((Date.now() - t0) / frameIntervalMs) + 1;
    let burst = 0;
    while (frameCount < expected && !stopped && burst < 4) {
      try {
        const ok = ff.stdin.write(latestBuf);
        frameCount++;
        burst++;
        if (!ok) {
          stdinDraining = true;
          break;
        }
      } catch {
        break;
      }
    }
  }, Math.max(6, Math.floor(frameIntervalMs / 2)));

  return {
    stop: async () => {
      stopped = true;
      clearInterval(pumper);
      cdp.off('Page.screencastFrame', onFrame);
      await cdp.send('Page.stopScreencast').catch(() => {});
      ff.stdin.end();
      await new Promise((resolve, reject) => {
        ff.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`FFmpeg journey encode failed: ${ffErr}`))));
      });
      return { frames: frameCount, receivedFrames, outMp4Path };
    },
  };
}

export async function recordOneTakeJourney({ projectConfig, projectDir, baseUrl, fps = 60 }) {
  const url = baseUrl || projectConfig.defaultBaseUrl || 'http://localhost:3000';
  const cacheDir = path.join(projectDir, '.cache');
  const cardsDir = path.join(cacheDir, 'cards');
  const audioDir = path.join(cacheDir, 'audio');
  fs.mkdirSync(cacheDir, { recursive: true });
  fs.mkdirSync(cardsDir, { recursive: true });
  fs.mkdirSync(audioDir, { recursive: true });

  const journeyMp4 = path.join(cacheDir, 'journey.mp4');
  const recWidth = 1920;
  const recHeight = 1080;
  const recFps = Math.min(60, Math.max(30, Number(fps) || 60));

  const userProfile = projectConfig.demoUser || { name: 'علیرضا کارگر', initial: 'ع', username: 'alireza', email: 'alireza@bookzi.ir' };
  const bootstrapScript = buildDirectorBootstrapScript(userProfile.name, userProfile.initial);

  console.log(`🎥 شروع ضبط تک‌برداشت 1080p روان (One-Take v18 @ ${recFps}fps + کرسر نیتیو 120fps) روی ${url}...`);
  const browser = await launchHeadlessChrome({
    url: 'about:blank',
    width: recWidth,
    height: recHeight,
    dpr: 1,
    profileName: `vs-onetake-${projectConfig.id}`,
  });
  const { cdp } = browser;

  try {
    await cdp.send('Network.enable');
    await cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: bootstrapScript });

    // Optional external mock-data localStorage seed (keeps mock data cleanly isolated in mock-data.mjs)
    if (projectConfig.localStorageSeedScript) {
      await cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: projectConfig.localStorageSeedScript });
    }

    // Try minting a genuine NextAuth session cookie so the whole site runs authenticated as علیرضا کارگر!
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

    if (Array.isArray(projectConfig.networkMocks) && projectConfig.networkMocks.length > 0) {
      await cdp.send('Fetch.enable', {
        patterns: projectConfig.networkMocks.map((m) => ({ urlPattern: m.urlPattern, requestStage: 'Request' })),
      });
      cdp.on('Fetch.requestPaused', async (ev) => {
        const reqUrl = ev.request.url || '';
        const method = (ev.request.method || 'GET').toUpperCase();
        const match = projectConfig.networkMocks.find((m) => {
          if (m.method && m.method.toUpperCase() !== method) return false;
          if (m.matchSubstring && !reqUrl.includes(m.matchSubstring)) return false;
          if (typeof m.matchFn === 'function' && !m.matchFn(reqUrl, ev.request)) return false;
          return true;
        });
        if (match) {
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
      });
    }

    let tRecStart = Date.now();
    const markers = [];
    const audioClips = [];
    // Native 120fps cursor & scroll telemetry tracks for compositor.mjs!
    const cursorTrack = [{ t: 0, x: 960, y: 540, click: 0 }];
    const clickRipples = [];
    const scrollTrack = [{ t: 0, v: 0 }];
    const nowSec = () => Number(((Date.now() - tRecStart) / 1000).toFixed(4));

    const pushBezierCursor = (x0, y0, x1, y1, t0, t1, curveDir = -1, steps = 28) => {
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
        const x = inv*inv*inv*x0 + 3*inv*inv*e*c1x + 3*inv*e*e*c2x + e*e*e*x1;
        const y = inv*inv*inv*y0 + 3*inv*inv*e*c1y + 3*inv*e*e*c2y + e*e*e*y1;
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
      sleep,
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
        await sleep(360);
        // 1) Prefer the ACTUAL /api/tts audio just played by Bookzi's Dictionary UI in the browser!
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
        // 2) Fallback: call Bookzi's exact /api/tts (en-US-AvaMultilingualNeural) directly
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
      eval: async (expr) => {
        const res = await cdp.send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
        return res?.result?.value;
      },
      getUrl: async () => String((await director.eval('window.location.href')) || ''),
      findElement: async (selectors, textIncludes = null, opts = {}) => {
        await director.ensureCursor();
        return director.eval(`window.__VS.findElement(${JSON.stringify(selectors)}, ${JSON.stringify(textIncludes)}, ${JSON.stringify(opts)})`);
      },
      clickSearchResult: async (textIncludes, { durationMs = 620, curveDir = -1, hoverPauseMs = 150, pauseAfterMs = 650 } = {}) => {
        await director.ensureCursor();
        let target = null;
        for (let tries = 0; tries < 12; tries++) {
          target = await director.eval(`window.__VS.findInSearchModal(${JSON.stringify(textIncludes)})`);
          if (target) break;
          await sleep(150);
        }
        if (!target) {
          console.warn(`      ⚠️ نتیجه‌ی جست‌وجو داخل مودال پیدا نشد: ${textIncludes}`);
          return null;
        }
        return director.clickAt(target.x, target.y, {
          durationMs,
          curveDir,
          hoverPauseMs,
          pauseAfterMs,
          label: `نتیجه جستجو (${target.label})`,
          useDomClickFallback: false,
        });
      },
      measureBox: async (selectors) => {
        return director.eval(`window.__VS.measureBox(${JSON.stringify(selectors)})`);
      },
      waitForUrl: async (substr, timeoutMs = 2800) => {
        const deadline = Date.now() + timeoutMs;
        while (Date.now() < deadline) {
          const href = await director.eval('window.location.href');
          if (href && String(href).includes(substr)) return true;
          await sleep(140);
        }
        return false;
      },
      waitForSelector: async (selector, timeoutMs = 4500) => {
        const deadline = Date.now() + timeoutMs;
        while (Date.now() < deadline) {
          const ok = await director.eval(`Boolean(document.querySelector(${JSON.stringify(selector)}))`);
          if (ok) return true;
          await sleep(140);
        }
        return false;
      },
      waitForText: async (substr, timeoutMs = 6000) => {
        const deadline = Date.now() + timeoutMs;
        while (Date.now() < deadline) {
          const ok = await director.eval(`(document.body?.innerText || '').includes(${JSON.stringify(substr)})`);
          if (ok) return true;
          await sleep(140);
        }
        return false;
      },
      waitForNoText: async (substr, timeoutMs = 7500) => {
        const deadline = Date.now() + timeoutMs;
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
        if (hoverPauseMs > 0) await sleep(hoverPauseMs);

        const tClick = nowSec();
        cursorTrack.push({ t: tClick, x: Number(x.toFixed(1)), y: Number(y.toFixed(1)), click: 1 });
        clickRipples.push({ t: tClick, x: Number(x.toFixed(1)), y: Number(y.toFixed(1)) });

        if (useDomClickFallback) {
          await director.eval('window.__VS.clickLastElementDom()');
        } else {
          await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
          await sleep(55);
          await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
        }
        await sleep(95);
        cursorTrack.push({ t: nowSec(), x: Number(x.toFixed(1)), y: Number(y.toFixed(1)), click: 0 });
        if (pauseAfterMs) await sleep(pauseAfterMs);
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
        for (let tries = 0; tries < 10; tries++) {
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
          durationMs,
          curveDir,
          hoverPauseMs,
          pauseAfterMs,
          label: label || String(selectors),
          useDomClickFallback,
        });
      },
      clickPinkHighlight: async ({ durationMs = 520, curveDir = -1, hoverPauseMs = 130, pauseAfterMs = 420 } = {}) => {
        await director.ensureCursor();
        let target = null;
        for (let tries = 0; tries < 10; tries++) {
          target = await director.eval('window.__VS.findPinkHighlightButton()');
          if (target) break;
          await sleep(130);
        }
        if (!target) {
          console.warn('      ⚠️ دکمه هایلایت صورتی در نوار انتخاب متن پیدا نشد');
          return null;
        }
        return director.clickAt(target.x, target.y, {
          durationMs,
          curveDir,
          hoverPauseMs,
          pauseAfterMs,
          label: `هایلایت صورتی (${target.label})`,
          useDomClickFallback: true,
        });
      },
      clickSelectionAction: async (labelText, { durationMs = 500, curveDir = -1, hoverPauseMs = 130, pauseAfterMs = 550 } = {}) => {
        await director.ensureCursor();
        let target = null;
        for (let tries = 0; tries < 10; tries++) {
          target = await director.eval(`window.__VS.findSelectionAction(${JSON.stringify(labelText)})`);
          if (target) break;
          await sleep(130);
        }
        if (!target) {
          console.warn(`      ⚠️ دکمه "${labelText}" در نوار انتخاب متن پیدا نشد`);
          return null;
        }
        return director.clickAt(target.x, target.y, {
          durationMs,
          curveDir,
          hoverPauseMs,
          pauseAfterMs,
          label: labelText,
          useDomClickFallback: true,
        });
      },
      dismissPopups: async () => director.eval('window.__VS && window.__VS.dismissPopups()'),
      scrollToTopAll: async () => director.eval('window.__VS && window.__VS.scrollToTopAll()'),
      injectLyricParagraph: async (enText, faText, muggleEn, muggleFa) => {
        const res = await director.eval(`window.__VS.injectLyricParagraph(${JSON.stringify(enText)}, ${JSON.stringify(faText)}, ${JSON.stringify(muggleEn)}, ${JSON.stringify(muggleFa)})`);
        console.log('      📖 تزریق پاراگراف دوزبانه‌ی هماهنگ با موزیک:', JSON.stringify(res));
        return res;
      },
      smoothScrollToText: async (needle, durationMs = 2400, viewportRatio = 0.42) => {
        const t0 = nowSec();
        scrollTrack.push({ t: t0, v: 0 });
        const res = await director.eval(`window.__VS.smoothScrollToText(${JSON.stringify(needle)}, ${durationMs}, ${viewportRatio})`);
        if (res?.velLog?.length) {
          for (const pt of res.velLog) {
            scrollTrack.push({ t: Number((t0 + pt.dtSec).toFixed(4)), v: pt.v });
          }
        }
        scrollTrack.push({ t: nowSec(), v: 0 });
        if (res?.ok) console.log(`      📜 اسکرول سینمایی (${res.scrolled || 0}px در ${durationMs}ms · y=${res.top}px): "${needle.slice(0, 36)}..."`);
        else console.warn(`      ⚠️ متن برای اسکرول پیدا نشد: "${needle}"`);
        return res;
      },
      typeText: async (text, delayMs = 30) => {
        for (const ch of [...text]) {
          await cdp.send('Input.insertText', { text: ch });
          await sleep(delayMs);
        }
      },
      pressKey: async (key = 'Enter') => {
        const code = key === 'Enter' ? 13 : key === 'Escape' ? 27 : 0;
        await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key, windowsVirtualKeyCode: code });
        await sleep(45);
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
            pushBezierCursor(res.glideInfo.x0, res.glideInfo.y0, res.glideInfo.x1, res.glideInfo.y1, tBefore, tGlideEnd, -1, 20);
          }
          const tDragStart = tAfter - (res.dragDurSec || 0.6);
          if (Array.isArray(res.dragSamples) && res.dragSamples.length) {
            for (const s of res.dragSamples) {
              cursorTrack.push({ t: Number((tDragStart + s.dtSec).toFixed(4)), x: s.x, y: s.y, click: 0 });
            }
          }
          console.log(`      ✨ انتخاب نرم کلمه‌به‌کلمه: "${res.phrase}" (${res.dragDurSec}s · مرکز ${Math.round(res.x)},${Math.round(res.y)})`);
        } else {
          console.warn(`      ⚠️ متن دقیق پیدا نشد: "${needle}"`);
        }
        return res;
      },
    };

    if (projectConfig.setupJourney) await projectConfig.setupJourney(director);

    tRecStart = Date.now();
    const rec = await startScreencastRecorder(cdp, journeyMp4, recFps, recWidth, recHeight);
    await projectConfig.runJourney(director);
    const totalDuration = nowSec();
    const res = await rec.stop();
    console.log(`\n✅ ضبط تک‌برداشت پیوسته کامل شد! (${totalDuration.toFixed(2)}s · ${res.frames} فریم · ${res.receivedFrames} فریم زنده · ${cursorTrack.length} نقطه‌ی کرسر 120fps)`);

    // Capture crisp lossless 1920x1080 PNG plates for ALL feature cards in Act 3!
    const capturedCards = [];
    const featureCards = Array.isArray(projectConfig.featureCards) ? projectConfig.featureCards : [];
    if (featureCards.length > 0) {
      console.log(`\n🃏 شروع عکاسی 1080p بدون افت کیفیت از ${featureCards.length} فیچر (با حساب کامل سطح ۹۹ علیرضا کارگر)...`);
      for (const card of featureCards) {
        try {
          await director.goto(card.route, card.waitMs || 1800);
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
            const isError = txt.includes('بارگذاری نشد') || txt.includes('خطا در ارتباط با سرور');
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
          fs.writeFileSync(outPng, Buffer.from(data, 'base64'));
          capturedCards.push({
            id: card.id,
            title: card.title,
            subtitle: card.subtitle || '',
            badge: card.badge || '',
            route: card.route,
            file: path.relative(cacheDir, outPng).replace(/\\/g, '/'),
          });
          console.log(`   🖼️  کارت [${card.id}] کامل و بدون خطا ذخیره شد — ${card.title}`);
        } catch (err) {
          console.warn(`   ⚠️ خطا در ثبت کارت [${card.id}]: ${err?.message || err}`);
        }
      }
      console.log(`✅ ${capturedCards.length} کارت 1080p واقعی آماده شد!`);
    }

    const meta = {
      recordedAt: new Date().toISOString(),
      baseUrl: url,
      width: recWidth,
      height: recHeight,
      duration: totalDuration,
      frames: res.frames,
      receivedFrames: res.receivedFrames,
      fps: recFps,
      markers,
      cursorTrack,
      clickRipples,
      scrollTrack,
      audioClips,
      cards: capturedCards,
    };
    fs.writeFileSync(path.join(cacheDir, 'markers.json'), JSON.stringify(meta, null, 2));
    return meta;
  } finally {
    browser.close();
  }
}
