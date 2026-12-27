/**
 * Bookzi Video Studio — 3D Motion-Graphics & Kinetic Typography Compositor (v5.0)
 *
 * Renders deterministic 1920x1080 frames via headless Chrome + local asset server,
 * pipes directly into FFmpeg, and masters with core/audio.mjs.
 *
 * Features:
 * - Authentic spring physics (stiffness / damping / mass) — zero robotic linear motion
 * - Addx Studio curiosity typography (pill hook, spatial scattered words, split-frame visuals)
 * - LangEase 3D choreography (tilted 3D app windows, fanned 3D isolated UI cards,
 *   horizontal 3D depth-of-field carousel, isolated glowing CTA, 3-beat kinetic climax)
 * - Zero-teleport Cubic Bézier human cursor with subtle matte shadow & warm halo
 * - 100% reusable across any software project via projects/<name>/project.config.mjs
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launchHeadlessChrome, sleep } from './capture.mjs';
import { masterAndMux } from './audio.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const STUDIO_ROOT = path.resolve(__dirname, '..');

export const W = 1920;
export const H = 1080;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.json': 'application/json',
};

/**
 * Starts a fast ephemeral HTTP server exposing project cache, studio assets, and the 3D stage HTML.
 */

function toDataUri(filePath) {
  if (!filePath || !fs.existsSync(filePath)) return null;
  const ext = path.extname(filePath).toLowerCase();
  const mime = MIME[ext] || 'application/octet-stream';
  return `data:${mime};base64,${fs.readFileSync(filePath).toString('base64')}`;
}

function startAssetServer({ stageHtml, mounts }) {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
      if (urlPath === '/' || urlPath === '/index.html') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(stageHtml);
        return;
      }
      for (const [prefix, dir] of Object.entries(mounts)) {
        if (urlPath.startsWith(prefix)) {
          const rel = urlPath.slice(prefix.length).replace(/^\/+/, '');
          const full = path.join(dir, rel);
          if (full.startsWith(dir) && fs.existsSync(full) && fs.statSync(full).isFile()) {
            const ext = path.extname(full).toLowerCase();
            res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
            fs.createReadStream(full).pipe(res);
            return;
          }
        }
      }
      res.writeHead(404);
      res.end('Not found');
    });
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ url: `http://127.0.0.1:${addr.port}/`, close: () => server.close() });
    });
  });
}

/**
 * Generates the self-contained 1920x1080 3D Motion-Graphics Stage HTML.
 */
function buildStageHtml({ projectConfig, storyboard, availableAssets }) {
  const brand = projectConfig.brand;
  const hasLocalFont = Boolean(availableAssets.fontUrl);
  const fontFaceCss = hasLocalFont
    ? `@font-face { font-family: 'StudioPersian'; src: url('${availableAssets.fontUrl}') format('woff2'); font-weight: 100 900; font-display: block; }`
    : `@import url('https://fonts.googleapis.com/css2?family=Vazirmatn:wght@400;500;600;700;800;900&display=swap');`;

  const payload = JSON.stringify({ brand, storyboard, assets: availableAssets });

  return `<!DOCTYPE html>
<html lang="fa" dir="rtl">
<head>
<meta charset="utf-8" />
<style>
  ${fontFaceCss}
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: ${W}px; height: ${H}px; overflow: hidden;
    background: ${brand.lightBg};
    font-family: 'StudioPersian', 'Vazirmatn', 'IRANSansX', 'Segoe UI', system-ui, sans-serif;
    -webkit-font-smoothing: antialiased;
    text-rendering: geometricPrecision;
  }
  #stage {
    position: relative; width: ${W}px; height: ${H}px; overflow: hidden;
    perspective: 1700px; transform-style: preserve-3d;
  }
  .bg-layer {
    position: absolute; inset: 0; pointer-events: none;
  }
  .paper-grain {
    position: absolute; inset: 0; pointer-events: none; opacity: 0.032;
    background-image: radial-gradient(rgba(58,43,32,0.7) 1px, transparent 0);
    background-size: 24px 24px;
  }
  .layer {
    position: absolute; inset: 0;
    display: flex; align-items: center; justify-content: center;
    transform-style: preserve-3d;
  }
  .window-shell {
    position: relative;
    width: 1580px; height: 890px;
    border-radius: 26px;
    overflow: hidden;
    box-shadow:
      0 32px 90px rgba(20,14,9,0.28),
      0 10px 28px rgba(20,14,9,0.16),
      0 0 0 1px rgba(184,149,106,0.28);
    background: #14110e;
    transform-style: preserve-3d;
    will-change: transform;
  }
  .window-shell img.plate {
    position: absolute; top: 0; left: 0; width: 100%; height: auto; display: block;
    transform-origin: top left;
  }
  .floating-card {
    border-radius: 24px;
    overflow: hidden;
    box-shadow:
      0 34px 85px rgba(20,14,9,0.34),
      0 10px 26px rgba(20,14,9,0.18),
      0 0 0 1px rgba(184,149,106,0.34);
    background: #1c1814;
  }
  .floating-card img {
    display: block; width: 100%; height: 100%; object-fit: cover;
  }
  .pill-outline {
    display: inline-block;
    padding: 4px 26px 8px;
    border-radius: 999px;
    border: 2.5px solid rgba(154,104,56,0.45);
    background: rgba(184,149,106,0.09);
    margin: 0 10px;
  }
  .top-tag {
    position: absolute; top: 34px; left: 50%; transform: translateX(-50%);
    display: inline-flex; align-items: center; gap: 10px;
    padding: 10px 24px; border-radius: 999px;
    font-size: 22px; font-weight: 700; letter-spacing: -0.01em;
    backdrop-filter: blur(14px);
    z-index: 40;
  }
  .cursor-el {
    position: absolute; top: 0; left: 0; width: 52px; height: 52px;
    pointer-events: none; z-index: 999;
    filter: drop-shadow(0 6px 14px rgba(12,9,6,0.34)) drop-shadow(0 0 4px rgba(235,220,198,0.34));
    transform-origin: 20.3px 16.9px;
  }
  .ripple-el {
    position: absolute; top: 0; left: 0; width: 64px; height: 64px;
    border-radius: 50%; pointer-events: none; z-index: 998;
    border: 2.5px solid rgba(184,149,106,0.92);
    background: rgba(184,149,106,0.16);
  }
</style>
</head>
<body>
<div id="stage"></div>
<script>
const CFG = ${payload};
const BRAND = CFG.brand;
const SCENES = CFG.storyboard.scenes;
const ASSETS = CFG.assets;

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const clamp01 = (v) => clamp(v, 0, 1);
const lerp = (a, b, t) => a + (b - a) * t;
const easeOutExpo = (t) => (t >= 1 ? 1 : t <= 0 ? 0 : 1 - Math.pow(2, -10 * t));
const easeOutCubic = (t) => 1 - Math.pow(1 - clamp01(t), 3);
const easeInOutCubic = (t) => { const x = clamp01(t); return x < 0.5 ? 4*x*x*x : 1 - Math.pow(-2*x + 2, 3) / 2; };
const easeInOutQuint = (t) => { const x = clamp01(t); return x < 0.5 ? 16*x*x*x*x*x : 1 - Math.pow(-2*x + 2, 5) / 2; };

function spring(tSec, { stiffness = 190, damping = 22, mass = 1 } = {}) {
  if (tSec <= 0) return 0;
  const w0 = Math.sqrt(stiffness / mass);
  const zeta = damping / (2 * Math.sqrt(stiffness * mass));
  if (zeta < 1) {
    const wd = w0 * Math.sqrt(1 - zeta * zeta);
    const e = Math.exp(-zeta * w0 * tSec);
    return 1 - e * (Math.cos(wd * tSec) + (zeta / Math.sqrt(1 - zeta * zeta)) * Math.sin(wd * tSec));
  }
  const e = Math.exp(-w0 * tSec);
  return 1 - e * (1 + w0 * tSec);
}

function bezier(x0, y0, x1, y1, t, dir = 1) {
  const e = easeInOutQuint(clamp01(t));
  const dx = x1 - x0, dy = y1 - y0, dist = Math.hypot(dx, dy);
  const mag = Math.min(88, dist * 0.16) * dir;
  const nx = dist > 1 ? -dy / dist : 0, ny = dist > 1 ? dx / dist : 0;
  const c1x = x0 + dx * 0.30 + nx * mag, c1y = y0 + dy * 0.30 + ny * mag;
  const c2x = x0 + dx * 0.72 + nx * mag * 0.42, c2y = y0 + dy * 0.72 + ny * mag * 0.42;
  const inv = 1 - e;
  return {
    x: inv*inv*inv*x0 + 3*inv*inv*e*c1x + 3*inv*e*e*c2x + e*e*e*x1,
    y: inv*inv*inv*y0 + 3*inv*inv*e*c1y + 3*inv*e*e*c2y + e*e*e*y1,
  };
}

function bgGradient(mode) {
  return mode === 'dark'
    ? \`radial-gradient(ellipse at 50% 38%, \${BRAND.darkSurface} 0%, \${BRAND.darkBg} 68%, #0b0907 100%)\`
    : \`radial-gradient(ellipse at 50% 38%, #fdfcfa 0%, \${BRAND.lightBg} 64%, #e9e0d2 100%)\`;
}

// High-craft fallback UI mockup card when a live capture plate/element isn't present yet
function renderFallbackMock(kind, dark = true) {
  const bg = dark ? '#1d1814' : '#f8f5ef';
  const fg = dark ? '#f3ece2' : '#261e17';
  const muted = dark ? '#a69888' : '#6c5a49';
  const border = dark ? 'rgba(205,184,154,0.24)' : 'rgba(138,104,71,0.22)';
  const accent = dark ? '#d4b389' : '#8a5d32';

  if (kind === 'dictionary') {
    return \`<div style="width:100%;height:100%;background:\${bg};color:\${fg};padding:34px 36px;display:flex;flex-direction:column;justify-content:space-between;border:1px solid \${border};border-radius:24px;">
      <div style="display:flex;justify-content:space-between;align-items:center;direction:ltr;">
        <div>
          <div style="font-size:38px;font-weight:800;letter-spacing:-0.02em;font-family:system-ui,sans-serif;">trajectory</div>
          <div style="font-size:18px;color:\${muted};margin-top:4px;font-family:system-ui,sans-serif;">/trəˈdʒek.tər.i/ · noun</div>
        </div>
        <div style="padding:8px 18px;border-radius:999px;background:rgba(184,149,106,0.18);color:\${accent};font-weight:800;font-size:18px;">B2</div>
      </div>
      <div style="margin:18px 0;padding:18px 20px;border-radius:16px;background:rgba(184,149,106,0.10);border-right:4px solid \${accent};">
        <div style="font-size:26px;font-weight:700;">مسیر حرکت، روند، جهت‌گیری</div>
        <div style="font-size:17px;color:\${muted};margin-top:8px;">مثال: The team was put on a new trajectory of growth.</div>
      </div>
      <div style="display:flex;gap:14px;">
        <div style="flex:1;text-align:center;padding:14px;border-radius:14px;background:\${accent};color:#16110d;font-weight:800;font-size:18px;">+ افزودن به واژگان</div>
        <div style="padding:14px 22px;border-radius:14px;border:1px solid \${border};font-weight:700;font-size:18px;">🔊 تلفظ</div>
      </div>
    </div>\`;
  }
  if (kind === 'reader_light' || kind === 'reader_dark') {
    const isDark = kind === 'reader_dark';
    const rBg = isDark ? '#14110e' : '#f5f2ed';
    const rFg = isDark ? '#efe8de' : '#261e17';
    const rSub = isDark ? '#cbb698' : '#73583c';
    return \`<div style="width:100%;height:100%;background:\${rBg};color:\${rFg};padding:74px 140px;display:flex;flex-direction:column;justify-content:center;gap:28px;">
      <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid \${border};padding-bottom:18px;">
        <div style="font-size:22px;font-weight:800;">Atomic Habits — فصل اول</div>
        <div style="display:flex;gap:12px;">
          <span style="padding:8px 18px;border-radius:999px;background:rgba(184,149,106,0.18);color:\${accent};font-size:16px;font-weight:700;">زیرنویس فارسی: روشن</span>
          <span style="padding:8px 18px;border-radius:999px;border:1px solid \${border};font-size:16px;">\${isDark ? '🌙 حالت شب' : '☀️ حالت روز'}</span>
        </div>
      </div>
      <div style="direction:ltr;text-align:left;font-family:Georgia,serif;font-size:32px;line-height:1.65;">
        Brailsford had been hired to put British Cycling on a new
        <span style="background:rgba(184,149,106,0.28);padding:2px 10px;border-radius:8px;border-bottom:2.5px solid \${accent};">trajectory</span>.
        What made him different from previous coaches was his relentless commitment to a strategy that he referred to as “the aggregation of marginal gains.”
      </div>
      <div style="font-size:25px;line-height:1.9;color:\${rSub};padding:18px 24px;border-radius:16px;background:\${isDark ? 'rgba(205,184,154,0.07)' : 'rgba(138,104,71,0.07)'};border-right:3px solid \${accent};">
        بریلسفورد استخدام شده بود تا دوچرخه‌سواری بریتانیا را در مسیر تازه‌ای قرار دهد. تفاوت او با مربیان قبلی، پایبندی بی‌وقفه‌اش به راهبردی بود که آن را «انباشت بهبودهای جزئی» می‌نامید.
      </div>
    </div>\`;
  }
  if (kind === 'quote_card') {
    return \`<div style="width:100%;height:100%;background:linear-gradient(155deg,#f8f4ec 0%,#ebe2d3 100%);color:#231b14;padding:42px;display:flex;flex-direction:column;justify-content:space-between;border-radius:24px;">
      <div style="font-size:16px;font-weight:700;color:#8a6847;">Atomic Habits · James Clear</div>
      <div>
        <div style="direction:ltr;text-align:left;font-family:Georgia,serif;font-size:27px;line-height:1.55;margin-bottom:20px;">“You do not rise to the level of your goals. You fall to the level of your systems.”</div>
        <div style="font-size:22px;font-weight:700;color:#5d442c;line-height:1.75;">تو به سطح اهداف خود بالا نمی‌روی؛ به سطح سیستم‌های خود سقوط می‌کنی.</div>
      </div>
      <div style="display:flex;justify-content:space-between;align-items:center;border-top:1px solid rgba(138,104,71,0.22);padding-top:14px;font-size:15px;font-weight:800;color:#8a6847;">
        <span>بوکزی · استودیوی کارت نقل‌قول</span><span>bookzi.ir</span>
      </div>
    </div>\`;
  }
  if (kind === 'match_game') {
    const pairs = [['trajectory', 'مسیر حرکت'], ['compounding', 'اثر مرکب'], ['relentless', 'بی‌وقفه'], ['marginal', 'جزئی']];
    return \`<div style="width:100%;height:100%;background:#181410;color:#f4ede3;padding:34px;display:flex;flex-direction:column;justify-content:space-between;border-radius:24px;border:1px solid \${border};">
      <div style="display:flex;justify-content:space-between;align-items:center;">
        <div style="font-size:24px;font-weight:800;">بازی تطبیق سریع لغات</div>
        <div style="padding:6px 16px;border-radius:999px;background:rgba(74,173,118,0.2);color:#6ee7a8;font-weight:800;">+45 XP</div>
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:14px;">
        \${pairs.map(([en, fa], idx) => \`
          <div style="padding:18px;border-radius:16px;background:\${idx===0?'rgba(74,173,118,0.18)':'rgba(255,255,255,0.05)'};border:1.5px solid \${idx===0?'#52c886':border};font-family:system-ui,sans-serif;font-size:21px;font-weight:700;text-align:center;">\${en}</div>
          <div style="padding:18px;border-radius:16px;background:\${idx===0?'rgba(74,173,118,0.18)':'rgba(255,255,255,0.05)'};border:1.5px solid \${idx===0?'#52c886':border};font-size:20px;font-weight:700;text-align:center;">\${fa}</div>
        \`).join('')}
      </div>
    </div>\`;
  }
  if (kind === 'leaderboard') {
    const rows = [['۱', 'سارا رضایی', '۲,۸۴۰ XP', '🔥 ۲۴ روز'], ['۲', 'علیرضا محمدی', '۲,۶۱۰ XP', '🔥 ۱۸ روز'], ['۳', 'امیرحسین راد', '۲,۳۹۰ XP', '🔥 ۱۴ روز']];
    return \`<div style="width:100%;height:100%;background:#181410;color:#f4ede3;padding:34px;display:flex;flex-direction:column;justify-content:space-between;border-radius:24px;border:1px solid \${border};">
      <div style="font-size:24px;font-weight:800;">جدول رتبه‌بندی هفتگی و رکورد مطالعه</div>
      <div style="display:flex;flex-direction:column;gap:12px;">
        \${rows.map(([r, n, xp, st], i) => \`
          <div style="display:flex;justify-content:space-between;align-items:center;padding:16px 22px;border-radius:16px;background:\${i===1?'rgba(205,184,154,0.16)':'rgba(255,255,255,0.04)'};border:1px solid \${i===1?accent:border};">
            <div style="display:flex;align-items:center;gap:16px;font-size:21px;font-weight:800;"><span style="color:\${accent};">\${r}</span><span>\${n}</span></div>
            <div style="display:flex;gap:18px;font-size:18px;font-weight:700;"><span>\${st}</span><span style="color:\${accent};">\${xp}</span></div>
          </div>
        \`).join('')}
      </div>
    </div>\`;
  }
  return \`<div style="width:100%;height:100%;background:\${bg};color:\${fg};display:flex;align-items:center;justify-content:center;font-size:28px;font-weight:800;border-radius:24px;">\${kind}</div>\`;
}

function imgOrFallback(assetKey, fallbackKind, dark = true, style = '') {
  const url = ASSETS.elements?.[assetKey] || ASSETS.plates?.[assetKey] || ASSETS.covers?.[assetKey] || ASSETS.covers?.[fallbackKind];
  if (url) {
    return \`<img src="\${url}" style="width:100%;height:100%;object-fit:cover;display:block;\${style}" />\`;
  }
  return renderFallbackMock(fallbackKind || assetKey, dark);
}

function renderCursorHtml(x, y, opacity, scale = 1, clicking = false, rippleP = 0) {
  if (opacity <= 0.01) return '';
  const src = clicking ? ASSETS.cursorClick : ASSETS.cursorNormal;
  const rip = rippleP > 0 && rippleP < 1
    ? \`<div class="ripple-el" style="transform:translate3d(\${x}px,\${y}px,0) translate(-50%,-50%) scale(\${(0.28 + rippleP * 1.15).toFixed(3)});opacity:\${((1 - rippleP) * 0.86).toFixed(3)};"></div>\`
    : '';
  return \`\${rip}<img class="cursor-el" src="\${src}" style="opacity:\${opacity.toFixed(3)};transform:translate3d(\${x.toFixed(1)}px,\${y.toFixed(1)}px,0) translate(-20.3px,-16.9px) scale(\${scale.toFixed(3)});" />\`;
}

// Compute global scene timeline
let acc = 0;
const TIMELINE = SCENES.map((sc) => {
  const start = acc;
  const end = acc + sc.duration;
  acc = end;
  return { ...sc, start, end };
});

window.__TOTAL_DURATION = acc;

window.__renderFrame = (frameIdx, fps) => {
  const tGlobal = frameIdx / fps;
  let scene = TIMELINE[TIMELINE.length - 1];
  for (const s of TIMELINE) {
    if (tGlobal >= s.start && tGlobal < s.end) { scene = s; break; }
  }
  const t = Math.max(0, tGlobal - scene.start);
  const d = scene.duration;
  const p = clamp01(t / d);
  const mode = scene.mode || 'light';
  const fg = mode === 'dark' ? BRAND.darkFg : BRAND.lightFg;
  const accent = mode === 'dark' ? BRAND.darkAccent : BRAND.lightAccent;
  const muted = mode === 'dark' ? BRAND.darkMuted : BRAND.lightMuted;

  const stage = document.getElementById('stage');
  let html = \`<div class="bg-layer" style="background:\${bgGradient(mode)};"></div><div class="paper-grain"></div>\`;

  // Smooth cross-scene edge fade for zero jarring hard cuts
  const edgeIn = scene.noFadeIn ? 1 : easeOutCubic(clamp01(t / 0.22));
  const edgeOut = scene.noFadeOut ? 1 : (t > d - 0.24 ? 1 - easeInOutCubic(clamp01((t - (d - 0.24)) / 0.24)) : 1);
  const sceneOp = edgeIn * edgeOut;

  // =========================================================================
  // 1) ADDX STUDIO CURIOSITY HOOK (NO BOOKZI LOGO!)
  // =========================================================================
  if (scene.type === 'addx_hook') {
    const b1End = 2.6;
    const b2End = 6.8;
    const b3End = d;
    let body = '';

    if (t < b1End) {
      // Beat A: "ببخشید وسط کارت اومدم [یه سوال…]"
      const sp = spring(t, { stiffness: 200, damping: 24 });
      const pillSp = spring(Math.max(0, t - 0.65), { stiffness: 220, damping: 20 });
      const out = t > b1End - 0.35 ? 1 - easeInOutCubic((t - (b1End - 0.35)) / 0.35) : 1;
      body = \`<div style="font-size:48px;font-weight:700;color:\${fg};opacity:\${(clamp01(sp)*out).toFixed(3)};transform:translateY(\${((1-sp)*26).toFixed(1)}px);display:flex;align-items:center;gap:8px;">
        <span>\${scene.introLead}</span>
        <span class="pill-outline" style="opacity:\${clamp01(pillSp).toFixed(3)};transform:scale(\${(0.86+0.14*pillSp).toFixed(3)});color:\${accent};">\${scene.introPill}</span>
      </div>\`;
    } else if (t < b2End) {
      // Beat B: Spatial scattered curiosity words -> snap to center punchline!
      const lt = t - b1End;
      const snapStart = 2.7;
      if (lt < snapStart) {
        const wordsHtml = scene.scattered.map((w) => {
          const wt = lt - w.at;
          if (wt < 0) return '';
          const sp = spring(wt, { stiffness: 260, damping: 20 });
          const blur = Math.max(0, (1 - clamp01(sp)) * 8);
          return \`<div style="position:absolute;left:\${w.x}px;top:\${w.y}px;transform:translate(-50%,-50%) scale(\${(0.75+0.25*sp).toFixed(3)});font-size:\${w.size || 46}px;font-weight:\${w.weight || 700};color:\${w.accent ? accent : fg};opacity:\${clamp01(sp).toFixed(3)};filter:blur(\${blur.toFixed(1)}px);white-space:nowrap;">\${w.text}</div>\`;
        }).join('');
        body = \`<div style="position:absolute;inset:0;">\${wordsHtml}</div>\`;
      } else {
        const st = lt - snapStart;
        const sp = spring(st, { stiffness: 280, damping: 22 });
        const out = lt > (b2End - b1End) - 0.32 ? 1 - easeInOutCubic((lt - ((b2End - b1End) - 0.32)) / 0.32) : 1;
        body = \`<div style="font-size:74px;font-weight:900;color:\${accent};opacity:\${(clamp01(sp)*out).toFixed(3)};transform:scale(\${(0.82+0.18*sp).toFixed(3)});letter-spacing:-0.02em;">\${scene.snapWord}</div>\`;
      }
    } else {
      // Beat C: Staggered playful beat ("اگه مجبور شدی فکر کنی… خیلی وقت گذشته.")
      const lt = t - b2End;
      const p1 = spring(lt, { stiffness: 210, damping: 23 });
      const p2 = spring(Math.max(0, lt - 1.25), { stiffness: 220, damping: 21 });
      body = \`<div style="display:flex;flex-direction:column;align-items:center;gap:28px;">
        <div style="font-size:44px;font-weight:600;color:\${muted};opacity:\${clamp01(p1).toFixed(3)};transform:translateY(\${((1-p1)*22).toFixed(1)}px);">\${scene.closingLine1}</div>
        <div style="font-size:66px;font-weight:900;color:\${fg};opacity:\${clamp01(p2).toFixed(3)};transform:translateY(\${((1-p2)*28).toFixed(1)}px) scale(\${(0.9+0.1*p2).toFixed(3)});">\${scene.closingLine2}</div>
      </div>\`;
    }
    html += \`<div class="layer" style="opacity:\${sceneOp.toFixed(3)};">\${body}</div>\`;
  }

  // =========================================================================
  // 2) SPLIT HERO (Addx 0:25 + LangEase 0:02 — Word | Isolated 3D Hero | Word)
  // =========================================================================
  else if (scene.type === 'split_hero') {
    const sp = spring(t, { stiffness: 170, damping: 21 });
    const wordSp = spring(Math.max(0, t - 0.18), { stiffness: 190, damping: 23 });
    const rotY = Math.sin(t * 1.4) * 6 + (1 - sp) * -18;
    const rotX = (1 - sp) * 10;
    const spread = (1 - wordSp) * 90;
    const cardW = scene.cardW || 380;
    const cardH = scene.cardH || 540;

    html += \`<div class="layer" style="opacity:\${sceneOp.toFixed(3)};">
      <div style="display:flex;align-items:center;justify-content:center;gap:92px;">
        <div style="font-size:56px;font-weight:900;color:\${fg};transform:translateX(\${spread.toFixed(1)}px);opacity:\${clamp01(wordSp).toFixed(3)};white-space:nowrap;">\${scene.rightWord}</div>
        <div class="floating-card" style="width:\${cardW}px;height:\${cardH}px;transform:scale(\${(0.76+0.24*sp).toFixed(3)}) rotateY(\${rotY.toFixed(2)}deg) rotateX(\${rotX.toFixed(2)}deg);">
          \${imgOrFallback(scene.assetKey, scene.fallbackKind, mode === 'dark')}
        </div>
        <div style="font-size:56px;font-weight:900;color:\${accent};transform:translateX(\${(-spread).toFixed(1)}px);opacity:\${clamp01(wordSp).toFixed(3)};white-space:nowrap;">\${scene.leftWord}</div>
      </div>
    </div>\`;
  }

  // =========================================================================
  // 3) FAN CARDS (LangEase 0:17 — 4 Isolated Cards Fanned in 3D Around Headline)
  // =========================================================================
  else if (scene.type === 'fan_cards') {
    const titleSp = spring(t, { stiffness: 200, damping: 22 });
    const cards = scene.cards || [];
    const cardsHtml = cards.map((c, i) => {
      const sp = spring(Math.max(0, t - 0.12 - i * 0.08), { stiffness: 165, damping: 20 });
      const floatY = Math.sin(t * 1.8 + i * 1.5) * 8;
      const x = lerp(0, c.x, sp);
      const y = lerp(0, c.y, sp) + floatY;
      const rot = lerp(0, c.rot, sp);
      const sc = 0.55 + 0.45 * sp;
      return \`<div class="floating-card" style="position:absolute;left:50%;top:50%;width:\${c.w || 270}px;height:\${c.h || 390}px;transform:translate(-50%,-50%) translate3d(\${x.toFixed(1)}px,\${y.toFixed(1)}px,\${(c.z||0)}px) rotate(\${rot.toFixed(2)}deg) scale(\${sc.toFixed(3)});opacity:\${clamp01(sp).toFixed(3)};">
        \${imgOrFallback(c.assetKey, c.fallbackKind, mode === 'dark')}
      </div>\`;
    }).join('');

    html += \`<div class="layer" style="opacity:\${sceneOp.toFixed(3)};">
      \${cardsHtml}
      <div style="position:relative;z-index:20;text-align:center;transform:scale(\${(0.84+0.16*titleSp).toFixed(3)});opacity:\${clamp01(titleSp).toFixed(3)};">
        <div style="font-size:68px;font-weight:900;color:\${fg};letter-spacing:-0.02em;text-shadow:0 12px 40px rgba(0,0,0,0.12);">\${scene.headline}</div>
        \${scene.sub ? \`<div style="font-size:28px;font-weight:700;color:\${accent};margin-top:14px;">\${scene.sub}</div>\` : ''}
      </div>
    </div>\`;
  }

  // =========================================================================
  // 4) 3D FLOATING APP WINDOW (LangEase 0:08 + 0:20 — Smooth Scroll, Dolly Zoom,
  //    Live Light->Dark Wipe, Zero-Teleport Human Cubic-Bézier Cursor)
  // =========================================================================
  else if (scene.type === 'window_3d') {
    const enterSp = spring(t, { stiffness: 150, damping: 22 });
    const rotY = lerp(scene.startRotY ?? -11, scene.endRotY ?? 0, enterSp);
    const rotX = lerp(scene.startRotX ?? 7, scene.endRotX ?? 0, enterSp);
    const baseScale = lerp(0.86, 1.0, enterSp);

    // Smooth camera dolly zoom inside the 3D window
    let zoom = 1;
    let fx = 0.5, fy = 0.5;
    if (scene.zoom) {
      const zp = easeInOutCubic(clamp01((t - (scene.zoom.at || 0)) / (scene.zoom.dur || 1.0)));
      zoom = lerp(scene.zoom.from || 1, scene.zoom.to || 1.18, zp);
      fx = scene.zoom.fx ?? 0.5;
      fy = scene.zoom.fy ?? 0.5;
    }

    // Smooth vertical scroll on tall captured plate
    let scrollY = 0;
    if (scene.scroll) {
      const sp = easeInOutCubic(clamp01((t - (scene.scroll.at || 0)) / (scene.scroll.dur || 2.0)));
      scrollY = lerp(scene.scroll.from || 0, scene.scroll.to || 420, sp);
    }

    // Live Light -> Dark Mode diagonal wipe inside the 3D window
    let darkWipeHtml = '';
    if (scene.wipeToPlate) {
      const wp = easeInOutCubic(clamp01((t - scene.wipeAt) / (scene.wipeDur || 0.85)));
      if (wp > 0.001) {
        const pct = (wp * 135).toFixed(2);
        darkWipeHtml = \`<div style="position:absolute;inset:0;clip-path:circle(\${pct}% at 14% 8%);">
          \${imgOrFallback(scene.wipeToPlate, scene.wipeFallback || 'reader_dark', true, \`transform:translateY(\${(-scrollY).toFixed(1)}px);\`).replace('object-fit:cover;', 'object-fit:cover;object-position:top;')}
        </div>\`;
      }
    }

    // Human Cubic Bézier Cursor choreography (ZERO teleport!)
    let cursorHtml = '';
    if (scene.cursor) {
      const c = scene.cursor;
      const moveP = clamp01((t - (c.startAt || 0.2)) / (c.moveDur || 0.95));
      const pos = bezier(c.fromX, c.fromY, c.toX, c.toY, moveP, c.curveDir ?? -1);
      const op = easeOutCubic(clamp01(t / 0.28));
      let clicking = false, sc = 1, ripP = 0;
      if (c.clickAt !== undefined && t >= c.clickAt) {
        const ct = t - c.clickAt;
        if (ct < 0.14) { clicking = true; sc = 1 - 0.14 * Math.sin((ct / 0.14) * Math.PI * 0.5); ripP = ct / 0.38; }
        else if (ct < 0.38) { clicking = ct < 0.19; sc = 0.86 + 0.14 * easeOutCubic((ct - 0.14) / 0.24); ripP = ct / 0.38; }
      }
      cursorHtml = renderCursorHtml(pos.x, pos.y, op, sc, clicking, ripP);
    }

    const plateUrl = ASSETS.plates?.[scene.plateKey];
    const plateHtml = plateUrl
      ? \`<img class="plate" src="\${plateUrl}" style="transform:translateY(\${(-scrollY).toFixed(1)}px);" />\`
      : \`<div style="position:absolute;inset:0;transform:translateY(\${(-scrollY).toFixed(1)}px);">\${renderFallbackMock(scene.fallbackKind || 'reader_light', mode === 'dark')}</div>\`;

    const tagBg = mode === 'dark' ? 'rgba(22,17,13,0.78)' : 'rgba(250,246,240,0.84)';
    const tagBorder = mode === 'dark' ? 'rgba(205,184,154,0.28)' : 'rgba(138,104,71,0.24)';

    html += \`<div class="layer" style="opacity:\${sceneOp.toFixed(3)};">
      \${scene.tag ? \`<div class="top-tag" style="background:\${tagBg};color:\${fg};border:1px solid \${tagBorder};"><span style="width:9px;height:9px;border-radius:50%;background:\${accent};"></span><span>\${scene.tag}</span></div>\` : ''}
      <div class="window-shell" style="transform:scale(\${baseScale.toFixed(4)}) rotateY(\${rotY.toFixed(2)}deg) rotateX(\${rotX.toFixed(2)}deg);">
        <div style="position:absolute;inset:0;transform-origin:\${(fx*100).toFixed(1)}% \${(fy*100).toFixed(1)}%;transform:scale(\${zoom.toFixed(4)});">
          \${plateHtml}
          \${darkWipeHtml}
          \${cursorHtml}
        </div>
      </div>
    </div>\`;
  }

  // =========================================================================
  // 5) ISOLATED CTA BUTTON (LangEase 0:22 — Single Glowing Button Dead-Center)
  // =========================================================================
  else if (scene.type === 'isolated_cta') {
    const sp = spring(t, { stiffness: 200, damping: 20 });
    const clickAt = scene.clickAt ?? 1.15;
    const moveP = clamp01((t - 0.15) / (clickAt - 0.25));
    const curPos = bezier(W * 0.66, H * 0.72, W * 0.5, H * 0.52, moveP, -1);
    const clicked = t >= clickAt;
    const ct = Math.max(0, t - clickAt);
    const btnScale = clicked
      ? (ct < 0.12 ? 1 - 0.08 * (ct / 0.12) : 0.92 + 0.28 * easeOutExpo((ct - 0.12) / 0.45))
      : (0.72 + 0.28 * sp);
    const ripP = clicked ? clamp01(ct / 0.42) : 0;

    html += \`<div class="layer" style="opacity:\${sceneOp.toFixed(3)};">
      <div style="display:flex;flex-direction:column;align-items:center;gap:34px;">
        \${scene.eyebrow ? \`<div style="font-size:28px;font-weight:700;color:\${muted};opacity:\${clamp01(sp).toFixed(3)};">\${scene.eyebrow}</div>\` : ''}
        <div style="padding:28px 72px;border-radius:24px;background:linear-gradient(135deg,#b8956a 0%,#8a6239 100%);color:#fdfaf5;font-size:44px;font-weight:900;box-shadow:0 24px 64px rgba(138,98,57,0.38), 0 0 0 1px rgba(255,255,255,0.22) inset;transform:scale(\${btnScale.toFixed(3)});letter-spacing:-0.015em;">
          \${scene.label || 'شروع مطالعه'}
        </div>
      </div>
      \${renderCursorHtml(curPos.x, curPos.y, easeOutCubic(clamp01(t / 0.25)), clicked && ct < 0.14 ? 0.86 : 1, clicked && ct < 0.16, ripP)}
    </div>\`;
  }

  // =========================================================================
  // 6) POP-OUT ISOLATED UI ELEMENT (Reader Blurs Back, Real Dictionary Pops Out)
  // =========================================================================
  else if (scene.type === 'popout_element') {
    const sp = spring(t, { stiffness: 175, damping: 21 });
    const bgBlur = lerp(0, 8, easeOutCubic(clamp01(t / 0.55)));
    const bgScale = lerp(1.0, 0.92, easeOutCubic(clamp01(t / 0.55)));
    const spread = (1 - sp) * 80;

    let cursorHtml = '';
    if (scene.cursor) {
      const c = scene.cursor;
      const mp = clamp01((t - c.startAt) / c.moveDur);
      const pos = bezier(c.fromX, c.fromY, c.toX, c.toY, mp, 1);
      const clicked = c.clickAt !== undefined && t >= c.clickAt;
      const ct = Math.max(0, t - (c.clickAt || 99));
      cursorHtml = renderCursorHtml(pos.x, pos.y, easeOutCubic(clamp01((t - 0.35) / 0.3)), clicked && ct < 0.14 ? 0.86 : 1, clicked && ct < 0.16, clicked ? clamp01(ct / 0.38) : 0);
    }

    html += \`<div class="layer" style="opacity:\${sceneOp.toFixed(3)};">
      <div class="window-shell" style="position:absolute;transform:scale(\${bgScale.toFixed(3)});filter:blur(\${bgBlur.toFixed(1)}px) brightness(0.55);">
        \${imgOrFallback(scene.bgPlateKey, 'reader_dark', true)}
      </div>
      <div style="position:relative;z-index:20;display:flex;align-items:center;justify-content:center;gap:64px;">
        <div style="font-size:48px;font-weight:900;color:\${fg};transform:translateX(\${spread.toFixed(1)}px);opacity:\${clamp01(sp).toFixed(3)};white-space:nowrap;">\${scene.rightWord}</div>
        <div class="floating-card" style="width:\${scene.cardW || 620}px;height:\${scene.cardH || 400}px;transform:scale(\${(0.76+0.24*sp).toFixed(3)});">
          \${imgOrFallback(scene.elementKey, scene.fallbackKind || 'dictionary', true)}
        </div>
        <div style="font-size:48px;font-weight:900;color:\${accent};transform:translateX(\${(-spread).toFixed(1)}px);opacity:\${clamp01(sp).toFixed(3)};white-space:nowrap;">\${scene.leftWord}</div>
      </div>
      \${cursorHtml}
    </div>\`;
  }

  // =========================================================================
  // 7) PAGE-AWARE AI ASSISTANT (Live Typing + Streaming Card Over Blurred Reader)
  // =========================================================================
  else if (scene.type === 'ai_live_card') {
    const sp = spring(t, { stiffness: 170, damping: 21 });
    const qChars = [...scene.question];
    const qDur = 2.0;
    const qCount = Math.floor(clamp01((t - 0.5) / qDur) * qChars.length);
    const qShown = qChars.slice(0, qCount).join('');

    const aWords = scene.answer.split(' ');
    const aStart = 2.85;
    const aDur = 3.2;
    const aCount = t > aStart ? Math.floor(clamp01((t - aStart) / aDur) * aWords.length) : 0;
    const aShown = aWords.slice(0, aCount).join(' ');
    const streaming = t > aStart && aCount < aWords.length;

    html += \`<div class="layer" style="opacity:\${sceneOp.toFixed(3)};">
      <div class="window-shell" style="position:absolute;transform:scale(0.93);filter:blur(9px) brightness(0.42);">
        \${imgOrFallback(scene.bgPlateKey, 'reader_dark', true)}
      </div>
      <div style="position:relative;z-index:20;display:flex;flex-direction:column;align-items:center;gap:28px;transform:scale(\${(0.86+0.14*sp).toFixed(3)});opacity:\${clamp01(sp).toFixed(3)};">
        <div style="display:flex;align-items:center;gap:26px;">
          <span style="font-size:44px;font-weight:900;color:\${fg};">هوش مصنوعی</span>
          <span style="width:48px;height:2px;background:\${accent};"></span>
          <span style="font-size:44px;font-weight:900;color:\${accent};">مسلط به همان صفحه</span>
        </div>
        <div style="width:860px;border-radius:28px;background:rgba(24,19,15,0.95);border:1px solid rgba(205,184,154,0.32);box-shadow:0 36px 95px rgba(0,0,0,0.62);padding:36px 40px;color:#faf5ee;">
          <div style="display:flex;justify-content:space-between;align-items:center;padding-bottom:18px;margin-bottom:22px;border-bottom:1px solid rgba(205,184,154,0.16);">
            <div style="display:flex;align-items:center;gap:12px;font-size:21px;font-weight:800;">
              <span style="width:11px;height:11px;border-radius:50%;background:#d4b389;box-shadow:0 0 12px rgba(212,179,137,0.8);"></span>
              <span>دستیار هوشمند صفحه · Atomic Habits</span>
            </div>
            <span style="font-size:15px;color:#cdb89a;background:rgba(205,184,154,0.14);padding:6px 14px;border-radius:999px;">بدون کپی‌کردن متن</span>
          </div>
          <div style="min-height:66px;background:rgba(205,184,154,0.12);border:1px solid rgba(205,184,154,0.22);border-radius:18px;padding:18px 22px;font-size:23px;font-weight:600;color:#f8efe2;margin-bottom:20px;">
            \${qShown}\${t >= 0.5 && qCount < qChars.length ? '<span style="display:inline-block;width:3px;height:24px;background:#d4b389;margin-right:6px;vertical-align:-5px;"></span>' : ''}
          </div>
          <div style="min-height:132px;background:rgba(255,255,255,0.04);border-radius:18px;padding:22px 24px;font-size:22px;line-height:1.9;color:#eae1d5;">
            \${aShown || (t > 2.55 ? '<span style="color:#a89986;">در حال تحلیل متن صفحه…</span>' : '')}
            \${streaming ? '<span style="display:inline-block;width:3px;height:22px;background:#d4b389;margin-right:6px;vertical-align:-4px;"></span>' : ''}
          </div>
        </div>
      </div>
    </div>\`;
  }

  // =========================================================================
  // 8) 3D HORIZONTAL CAROUSEL (LangEase 0:14 — Depth-of-Field Blur on Side Cards)
  // =========================================================================
  else if (scene.type === 'carousel_3d') {
    const items = scene.items || [];
    const totalSteps = Math.max(1, items.length - 1);
    // Smooth stepped glide so each card pauses briefly in crisp center focus
    const rawPos = clamp01((t - 0.4) / (d - 1.0)) * totalSteps;
    const baseIdx = Math.floor(rawPos);
    const frac = rawPos - baseIdx;
    const smoothPos = baseIdx + easeInOutCubic(clamp01((frac - 0.35) / 0.65));

    const activeIdx = Math.round(smoothPos);
    const activeItem = items[clamp(activeIdx, 0, items.length - 1)];

    const cardsHtml = items.map((item, i) => {
      const offset = i - smoothPos; // 0 = dead center
      const dist = Math.abs(offset);
      const x = offset * 820;
      const sc = clamp(1.04 - dist * 0.22, 0.72, 1.04);
      const blur = clamp(dist * 6.5, 0, 10);
      const op = clamp(1 - dist * 0.45, 0.22, 1);
      const rotY = clamp(-offset * 16, -24, 24);
      return \`<div class="floating-card" style="position:absolute;left:50%;top:53%;width:760px;height:490px;transform:translate(-50%,-50%) translate3d(\${x.toFixed(1)}px,0,\${(-dist*120).toFixed(1)}px) rotateY(\${rotY.toFixed(2)}deg) scale(\${sc.toFixed(3)});filter:blur(\${blur.toFixed(1)}px);opacity:\${op.toFixed(3)};z-index:\${Math.round(50 - dist*10)};">
        \${imgOrFallback(item.assetKey, item.fallbackKind, true)}
      </div>\`;
    }).join('');

    html += \`<div class="layer" style="opacity:\${sceneOp.toFixed(3)};">
      <div style="position:absolute;top:68px;left:0;right:0;text-align:center;z-index:60;">
        <div style="font-size:48px;font-weight:900;color:\${fg};letter-spacing:-0.02em;">\${activeItem?.title || ''}</div>
        <div style="font-size:24px;font-weight:600;color:\${accent};margin-top:8px;">\${activeItem?.sub || ''}</div>
      </div>
      \${cardsHtml}
    </div>\`;
  }

  // =========================================================================
  // 9) KINETIC 3-BEAT CLIMAX (LangEase 0:25 — "بخوان. بشنو. مسلط شو.")
  // =========================================================================
  else if (scene.type === 'kinetic_climax') {
    const words = scene.words || ['بخوان.', 'بشنو.', 'مسلط شو.'];
    const seg = d / words.length;
    const idx = Math.min(words.length - 1, Math.floor(t / seg));
    const lt = t - idx * seg;
    const sp = spring(lt, { stiffness: 260, damping: 19 });
    const blur = Math.max(0, (1 - clamp01(sp)) * 10);
    const isLast = idx === words.length - 1;
    const prevTrail = words.slice(0, idx).join('   ·   ');

    html += \`<div class="layer" style="opacity:\${sceneOp.toFixed(3)};">
      <div style="display:flex;flex-direction:column;align-items:center;gap:20px;">
        \${prevTrail ? \`<div style="font-size:30px;font-weight:700;color:\${muted};opacity:0.65;">\${prevTrail}</div>\` : ''}
        <div style="font-size:108px;font-weight:900;color:\${isLast ? accent : fg};transform:scale(\${(0.76+0.24*sp).toFixed(3)});filter:blur(\${blur.toFixed(1)}px);letter-spacing:-0.025em;text-shadow:0 16px 50px rgba(0,0,0,0.38);">\${words[idx]}</div>
      </div>
    </div>\`;
  }

  // =========================================================================
  // 10) GRAND BRAND REVEAL OUTRO (ONLY AT THE VERY END!)
  // =========================================================================
  else if (scene.type === 'brand_outro') {
    const sp = spring(t, { stiffness: 155, damping: 20 });
    const subSp = spring(Math.max(0, t - 0.42), { stiffness: 175, damping: 22 });
    const fadeOut = t > d - 0.85 ? 1 - easeInOutCubic((t - (d - 0.85)) / 0.85) : 1;
    const spread = (1 - sp) * 76;

    const iconHtml = ASSETS.icon
      ? \`<div style="width:152px;height:152px;border-radius:38px;overflow:hidden;box-shadow:0 30px 90px rgba(0,0,0,0.6), 0 0 0 1.5px rgba(205,184,154,0.42);transform:scale(\${(0.78+0.22*sp).toFixed(3)});"><img src="\${ASSETS.icon}" style="width:100%;height:100%;object-fit:cover;display:block;" /></div>\`
      : '';

    html += \`<div class="layer" style="opacity:\${(fadeOut * clamp01(sp)).toFixed(3)};">
      <div style="display:flex;flex-direction:column;align-items:center;justify-content:center;">
        <div style="display:flex;align-items:center;justify-content:center;gap:58px;">
          <div style="font-size:60px;font-weight:900;color:\${fg};transform:translateX(\${spread.toFixed(1)}px);">\${BRAND.nameFa}</div>
          \${iconHtml}
          <div style="font-size:56px;font-weight:800;color:\${fg};transform:translateX(\${(-spread).toFixed(1)}px);font-family:system-ui,-apple-system,sans-serif;letter-spacing:-0.02em;">\${BRAND.nameEn}</div>
        </div>
        <div style="margin-top:38px;font-size:34px;font-weight:800;color:\${accent};opacity:\${clamp01(subSp).toFixed(3)};transform:translateY(\${((1-subSp)*20).toFixed(1)}px);letter-spacing:-0.015em;">\${BRAND.tagline}</div>
        <div style="margin-top:16px;font-size:22px;font-weight:600;color:\${fg};opacity:\${(0.55*clamp01(subSp)).toFixed(3)};letter-spacing:0.08em;font-family:system-ui,sans-serif;">\${BRAND.url}</div>
      </div>
    </div>\`;
  }

  stage.innerHTML = html;
};
</script>
</body>
</html>`;
}

/**
 * Collects all SFX events declared across scenes in the storyboard, converting scene-relative
 * timestamps into exact global timestamps.
 */
function buildSfxTimeline(scenes) {
  const sfx = [];
  let cursor = 0;
  for (const sc of scenes) {
    if (Array.isArray(sc.sfx)) {
      for (const ev of sc.sfx) {
        sfx.push({ ...ev, time: Number((cursor + (ev.at || 0)).toFixed(3)) });
      }
    }
    // Auto-add subtle typing SFX for ai_live_card
    if (sc.type === 'ai_live_card' && sc.question) {
      const len = [...sc.question].length;
      for (let i = 0; i < len; i += 3) {
        sfx.push({ type: 'type', time: Number((cursor + 0.5 + (i / len) * 2.0).toFixed(3)), vol: 0.72 });
      }
      sfx.push({ type: 'ai_sparkle', time: Number((cursor + 2.85).toFixed(3)), vol: 0.9 });
    }
    // Auto-add click SFX for window_3d / isolated_cta / popout_element cursors
    if (sc.cursor?.clickAt !== undefined) {
      sfx.push({ type: sc.cursor.sfxType || 'click', time: Number((cursor + sc.cursor.clickAt).toFixed(3)) });
    }
    if (sc.type === 'isolated_cta') {
      sfx.push({ type: 'click', time: Number((cursor + (sc.clickAt ?? 1.15)).toFixed(3)) });
      sfx.push({ type: 'impact', time: Number((cursor + (sc.clickAt ?? 1.15) + 0.08).toFixed(3)), vol: 0.75 });
    }
    if (sc.type === 'kinetic_climax') {
      const words = sc.words || ['بخوان.', 'بشنو.', 'مسلط شو.'];
      const seg = sc.duration / words.length;
      words.forEach((_, idx) => {
        sfx.push({ type: idx === words.length - 1 ? 'impact' : 'whoosh', time: Number((cursor + idx * seg).toFixed(3)), dur: 0.3 });
      });
    }
    cursor += sc.duration;
  }
  return sfx;
}

/**
 * Renders a complete storyboard to MP4 (+ optional visual QA PNGs) using Chrome 3D Compositor + FFmpeg.
 */
export async function renderStoryboard({
  projectConfig,
  projectDir,
  storyboard,
  fps = Number(process.env.FPS) || 30,
  onlyScene = null,
  previewFramesDir = null,
  useMusic = true,
  musicVolume = Number(process.env.MUSIC_VOL) || 0.42,
  musicStart = Number(process.env.MUSIC_START) || 0,
}) {
  const outDir = path.join(STUDIO_ROOT, 'output');
  fs.mkdirSync(outDir, { recursive: true });
  const slug = storyboard.slug || `${projectConfig.id}-trailer`;
  const outVideo = path.join(outDir, `${slug}.mp4`);
  const outThumb = path.join(outDir, `${slug}-thumb.png`);
  const outRaw = path.join(os.tmpdir(), `vs-raw-${slug}-${Date.now()}.mp4`);

  const scenes = onlyScene !== null ? [storyboard.scenes[onlyScene]].filter(Boolean) : storyboard.scenes;
  if (!scenes.length) throw new Error(`Scene index ${onlyScene} not found`);

  const cacheDir = path.join(projectDir, '.cache');
  const manifestPath = path.join(cacheDir, 'manifest.json');
  const manifest = fs.existsSync(manifestPath) ? JSON.parse(fs.readFileSync(manifestPath, 'utf8')) : { plates: {}, elements: {}, audio: {} };

  // Inline assets as zero-network data URIs (works 100% offline behind any firewall/policy!)
  const availableAssets = {
    cursorNormal: toDataUri(path.join(STUDIO_ROOT, 'assets', 'cursor-normal.png')),
    cursorClick: toDataUri(path.join(STUDIO_ROOT, 'assets', 'cursor-click.png')),
    icon: projectConfig.iconRel && projectConfig.publicDir
      ? toDataUri(path.join(projectConfig.publicDir, projectConfig.iconRel))
      : null,
    fontUrl: projectConfig.fontRel && projectConfig.publicDir
      ? toDataUri(path.join(projectConfig.publicDir, projectConfig.fontRel))
      : null,
    plates: {},
    elements: {},
    covers: {},
  };

  for (const [k, v] of Object.entries(manifest.plates || {})) {
    availableAssets.plates[k] = toDataUri(path.join(cacheDir, v.file));
  }
  for (const [k, v] of Object.entries(manifest.elements || {})) {
    availableAssets.elements[k] = toDataUri(path.join(cacheDir, v.file));
  }
  if (projectConfig.covers) {
    for (const [k, rel] of Object.entries(projectConfig.covers)) {
      if (projectConfig.publicDir) {
        availableAssets.covers[k] = toDataUri(path.join(projectConfig.publicDir, rel));
      }
    }
  }

  const stageHtml = buildStageHtml({
    projectConfig,
    storyboard: { ...storyboard, scenes },
    availableAssets,
  });
  const server = { close: () => {} };

  const totalDuration = scenes.reduce((sum, s) => sum + s.duration, 0);
  const totalFrames = Math.round(totalDuration * fps);
  console.log(`🎬 شروع رندر سینمایی: ${slug} (${totalDuration.toFixed(1)}s · ${totalFrames} فریم @ ${fps}fps)`);

  const browser = await launchHeadlessChrome({
    url: 'about:blank',
    width: W,
    height: H,
    dpr: 1,
    port: 9400 + Math.floor(Math.random() * 500),
    profileName: `vs-comp-${slug}`,
  });
  const frameTree = await browser.cdp.send('Page.getFrameTree');
  await browser.cdp.send('Page.setDocumentContent', {
    frameId: frameTree.frameTree.frame.id,
    html: stageHtml,
  });

  const ff = spawn(
    'ffmpeg',
    [
      '-y',
      '-f', 'image2pipe',
      '-vcodec', 'mjpeg',
      '-framerate', String(fps),
      '-i', '-',
      '-c:v', 'libx264',
      '-preset', 'medium',
      '-crf', '16',
      '-pix_fmt', 'yuv420p',
      outRaw,
    ],
    { stdio: ['pipe', 'ignore', 'pipe'] },
  );
  let ffErr = '';
  ff.stderr.on('data', (d) => { ffErr += d.toString(); });

  try {
    await sleep(900);
    // Ensure webfont is ready before frame 0
    await browser.cdp.send('Runtime.evaluate', { expression: 'document.fonts.ready', awaitPromise: true });

    if (previewFramesDir) fs.mkdirSync(previewFramesDir, { recursive: true });
    // Compute mid-frame of each scene for optional QA snapshots
    const qaFrames = new Map();
    let accF = 0;
    scenes.forEach((sc, idx) => {
      const midF = accF + Math.floor((sc.duration * fps) * 0.55);
      qaFrames.set(midF, `${String(idx + 1).padStart(2, '0')}-${sc.id || sc.type}.png`);
      accF += Math.round(sc.duration * fps);
    });
    const thumbFrame = Math.min(totalFrames - 1, Math.floor(totalFrames * 0.38));

    for (let f = 0; f < totalFrames; f++) {
      await browser.cdp.send('Runtime.evaluate', { expression: `window.__renderFrame(${f}, ${fps})` });
      const { data } = await browser.cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 92, fromSurface: true });
      const buf = Buffer.from(data, 'base64');
      if (!ff.stdin.write(buf)) await new Promise((r) => ff.stdin.once('drain', r));

      if (f === thumbFrame) {
        const png = await browser.cdp.send('Page.captureScreenshot', { format: 'png', fromSurface: true });
        fs.writeFileSync(outThumb, Buffer.from(png.data, 'base64'));
      }
      if (previewFramesDir && qaFrames.has(f)) {
        const png = await browser.cdp.send('Page.captureScreenshot', { format: 'png', fromSurface: true });
        fs.writeFileSync(path.join(previewFramesDir, qaFrames.get(f)), Buffer.from(png.data, 'base64'));
      }
      if (f > 0 && f % (fps * 10) === 0) {
        console.log(`   ⏱️  ${(f / fps).toFixed(0)}s / ${totalDuration.toFixed(0)}s (${Math.round((f / totalFrames) * 100)}%)`);
      }
    }
  } finally {
    ff.stdin.end();
    browser.close();
    server.close();
  }

  await new Promise((resolve, reject) => {
    ff.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg render failed: ${ffErr}`))));
  });

  // Collect captured real in-app audio clips aligned to scenes that reference them
  const appAudioClips = [];
  let accSec = 0;
  for (const sc of scenes) {
    if (sc.appAudio && manifest.audio?.[sc.appAudio.key]) {
      appAudioClips.push({
        filePath: path.join(cacheDir, manifest.audio[sc.appAudio.key]),
        timeSec: accSec + (sc.appAudio.at || 0),
      });
    }
    accSec += sc.duration;
  }

  const sfxEvents = buildSfxTimeline(scenes);
  const audioRes = await masterAndMux({
    rawVideoPath: outRaw,
    outVideoPath: outVideo,
    duration: totalDuration,
    sfxEvents,
    appAudioClips,
    useMusic,
    musicVolume,
    musicStart,
  });

  try { fs.unlinkSync(outRaw); } catch {}
  return { outVideo, outThumb, duration: totalDuration, frames: totalFrames, musicUsed: audioRes.musicUsed };
}
