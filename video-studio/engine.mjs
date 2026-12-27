/**
 * Bookzi Video Studio — Core Compositor & Capture Engine (v2.0)
 *
 * Cross-platform (Linux container, macOS, Windows).
 * Two-pass zero-jitter architecture:
 *   Pass 1: Capture clean, unzoomed, cursor-less 1920x1080 plates from the real
 *           Bookzi app (with Demo Fixtures injected & Next.js dev badge removed).
 *   Pass 2: Render a deterministic 1920x1080 @ 30fps editorial stage using
 *           damped springs, Cubic Bézier matte-black cursor, 3D perspective tilts,
 *           isolated floating UI cards, live Light→Dark circular wave, and
 *           Vazirmatn kinetic Persian typography (zero foreign blue!).
 *   Audio:  Calls sfx.py for 48kHz stereo mastered soundtrack + pitch-varied SFX
 *           (or auto-blends assets/music/trailer-beat.mp3 if placed by the user!).
 */

import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { BRAND, W, H, FPS } from './config/brand.mjs';
import { buildLocalStorageSeedScript } from './config/mock-data.mjs';

export { W, H, FPS, BRAND };

export const STUDIO_DIR = import.meta.dirname;
export const PROJECT_ROOT = path.resolve(STUDIO_DIR, '..');
export const OUT_DIR = path.join(STUDIO_DIR, 'output');
export const PLATES_DIR = path.join(STUDIO_DIR, '.plates');
export const ICON_PATH = path.join(PROJECT_ROOT, 'public', 'icons', 'icon-512.png');
export const FONT_PATH = path.join(PROJECT_ROOT, 'public', 'fonts', 'Vazirmatn[wght].woff2');
export const COVER_ATOMIC_PATH = path.join(PROJECT_ROOT, 'public', 'covers', 'atomic-habits.webp');
export const COVER_HP_PATH = path.join(PROJECT_ROOT, 'public', 'covers', 'harry-potter-and-the-philosophers-stone-brit-ed.webp');
export const MASCOT_PATH = path.join(PROJECT_ROOT, 'public', 'images', 'mascot', 'bookzi-hero-waving.webp');
export const CURSOR_NORMAL_PATH = path.join(STUDIO_DIR, 'assets', 'cursor-normal.png');
export const CURSOR_CLICK_PATH = path.join(STUDIO_DIR, 'assets', 'cursor-click.png');
export const CUSTOM_MUSIC_PATH = path.join(STUDIO_DIR, 'assets', 'music', 'trailer-beat.mp3');
export const SFX_SCRIPT = path.join(STUDIO_DIR, 'sfx.py');

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const clamp01 = (v) => Math.max(0, Math.min(1, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const easeInOutCubic = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
export const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);
export const easeOutExpo = (t) => (t === 1 ? 1 : 1 - Math.pow(2, -10 * t));
export const easeInOutQuart = (t) => (t < 0.5 ? 8 * t * t * t * t : 1 - Math.pow(-2 * t + 2, 4) / 2);

/** Critically-damped-like soft spring overshoot curve (Remotion feel!) */
export function springEase(t, stiffness = 7.5, damping = 0.78) {
  const x = clamp01(t);
  if (x === 0 || x === 1) return x;
  const omega = stiffness;
  const decay = Math.exp(-damping * omega * x);
  const cos = Math.cos(omega * Math.sqrt(Math.max(0.05, 1 - damping * damping)) * x);
  return 1 - decay * cos;
}

/** Smooth human Cubic Bézier cursor trajectory between two points */
export function bezierPoint(p0, p1, t, arcPx = 58) {
  const u = easeInOutCubic(clamp01(t));
  const dx = p1.x - p0.x;
  const dy = p1.y - p0.y;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  const curve = Math.min(arcPx, len * 0.16);
  const c1 = { x: p0.x + dx * 0.28 + nx * curve, y: p0.y + dy * 0.28 + ny * curve };
  const c2 = { x: p0.x + dx * 0.72 + nx * curve * 0.55, y: p0.y + dy * 0.72 + ny * curve * 0.55 };
  const m = 1 - u;
  return {
    x: m * m * m * p0.x + 3 * m * m * u * c1.x + 3 * m * u * u * c2.x + u * u * u * p1.x,
    y: m * m * m * p0.y + 3 * m * m * u * c1.y + 3 * m * u * u * c2.y + u * u * u * p1.y,
  };
}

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
  throw new Error(`No Chromium/Chrome binary found. Checked: ${candidates.join(', ')}`);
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

async function launchBrowser(port, userDataTag, startUrl = 'about:blank') {
  const chromePath = detectChromiumPath();
  const userData = path.join(os.tmpdir(), `bookzi-vs-${userDataTag}-${port}`);
  fs.mkdirSync(userData, { recursive: true });
  const isShell = chromePath.includes('headless-shell');
  const args = [
    ...(isShell ? [] : ['--headless=new']),
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${userData}`,
    `--window-size=${W},${H}`,
    '--disable-gpu-sandbox',
    '--no-sandbox',
    '--disable-dev-shm-usage',
    '--no-first-run',
    '--no-default-browser-check',
    '--hide-scrollbars',
    '--force-device-scale-factor=1',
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
    proc.kill();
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
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false });
  return {
    proc,
    ws,
    cdp,
    async close() {
      try { ws.close(); } catch {}
      try { proc.kill('SIGTERM'); } catch {}
    },
  };
}

/** Check if localhost:3000 is reachable */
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

/**
 * Pass 1: Capture clean, high-res 1920x1080 real app plates from localhost:3000.
 * Plates are cached inside video-studio/.plates/ so you can re-cut & tweak
 * timing/audio/typography instantaneously without re-crawling unless you pass --recapture.
 */
export async function captureAppPlates(baseUrl = 'http://localhost:3000', force = false) {
  fs.mkdirSync(PLATES_DIR, { recursive: true });
  const wanted = [
    { key: 'home-light', url: '/', theme: 'light', scrollY: 0, waitMs: 2200 },
    { key: 'home-dark', url: '/', theme: 'dark', scrollY: 0, waitMs: 1200 },
    { key: 'library-dark', url: '/library', theme: 'dark', scrollY: 0, waitMs: 2200 },
    { key: 'library-light', url: '/library', theme: 'light', scrollY: 0, waitMs: 1200 },
    { key: 'book-detail-top', url: '/books/atomic-habits', theme: 'dark', scrollY: 0, waitMs: 2200 },
    { key: 'book-detail-scroll', url: '/books/atomic-habits', theme: 'dark', scrollY: 620, waitMs: 900 },
    { key: 'reader-light', url: '/books/read/atomic-habits', theme: 'light', scrollY: 0, waitMs: 2400 },
    { key: 'reader-dark', url: '/books/read/atomic-habits', theme: 'dark', scrollY: 0, waitMs: 1200 },
    { key: 'quotes-dark', url: '/quotes', theme: 'dark', scrollY: 0, waitMs: 1800 },
    { key: 'leaderboard-dark', url: '/leaderboard', theme: 'dark', scrollY: 0, waitMs: 1800 },
    { key: 'dashboard-dark', url: '/dashboard', theme: 'dark', scrollY: 0, waitMs: 1800 },
    { key: 'vocab-dark', url: '/vocabulary', theme: 'dark', scrollY: 0, waitMs: 1800 },
    { key: 'stats-dark', url: '/stats', theme: 'dark', scrollY: 0, waitMs: 1800 },
  ];

  const allCached = wanted.every((w) => fs.existsSync(path.join(PLATES_DIR, `${w.key}.jpg`)));
  if (allCached && !force) {
    console.log('✓ Using cached real app plates from video-studio/.plates/ (pass --recapture to refresh)');
    return loadPlates();
  }

  const up = await isServerUp(baseUrl);
  if (!up) {
    console.log('⚠ Local server not responding on ' + baseUrl + ' — using editorial vector UI plates where missing.');
    return loadPlates();
  }

  console.log('📸 Capturing clean 1920x1080 real Bookzi plates (no cursor, no dev badge)...');
  const seedScript = buildLocalStorageSeedScript();
  const browser = await launchBrowser(9232, 'plates', baseUrl + '/');
  try {
    await sleep(2600);
    for (const item of wanted) {
      const outPath = path.join(PLATES_DIR, `${item.key}.jpg`);
      if (!force && fs.existsSync(outPath)) continue;
      const fullUrl = baseUrl + item.url;
      await browser.cdp.send('Page.navigate', { url: fullUrl });
      await sleep(item.waitMs);
      await browser.cdp.send('Runtime.evaluate', {
        expression: `
          ${seedScript}
          (() => {
            if (${JSON.stringify(item.theme)} === 'dark') {
              document.documentElement.classList.add('dark');
              try { localStorage.setItem('theme', 'dark'); } catch {}
            } else {
              document.documentElement.classList.remove('dark');
              try { localStorage.setItem('theme', 'light'); } catch {}
            }
            const id = '__bz_capture_clean';
            if (!document.getElementById(id)) {
              const st = document.createElement('style');
              st.id = id;
              st.textContent = '* { cursor: none !important; } nextjs-portal, #__next-build-watcher, [data-nextjs-toast], [data-nextjs-dialog-overlay], [data-next-badge-root], [data-nextjs-dev-tools-button] { display: none !important; visibility: hidden !important; opacity: 0 !important; }';
              document.head.appendChild(st);
            }
            window.scrollTo(0, ${item.scrollY});
          })();
        `,
      });
      await sleep(450);
      const { data } = await browser.cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 92, fromSurface: true });
      fs.writeFileSync(outPath, Buffer.from(data, 'base64'));
      console.log(`   ✓ captured ${item.key}.jpg`);
    }
  } finally {
    await browser.close();
  }
  return loadPlates();
}

export function loadPlates() {
  const plates = {};
  if (fs.existsSync(PLATES_DIR)) {
    for (const f of fs.readdirSync(PLATES_DIR)) {
      if (f.endsWith('.jpg') || f.endsWith('.png')) {
        const key = f.replace(/\.(jpg|png)$/, '');
        const mime = f.endsWith('.png') ? 'image/png' : 'image/jpeg';
        plates[key] = fileToDataUri(path.join(PLATES_DIR, f), mime);
      }
    }
  }
  return plates;
}

/** Write the self-contained Bookzi Editorial Stage HTML file for Pass 2 rendering */
function writeStageHtml(stagePath, assets) {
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
    width: ${W}px;
    height: ${H}px;
    overflow: hidden;
    background: ${BRAND.dark.bgDeep};
    font-family: 'BookziVazir', system-ui, -apple-system, sans-serif;
    -webkit-font-smoothing: antialiased;
    color: ${BRAND.dark.fg};
  }
  #stage {
    position: relative;
    width: ${W}px;
    height: ${H}px;
    overflow: hidden;
    perspective: 1850px;
    background: radial-gradient(circle at 50% 42%, #241c15 0%, #14100c 58%, #0c0907 100%);
  }
  .abs { position: absolute; inset: 0; pointer-events: none; }
  .center { display: flex; align-items: center; justify-content: center; }

  /* Subtle animated warm paper grain texture (zero flat digital slop) */
  #grain {
    position: absolute; inset: 0; pointer-events: none; opacity: 0.035; z-index: 900;
    background-image:
      radial-gradient(circle at 22% 18%, rgba(255,250,240,0.8) 0.6px, transparent 1.2px),
      radial-gradient(circle at 78% 72%, rgba(0,0,0,0.8) 0.6px, transparent 1.2px);
    background-size: 16px 16px, 21px 21px;
  }

  /* Soft ambient glow orbs (strictly warm bronze-gold, ZERO blue!) */
  #ambientGlow {
    position: absolute; inset: -10%; pointer-events: none; z-index: 2;
    background:
      radial-gradient(ellipse 52% 42% at 22% 24%, rgba(184,149,106,0.16), transparent 68%),
      radial-gradient(ellipse 46% 38% at 80% 78%, rgba(138,104,71,0.14), transparent 70%);
  }

  /* Full-screen warm paper or dark scene canvas */
  #sceneBg {
    position: absolute; inset: 0; z-index: 1;
    background: radial-gradient(circle at 50% 42%, #fbf9f5 0%, #f1ece3 62%, #e4dace 100%);
    opacity: 0;
  }

  /* Primary 3D Camera Browser Frame */
  #camWrap {
    position: absolute; inset: 0; z-index: 10;
    display: flex; align-items: center; justify-content: center;
    transform-style: preserve-3d;
    opacity: 0;
  }
  #browserCard {
    position: relative;
    width: 1680px;
    height: 945px;
    border-radius: 26px;
    overflow: hidden;
    background: #15110e;
    border: 1px solid rgba(205, 184, 154, 0.24);
    box-shadow:
      0 42px 110px rgba(0,0,0,0.62),
      0 14px 36px rgba(0,0,0,0.38),
      inset 0 1px 0 rgba(255,250,240,0.18);
    transform-origin: center center;
    will-change: transform, opacity;
  }
  #browserCard img.plate {
    position: absolute; inset: 0; width: 100%; height: 100%;
    object-fit: cover; object-position: top center;
    display: block;
  }
  #plateOverlayWrap {
    position: absolute; inset: 0; z-index: 12;
    clip-path: circle(0% at 8% 4%);
  }
  #plateOverlayWrap img.plate {
    position: absolute; inset: 0; width: 100%; height: 100%;
    object-fit: cover; object-position: top center;
    display: block;
  }

  /* Custom stage content layer (isolated 3D UI cards, kinetic typography, mockups) */
  #uiLayer {
    position: absolute; inset: 0; z-index: 40; pointer-events: none;
    transform-style: preserve-3d;
  }

  /* Bottom soft scrim caption (NO clunky floating box!) */
  #captionScrim {
    position: absolute; left: 0; right: 0; bottom: 0; height: 225px; z-index: 70;
    background: linear-gradient(to top, rgba(14,11,8,0.82) 0%, rgba(14,11,8,0.36) 54%, rgba(14,11,8,0) 100%);
    display: flex; align-items: flex-end; justify-content: center;
    padding-bottom: 44px; opacity: 0;
  }
  #captionText {
    font-size: 32px; font-weight: 700; color: #faf6f0;
    letter-spacing: -0.015em;
    text-shadow: 0 2px 22px rgba(0,0,0,0.52);
    display: flex; align-items: center; gap: 16px;
  }
  #captionAccent {
    width: 10px; height: 10px; border-radius: 50%;
    background: linear-gradient(135deg, #dfcaa7, #b8956a);
    box-shadow: 0 0 12px rgba(184,149,106,0.7);
    flex-shrink: 0;
  }

  /* Top subtle act kicker (pure editorial typography, zero pill box!) */
  #topKicker {
    position: absolute; top: 38px; right: 56px; z-index: 72;
    font-size: 20px; font-weight: 600; color: rgba(236, 230, 219, 0.72);
    letter-spacing: -0.01em; opacity: 0;
    text-shadow: 0 2px 12px rgba(0,0,0,0.5);
  }

  /* Subtle warm transition flash (beat-sync whip) */
  #beatFlash {
    position: absolute; inset: 0; z-index: 80; pointer-events: none; opacity: 0;
    background: radial-gradient(circle at 50% 50%, rgba(205,184,154,0.22), transparent 68%);
  }

  /* Official Bookzi Matte-Black Rounded Pointer Cursor */
  #bzRipple {
    position: absolute; top: 0; left: 0; width: 70px; height: 70px; border-radius: 50%;
    border: 2.5px solid ${BRAND.cursor.rippleColor};
    background: ${BRAND.cursor.rippleFill};
    transform: translate3d(-300px, -300px, 0) translate(-50%, -50%) scale(0.2);
    opacity: 0; z-index: 95;
  }
  #bzCursor {
    position: absolute; top: 0; left: 0; width: ${BRAND.cursor.sizePx}px; height: auto;
    transform: translate3d(-300px, -300px, 0) translate(-${BRAND.cursor.hotspotX}px, -${BRAND.cursor.hotspotY}px) scale(1);
    transform-origin: ${BRAND.cursor.hotspotX}px ${BRAND.cursor.hotspotY}px;
    filter: ${BRAND.cursor.shadowDark};
    opacity: 0; z-index: 100;
    will-change: transform, opacity;
  }
  #bzCursor img {
    width: 100%; height: auto; display: block;
  }

  /* Split-Word / Hook / Outro Layer */
  #titleLayer {
    position: absolute; inset: 0; z-index: 60;
    display: flex; flex-direction: column; align-items: center; justify-content: center;
    opacity: 0; pointer-events: none;
  }

  /* Utility styles for floating UI cards */
  .bz-card {
    background: linear-gradient(160deg, rgba(35,29,24,0.96) 0%, rgba(22,18,14,0.96) 100%);
    border: 1px solid rgba(205, 184, 154, 0.28);
    border-radius: 24px;
    box-shadow: 0 36px 90px rgba(0,0,0,0.58), 0 0 0 1px rgba(255,250,240,0.05) inset;
    color: #ece6db;
  }
  .bz-card-light {
    background: linear-gradient(160deg, #fdfcfa 0%, #f3eee5 100%);
    border: 1px solid rgba(135, 92, 39, 0.2);
    border-radius: 24px;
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
      <div id="plateOverlayWrap">
        <img id="plateOverlay" class="plate" src="" alt="" />
      </div>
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
window.BZ_API = {
  setBg(css, opacity = 1) {
    const el = document.getElementById('sceneBg');
    if (css) el.style.background = css;
    el.style.opacity = String(opacity);
  },
  setGlow(opacity = 1, shiftX = 0, shiftY = 0) {
    const el = document.getElementById('ambientGlow');
    el.style.opacity = String(opacity);
    el.style.transform = 'translate3d(' + shiftX + 'px,' + shiftY + 'px,0)';
  },
  setBrowser({ opacity = 0, plate = '', overlayPlate = '', overlayClip = 'circle(0% at 8% 4%)', scale = 1, tx = 0, ty = 0, rx = 0, ry = 0, rz = 0, scrollPct = 0, innerScale = 1, innerX = 50, innerY = 50, radius = 26, width = 1680, height = 945, borderAlpha = 0.24 }) {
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
      if (base.dataset.key !== plate) {
        base.src = window.BZ_ASSETS.plates[plate];
        base.dataset.key = plate;
      }
      base.style.objectPosition = '50% ' + scrollPct + '%';
      base.style.transformOrigin = innerX + '% ' + innerY + '%';
      base.style.transform = 'scale(' + innerScale + ')';
    }
    if (overlayPlate && window.BZ_ASSETS.plates[overlayPlate]) {
      if (ov.dataset.key !== overlayPlate) {
        ov.src = window.BZ_ASSETS.plates[overlayPlate];
        ov.dataset.key = overlayPlate;
      }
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
    document.getElementById('uiLayer').innerHTML = html || '';
  },
  setTitle(html, opacity = 1) {
    const el = document.getElementById('titleLayer');
    el.innerHTML = html || '';
    el.style.opacity = String(opacity);
  },
  setKicker(text, opacity = 0, dark = true) {
    const el = document.getElementById('topKicker');
    el.textContent = text || '';
    el.style.opacity = String(opacity);
    el.style.color = dark ? 'rgba(236,230,219,0.72)' : 'rgba(51,41,31,0.68)';
    el.style.textShadow = dark ? '0 2px 12px rgba(0,0,0,0.48)' : 'none';
  },
  setCaption(text, opacity = 0, yOffset = 0, lightMode = false) {
    const scrim = document.getElementById('captionScrim');
    const txt = document.getElementById('captionText');
    const str = document.getElementById('captionStr');
    if (!text || opacity <= 0.002) { scrim.style.opacity = '0'; return; }
    str.textContent = text;
    scrim.style.background = lightMode
      ? 'linear-gradient(to top, rgba(241,236,227,0.92) 0%, rgba(241,236,227,0.48) 56%, rgba(241,236,227,0) 100%)'
      : 'linear-gradient(to top, rgba(14,11,8,0.86) 0%, rgba(14,11,8,0.42) 54%, rgba(14,11,8,0) 100%)';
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
    if (img.dataset.click !== String(clicking)) {
      img.src = targetSrc;
      img.dataset.click = String(clicking);
    }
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
 * Create a Video Studio compositor session.
 * Renders deterministic 1920x1080 @ 30fps frames -> H.264 MP4 + mastered audio + WebP/PNG thumbnails.
 */
export async function createCompositor(slug, opts = {}) {
  const {
    recapture = false,
    baseUrl = 'http://localhost:3000',
    beatDropSec = BRAND.audio.beatDropSec,
    bpm = BRAND.audio.bpm,
    energy = 'trailer',
  } = opts;

  fs.mkdirSync(OUT_DIR, { recursive: true });
  const plates = await captureAppPlates(baseUrl, recapture);

  const assets = {
    font: fileToDataUri(FONT_PATH, 'font/woff2'),
    icon: fileToDataUri(ICON_PATH, 'image/png'),
    coverAtomic: fileToDataUri(COVER_ATOMIC_PATH, 'image/webp'),
    coverHp: fileToDataUri(COVER_HP_PATH, 'image/webp'),
    mascot: fileToDataUri(MASCOT_PATH, 'image/webp'),
    cursorNormal: fileToDataUri(CURSOR_NORMAL_PATH, 'image/png'),
    cursorClick: fileToDataUri(CURSOR_CLICK_PATH, 'image/png'),
    plates,
  };

  const stagePath = path.join(os.tmpdir(), `bookzi-stage-${slug}.html`);
  writeStageHtml(stagePath, assets);

  const outVideo = path.join(OUT_DIR, `${slug}.mp4`);
  const outThumbPng = path.join(OUT_DIR, `${slug}-thumb.png`);
  const outThumbWebp = path.join(OUT_DIR, `${slug}-thumb.webp`);
  const outRaw = path.join(os.tmpdir(), `bookzi-raw-${slug}.mp4`);
  const outEvents = path.join(os.tmpdir(), `bookzi-events-${slug}.json`);
  const outWav = path.join(os.tmpdir(), `bookzi-audio-${slug}.wav`);

  const hasCustomMusic = fs.existsSync(CUSTOM_MUSIC_PATH);
  const browser = await launchBrowser(9234, `render-${slug}`, `file://${stagePath}`);

  // Wait for embedded font to finish loading cleanly
  await browser.cdp.send('Runtime.evaluate', {
    expression: `document.fonts.ready.then(() => true)`,
    awaitPromise: true,
  });
  await sleep(180);

  const ff = spawn('ffmpeg', [
    '-y',
    '-f', 'image2pipe',
    '-vcodec', 'mjpeg',
    '-framerate', String(FPS),
    '-i', '-',
    '-c:v', 'libx264',
    '-preset', 'fast',
    '-profile:v', 'high',
    '-crf', '18',
    '-pix_fmt', 'yuv420p',
    outRaw,
  ], { stdio: ['pipe', 'ignore', 'pipe'] });
  let ffErr = '';
  ff.stderr.on('data', (d) => { ffErr += d.toString(); });

  const events = [];
  let frameCount = 0;

  const studio = {
    assets,
    plates,
    outVideo,
    outThumbPng,
    outThumbWebp,
    get frameCount() { return frameCount; },
    get currentTime() { return frameCount / FPS; },

    sfx(type, extra = {}) {
      events.push({ type, time: this.currentTime, ...extra });
    },
    sfxAt(timeSec, type, extra = {}) {
      events.push({ type, time: timeSec, ...extra });
    },
    async eval(expr) {
      const r = await browser.cdp.send('Runtime.evaluate', { expression: expr, returnByValue: true });
      if (r?.exceptionDetails) {
        console.warn('Stage JS warning:', r.exceptionDetails.text);
      }
      return r?.result?.value;
    },
    async saveThumb() {
      const { data } = await browser.cdp.send('Page.captureScreenshot', { format: 'png', fromSurface: true });
      fs.writeFileSync(outThumbPng, Buffer.from(data, 'base64'));
      try {
        execFileSync('ffmpeg', ['-y', '-i', outThumbPng, '-c:v', 'libwebp', '-quality', '88', outThumbWebp], { stdio: 'ignore' });
      } catch {}
    },
    async frame() {
      const { data } = await browser.cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 92, fromSurface: true });
      const buf = Buffer.from(data, 'base64');
      if (!ff.stdin.write(buf)) await new Promise((r) => ff.stdin.once('drain', r));
      frameCount++;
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

      const duration = frameCount / FPS;
      fs.writeFileSync(outEvents, JSON.stringify({
        duration,
        beatDropSec,
        bpm,
        energy,
        skipMusic: hasCustomMusic,
        events,
      }, null, 2));

      const pythonCmd = detectPythonCmd();
      await new Promise((resolve, reject) => {
        const py = spawn(pythonCmd, [SFX_SCRIPT, outEvents, outWav], { stdio: 'inherit' });
        py.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`sfx.py exited ${code}`))));
      });

      // Mux video + mastered audio (automatically mixes user's custom trailer-beat.mp3 if provided!)
      const muxArgs = hasCustomMusic
        ? [
            '-y',
            '-i', outRaw,
            '-i', CUSTOM_MUSIC_PATH,
            '-i', outWav,
            '-filter_complex', `[1:a]volume=0.68,afade=t=in:st=0:d=0.6,afade=t=out:st=${Math.max(0, duration - 2.4).toFixed(2)}:d=2.4[m];[2:a]volume=1.0[s];[m][s]amix=inputs=2:duration=first:dropout_transition=2,alimiter=limit=0.92[a]`,
            '-map', '0:v:0',
            '-map', '[a]',
            '-c:v', 'copy',
            '-c:a', 'aac',
            '-b:a', '192k',
            '-shortest',
            '-movflags', '+faststart',
            outVideo,
          ]
        : [
            '-y',
            '-i', outRaw,
            '-i', outWav,
            '-c:v', 'copy',
            '-c:a', 'aac',
            '-b:a', '192k',
            '-shortest',
            '-movflags', '+faststart',
            outVideo,
          ];

      await new Promise((resolve, reject) => {
        const mx = spawn('ffmpeg', muxArgs, { stdio: ['ignore', 'ignore', 'pipe'] });
        let err = '';
        mx.stderr.on('data', (d) => { err += d.toString(); });
        mx.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg mux failed:\n${err}`))));
      });

      const stats = fs.statSync(outVideo);
      return {
        slug,
        frames: frameCount,
        duration,
        sizeMB: (stats.size / (1024 * 1024)).toFixed(2),
        outVideo,
        outThumbPng,
        outThumbWebp,
        usedCustomMusic: hasCustomMusic,
      };
    },
  };

  return studio;
}
