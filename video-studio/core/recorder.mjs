/**
 * Video Studio v7.0 — Live Real-App Video Recorder (Zero Screenshots, Zero Fake UI)
 *
 * Drives the user's REAL running web app in headless Chrome/Edge via CDP:
 *  - Injects the user's matte-black cursor (assets/cursor-normal.png / cursor-click.png)
 *    with smooth Cubic Bézier motion + soft shadow + click ripple.
 *  - NEVER hardcodes pixel coordinates: every move/click queries live DOM
 *    `getBoundingClientRect()` so the cursor ALWAYS lands dead-center on the real button.
 *  - Strips Next.js dev badges (`nextjs-portal`, `#__next-build-watcher`) cleanly.
 *  - Intercepts configured API endpoints via CDP `Fetch.enable` (e.g. `/api/ai/chat` so the
 *    100% REAL in-app AI panel renders a live answer without needing an external LLM key,
 *    and `/api/vocabulary` so the real vocabulary page is never empty).
 *  - Records every scene as a REAL live 30fps `.mp4` video clip (NOT static screenshots!).
 */
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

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

/**
 * Zero-dependency RFC-6455 WebSocket client (works on Node 18, 20, 22+).
 */
function connectWebSocket(wsUrl) {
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
  close() { this.ws.close(); }
}

export async function launchHeadlessChrome({
  url = 'about:blank',
  width = 1600,
  height = 900,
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
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${userDataDir}`,
    `--window-size=${width},${height}`,
    url,
  ];
  const proc = spawn(chromeBin, args, { stdio: 'ignore' });

  let wsUrl = null;
  for (let i = 0; i < 60; i++) {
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

function toDataUri(filePath) {
  if (!fs.existsSync(filePath)) return '';
  return `data:image/png;base64,${fs.readFileSync(filePath).toString('base64')}`;
}

/**
 * In-page Director Runtime injected on every navigation:
 *  - Hides Next.js dev badges & PWA popups
 *  - Draws the matte-black rounded cursor with soft shadow + whisper halo + click ripple
 *  - Provides Cubic Bézier human gliding, real DOM target discovery, smooth scroll,
 *    and real text-selection Range creation so Bookzi's real TextSelectionMenu opens.
 */
function buildDirectorBootstrapScript(cursorNormalUri, cursorClickUri) {
  return `(() => {
    if (window.__VS_READY) return;
    window.__VS_READY = true;

    const style = document.createElement('style');
    style.id = '__vs-studio-style';
    style.textContent = \`
      nextjs-portal, #__next-build-watcher, [data-nextjs-toast], [data-nextjs-dialog-overlay],
      [data-pwa-install], .pwa-install-banner { display: none !important; opacity: 0 !important; visibility: hidden !important; }
      * { cursor: none !important; }
      #__vs-cursor {
        position: fixed; top: 0; left: 0; width: 46px; height: 46px;
        pointer-events: none; z-index: 2147483647;
        filter: drop-shadow(0 6px 14px rgba(12,9,6,0.34)) drop-shadow(0 0 4px rgba(235,220,198,0.34));
        transform-origin: 18px 15px;
        will-change: transform;
      }
      #__vs-ripple {
        position: fixed; top: 0; left: 0; width: 56px; height: 56px;
        border-radius: 50%; pointer-events: none; z-index: 2147483646;
        border: 2.5px solid rgba(184,149,106,0.92);
        background: rgba(184,149,106,0.18);
        opacity: 0;
        transform: translate3d(-200px,-200px,0) translate(-50%,-50%) scale(0.3);
      }
    \`;
    (document.head || document.documentElement).appendChild(style);

    const ensureCursor = () => {
      if (!document.body) return null;
      let cur = document.getElementById('__vs-cursor');
      if (!cur) {
        cur = document.createElement('img');
        cur.id = '__vs-cursor';
        cur.src = ${JSON.stringify(cursorNormalUri)};
        cur.style.transform = 'translate3d(800px,450px,0) translate(-18px,-15px)';
        document.body.appendChild(cur);
      }
      let rip = document.getElementById('__vs-ripple');
      if (!rip) {
        rip = document.createElement('div');
        rip.id = '__vs-ripple';
        document.body.appendChild(rip);
      }
      return { cur, rip };
    };

    const state = { x: 800, y: 450 };
    const easeInOutQuint = (t) => (t < 0.5 ? 16*t*t*t*t*t : 1 - Math.pow(-2*t + 2, 5)/2);

    const setCursorPos = (x, y, scale = 1, clicking = false) => {
      const els = ensureCursor();
      if (!els) return;
      state.x = x; state.y = y;
      els.cur.src = clicking ? ${JSON.stringify(cursorClickUri)} : ${JSON.stringify(cursorNormalUri)};
      els.cur.style.transform = \`translate3d(\${x.toFixed(1)}px,\${y.toFixed(1)}px,0) translate(-18px,-15px) scale(\${scale.toFixed(3)})\`;
    };

    const firePointerMove = (x, y) => {
      const el = document.elementFromPoint(x, y);
      if (el) {
        el.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: x, clientY: y }));
        el.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: x, clientY: y }));
      }
    };

    window.__VS = {
      getPos: () => ({ ...state }),
      setPos: (x, y) => setCursorPos(x, y, 1, false),

      findElement: (selectors, textIncludes = null) => {
        const list = Array.isArray(selectors) ? selectors : [selectors];
        for (const sel of list) {
          const nodes = Array.from(document.querySelectorAll(sel));
          for (const el of nodes) {
            const r = el.getBoundingClientRect();
            if (r.width < 6 || r.height < 6) continue;
            const cs = getComputedStyle(el);
            if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) < 0.05) continue;
            if (textIncludes) {
              const txt = (el.innerText || el.textContent || el.getAttribute('aria-label') || '').trim();
              if (!txt.includes(textIncludes)) continue;
            }
            return {
              x: r.left + r.width / 2,
              y: r.top + r.height / 2,
              rect: { left: r.left, top: r.top, width: r.width, height: r.height },
            };
          }
        }
        return null;
      },

      glideTo: (toX, toY, durationMs = 520, curveDir = -1) => new Promise((resolve) => {
        const x0 = state.x, y0 = state.y;
        const dx = toX - x0, dy = toY - y0, dist = Math.hypot(dx, dy);
        const mag = Math.min(72, dist * 0.14) * curveDir;
        const nx = dist > 1 ? -dy / dist : 0, ny = dist > 1 ? dx / dist : 0;
        const c1x = x0 + dx * 0.3 + nx * mag, c1y = y0 + dy * 0.3 + ny * mag;
        const c2x = x0 + dx * 0.72 + nx * mag * 0.4, c2y = y0 + dy * 0.72 + ny * mag * 0.4;
        const t0 = performance.now();
        const step = (now) => {
          const p = Math.min(1, (now - t0) / Math.max(80, durationMs));
          const e = easeInOutQuint(p);
          const inv = 1 - e;
          const x = inv*inv*inv*x0 + 3*inv*inv*e*c1x + 3*inv*e*e*c2x + e*e*e*toX;
          const y = inv*inv*inv*y0 + 3*inv*inv*e*c1y + 3*inv*e*e*c2y + e*e*e*toY;
          setCursorPos(x, y, 1, false);
          firePointerMove(x, y);
          if (p < 1) requestAnimationFrame(step);
          else resolve({ x: toX, y: toY });
        };
        requestAnimationFrame(step);
      }),

      pulseClickVisual: (x, y) => new Promise((resolve) => {
        const els = ensureCursor();
        setCursorPos(x, y, 0.84, true);
        if (els?.rip) {
          els.rip.style.transition = 'none';
          els.rip.style.opacity = '0.9';
          els.rip.style.transform = \`translate3d(\${x}px,\${y}px,0) translate(-50%,-50%) scale(0.32)\`;
          requestAnimationFrame(() => {
            els.rip.style.transition = 'transform 340ms cubic-bezier(0.22,1,0.36,1), opacity 340ms ease-out';
            els.rip.style.opacity = '0';
            els.rip.style.transform = \`translate3d(\${x}px,\${y}px,0) translate(-50%,-50%) scale(1.42)\`;
          });
        }
        setTimeout(() => { setCursorPos(x, y, 1, false); resolve(); }, 150);
      }),

      smoothScrollTo: (targetY, durationMs = 1100) => new Promise((resolve) => {
        const startY = window.scrollY;
        const t0 = performance.now();
        const step = (now) => {
          const p = Math.min(1, (now - t0) / Math.max(120, durationMs));
          const e = p < 0.5 ? 4*p*p*p : 1 - Math.pow(-2*p + 2, 3)/2;
          window.scrollTo(0, startY + (targetY - startY) * e);
          if (p < 1) requestAnimationFrame(step);
          else resolve();
        };
        requestAnimationFrame(step);
      }),

      // Finds a real English text node inside the reader, glides across it, selects it cleanly,
      // and triggers mouseup so Bookzi's REAL TextSelectionMenu pops up right next to it!
      selectEnglishPhrase: async (minWords = 4) => {
        const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        let bestNode = null;
        while (walker.nextNode()) {
          const n = walker.currentNode;
          const txt = (n.nodeValue || '').trim();
          if (txt.length < 28 || !/[A-Za-z]{4,}\s+[A-Za-z]{3,}/.test(txt)) continue;
          const parent = n.parentElement;
          if (!parent || ['SCRIPT', 'STYLE', 'BUTTON', 'NAV', 'HEADER'].includes(parent.tagName)) continue;
          const r = parent.getBoundingClientRect();
          if (r.width > 180 && r.top > 110 && r.top < window.innerHeight - 160) {
            bestNode = n;
            break;
          }
        }
        if (!bestNode) return null;
        const words = bestNode.nodeValue.trim().split(/\s+/);
        const startWord = Math.min(2, Math.max(0, words.length - minWords - 1));
        const phrase = words.slice(startWord, startWord + minWords).join(' ');
        const idx = bestNode.nodeValue.indexOf(phrase);
        if (idx < 0) return null;

        const range = document.createRange();
        range.setStart(bestNode, idx);
        range.setEnd(bestNode, idx + phrase.length);
        const rects = range.getClientRects();
        const rect = rects[0] || range.getBoundingClientRect();
        const sx = rect.left + 4, sy = rect.top + rect.height / 2;
        const ex = rect.right - 4, ey = rect.top + rect.height / 2;

        await window.__VS.glideTo(sx, sy, 420, -1);
        const sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(range);
        await window.__VS.glideTo(ex, ey, 460, 0);
        bestNode.parentElement.dispatchEvent(new MouseEvent('mouseup', {
          bubbles: true, cancelable: true, clientX: ex, clientY: ey,
        }));
        return { phrase, x: ex, y: ey };
      },

      // Finds a clean clickable English word in the reader (for Bookzi's REAL WordPopupDictionary)
      findClickableEnglishWord: () => {
        const spans = Array.from(document.querySelectorAll('[data-word], span.cursor-pointer, p span'));
        for (const el of spans) {
          const t = (el.textContent || '').trim();
          if (/^[A-Za-z]{6,14}$/.test(t)) {
            const r = el.getBoundingClientRect();
            if (r.top > 130 && r.top < window.innerHeight - 150 && r.width > 24) {
              return { word: t, x: r.left + r.width / 2, y: r.top + r.height / 2 };
            }
          }
        }
        return null;
      },
    };

    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', ensureCursor, { once: true });
    } else {
      ensureCursor();
    }
  })();`;
}

/**
 * Starts a real-time frame capture loop piped directly to FFmpeg (CFR 30fps MP4).
 */
function startClipRecorder(cdp, outMp4Path, fps = 30) {
  let stopped = false;
  let running = true;
  let frameCount = 0;

  const ff = spawn(
    'ffmpeg',
    [
      '-y',
      '-use_wallclock_as_timestamps', '1',
      '-f', 'image2pipe',
      '-vcodec', 'mjpeg',
      '-i', '-',
      '-vf', `fps=${fps},scale=1600:900:flags=lanczos`,
      '-c:v', 'libx264',
      '-preset', 'veryfast',
      '-crf', '16',
      '-pix_fmt', 'yuv420p',
      outMp4Path,
    ],
    { stdio: ['pipe', 'ignore', 'pipe'] },
  );
  let ffErr = '';
  ff.stderr.on('data', (d) => { ffErr += d.toString(); });

  const loopPromise = (async () => {
    const minInterval = Math.floor(1000 / fps);
    while (!stopped) {
      const t0 = Date.now();
      try {
        const { data } = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 90, fromSurface: true });
        if (stopped) break;
        const buf = Buffer.from(data, 'base64');
        frameCount++;
        if (!ff.stdin.write(buf)) {
          await new Promise((r) => ff.stdin.once('drain', r));
        }
      } catch {
        if (stopped) break;
        await sleep(30);
      }
      const elapsed = Date.now() - t0;
      if (elapsed < minInterval) await sleep(minInterval - elapsed);
    }
    running = false;
  })();

  return {
    stop: async () => {
      stopped = true;
      await loopPromise;
      ff.stdin.end();
      await new Promise((resolve, reject) => {
        ff.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`FFmpeg clip encode failed: ${ffErr}`))));
      });
      return { frames: frameCount, outMp4Path };
    },
    isRunning: () => running,
  };
}

/**
 * Executes a project's live recording session, generating real live `.mp4` clips
 * of every scene directly from the running app (ZERO static screenshots, ZERO fake UI).
 */
export async function recordProjectClips({ projectConfig, projectDir, baseUrl, fps = 30 }) {
  const url = baseUrl || projectConfig.defaultBaseUrl || 'http://localhost:3000';
  const cacheDir = path.join(projectDir, '.cache');
  const clipsDir = path.join(cacheDir, 'clips');
  fs.mkdirSync(clipsDir, { recursive: true });

  const cursorNormal = toDataUri(path.join(STUDIO_ROOT, 'assets', 'cursor-normal.png'));
  const cursorClick = toDataUri(path.join(STUDIO_ROOT, 'assets', 'cursor-click.png'));
  const bootstrapScript = buildDirectorBootstrapScript(cursorNormal, cursorClick);

  console.log(`🎥 اتصال به برنامه واقعی روی ${url} برای ضبط ویدیوهای زنده...`);
  const browser = await launchHeadlessChrome({ url: 'about:blank', width: 1600, height: 900, dpr: 1, profileName: `vs-rec-${projectConfig.id}` });
  const { cdp } = browser;

  try {
    // Inject cursor + clean-UI bootstrap before every document loads
    await cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: bootstrapScript });

    // Setup optional CDP network mocks (e.g. instant AI chat response + rich vocabulary seed)
    if (Array.isArray(projectConfig.networkMocks) && projectConfig.networkMocks.length > 0) {
      await cdp.send('Fetch.enable', {
        patterns: projectConfig.networkMocks.map((m) => ({ urlPattern: m.urlPattern, requestStage: 'Request' })),
      });
      cdp.on('Fetch.requestPaused', async (ev) => {
        const reqUrl = ev.request.url || '';
        const method = (ev.request.method || 'GET').toUpperCase();
        const match = projectConfig.networkMocks.find(
          (m) => (!m.method || m.method.toUpperCase() === method) && reqUrl.includes(m.matchSubstring),
        );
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

    // High-level director helpers passed to each clip script in project.config.mjs
    const director = {
      baseUrl: url,
      sleep,
      eval: async (expr) => {
        const res = await cdp.send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
        return res?.result?.value;
      },
      goto: async (routePath, waitMs = 1400) => {
        const full = routePath.startsWith('http') ? routePath : `${url}${routePath}`;
        await cdp.send('Page.navigate', { url: full });
        await sleep(waitMs);
        await director.eval('document.fonts ? document.fonts.ready : Promise.resolve()');
      },
      glideAndClick: async (selectors, { textIncludes = null, durationMs = 520, curveDir = -1, pauseAfterMs = 650 } = {}) => {
        const target = await director.eval(`window.__VS.findElement(${JSON.stringify(selectors)}, ${JSON.stringify(textIncludes)})`);
        if (!target) {
          console.warn(`   ⚠️ المان پیدا نشد: ${JSON.stringify(selectors)} (${textIncludes || ''})`);
          return null;
        }
        await director.eval(`window.__VS.glideTo(${target.x}, ${target.y}, ${durationMs}, ${curveDir})`);
        await sleep(90);
        await director.eval(`window.__VS.pulseClickVisual(${target.x}, ${target.y})`);
        await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: target.x, y: target.y, button: 'left', clickCount: 1 });
        await sleep(55);
        await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: target.x, y: target.y, button: 'left', clickCount: 1 });
        if (pauseAfterMs) await sleep(pauseAfterMs);
        return target;
      },
      glideToPoint: async (x, y, durationMs = 480, curveDir = 1) => {
        await director.eval(`window.__VS.glideTo(${x}, ${y}, ${durationMs}, ${curveDir})`);
      },
      clickPoint: async (x, y, pauseAfterMs = 500) => {
        await director.eval(`window.__VS.pulseClickVisual(${x}, ${y})`);
        await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
        await sleep(55);
        await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
        if (pauseAfterMs) await sleep(pauseAfterMs);
      },
      smoothScroll: async (targetY, durationMs = 1100) => {
        await director.eval(`window.__VS.smoothScrollTo(${targetY}, ${durationMs})`);
      },
      typeText: async (text, delayMs = 34) => {
        for (const ch of [...text]) {
          await cdp.send('Input.insertText', { text: ch });
          await sleep(delayMs);
        }
      },
      pressKey: async (key = 'Enter') => {
        await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key, windowsVirtualKeyCode: key === 'Enter' ? 13 : 27 });
        await sleep(40);
        await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key, windowsVirtualKeyCode: key === 'Enter' ? 13 : 27 });
      },
      selectEnglishPhrase: async (minWords = 4) => director.eval(`window.__VS.selectEnglishPhrase(${minWords})`),
      findClickableWord: async () => director.eval(`window.__VS.findClickableEnglishWord()`),
    };

    const manifest = { recordedAt: new Date().toISOString(), baseUrl: url, clips: {} };

    for (const clipSpec of projectConfig.clips || []) {
      const mp4Name = `${clipSpec.id}.mp4`;
      const mp4Path = path.join(clipsDir, mp4Name);
      console.log(`   🎬 ضبط کلیپ زنده: ${clipSpec.id} — ${clipSpec.title || ''}`);
      if (clipSpec.setup) await clipSpec.setup(director);

      const rec = startClipRecorder(cdp, mp4Path, fps);
      const tStart = Date.now();
      await clipSpec.run(director);
      const durSec = Number(((Date.now() - tStart) / 1000).toFixed(2));
      const res = await rec.stop();
      manifest.clips[clipSpec.id] = { file: `clips/${mp4Name}`, duration: durSec, frames: res.frames };
      console.log(`      ✅ ذخیره شد (${durSec}s · ${res.frames} فریم)`);
    }

    fs.writeFileSync(path.join(cacheDir, 'manifest.json'), JSON.stringify(manifest, null, 2));
    console.log(`\n✅ همه کلیپ‌های زنده واقعی با موفقیت ضبط شدند!`);
    return manifest;
  } finally {
    browser.close();
  }
}
