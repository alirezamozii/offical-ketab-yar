/**
 * Bookzi Video Studio — Core Compositor & Capture Engine (v3.0)
 *
 * Cross-platform (Windows, macOS, Linux) — tuned for local PC rendering.
 * Modular architecture:
 *   • core/*    — motion physics, timeline, 3D camera, 14 transitions, typography, element cropper, audio cues
 *   • capture/* — clean 1080p plate capture + real DOM element slice/rect extractor
 *   • preview/* — interactive browser studio (scrub, aspect toggle, drag-to-crop, Web Audio SFX)
 *   • sfx.py    — 48kHz stereo mastering engine (15 organic SFX, 5 moods, ducking, WAV stems)
 */

import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { BRAND } from './config/brand.mjs';
import { resolveRenderProfile } from './config/presets.mjs';
import { buildLocalStorageSeedScript } from './config/mock-data.mjs';

export { BRAND };
export const W = 1920;
export const H = 1080;
export const FPS = 30;

export const STUDIO_DIR = import.meta.dirname;
export const PROJECT_ROOT = path.resolve(STUDIO_DIR, '..');
export const OUT_DIR = path.join(STUDIO_DIR, 'output');
export const PLATES_DIR = path.join(STUDIO_DIR, '.plates');
export const ELEMENTS_DIR = path.join(STUDIO_DIR, '.elements');
export const ICON_PATH = path.join(PROJECT_ROOT, 'public', 'icons', 'icon-512.png');
export const FONT_PATH = path.join(PROJECT_ROOT, 'public', 'fonts', 'Vazirmatn[wght].woff2');
export const COVER_ATOMIC_PATH = path.join(PROJECT_ROOT, 'public', 'covers', 'atomic-habits.webp');
export const COVER_HP_PATH = path.join(PROJECT_ROOT, 'public', 'covers', 'harry-potter-and-the-philosophers-stone-brit-ed.webp');
export const MASCOT_PATH = path.join(PROJECT_ROOT, 'public', 'images', 'mascot', 'bookzi-hero-waving.webp');
export const CURSOR_NORMAL_PATH = path.join(STUDIO_DIR, 'assets', 'cursor-normal.png');
export const CURSOR_CLICK_PATH = path.join(STUDIO_DIR, 'assets', 'cursor-click.png');
export const CUSTOM_MUSIC_PATH = path.join(STUDIO_DIR, 'assets', 'music', 'trailer-beat.mp3');
export const SFX_SCRIPT = path.join(STUDIO_DIR, 'sfx.py');

export const DEFAULT_PLATES_LIST = [
  { key: 'home-light', url: '/', theme: 'light', scrollY: 0, waitMs: 1800 },
  { key: 'home-dark', url: '/', theme: 'dark', scrollY: 0, waitMs: 1200 },
  { key: 'library-dark', url: '/library', theme: 'dark', scrollY: 0, waitMs: 1800 },
  { key: 'library-light', url: '/library', theme: 'light', scrollY: 0, waitMs: 1200 },
  { key: 'book-detail-top', url: '/books/atomic-habits', theme: 'dark', scrollY: 0, waitMs: 1800 },
  { key: 'book-detail-scroll', url: '/books/atomic-habits', theme: 'dark', scrollY: 620, waitMs: 900 },
  { key: 'reader-light', url: '/books/read/atomic-habits', theme: 'light', scrollY: 0, waitMs: 2200 },
  { key: 'reader-dark', url: '/books/read/atomic-habits', theme: 'dark', scrollY: 0, waitMs: 1200 },
  { key: 'quotes-dark', url: '/quotes', theme: 'dark', scrollY: 0, waitMs: 1600 },
  { key: 'leaderboard-dark', url: '/leaderboard', theme: 'dark', scrollY: 0, waitMs: 1600 },
  { key: 'dashboard-dark', url: '/dashboard', theme: 'dark', scrollY: 0, waitMs: 1600 },
  { key: 'vocab-dark', url: '/vocabulary', theme: 'dark', scrollY: 0, waitMs: 1600 },
  { key: 'stats-dark', url: '/stats', theme: 'dark', scrollY: 0, waitMs: 1600 },
];

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// Re-export core motion helpers for full backward compatibility
export {
  clamp01,
  lerp,
  easeInOutCubic,
  easeOutCubic,
  easeOutExpo,
  easeInOutQuart,
  springEase,
  bezierPoint,
} from './core/motion.mjs';

export function detectChromiumPath() {
  const candidates = [
    process.env.CHROME_PATH,
    '/ms-playwright/chrome-headless-shell-linux64/chrome-headless-shell',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/usr/bin/google-chrome',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ].filter(Boolean);
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  throw new Error(`No Chromium/Chrome binary found. Set CHROME_PATH or install Chrome. Checked: ${candidates.join(', ')}`);
}

export function detectPythonCmd() {
  for (const cmd of ['python3', 'python']) {
    try {
      execFileSync(cmd, ['--version'], { stdio: 'ignore' });
      return cmd;
    } catch {}
  }
  throw new Error('Python 3 is required to run sfx.py');
}

function fileToDataUri(filePath, mime) {
  if (!filePath || !fs.existsSync(filePath)) return '';
  return `data:${mime};base64,${fs.readFileSync(filePath).toString('base64')}`;
}

class CDP {
  constructor(ws) {
    this.ws = ws;
    this.id = 0;
    this.pending = new Map();
    ws.onmessage = (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && this.pending.has(msg.id)) {
        const entry = this.pending.get(msg.id);
        clearTimeout(entry.timer);
        this.pending.delete(msg.id);
        if (msg.error) entry.reject(new Error(JSON.stringify(msg.error)));
        else entry.resolve(msg.result);
      }
    };
    ws.onclose = () => {
      for (const [, entry] of this.pending) {
        clearTimeout(entry.timer);
        entry.reject(new Error('CDP WebSocket closed'));
      }
      this.pending.clear();
    };
    ws.onerror = (err) => {
      for (const [, entry] of this.pending) {
        clearTimeout(entry.timer);
        entry.reject(err instanceof Error ? err : new Error('CDP WebSocket error'));
      }
      this.pending.clear();
    };
  }
  send(method, params = {}, timeoutMs = 25000) {
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        if (this.pending.has(id)) {
          this.pending.delete(id);
          reject(new Error(`CDP timeout after ${timeoutMs}ms: ${method}`));
        }
      }, timeoutMs);
      this.pending.set(id, { resolve, reject, timer });
      try {
        this.ws.send(JSON.stringify({ id, method, params }));
      } catch (err) {
        clearTimeout(timer);
        this.pending.delete(id);
        reject(err);
      }
    });
  }
}

export async function launchBrowser(port, userDataTag, startUrl = 'about:blank', viewport = { width: W, height: H, deviceScaleFactor: 1 }) {
  const chromePath = detectChromiumPath();
  const userData = path.join(os.tmpdir(), `bookzi-vs-${userDataTag}-${port}-${Date.now()}`);
  fs.mkdirSync(userData, { recursive: true });
  const isShell = chromePath.includes('headless-shell');
  const args = [
    ...(isShell ? [] : ['--headless=new']),
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${userData}`,
    `--window-size=${viewport.width},${viewport.height}`,
    '--disable-gpu-sandbox',
    '--no-sandbox',
    '--disable-dev-shm-usage',
    '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding',
    '--disable-backgrounding-occluded-windows',
    '--mute-audio',
    '--no-first-run',
    '--no-default-browser-check',
    '--hide-scrollbars',
    `--force-device-scale-factor=${viewport.deviceScaleFactor || 1}`,
    '--disable-blink-features=AutomationControlled',
    startUrl,
  ];
  const proc = spawn(chromePath, args, { stdio: 'ignore' });
  let wsUrl = null;
  for (let i = 0; i < 60; i++) {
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
    try { proc.kill('SIGKILL'); } catch {}
    try { fs.rmSync(userData, { recursive: true, force: true }); } catch {}
    throw new Error('Could not connect to Chromium CDP on port ' + port);
  }
  const ws = new WebSocket(wsUrl);
  await new Promise((res, rej) => {
    ws.onopen = res;
    ws.onerror = rej;
  });
  const cdp = new CDP(ws);
  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width: viewport.width,
    height: viewport.height,
    deviceScaleFactor: viewport.deviceScaleFactor || 1,
    mobile: false,
  });
  return {
    proc,
    ws,
    cdp,
    async close() {
      try { ws.close(); } catch {}
      try { proc.kill('SIGTERM'); } catch {}
      await sleep(100);
      try { proc.kill('SIGKILL'); } catch {}
      try { fs.rmSync(userData, { recursive: true, force: true }); } catch {}
    },
  };
}

export async function isServerUp(baseUrl = 'http://localhost:3000') {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3000);
    const res = await fetch(baseUrl + '/', { signal: controller.signal });
    clearTimeout(timer);
    return res.ok || res.status < 500;
  } catch {
    return false;
  }
}

export function loadPlates() {
  const plates = {};
  if (fs.existsSync(PLATES_DIR)) {
    for (const f of fs.readdirSync(PLATES_DIR)) {
      if (f.endsWith('.jpg') || f.endsWith('.png') || f.endsWith('.webp')) {
        const key = f.replace(/\.(jpg|png|webp)$/, '');
        const mime = f.endsWith('.png') ? 'image/png' : f.endsWith('.webp') ? 'image/webp' : 'image/jpeg';
        plates[key] = fileToDataUri(path.join(PLATES_DIR, f), mime);
      }
    }
  }
  return plates;
}

export function loadSlices() {
  const slices = {};
  if (fs.existsSync(ELEMENTS_DIR)) {
    for (const f of fs.readdirSync(ELEMENTS_DIR)) {
      if (f.endsWith('.png') || f.endsWith('.webp')) {
        const key = f.replace(/\.(png|webp)$/, '');
        const mime = f.endsWith('.webp') ? 'image/webp' : 'image/png';
        slices[key] = fileToDataUri(path.join(ELEMENTS_DIR, f), mime);
      }
    }
  }
  return slices;
}

/** Legacy-compatible clean plate capture helper (delegates safely with per-route timeouts) */
export async function captureAppPlates(baseUrl = 'http://localhost:3000', force = false, opts = {}) {
  fs.mkdirSync(PLATES_DIR, { recursive: true });
  const skipSet = new Set(opts.skip || []);
  const targets = DEFAULT_PLATES_LIST.filter((w) => !skipSet.has(w.key));
  const allCached = targets.every((w) => fs.existsSync(path.join(PLATES_DIR, `${w.key}.jpg`)));
  if (allCached && !force) {
    console.log('✓ Using cached plates from video-studio/.plates/');
    return loadPlates();
  }
  const up = await isServerUp(baseUrl);
  if (!up) {
    console.log('⚠ Local server offline — continuing with cached plates & editorial motion stage.');
    return loadPlates();
  }
  const seedScript = buildLocalStorageSeedScript();
  const browser = await launchBrowser(9232, 'plates', baseUrl + '/');
  try {
    await sleep(1400);
    for (const item of targets) {
      const outPath = path.join(PLATES_DIR, `${item.key}.jpg`);
      if (!force && fs.existsSync(outPath)) continue;
      try {
        await browser.cdp.send('Page.navigate', { url: baseUrl + item.url }, 18000);
        await sleep(Math.min(item.waitMs, 1600));
        await browser.cdp.send('Runtime.evaluate', {
          expression: `
            ${seedScript}
            (async () => {
              if (${JSON.stringify(item.theme)} === 'dark') {
                document.documentElement.classList.add('dark');
                try { localStorage.setItem('theme', 'dark'); } catch {}
              } else {
                document.documentElement.classList.remove('dark');
                try { localStorage.setItem('theme', 'light'); } catch {}
              }
              if (!document.getElementById('__bz_capture_clean')) {
                const st = document.createElement('style');
                st.id = '__bz_capture_clean';
                st.textContent = 'html, body { scroll-behavior: auto !important; } * { cursor: none !important; transition-duration: 0s !important; } nextjs-portal, #__next-build-watcher, [data-nextjs-toast], [data-nextjs-dialog-overlay], [data-next-badge-root], [data-nextjs-dev-tools-button], button[aria-label*="Next.js"] { display: none !important; visibility: hidden !important; opacity: 0 !important; pointer-events: none !important; }';
                document.head.appendChild(st);
              }
              try { await Promise.race([document.fonts.ready, new Promise(r => setTimeout(r, 1200))]); } catch {}
              window.scrollTo({ top: ${item.scrollY}, left: 0, behavior: 'instant' });
            })();
          `,
          awaitPromise: true,
        }, 14000);
        await sleep(280);
        const { data } = await browser.cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 90, fromSurface: true }, 18000);
        fs.writeFileSync(outPath, Buffer.from(data, 'base64'));
        console.log(`   ✓ captured ${item.key}.jpg`);
      } catch (err) {
        console.warn(`   ⚠ skipped ${item.key}.jpg (${err?.message || err})`);
      }
    }
  } finally {
    await browser.close();
  }
  return loadPlates();
}

/** Write self-contained Bookzi Editorial Stage HTML supporting multi-aspect, asset hydration & slices */
function writeStageHtml(stagePath, assets, profile) {
  const { designWidth: DW, designHeight: DH, stageFrame, captionBottomPx, captionFontPx, kickerTopPx, kickerSidePx } = profile;
  const html = `<!DOCTYPE html>
<html lang="fa" dir="rtl">
<head>
<meta charset="utf-8" />
<style>
  @font-face {
    font-family: 'BookziVazir';
    src: url('${assets.font}') format('woff2');
    font-weight: 100 900;
    font-display: block;
  }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: ${DW}px;
    height: ${DH}px;
    overflow: hidden;
    background: ${BRAND.dark.bgDeep};
    font-family: 'BookziVazir', system-ui, -apple-system, sans-serif;
    -webkit-font-smoothing: antialiased;
    color: ${BRAND.dark.fg};
  }
  #stage {
    position: relative;
    width: ${DW}px;
    height: ${DH}px;
    overflow: hidden;
    perspective: 1850px;
    background: radial-gradient(circle at 50% 42%, #241c15 0%, #14100c 58%, #0c0907 100%);
  }
  #grain {
    position: absolute; inset: 0; pointer-events: none; opacity: 0.035; z-index: 900;
    background-image:
      radial-gradient(circle at 22% 18%, rgba(255,250,240,0.8) 0.6px, transparent 1.2px),
      radial-gradient(circle at 78% 72%, rgba(0,0,0,0.8) 0.6px, transparent 1.2px);
    background-size: 16px 16px, 21px 21px;
  }
  #ambientGlow {
    position: absolute; inset: -10%; pointer-events: none; z-index: 2;
    background:
      radial-gradient(ellipse 52% 42% at 22% 24%, rgba(184,149,106,0.16), transparent 68%),
      radial-gradient(ellipse 46% 38% at 80% 78%, rgba(138,104,71,0.14), transparent 70%);
  }
  #sceneBg {
    position: absolute; inset: 0; z-index: 1;
    background: radial-gradient(circle at 50% 42%, #fbf9f5 0%, #f1ece3 62%, #e4dace 100%);
    opacity: 0;
  }
  #camWrap {
    position: absolute; inset: 0; z-index: 10;
    display: flex; align-items: center; justify-content: center;
    transform-style: preserve-3d; opacity: 0;
  }
  #browserCard {
    position: relative;
    width: ${stageFrame.width}px;
    height: ${stageFrame.height}px;
    border-radius: ${stageFrame.radius}px;
    overflow: hidden;
    background: #15110e;
    border: 1px solid rgba(205, 184, 154, 0.24);
    box-shadow: 0 42px 110px rgba(0,0,0,0.62), 0 14px 36px rgba(0,0,0,0.38), inset 0 1px 0 rgba(255,250,240,0.18);
    transform-origin: center center;
    will-change: transform, opacity;
  }
  #browserCard img.plate, #plateOverlayWrap img.plate {
    position: absolute; inset: 0; width: 100%; height: 100%;
    object-fit: cover; object-position: top center; display: block;
  }
  #plateOverlayWrap {
    position: absolute; inset: 0; z-index: 12;
    clip-path: circle(0% at 8% 4%);
  }
  #uiLayer { position: absolute; inset: 0; z-index: 40; pointer-events: none; transform-style: preserve-3d; }
  #titleLayer { position: absolute; inset: 0; z-index: 60; display: flex; flex-direction: column; align-items: center; justify-content: center; opacity: 0; pointer-events: none; }
  #topKicker {
    position: absolute; top: ${kickerTopPx}px; right: ${kickerSidePx}px; z-index: 72;
    font-size: 20px; font-weight: 600; color: rgba(236, 230, 219, 0.74);
    letter-spacing: -0.01em; opacity: 0; text-shadow: 0 2px 12px rgba(0,0,0,0.5);
  }
  #captionScrim {
    position: absolute; left: 0; right: 0; bottom: 0; height: ${captionBottomPx + 185}px; z-index: 70;
    background: linear-gradient(to top, rgba(14,11,8,0.88) 0%, rgba(14,11,8,0.42) 54%, rgba(14,11,8,0) 100%);
    display: flex; align-items: flex-end; justify-content: center;
    padding: 0 48px ${captionBottomPx}px; opacity: 0;
  }
  #captionText {
    font-size: ${captionFontPx}px; font-weight: 700; color: #faf6f0; text-align: center;
    letter-spacing: -0.015em; text-shadow: 0 2px 22px rgba(0,0,0,0.52);
    display: flex; align-items: center; gap: 16px;
  }
  #captionAccent {
    width: 10px; height: 10px; border-radius: 50%;
    background: linear-gradient(135deg, #dfcaa7, #b8956a);
    box-shadow: 0 0 12px rgba(184,149,106,0.7); flex-shrink: 0;
  }
  #beatFlash {
    position: absolute; inset: 0; z-index: 80; pointer-events: none; opacity: 0;
    background: radial-gradient(circle at 50% 50%, rgba(213,184,136,0.28), transparent 68%);
  }
  #bzRipple {
    position: absolute; top: 0; left: 0; width: 70px; height: 70px; border-radius: 50%;
    border: 2.5px solid ${BRAND.cursor.rippleColor}; background: ${BRAND.cursor.rippleFill};
    transform: translate3d(-300px, -300px, 0) translate(-50%, -50%) scale(0.2);
    opacity: 0; z-index: 95;
  }
  #bzCursor {
    position: absolute; top: 0; left: 0; width: ${BRAND.cursor.sizePx}px; height: auto;
    transform: translate3d(-300px, -300px, 0) translate(-${BRAND.cursor.hotspotX}px, -${BRAND.cursor.hotspotY}px) scale(1);
    transform-origin: ${BRAND.cursor.hotspotX}px ${BRAND.cursor.hotspotY}px;
    filter: ${BRAND.cursor.shadowDark}; opacity: 0; z-index: 100; will-change: transform, opacity;
  }
  #bzCursor img { width: 100%; height: auto; display: block; }
  .bz-card {
    background: linear-gradient(160deg, rgba(35,29,24,0.96) 0%, rgba(22,18,14,0.96) 100%);
    border: 1px solid rgba(205, 184, 154, 0.28); border-radius: 24px;
    box-shadow: 0 36px 90px rgba(0,0,0,0.58), 0 0 0 1px rgba(255,250,240,0.05) inset;
    color: #ece6db;
  }
  .bz-card-light {
    background: linear-gradient(160deg, #fdfcfa 0%, #f3eee5 100%);
    border: 1px solid rgba(135, 92, 39, 0.2); border-radius: 24px;
    box-shadow: 0 32px 80px rgba(58,43,32,0.22), 0 0 0 1px rgba(255,255,255,0.8) inset;
    color: #2f251b;
  }
  .ltr { direction: ltr; unicode-bidi: isolate; font-family: system-ui, -apple-system, 'Segoe UI', sans-serif; }
</style>
</head>
<body>
<div id="stage">
  <div id="sceneBg"></div>
  <div id="ambientGlow"></div>
  <div id="camWrap">
    <div id="browserCard">
      <img id="plateBase" class="plate" src="" alt="" />
      <div id="plateOverlayWrap"><img id="plateOverlay" class="plate" src="" alt="" /></div>
    </div>
  </div>
  <div id="uiLayer"></div>
  <div id="titleLayer"></div>
  <div id="topKicker"></div>
  <div id="captionScrim"><div id="captionText"><span id="captionAccent"></span><span id="captionStr"></span></div></div>
  <div id="beatFlash"></div>
  <div id="bzRipple"></div>
  <div id="bzCursor"><img id="bzCursorImg" src="${assets.cursorNormal}" alt="" /></div>
  <div id="grain"></div>
</div>
<script>
window.BZ_ASSETS = ${JSON.stringify(assets)};
window.__BZ_CACHE = { ui: null, title: null, bg: null };
function __bzHydrate(root) {
  if (!root) return;
  root.querySelectorAll('img[data-bz-asset]').forEach((img) => {
    const k = img.getAttribute('data-bz-asset');
    if (k && window.BZ_ASSETS[k]) img.src = window.BZ_ASSETS[k];
  });
  root.querySelectorAll('img[data-bz-plate]').forEach((img) => {
    const k = img.getAttribute('data-bz-plate');
    if (k && window.BZ_ASSETS.plates[k]) img.src = window.BZ_ASSETS.plates[k];
  });
  root.querySelectorAll('img[data-bz-slice]').forEach((img) => {
    const k = img.getAttribute('data-bz-slice');
    if (k && window.BZ_ASSETS.slices && window.BZ_ASSETS.slices[k]) img.src = window.BZ_ASSETS.slices[k];
  });
}
window.BZ_API = {
  setBg(css, opacity = 1) {
    const el = document.getElementById('sceneBg');
    if (css && window.__BZ_CACHE.bg !== css) { el.style.background = css; window.__BZ_CACHE.bg = css; }
    el.style.opacity = String(opacity);
  },
  setGlow(opacity = 1, shiftX = 0, shiftY = 0) {
    const el = document.getElementById('ambientGlow');
    el.style.opacity = String(opacity);
    el.style.transform = 'translate3d(' + shiftX + 'px,' + shiftY + 'px,0)';
  },
  setBrowser({ opacity = 0, plate = '', overlayPlate = '', overlayClip = 'circle(0% at 8% 4%)', scale = 1, tx = 0, ty = 0, rx = 0, ry = 0, rz = 0, scrollPct = 0, innerScale = 1, innerX = 50, innerY = 50, radius = ${stageFrame.radius}, width = ${stageFrame.width}, height = ${stageFrame.height}, borderAlpha = 0.24 }) {
    const wrap = document.getElementById('camWrap');
    const card = document.getElementById('browserCard');
    const base = document.getElementById('plateBase');
    const ovWrap = document.getElementById('plateOverlayWrap');
    const ov = document.getElementById('plateOverlay');
    wrap.style.opacity = String(opacity);
    if (opacity <= 0.002) return;
    card.style.width = width + 'px';
    card.style.height = height + 'px';
    card.style.borderRadius = radius + 'px';
    card.style.borderColor = 'rgba(205,184,154,' + borderAlpha + ')';
    card.style.transform = 'translate3d(' + tx + 'px,' + ty + 'px,0) rotateX(' + rx + 'deg) rotateY(' + ry + 'deg) rotateZ(' + rz + 'deg) scale(' + scale + ')';
    if (plate && window.BZ_ASSETS.plates[plate]) {
      if (base.dataset.key !== plate) { base.src = window.BZ_ASSETS.plates[plate]; base.dataset.key = plate; }
      base.style.objectPosition = '50% ' + scrollPct + '%';
      base.style.transformOrigin = innerX + '% ' + innerY + '%';
      base.style.transform = 'scale(' + innerScale + ')';
    }
    if (overlayPlate && window.BZ_ASSETS.plates[overlayPlate]) {
      if (ov.dataset.key !== overlayPlate) { ov.src = window.BZ_ASSETS.plates[overlayPlate]; ov.dataset.key = overlayPlate; }
      ov.style.objectPosition = '50% ' + scrollPct + '%';
      ov.style.transformOrigin = innerX + '% ' + innerY + '%';
      ov.style.transform = 'scale(' + innerScale + ')';
      ovWrap.style.clipPath = overlayClip;
      ovWrap.style.display = 'block';
    } else {
      ovWrap.style.display = 'none';
    }
  },
  setUI(html) {
    const next = html || '';
    if (window.__BZ_CACHE.ui === next) return;
    window.__BZ_CACHE.ui = next;
    const el = document.getElementById('uiLayer');
    el.innerHTML = next;
    if (next) __bzHydrate(el);
  },
  setTitle(html, opacity = 1) {
    const el = document.getElementById('titleLayer');
    const next = html || '';
    if (window.__BZ_CACHE.title !== next) {
      window.__BZ_CACHE.title = next;
      el.innerHTML = next;
      if (next) __bzHydrate(el);
    }
    el.style.opacity = String(opacity);
  },
  setKicker(text, opacity = 0, dark = true) {
    const el = document.getElementById('topKicker');
    if (el.textContent !== (text || '')) el.textContent = text || '';
    el.style.opacity = String(opacity);
    el.style.color = dark ? 'rgba(236,230,219,0.74)' : 'rgba(51,41,31,0.68)';
    el.style.textShadow = dark ? '0 2px 12px rgba(0,0,0,0.48)' : 'none';
  },
  setCaption(text, opacity = 0, yOffset = 0, lightMode = false) {
    const scrim = document.getElementById('captionScrim');
    const txt = document.getElementById('captionText');
    const str = document.getElementById('captionStr');
    if (!text || opacity <= 0.002) { scrim.style.opacity = '0'; return; }
    if (str.textContent !== text) str.textContent = text;
    scrim.style.background = lightMode
      ? 'linear-gradient(to top, rgba(241,236,227,0.92) 0%, rgba(241,236,227,0.48) 56%, rgba(241,236,227,0) 100%)'
      : 'linear-gradient(to top, rgba(14,11,8,0.88) 0%, rgba(14,11,8,0.44) 54%, rgba(14,11,8,0) 100%)';
    txt.style.color = lightMode ? '#2b2218' : '#faf6f0';
    txt.style.textShadow = lightMode ? 'none' : '0 2px 22px rgba(0,0,0,0.52)';
    txt.style.transform = 'translate3d(0,' + yOffset + 'px,0)';
    scrim.style.opacity = String(opacity);
  },
  setBeatFlash(opacity = 0) {
    document.getElementById('beatFlash').style.opacity = String(opacity);
  },
  setCursor({ x = -300, y = -300, opacity = 0, scale = 1, tilt = 0, clicking = false, mode = 'dark' }) {
    const cur = document.getElementById('bzCursor');
    const img = document.getElementById('bzCursorImg');
    const targetSrc = clicking ? window.BZ_ASSETS.cursorClick : window.BZ_ASSETS.cursorNormal;
    if (img.dataset.click !== String(clicking)) { img.src = targetSrc; img.dataset.click = String(clicking); }
    cur.style.filter = mode === 'light' ? ${JSON.stringify(BRAND.cursor.shadowLight)} : ${JSON.stringify(BRAND.cursor.shadowDark)};
    cur.style.opacity = String(opacity);
    cur.style.transform = 'translate3d(' + x.toFixed(2) + 'px,' + y.toFixed(2) + 'px,0) translate(-${BRAND.cursor.hotspotX}px,-${BRAND.cursor.hotspotY}px) rotate(' + tilt.toFixed(2) + 'deg) scale(' + scale.toFixed(3) + ')';
  },
  setRipple(x, y, p) {
    const rip = document.getElementById('bzRipple');
    if (p <= 0 || p >= 1) { rip.style.opacity = '0'; return; }
    const s = 0.25 + p * 1.25;
    rip.style.opacity = String((1 - p) * 0.92);
    rip.style.transform = 'translate3d(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px,0) translate(-50%,-50%) scale(' + s.toFixed(3) + ')';
  },
};
</script>
</body>
</html>`;
  fs.writeFileSync(stagePath, html, 'utf-8');
}

/**
 * Re-synthesize audio & remux an existing raw MP4 (instant sound iteration without re-rendering frames!).
 */
export async function remuxAudioOnly(slug, { mood = 'trailer', stems = false, audioBitrate = '192k' } = {}) {
  const outEvents = path.join(os.tmpdir(), `bookzi-events-${slug}.json`);
  const outRaw = path.join(os.tmpdir(), `bookzi-raw-${slug}.mp4`);
  const outWav = path.join(os.tmpdir(), `bookzi-audio-${slug}.wav`);
  const outVideo = path.join(OUT_DIR, `${slug}.mp4`);
  if (!fs.existsSync(outEvents) || !fs.existsSync(outRaw)) {
    throw new Error(`No cached raw render found for "${slug}". Run render first.`);
  }
  const evData = JSON.parse(fs.readFileSync(outEvents, 'utf-8'));
  evData.energy = mood;
  fs.writeFileSync(outEvents, JSON.stringify(evData, null, 2));

  const pyArgs = [SFX_SCRIPT, outEvents, outWav, ...(stems ? ['--stems'] : [])];
  await new Promise((resolve, reject) => {
    const py = spawn(detectPythonCmd(), pyArgs, { stdio: 'inherit' });
    py.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`sfx.py exited ${code}`))));
  });

  const hasCustomMusic = fs.existsSync(CUSTOM_MUSIC_PATH);
  const duration = Number(evData.duration || 10);
  const muxArgs = hasCustomMusic
    ? [
        '-y', '-i', outRaw, '-i', CUSTOM_MUSIC_PATH, '-i', outWav,
        '-filter_complex', `[1:a]volume=0.68,afade=t=in:st=0:d=0.6,afade=t=out:st=${Math.max(0, duration - 2.4).toFixed(2)}:d=2.4[m];[2:a]volume=1.0[s];[m][s]amix=inputs=2:duration=first:dropout_transition=2,alimiter=limit=0.92[a]`,
        '-map', '0:v:0', '-map', '[a]', '-c:v', 'copy', '-c:a', 'aac', '-b:a', audioBitrate, '-shortest', '-movflags', '+faststart', outVideo,
      ]
    : ['-y', '-i', outRaw, '-i', outWav, '-c:v', 'copy', '-c:a', 'aac', '-b:a', audioBitrate, '-shortest', '-movflags', '+faststart', outVideo];

  await new Promise((resolve, reject) => {
    const mx = spawn('ffmpeg', muxArgs, { stdio: ['ignore', 'ignore', 'pipe'] });
    let err = '';
    mx.stderr.on('data', (d) => { err += d.toString(); });
    mx.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg mux failed:\n${err}`))));
  });
  return { outVideo, outWav, stems };
}

/**
 * Create a Bookzi Video Studio v3.0 Compositor session.
 * Supports aspect presets (16:9/9:16/1:1/4:5), quality tiers (draft/hd/master/4k),
 * custom FPS, mood scores, WAV stems, and zero-base64 asset/slice hydration.
 */
export async function createCompositor(slug, opts = {}) {
  const {
    recapture = false,
    skipPlates = false,
    baseUrl = 'http://localhost:3000',
    beatDropSec = BRAND.audio.beatDropSec,
    bpm = BRAND.audio.bpm,
    energy = 'trailer',
    aspect = '16:9',
    quality = 'hd',
    fps: fpsOverride = null,
    stems = false,
    suffix = '',
  } = opts;

  const profile = resolveRenderProfile(aspect, quality, fpsOverride);
  const outSlug = suffix ? `${slug}-${suffix}` : aspect !== '16:9' ? `${slug}-${aspect.replace(':', 'x')}` : slug;

  fs.mkdirSync(OUT_DIR, { recursive: true });
  const plates = skipPlates ? loadPlates() : await captureAppPlates(baseUrl, recapture);
  const slices = loadSlices();

  const assets = {
    font: fileToDataUri(FONT_PATH, 'font/woff2'),
    icon: fileToDataUri(ICON_PATH, 'image/png'),
    coverAtomic: fileToDataUri(COVER_ATOMIC_PATH, 'image/webp'),
    coverHp: fileToDataUri(COVER_HP_PATH, 'image/webp'),
    mascot: fileToDataUri(MASCOT_PATH, 'image/webp'),
    cursorNormal: fileToDataUri(CURSOR_NORMAL_PATH, 'image/png'),
    cursorClick: fileToDataUri(CURSOR_CLICK_PATH, 'image/png'),
    plates,
    slices,
  };

  const stagePath = path.join(os.tmpdir(), `bookzi-stage-${outSlug}.html`);
  writeStageHtml(stagePath, assets, profile);

  const outVideo = path.join(OUT_DIR, `${outSlug}.mp4`);
  const outThumbPng = path.join(OUT_DIR, `${outSlug}-thumb.png`);
  const outThumbWebp = path.join(OUT_DIR, `${outSlug}-thumb.webp`);
  const outRaw = path.join(os.tmpdir(), `bookzi-raw-${outSlug}.mp4`);
  const outEvents = path.join(os.tmpdir(), `bookzi-events-${outSlug}.json`);
  const outWav = path.join(os.tmpdir(), `bookzi-audio-${outSlug}.wav`);

  const hasCustomMusic = fs.existsSync(CUSTOM_MUSIC_PATH);
  const browser = await launchBrowser(9234, `render-${outSlug}`, `file://${stagePath}`, {
    width: profile.designWidth,
    height: profile.designHeight,
    deviceScaleFactor: profile.deviceScaleFactor,
  });

  await browser.cdp.send('Runtime.evaluate', { expression: `document.fonts.ready.then(() => true)`, awaitPromise: true });
  await sleep(160);

  const ff = spawn('ffmpeg', [
    '-y', '-f', 'image2pipe', '-vcodec', 'mjpeg', '-framerate', String(profile.fps), '-i', '-',
    '-c:v', 'libx264', '-preset', profile.x264Preset, '-profile:v', 'high', '-crf', String(profile.crf),
    '-pix_fmt', 'yuv420p', outRaw,
  ], { stdio: ['pipe', 'ignore', 'pipe'] });
  let ffErr = '';
  ff.stderr.on('data', (d) => { ffErr += d.toString(); });

  const events = [];
  let frameCount = 0;

  const studio = {
    assets,
    plates,
    slices,
    profile,
    fps: profile.fps,
    outVideo,
    outThumbPng,
    outThumbWebp,
    get frameCount() { return frameCount; },
    get currentTime() { return frameCount / profile.fps; },

    sfx(type, extra = {}) {
      events.push({ type, time: this.currentTime, ...extra });
    },
    sfxAt(timeSec, type, extra = {}) {
      events.push({ type, time: timeSec, ...extra });
    },
    pushSfxEvents(list = []) {
      for (const ev of list) events.push(ev);
    },
    async eval(expr) {
      const r = await browser.cdp.send('Runtime.evaluate', { expression: expr, returnByValue: true }, 15000);
      if (r?.exceptionDetails) console.warn('Stage JS warning:', r.exceptionDetails.text);
      return r?.result?.value;
    },
    async saveThumb() {
      const { data } = await browser.cdp.send('Page.captureScreenshot', { format: 'png', fromSurface: true }, 20000);
      fs.writeFileSync(outThumbPng, Buffer.from(data, 'base64'));
      try {
        execFileSync('ffmpeg', ['-y', '-i', outThumbPng, '-c:v', 'libwebp', '-quality', '90', outThumbWebp], { stdio: 'ignore' });
      } catch {}
    },
    async frame() {
      const { data } = await browser.cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: profile.jpegQuality, fromSurface: true }, 20000);
      const buf = Buffer.from(data, 'base64');
      if (!ff.stdin.write(buf)) await new Promise((r) => ff.stdin.once('drain', r));
      frameCount++;
      if (frameCount % (profile.fps * 5) === 0) {
        console.log(`   ⋯ rendered ${frameCount} frames (${(frameCount / profile.fps).toFixed(1)}s)`);
      }
    },
    async frames(count, fn) {
      for (let i = 0; i < count; i++) {
        const t = count <= 1 ? 1 : i / (count - 1);
        await fn(t, i, this.currentTime);
        await this.frame();
      }
    },
    async finish() {
      ff.stdin.end();
      await new Promise((resolve, reject) => {
        ff.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg raw failed:\n${ffErr}`))));
      });
      await browser.close();

      const duration = frameCount / profile.fps;
      fs.writeFileSync(outEvents, JSON.stringify({
        duration,
        beatDropSec,
        bpm,
        energy,
        skipMusic: hasCustomMusic,
        events,
      }, null, 2));

      if (energy === 'none') {
        fs.copyFileSync(outRaw, outVideo);
      } else {
        const pythonCmd = detectPythonCmd();
        const pyArgs = [SFX_SCRIPT, outEvents, outWav, ...(stems ? ['--stems'] : [])];
        await new Promise((resolve, reject) => {
          const py = spawn(pythonCmd, pyArgs, { stdio: 'inherit' });
          py.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`sfx.py exited ${code}`))));
        });

        const muxArgs = hasCustomMusic
          ? [
              '-y', '-i', outRaw, '-i', CUSTOM_MUSIC_PATH, '-i', outWav,
              '-filter_complex', `[1:a]volume=0.68,afade=t=in:st=0:d=0.6,afade=t=out:st=${Math.max(0, duration - 2.4).toFixed(2)}:d=2.4[m];[2:a]volume=1.0[s];[m][s]amix=inputs=2:duration=first:dropout_transition=2,alimiter=limit=0.92[a]`,
              '-map', '0:v:0', '-map', '[a]', '-c:v', 'copy', '-c:a', 'aac', '-b:a', profile.audioBitrate, '-shortest', '-movflags', '+faststart', outVideo,
            ]
          : ['-y', '-i', outRaw, '-i', outWav, '-c:v', 'copy', '-c:a', 'aac', '-b:a', profile.audioBitrate, '-shortest', '-movflags', '+faststart', outVideo];

        await new Promise((resolve, reject) => {
          const mx = spawn('ffmpeg', muxArgs, { stdio: ['ignore', 'ignore', 'pipe'] });
          let err = '';
          mx.stderr.on('data', (d) => { err += d.toString(); });
          mx.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg mux failed:\n${err}`))));
        });
      }

      const stats = fs.statSync(outVideo);
      return {
        slug: outSlug,
        frames: frameCount,
        fps: profile.fps,
        resolution: `${profile.outputWidth}×${profile.outputHeight}`,
        duration,
        sizeMB: (stats.size / (1024 * 1024)).toFixed(2),
        outVideo,
        outThumbPng,
        outThumbWebp,
        usedCustomMusic: hasCustomMusic,
        stemsExported: stems,
      };
    },
  };

  return studio;
}
