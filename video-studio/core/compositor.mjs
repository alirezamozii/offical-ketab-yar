/**
 * Video Studio v7.0 — Live-Video 3D Motion-Graphics Compositor
 *
 * STRICT RULE: ZERO FAKE UI! Every single app frame comes from REAL live `.mp4`
 * recordings captured directly from the running app by `core/recorder.mjs`.
 *
 * Scene primitives:
 *  - `kinetic_zigzag` : Fast, non-cringe energetic opening with animated bronze zig-zag connector line
 *  - `live_video_3d`  : Real live recorded `.mp4` clip playing inside a 3D spring-physics frame
 *                       with speed-ramp (e.g. 1.35x energetic pace), dynamic zoom, and safe non-clipping header
 *  - `cascade_stack`  : Rapid beat-synced 3D stack where real live app clips fly in from top/bottom/left/right
 *                       one over another right before the climax
 *  - `kinetic_climax` : Sweeping 4-point glowing bronze sparkle revealing «بخوان. بشنو. مسلط شو.»
 *  - `brand_outro`    : Final Brand Reveal (logo + «زیست‌بومِ کتاب‌های دوزبانه» + URL) ONLY at the end
 */
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launchHeadlessChrome, sleep } from './recorder.mjs';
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
  '.woff2': 'font/woff2',
};

function toDataUri(filePath) {
  if (!filePath || !fs.existsSync(filePath)) return null;
  const ext = path.extname(filePath).toLowerCase();
  return `data:${MIME[ext] || 'application/octet-stream'};base64,${fs.readFileSync(filePath).toString('base64')}`;
}

/**
 * Extracts frame-accurate JPEG sequences from each recorded `.mp4` clip at the target FPS
 * (with optional speed ramp so browsing/scrolling is snappy and energetic).
 */
function prepareClipFrameSequences({ scenes, cacheDir, fps }) {
  const framesRoot = path.join(cacheDir, 'frames');
  fs.mkdirSync(framesRoot, { recursive: true });
  const clipSpecs = new Map();

  for (const sc of scenes) {
    if (sc.type === 'live_video_3d' && sc.clipId) {
      const speed = sc.speed || 1.25;
      const key = `${sc.clipId}@${fps}x${speed}`;
      if (!clipSpecs.has(key)) clipSpecs.set(key, { clipId: sc.clipId, speed, key });
    }
    if (sc.type === 'cascade_stack' && Array.isArray(sc.layers)) {
      for (const lay of sc.layers) {
        const speed = lay.speed || 1.4;
        const key = `${lay.clipId}@${fps}x${speed}`;
        if (!clipSpecs.has(key)) clipSpecs.set(key, { clipId: lay.clipId, speed, key });
      }
    }
  }

  const clipMeta = {};
  for (const { clipId, speed, key } of clipSpecs.values()) {
    const mp4Path = path.join(cacheDir, 'clips', `${clipId}.mp4`);
    if (!fs.existsSync(mp4Path)) {
      throw new Error(
        `❌ کلیپ ویدیویی واقعی «${clipId}.mp4» پیدا نشد!\n` +
        `در نسخه ۷ هیچ UI جعلی ساخته نمی‌شود. اول برنامه را اجرا کن و بزن:\n` +
        `  node video-studio/cli.mjs record bookzi`,
      );
    }
    const outDir = path.join(framesRoot, key);
    fs.rmSync(outDir, { recursive: true, force: true });
    fs.mkdirSync(outDir, { recursive: true });

    execFileSync(
      'ffmpeg',
      [
        '-y',
        '-i', mp4Path,
        '-vf', `setpts=PTS/${speed},fps=${fps}`,
        '-q:v', '3',
        path.join(outDir, '%05d.jpg'),
      ],
      { stdio: 'ignore' },
    );
    const files = fs.readdirSync(outDir).filter((f) => f.endsWith('.jpg')).sort();
    clipMeta[key] = { dir: outDir, count: files.length, prefix: `/frames/${encodeURIComponent(key)}/` };
  }
  return clipMeta;
}

function startFrameServer(framesRoot) {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
      if (urlPath.startsWith('/frames/')) {
        const rel = urlPath.slice('/frames/'.length);
        const full = path.join(framesRoot, rel);
        if (full.startsWith(framesRoot) && fs.existsSync(full) && fs.statSync(full).isFile()) {
          res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Cache-Control': 'no-cache' });
          fs.createReadStream(full).pipe(res);
          return;
        }
      }
      res.writeHead(404);
      res.end('Not found');
    });
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ baseUrl: `http://127.0.0.1:${addr.port}`, close: () => server.close() });
    });
  });
}

function buildStageHtml({ projectConfig, storyboard, assets, clipMeta, frameServerUrl }) {
  const brand = projectConfig.brand;
  const fontFaceCss = assets.fontUrl
    ? `@font-face { font-family: 'StudioPersian'; src: url('${assets.fontUrl}') format('woff2'); font-weight: 100 900; font-display: block; }`
    : `@import url('https://fonts.googleapis.com/css2?family=Vazirmatn:wght@400;600;700;800;900&display=swap');`;

  const payload = JSON.stringify({ brand, storyboard, assets, clipMeta, frameServerUrl });

  return `<!DOCTYPE html>
<html lang="fa" dir="rtl">
<head>
<meta charset="utf-8" />
<style>
  ${fontFaceCss}
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: ${W}px; height: ${H}px; overflow: hidden;
    background: ${brand.darkBg};
    font-family: 'StudioPersian', 'Vazirmatn', 'IRANSansX', 'Segoe UI', system-ui, sans-serif;
    -webkit-font-smoothing: antialiased;
  }
  #stage {
    position: relative; width: ${W}px; height: ${H}px; overflow: hidden;
    perspective: 1750px; transform-style: preserve-3d;
  }
  .bg-layer { position: absolute; inset: 0; pointer-events: none; }
  .paper-grain {
    position: absolute; inset: 0; pointer-events: none; opacity: 0.03;
    background-image: radial-gradient(rgba(205,184,154,0.75) 1px, transparent 0);
    background-size: 24px 24px;
  }
  .layer {
    position: absolute; inset: 0;
    display: flex; align-items: center; justify-content: center;
    transform-style: preserve-3d;
  }
  .video-shell {
    position: relative;
    width: 1520px; height: 855px;
    border-radius: 26px;
    overflow: hidden;
    box-shadow:
      0 34px 96px rgba(12,8,5,0.48),
      0 12px 30px rgba(12,8,5,0.24),
      0 0 0 1.5px rgba(205,184,154,0.34);
    background: #14110e;
    transform-style: preserve-3d;
    will-change: transform;
  }
  .video-shell img {
    width: 100%; height: 100%; object-fit: cover; display: block;
  }
  .stack-shell {
    position: absolute;
    width: 1180px; height: 664px;
    border-radius: 24px;
    overflow: hidden;
    box-shadow:
      0 34px 90px rgba(0,0,0,0.58),
      0 0 0 1.5px rgba(212,179,137,0.42);
    background: #14110e;
  }
  .stack-shell img { width: 100%; height: 100%; object-fit: cover; display: block; }
</style>
</head>
<body>
<div id="stage"></div>
<script>
const CFG = ${payload};
const W = ${W}, H = ${H};
const BRAND = CFG.brand;
const SCENES = CFG.storyboard.scenes;
const ASSETS = CFG.assets;
const CLIPS = CFG.clipMeta;
const FSRV = CFG.frameServerUrl;

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const clamp01 = (v) => clamp(v, 0, 1);
const lerp = (a, b, t) => a + (b - a) * t;
const easeOutExpo = (t) => (t >= 1 ? 1 : t <= 0 ? 0 : 1 - Math.pow(2, -10 * t));
const easeOutCubic = (t) => 1 - Math.pow(1 - clamp01(t), 3);
const easeInOutCubic = (t) => { const x = clamp01(t); return x < 0.5 ? 4*x*x*x : 1 - Math.pow(-2*x + 2, 3) / 2; };

function spring(tSec, { stiffness = 210, damping = 21, mass = 1 } = {}) {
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

function bgGradient(mode) {
  return mode === 'dark'
    ? \`radial-gradient(ellipse at 50% 38%, \${BRAND.darkSurface} 0%, \${BRAND.darkBg} 68%, #0a0806 100%)\`
    : \`radial-gradient(ellipse at 50% 38%, #fdfcfa 0%, \${BRAND.lightBg} 64%, #e9e0d2 100%)\`;
}

function clipFrameUrl(clipKey, localSec, fps) {
  const meta = CLIPS[clipKey];
  if (!meta || meta.count <= 0) return '';
  const idx = clamp(Math.floor(localSec * fps) + 1, 1, meta.count);
  const name = String(idx).padStart(5, '0') + '.jpg';
  return FSRV + meta.prefix + name;
}

let acc = 0;
const TIMELINE = SCENES.map((sc) => {
  const start = acc;
  const end = acc + sc.duration;
  acc = end;
  return { ...sc, start, end };
});

window.__renderFrame = async (frameIdx, fps) => {
  const tGlobal = frameIdx / fps;
  let scene = TIMELINE[TIMELINE.length - 1];
  for (const s of TIMELINE) {
    if (tGlobal >= s.start && tGlobal < s.end) { scene = s; break; }
  }
  const t = Math.max(0, tGlobal - scene.start);
  const d = scene.duration;
  const mode = scene.mode || 'dark';
  const fg = mode === 'dark' ? BRAND.darkFg : BRAND.lightFg;
  const accent = mode === 'dark' ? BRAND.darkAccent : BRAND.lightAccent;
  const muted = mode === 'dark' ? BRAND.darkMuted : BRAND.lightMuted;

  const edgeIn = scene.noFadeIn ? 1 : easeOutCubic(clamp01(t / 0.16));
  const edgeOut = scene.noFadeOut ? 1 : (t > d - 0.16 ? 1 - easeInOutCubic(clamp01((t - (d - 0.16)) / 0.16)) : 1);
  const sceneOp = edgeIn * edgeOut;

  let html = \`<div class="bg-layer" style="background:\${bgGradient(mode)};"></div><div class="paper-grain"></div>\`;

  // =========================================================================
  // 1) KINETIC ZIG-ZAG OPENING (Fast, Punchy, ZERO Cringe!)
  //    Connected by an animated glowing bronze zig-zag vector path!
  // =========================================================================
  if (scene.type === 'kinetic_zigzag') {
    const nodes = scene.nodes || [];
    const totalLen = 1950;
    const drawP = easeInOutCubic(clamp01(t / (d * 0.78)));
    const dashOff = totalLen * (1 - drawP);

    const pts = nodes.map((n) => \`\${n.x},\${n.y}\`).join(' ');
    const svgLine = nodes.length >= 2 ? \`
      <svg width="\${W}" height="\${H}" viewBox="0 0 \${W} \${H}" style="position:absolute;inset:0;pointer-events:none;z-index:5;">
        <defs>
          <linearGradient id="zzGrad" x1="100%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stop-color="\${accent}" stop-opacity="0.35"/>
            <stop offset="50%" stop-color="\${accent}" stop-opacity="0.95"/>
            <stop offset="100%" stop-color="\${fg}" stop-opacity="0.7"/>
          </linearGradient>
          <filter id="zzGlow"><feGaussianBlur stdDeviation="5" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
        </defs>
        <polyline points="\${pts}" fill="none" stroke="url(#zzGrad)" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"
          stroke-dasharray="\${totalLen}" stroke-dashoffset="\${dashOff.toFixed(1)}" filter="url(#zzGlow)" />
      </svg>\` : '';

    const nodesHtml = nodes.map((n, i) => {
      const nt = t - (n.at ?? i * 0.75);
      if (nt < 0) return '';
      const sp = spring(nt, { stiffness: 280, damping: 19 });
      const blur = Math.max(0, (1 - clamp01(sp)) * 10);
      return \`<div style="position:absolute;left:\${n.x}px;top:\${n.y}px;transform:translate(-50%,-50%) scale(\${(0.76+0.24*sp).toFixed(3)});z-index:15;opacity:\${clamp01(sp).toFixed(3)};filter:blur(\${blur.toFixed(1)}px);display:flex;align-items:center;gap:16px;padding:18px 34px;border-radius:999px;background:\${mode==='dark'?'rgba(24,19,15,0.92)':'rgba(253,250,245,0.94)'};border:2px solid \${n.accent ? accent : 'rgba(184,149,106,0.34)'};box-shadow:0 22px 54px rgba(0,0,0,0.22);white-space:nowrap;">
        <span style="width:14px;height:14px;border-radius:50%;background:\${n.accent ? accent : fg};box-shadow:0 0 14px \${accent};"></span>
        <span style="font-size:\${n.size || 52}px;font-weight:900;color:\${n.accent ? accent : fg};letter-spacing:-0.02em;">\${n.text}</span>
      </div>\`;
    }).join('');

    html += \`<div class="layer" style="opacity:\${sceneOp.toFixed(3)};">\${svgLine}\${nodesHtml}</div>\`;
  }

  // =========================================================================
  // 2) LIVE REAL-APP VIDEO IN 3D PERSPECTIVE FRAME (ZERO Fake UI!)
  // =========================================================================
  else if (scene.type === 'live_video_3d') {
    const speed = scene.speed || 1.25;
    const clipKey = \`\${scene.clipId}@\${fps}x\${speed}\`;
    const frameSrc = clipFrameUrl(clipKey, t + (scene.startOffset || 0), fps);

    const enterSp = spring(t, { stiffness: 185, damping: 21 });
    const rotY = lerp(scene.startRotY ?? -9, scene.endRotY ?? 0, enterSp) + Math.sin(t * 1.1) * 1.2;
    const rotX = lerp(scene.startRotX ?? 5, scene.endRotX ?? 0, enterSp);
    const shellScale = lerp(0.86, 0.96, enterSp);

    let zoom = 1;
    let fx = 0.5, fy = 0.5;
    if (scene.zoom) {
      const zp = easeInOutCubic(clamp01((t - (scene.zoom.at || 0)) / (scene.zoom.dur || 1.0)));
      zoom = lerp(scene.zoom.from || 1, scene.zoom.to || 1.14, zp);
      fx = scene.zoom.fx ?? 0.5;
      fy = scene.zoom.fy ?? 0.5;
    }

    const titleSp = spring(Math.max(0, t - 0.08), { stiffness: 220, damping: 22 });
    const headerHtml = scene.title ? \`
      <div style="position:absolute;top:28px;left:0;right:0;text-align:center;z-index:80;pointer-events:none;opacity:\${(sceneOp*clamp01(titleSp)).toFixed(3)};transform:translateY(\${((1-titleSp)*-14).toFixed(1)}px);">
        <span style="display:inline-flex;align-items:center;gap:12px;padding:10px 28px;border-radius:999px;background:\${mode==='dark'?'rgba(20,16,12,0.86)':'rgba(252,248,242,0.92)'};border:1px solid rgba(205,184,154,0.34);font-size:26px;font-weight:800;color:\${fg};box-shadow:0 12px 32px rgba(0,0,0,0.22);">
          <span style="width:10px;height:10px;border-radius:50%;background:\${accent};"></span>
          <span>\${scene.title}</span>
        </span>
      </div>\` : '';

    html += \`\${headerHtml}<div class="layer" style="opacity:\${sceneOp.toFixed(3)};">
      <div class="video-shell" style="margin-top:52px;transform:scale(\${shellScale.toFixed(4)}) rotateY(\${rotY.toFixed(2)}deg) rotateX(\${rotX.toFixed(2)}deg);">
        <img src="\${frameSrc}" style="transform-origin:\${(fx*100).toFixed(1)}% \${(fy*100).toFixed(1)}%;transform:scale(\${zoom.toFixed(4)});" />
      </div>
    </div>\`;
  }

  // =========================================================================
  // 3) CASCADE STACK FINALE (Clips Fly In Rapidly From Top/Bottom/Left/Right & Stack!)
  // =========================================================================
  else if (scene.type === 'cascade_stack') {
    const layers = scene.layers || [];
    const stackHtml = layers.map((lay, i) => {
      const lt = t - (lay.at ?? i * 0.42);
      if (lt < 0) return '';
      const sp = spring(lt, { stiffness: 250, damping: 20 });
      const speed = lay.speed || 1.4;
      const clipKey = \`\${lay.clipId}@\${fps}x\${speed}\`;
      const frameSrc = clipFrameUrl(clipKey, lt + (lay.startOffset || 0), fps);

      // Fly in from top, bottom, left, right alternating
      const dir = lay.from || ['top', 'right', 'bottom', 'left'][i % 4];
      const startX = dir === 'left' ? -1350 : dir === 'right' ? 1350 : 0;
      const startY = dir === 'top' ? -920 : dir === 'bottom' ? 920 : 0;
      const dx = lerp(startX, lay.x || 0, sp);
      const dy = lerp(startY, lay.y || 0, sp);
      const rot = lerp(dir === 'left' ? -14 : 14, lay.rot || 0, sp);
      const sc = lerp(1.16, 0.94 + i * 0.015, sp);

      return \`<div class="stack-shell" style="left:50%;top:52%;z-index:\${10+i};transform:translate(-50%,-50%) translate3d(\${dx.toFixed(1)}px,\${dy.toFixed(1)}px,\${(i*30)}px) rotate(\${rot.toFixed(2)}deg) scale(\${sc.toFixed(3)});opacity:\${clamp01(sp).toFixed(3)};">
        <img src="\${frameSrc}" />
      </div>\`;
    }).join('');

    html += \`<div class="layer" style="opacity:\${sceneOp.toFixed(3)};">
      \${stackHtml}
      \${scene.banner ? \`<div style="position:absolute;bottom:44px;left:50%;transform:translateX(-50%);z-index:90;padding:14px 36px;border-radius:999px;background:rgba(18,14,10,0.88);border:1.5px solid \${accent};font-size:32px;font-weight:900;color:\${fg};box-shadow:0 18px 46px rgba(0,0,0,0.55);white-space:nowrap;">\${scene.banner}</div>\` : ''}
    </div>\`;
  }

  // =========================================================================
  // 4) SWEEPING SPARKLE 3-BEAT KINETIC CLIMAX («بخوان. بشنو. مسلط شو.»)
  // =========================================================================
  else if (scene.type === 'kinetic_climax') {
    const words = scene.words || ['بخوان.', 'بشنو.', 'مسلط شو.'];
    const seg = d / words.length;
    const idx = Math.min(words.length - 1, Math.floor(t / seg));
    const lt = t - idx * seg;
    const sp = spring(lt, { stiffness: 280, damping: 19 });
    const blur = Math.max(0, (1 - clamp01(sp)) * 10);
    const isLast = idx === words.length - 1;
    const prevTrail = words.slice(0, idx).join('   ·   ');

    const sweepP = easeOutExpo(clamp01(lt / (seg * 0.72)));
    const starX = lerp(W * 0.78, W * 0.22, sweepP);
    const starY = H * 0.49 + Math.sin(sweepP * Math.PI) * -46;
    const starScale = 0.65 + Math.sin(sweepP * Math.PI) * 0.75;
    const starOp = lt < seg * 0.82 ? Math.sin(clamp01(lt / (seg * 0.82)) * Math.PI) : 0;

    const sparkleSvg = \`<div style="position:absolute;left:\${starX.toFixed(1)}px;top:\${starY.toFixed(1)}px;transform:translate(-50%,-50%) scale(\${starScale.toFixed(3)}) rotate(\${(sweepP*45).toFixed(1)}deg);opacity:\${starOp.toFixed(3)};filter:drop-shadow(0 0 26px rgba(212,179,137,0.95));pointer-events:none;z-index:30;">
      <svg width="72" height="72" viewBox="0 0 64 64" fill="none">
        <path d="M32 2C34 22 42 30 62 32C42 34 34 42 32 62C30 42 22 34 2 32C22 30 30 22 32 2Z" fill="#e8cba3"/>
      </svg>
    </div>\`;

    html += \`<div class="layer" style="opacity:\${sceneOp.toFixed(3)};">
      \${sparkleSvg}
      <div style="display:flex;flex-direction:column;align-items:center;gap:20px;position:relative;z-index:20;">
        \${prevTrail ? \`<div style="font-size:30px;font-weight:700;color:\${muted};opacity:0.65;">\${prevTrail}</div>\` : ''}
        <div style="font-size:112px;font-weight:900;color:\${isLast ? accent : fg};transform:scale(\${(0.76+0.24*sp).toFixed(3)});filter:blur(\${blur.toFixed(1)}px);letter-spacing:-0.025em;text-shadow:0 16px 50px rgba(0,0,0,0.4);">\${words[idx]}</div>
      </div>
    </div>\`;
  }

  // =========================================================================
  // 5) GRAND BRAND REVEAL OUTRO (ONLY AT THE VERY END!)
  // =========================================================================
  else if (scene.type === 'brand_outro') {
    const sp = spring(t, { stiffness: 175, damping: 20 });
    const subSp = spring(Math.max(0, t - 0.35), { stiffness: 190, damping: 22 });
    const fadeOut = t > d - 0.7 ? 1 - easeInOutCubic((t - (d - 0.7)) / 0.7) : 1;
    const spread = (1 - sp) * 76;

    const iconHtml = ASSETS.icon
      ? \`<div style="width:152px;height:152px;border-radius:38px;overflow:hidden;box-shadow:0 30px 90px rgba(0,0,0,0.6), 0 0 0 1.5px rgba(205,184,154,0.42);transform:scale(\${(0.78+0.22*sp).toFixed(3)});"><img src="\${ASSETS.icon}" style="width:100%;height:100%;object-fit:cover;display:block;" /></div>\`
      : '';

    html += \`<div class="layer" style="opacity:\${(fadeOut * clamp01(sp)).toFixed(3)};">
      <div style="display:flex;flex-direction:column;align-items:center;justify-content:center;">
        <div style="display:flex;align-items:center;justify-content:center;gap:58px;">
          <div style="font-size:62px;font-weight:900;color:\${fg};transform:translateX(\${spread.toFixed(1)}px);">\${BRAND.nameFa}</div>
          \${iconHtml}
          <div style="font-size:58px;font-weight:800;color:\${fg};transform:translateX(\${(-spread).toFixed(1)}px);font-family:system-ui,-apple-system,sans-serif;letter-spacing:-0.02em;">\${BRAND.nameEn}</div>
        </div>
        <div style="margin-top:38px;font-size:36px;font-weight:800;color:\${accent};opacity:\${clamp01(subSp).toFixed(3)};transform:translateY(\${((1-subSp)*20).toFixed(1)}px);letter-spacing:-0.015em;">\${BRAND.tagline}</div>
        <div style="margin-top:16px;font-size:22px;font-weight:600;color:\${fg};opacity:\${(0.55*clamp01(subSp)).toFixed(3)};letter-spacing:0.08em;font-family:system-ui,sans-serif;">\${BRAND.url}</div>
      </div>
    </div>\`;
  }

  const stage = document.getElementById('stage');
  stage.innerHTML = html;

  // Wait for any <img> frame from local frame server to decode before screenshot!
  const imgs = Array.from(stage.querySelectorAll('img'));
  await Promise.all(imgs.map((img) => (img.complete ? Promise.resolve() : new Promise((r) => { img.onload = r; img.onerror = r; }))));
};
</script>
</body>
</html>`;
}

function buildSfxTimeline(scenes) {
  const sfx = [];
  let cursor = 0;
  for (const sc of scenes) {
    if (Array.isArray(sc.sfx)) {
      for (const ev of sc.sfx) sfx.push({ ...ev, time: Number((cursor + (ev.at || 0)).toFixed(3)) });
    }
    if (sc.type === 'kinetic_zigzag' && Array.isArray(sc.nodes)) {
      sc.nodes.forEach((n, i) => {
        sfx.push({ type: i === sc.nodes.length - 1 ? 'impact' : 'bubble', time: Number((cursor + (n.at ?? i * 0.75)).toFixed(3)), vol: 0.9 });
      });
    }
    if (sc.type === 'cascade_stack' && Array.isArray(sc.layers)) {
      sc.layers.forEach((lay, i) => {
        sfx.push({ type: i % 2 === 0 ? 'swish' : 'whoosh', time: Number((cursor + (lay.at ?? i * 0.42)).toFixed(3)), dur: 0.24, vol: 0.85 });
      });
    }
    if (sc.type === 'kinetic_climax') {
      const words = sc.words || ['بخوان.', 'بشنو.', 'مسلط شو.'];
      const seg = sc.duration / words.length;
      words.forEach((_, idx) => {
        sfx.push({ type: idx === words.length - 1 ? 'impact' : 'swish', time: Number((cursor + idx * seg).toFixed(3)), dur: 0.26 });
        sfx.push({ type: 'ai_sparkle', time: Number((cursor + idx * seg + 0.04).toFixed(3)), vol: 0.75 });
      });
    }
    cursor += sc.duration;
  }
  return sfx;
}

export async function renderStoryboard({
  projectConfig,
  projectDir,
  storyboard,
  fps = Number(process.env.FPS) || 30,
  onlyScene = null,
  previewFramesDir = null,
  useMusic = true,
  musicVolume = Number(process.env.MUSIC_VOL) || 0.48,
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
  console.log(`🎞️ استخراج فریم‌های دقیق از کلیپ‌های زنده ضبط‌شده...`);
  const clipMeta = prepareClipFrameSequences({ scenes, cacheDir, fps });
  const frameServer = await startFrameServer(path.join(cacheDir, 'frames'));

  const assets = {
    icon: projectConfig.iconRel && projectConfig.publicDir ? toDataUri(path.join(projectConfig.publicDir, projectConfig.iconRel)) : null,
    fontUrl: projectConfig.fontRel && projectConfig.publicDir ? toDataUri(path.join(projectConfig.publicDir, projectConfig.fontRel)) : null,
  };

  const stageHtml = buildStageHtml({
    projectConfig,
    storyboard: { ...storyboard, scenes },
    assets,
    clipMeta,
    frameServerUrl: frameServer.baseUrl,
  });

  const totalDuration = scenes.reduce((sum, s) => sum + s.duration, 0);
  const totalFrames = Math.round(totalDuration * fps);
  console.log(`🎬 شروع کامپوزیت سینمایی ویدیوهای زنده: ${slug} (${totalDuration.toFixed(1)}s · ${totalFrames} فریم @ ${fps}fps)`);

  const browser = await launchHeadlessChrome({
    url: 'about:blank',
    width: W,
    height: H,
    dpr: 1,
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
      '-y', '-f', 'image2pipe', '-vcodec', 'mjpeg', '-framerate', String(fps), '-i', '-',
      '-c:v', 'libx264', '-preset', 'medium', '-crf', '16', '-pix_fmt', 'yuv420p', outRaw,
    ],
    { stdio: ['pipe', 'ignore', 'pipe'] },
  );
  let ffErr = '';
  ff.stderr.on('data', (d) => { ffErr += d.toString(); });

  try {
    await sleep(700);
    await browser.cdp.send('Runtime.evaluate', { expression: 'document.fonts.ready', awaitPromise: true });

    if (previewFramesDir) fs.mkdirSync(previewFramesDir, { recursive: true });
    const qaFrames = new Map();
    let accF = 0;
    scenes.forEach((sc, idx) => {
      qaFrames.set(accF + Math.floor((sc.duration * fps) * 0.55), `${String(idx + 1).padStart(2, '0')}-${sc.id || sc.type}.png`);
      accF += Math.round(sc.duration * fps);
    });
    const thumbFrame = Math.min(totalFrames - 1, Math.floor(totalFrames * 0.35));

    for (let f = 0; f < totalFrames; f++) {
      await browser.cdp.send('Runtime.evaluate', { expression: `window.__renderFrame(${f}, ${fps})`, awaitPromise: true });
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
    frameServer.close();
  }

  await new Promise((resolve, reject) => {
    ff.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg render failed: ${ffErr}`))));
  });

  const sfxEvents = buildSfxTimeline(scenes);
  const audioRes = await masterAndMux({
    rawVideoPath: outRaw,
    outVideoPath: outVideo,
    duration: totalDuration,
    sfxEvents,
    appAudioClips: [],
    useMusic,
    musicVolume,
    musicStart,
    musicDelaySec: onlyScene === null ? (storyboard.musicDelaySec ?? 0) : 0,
  });

  try { fs.unlinkSync(outRaw); } catch {}
  return { outVideo, outThumb, duration: totalDuration, frames: totalFrames, musicUsed: audioRes.musicUsed };
}
