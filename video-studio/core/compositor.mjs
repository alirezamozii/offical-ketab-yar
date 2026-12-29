/**
 * Video Studio v18.0 — True 120fps Cinema Compositor
 *
 * Key upgrades in v18.0:
 *  1. Multi-Anchor Piecewise Music-Sync (`pinGlobalSec`): locks lyric highlights (`17.15s`), dictionary
 *     pronunciation (`25.45s`), Drop #2 (`37.266s`), Chorus #2 (`50.296s`), and Final Outro Vocal (`55.946s`)
 *     to within ±10ms of `trailer-music.mp3` EVERY single run!
 *  2. Native 120fps Cursor & Bronze Click Ripple Layer inside `#browser-bezel` (ZERO 30fps cursor stutter!).
 *  3. Cursor-Guided Camera Follow (`cameraMode: 'followCursor'`) during Home -> #theme-toggle glide.
 *  4. True Vertical Directional Motion Blur (`feGaussianBlur stdDeviation="0,Y"`) driven by `scrollTrack`
 *     velocity during the huge half-chapter smooth scroll!
 *  5. Act 1 Intro: SVG path strictly behind text (`z-index: 1`, soft fade opacity) + darker espresso accent text.
 *  6. Act 5 Outro: Radial-masked `soft-light` kinetic background texture (`LIKE WEEEEEEEEEEE DOOOOOOOO IT!`)
 *     with huge perimeter `IT!` slam locked to the final stretched vocal (`55.946s -> 58.30s`)!
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { launchHeadlessChrome } from './recorder.mjs';
import { masterAndMux } from './audio.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const STUDIO_ROOT = path.resolve(__dirname, '..');

function toDataUri(filePath) {
  if (!fs.existsSync(filePath)) return '';
  return `data:image/png;base64,${fs.readFileSync(filePath).toString('base64')}`;
}

function extractJourneyFrames(journeyMp4, outDir, extractFps = 60) {
  fs.mkdirSync(outDir, { recursive: true });
  execFileSync('ffmpeg', [
    '-y', '-loglevel', 'error',
    '-i', journeyMp4,
    '-vf', `fps=${extractFps}`,
    '-q:v', '2',
    path.join(outDir, 'f_%05d.jpg'),
  ], { stdio: 'inherit' });

  const files = fs.readdirSync(outDir)
    .filter((f) => f.startsWith('f_') && f.endsWith('.jpg'))
    .sort();
  return files.length;
}

/**
 * Multi-Anchor Piecewise Speed-Ramp Planner:
 *  - Respects EVERY marker with `pinGlobalSec` (converting to Act-2-local `outT = pinGlobalSec - introDuration`)
 *  - Inside each segment `[srcA, srcB] -> [outA, outB]`, solves gap speed while keeping hero windows as close
 *    to `1.000x` as physically possible so every musical hit lands to the EXACT millisecond!
 */
export function buildSpeedRampPlan(markers, srcDuration, {
  introDuration = 4.17,
  targetAct2EndGlobalSec = 37.266,
  samplesPerSec = 80,
} = {}) {
  const safeSrcDur = Math.max(1.0, Number(srcDuration) || 10);
  const sorted = [...(markers || [])].sort((a, b) => a.t - b.t);
  const targetOutTotal = Math.max(8.0, Number((targetAct2EndGlobalSec - introDuration).toFixed(3)));

  // Collect monotonic pinned anchors inside (0, safeSrcDur) -> (0, targetOutTotal)
  const anchors = [{ srcT: 0, outT: 0, id: '__start' }];
  for (const m of sorted) {
    if (typeof m.pinGlobalSec === 'number' && Number.isFinite(m.pinGlobalSec)) {
      const localTarget = Number((m.pinGlobalSec - introDuration).toFixed(4));
      const prev = anchors[anchors.length - 1];
      if (m.t > prev.srcT + 0.25 && localTarget > prev.outT + 0.25 && localTarget < targetOutTotal - 0.25) {
        anchors.push({ srcT: m.t, outT: localTarget, id: m.id });
      }
    }
  }
  anchors.push({ srcT: safeSrcDur, outT: targetOutTotal, id: '__end' });

  const smoother = (u) => {
    const x = Math.max(0, Math.min(1, u));
    return x * x * x * (x * (x * 6 - 15) + 10);
  };

  // Build continuous monotonic (src, out, spd) samples across all piecewise segments
  const allSrc = [0];
  const allOut = [0];
  const allSpd = [1.0];

  for (let segIdx = 0; segIdx < anchors.length - 1; segIdx++) {
    const A = anchors[segIdx];
    const B = anchors[segIdx + 1];
    const segSrcDur = Math.max(0.1, B.srcT - A.srcT);
    const segOutDur = Math.max(0.1, B.outT - A.outT);
    const segSteps = Math.max(80, Math.round(segSrcDur * samplesPerSec));
    const ds = segSrcDur / segSteps;

    // Hero protection windows inside this segment
    const evalSeg = (gapSpd) => {
      const spdAt = (s) => {
        let minSpd = gapSpd;
        for (const m of sorted) {
          if (m.speedLock === false) continue;
          const pre = Math.max(0.18, Number(m.preHoldSec) || 0.35);
          const hold = Math.max(0.45, Number(m.holdSec) || 1.1);
          const start = m.t - pre;
          const end = m.t + hold;
          const ramp = 0.40;
          if (s >= start && s <= end) return 1.0;
          if (s >= start - ramp && s < start) {
            const sm = smoother((s - (start - ramp)) / ramp);
            minSpd = Math.min(minSpd, gapSpd - (gapSpd - 1.0) * sm);
          } else if (s > end && s <= end + ramp) {
            const sm = smoother((s - end) / ramp);
            minSpd = Math.min(minSpd, 1.0 + (gapSpd - 1.0) * sm);
          }
        }
        return minSpd;
      };
      const outArr = new Array(segSteps + 1);
      outArr[0] = 0;
      for (let i = 1; i <= segSteps; i++) {
        const sMid = A.srcT + (i - 0.5) * ds;
        outArr[i] = outArr[i - 1] + ds / Math.max(0.25, spdAt(sMid));
      }
      return { outArr, total: outArr[segSteps], spdAt };
    };

    // Binary search gapSpd in [0.65, 5.5] to match segOutDur exactly without touching 1.000x hero windows
    let lo = 0.65, hi = 5.5;
    for (let it = 0; it < 22; it++) {
      const mid = (lo + hi) / 2;
      if (evalSeg(mid).total > segOutDur) lo = mid;
      else hi = mid;
    }
    const chosenSpd = (lo + hi) / 2;
    const solved = evalSeg(chosenSpd);
    const normScale = segOutDur / Math.max(1e-5, solved.total);

    for (let i = 1; i <= segSteps; i++) {
      const sVal = A.srcT + i * ds;
      const oVal = A.outT + solved.outArr[i] * normScale;
      const spVal = solved.spdAt(sVal) / normScale;
      allSrc.push(sVal);
      allOut.push(oVal);
      allSpd.push(spVal);
    }
  }

  // Resample into uniform outT LUT (size = 1800 for 120fps precision!)
  const lutSize = 1800;
  const srcLut = new Array(lutSize + 1);
  const spdLut = new Array(lutSize + 1);
  let j = 0;
  for (let k = 0; k <= lutSize; k++) {
    const targetOut = (k / lutSize) * targetOutTotal;
    while (j < allOut.length - 2 && allOut[j + 1] < targetOut) j++;
    const o0 = allOut[j];
    const o1 = allOut[j + 1];
    const frac = o1 > o0 ? (targetOut - o0) / (o1 - o0) : 0;
    const s = Math.min(safeSrcDur, Math.max(0, allSrc[j] + (allSrc[j + 1] - allSrc[j]) * frac));
    const sp = allSpd[j] + (allSpd[j + 1] - allSpd[j]) * frac;
    srcLut[k] = Number(s.toFixed(4));
    spdLut[k] = Number(sp.toFixed(3));
  }

  const mapSrcToOutLocal = (srcT) => {
    for (let i = 0; i < allSrc.length - 1; i++) {
      if (srcT >= allSrc[i] && srcT <= allSrc[i + 1]) {
        const frac = (srcT - allSrc[i]) / Math.max(1e-6, allSrc[i + 1] - allSrc[i]);
        return allOut[i] + (allOut[i + 1] - allOut[i]) * frac;
      }
    }
    return srcT <= 0 ? 0 : targetOutTotal;
  };

  const mappedMarkers = sorted.map((m) => {
    const outT = Number(mapSrcToOutLocal(m.t).toFixed(3));
    const endSrc = Math.min(safeSrcDur, m.t + (Number(m.holdSec) || 1.1));
    const outEnd = Number(mapSrcToOutLocal(endSrc).toFixed(3));
    return {
      ...m,
      outT,
      outEnd,
      outHold: Number(Math.max(0.45, outEnd - outT).toFixed(3)),
    };
  });

  return {
    srcLut,
    spdLut,
    mappedMarkers,
    anchors,
    srcDuration: safeSrcDur,
    outDuration: targetOutTotal,
    act2EndGlobalSec: Number((introDuration + targetOutTotal).toFixed(3)),
  };
}

function buildStageHTML({
  width,
  height,
  srcWidth,
  srcHeight,
  brand,
  fontDataUri,
  iconDataUri,
  cursorNormalUri,
  cursorClickUri,
  storyboard,
  rampPlan,
  cursorTrack,
  clickRipples,
  scrollTrack,
  cards,
  totalFrames,
  extractFps,
  frameBaseUrl,
}) {
  const safeData = JSON.stringify({
    width,
    height,
    srcWidth,
    srcHeight,
    brand,
    storyboard,
    rampPlan,
    cursorTrack,
    clickRipples,
    scrollTrack,
    cards,
    totalFrames,
    extractFps,
    frameBaseUrl,
    cursorNormalUri,
    cursorClickUri,
  }).replace(/<\/script/gi, '<\\/script');

  const fontFaceCss = fontDataUri
    ? `@font-face { font-family: 'Vazirmatn'; src: url('${fontDataUri}') format('woff2'); font-weight: 100 900; font-display: block; }`
    : '';

  const cardsActCfg = storyboard.acts.find((a) => a.type === 'feature_cards') || {};
  const bentoHeadlineHtml = cardsActCfg.bentoHeadlineHtml || 'یه دنیای کامل برای <span>عاشق‌های داستان</span>';

  return `<!DOCTYPE html>
<html lang="fa" dir="rtl">
<head>
<meta charset="utf-8" />
<style>
${fontFaceCss}
* { box-sizing: border-box; margin: 0; padding: 0; }
html, body {
  width: ${width}px; height: ${height}px; overflow: hidden;
  background: ${brand.lightBg || '#f5f2ed'};
  font-family: 'Vazirmatn', 'Segoe UI', Tahoma, sans-serif;
  -webkit-font-smoothing: antialiased;
  user-select: none;
}
#stage {
  position: relative; width: ${width}px; height: ${height}px; overflow: hidden;
}
#studio-vignette {
  position: absolute; inset: 0; pointer-events: none; z-index: 95;
  background: radial-gradient(ellipse at 50% 48%, rgba(0,0,0,0) 62%, rgba(12,9,6,0.22) 100%);
}
.act {
  position: absolute; inset: 0; opacity: 0; pointer-events: none;
  will-change: transform, opacity;
}

/* ===== ACT 1: INTRO — FADED CURVE STRICTLY BEHIND TEXT + DARKER ESPRESSO ACCENT ===== */
#act-intro {
  background: radial-gradient(circle at 52% 40%, #fcfaf6 0%, ${brand.lightBg || '#f5f2ed'} 66%, #e7ddd0 100%);
}
#intro-grain {
  position: absolute; inset: 0; pointer-events: none; opacity: 0.24;
  background-image:
    radial-gradient(rgba(138,93,50,0.16) 1px, transparent 1px),
    radial-gradient(rgba(38,30,23,0.08) 1px, transparent 1px);
  background-size: 32px 32px, 19px 19px;
  background-position: 0 0, 9px 11px;
}
#intro-glow {
  position: absolute; left: 50%; top: 50%; width: 1120px; height: 1120px;
  margin-left: -560px; margin-top: -560px; border-radius: 999px;
  background: radial-gradient(circle, rgba(184,132,78,0.16) 0%, rgba(184,132,78,0) 68%);
  pointer-events: none;
}
#intro-canvas-group {
  position: absolute; inset: 0; width: ${width}px; height: ${height}px;
  transform-origin: 50% 50%;
  will-change: transform, opacity;
}
/* Line strictly BEHIND text (z-index: 1) and delicately faded! */
#intro-svg {
  position: absolute; inset: 0; width: ${width}px; height: ${height}px; overflow: visible;
  z-index: 1; opacity: 0.46;
}
#intro-words {
  position: absolute; inset: 0; width: ${width}px; height: ${height}px;
  z-index: 6;
}
.zig-word {
  position: absolute; transform: translate(-50%, -50%);
  color: #1f1711;
  font-weight: 900; letter-spacing: -0.025em; white-space: nowrap;
  z-index: 8;
  text-shadow: 0 2px 16px rgba(248,244,238,0.88);
  will-change: transform, opacity;
}
.zig-dot {
  position: absolute; width: 11px; height: 11px; border-radius: 999px;
  background: #8a5d32; opacity: 0.62;
  z-index: 2;
  transform: translate(-50%, -50%) scale(0);
  box-shadow: 0 0 0 6px rgba(138, 93, 50, 0.12);
}
#intro-punch-wrap {
  position: absolute; inset: 0; display: flex; flex-direction: column;
  align-items: center; justify-content: center; gap: 22px; z-index: 10;
  opacity: 0; will-change: transform, opacity;
}
#intro-punch-1 {
  font-size: 98px; font-weight: 900; color: #1f1711;
  letter-spacing: -0.03em; line-height: 1.12;
}
#intro-punch-2 {
  font-size: 56px; font-weight: 800; color: #542f13;
  letter-spacing: -0.02em;
}

/* ===== ACT 2: FLOATING BEZEL + 120FPS NATIVE CURSOR + VERTICAL SCROLL MOTION BLUR ===== */
#act-cinema {
  perspective: 1850px;
  background: ${brand.lightBg || '#f5f2ed'};
}
#cinema-light-aura {
  position: absolute; inset: -120px; pointer-events: none;
  background: radial-gradient(circle at 50% 42%, rgba(255,253,248,0.84) 0%, rgba(245,242,237,0) 66%);
  opacity: 1;
}
#cinema-glow {
  position: absolute; inset: -140px; pointer-events: none;
  background: radial-gradient(circle at 50% 44%, rgba(212,179,137,0.20) 0%, rgba(20,17,14,0) 64%);
  opacity: 0;
}
#camera-rig {
  position: absolute; left: 50%; top: 50%;
  width: ${width}px; height: ${height}px;
  margin-left: ${-width / 2}px; margin-top: ${-height / 2}px;
  transform-style: preserve-3d;
  will-change: transform, opacity;
}
#browser-bezel {
  position: relative; width: ${width}px; height: ${height}px;
  border-radius: 22px; overflow: hidden;
  box-shadow: 0 38px 96px rgba(34,24,14,0.22), 0 0 0 1.5px rgba(138,93,50,0.18);
  background: #14110e;
}
#one-take-canvas {
  display: block; width: ${width}px; height: ${height}px;
  will-change: filter;
}
#browser-sheen {
  position: absolute; inset: 0; pointer-events: none;
  background: linear-gradient(125deg, rgba(255,250,242,0.08) 0%, rgba(255,255,255,0) 40%, rgba(0,0,0,0.07) 100%);
}
#theme-flash {
  position: absolute; inset: 0; pointer-events: none; opacity: 0;
  background: radial-gradient(circle at 8% 6%, rgba(212,179,137,0.46) 0%, rgba(212,179,137,0.08) 45%, rgba(20,17,14,0) 76%);
}
/* TRUE NATIVE 120FPS CURSOR + RIPPLE INSIDE BEZEL! */
#native-ripple {
  position: absolute; top: 0; left: 0; width: 68px; height: 68px;
  border-radius: 999px; pointer-events: none; z-index: 30;
  border: 3px solid rgba(212,179,137,0.95);
  background: rgba(212,179,137,0.22);
  opacity: 0;
  transform: translate3d(-200px,-200px,0) translate(-50%,-50%) scale(0.3);
}
#native-cursor {
  position: absolute; top: 0; left: 0; width: 52px; height: 52px;
  pointer-events: none; z-index: 35;
  filter: drop-shadow(0 0 2px rgba(255,255,255,0.94)) drop-shadow(0 8px 16px rgba(10,8,6,0.46)) drop-shadow(0 0 8px rgba(212,179,137,0.45));
  transform-origin: 18.7px 16.2px;
  will-change: transform;
}

#beat-hit-layer {
  position: absolute; inset: 0; pointer-events: none; z-index: 45;
  display: flex; align-items: flex-end; justify-content: flex-start;
  padding: 0 64px 48px 64px;
}
#beat-hit-word {
  font-size: 48px; font-weight: 900; letter-spacing: -0.025em; line-height: 1.15;
  color: ${brand.darkFg || '#f4ede3'};
  text-shadow: 0 8px 34px rgba(10,8,6,0.92), 0 2px 12px rgba(10,8,6,0.75);
  background: linear-gradient(90deg, rgba(16,13,10,0.0) 0%, rgba(16,13,10,0.62) 18%, rgba(16,13,10,0.78) 100%);
  padding: 10px 26px 12px 34px;
  border-right: 4px solid ${brand.darkAccent || '#d4b389'};
  border-radius: 14px 4px 4px 14px;
  opacity: 0; will-change: transform, opacity;
}
#beat-hit-word .accent-dot {
  color: ${brand.darkAccent || '#d4b389'};
}

/* ===== ACT 3: ALL-FEATURES 3D SHOWCASE + PANORAMIC BENTO WALL ===== */
#act-cards {
  perspective: 1700px;
  background: radial-gradient(circle at 50% 42%, #241d17 0%, #14110e 66%, #0c0907 100%);
  overflow: hidden;
}
#cards-ambient-glow {
  position: absolute; left: 50%; top: 44%; width: 1280px; height: 780px;
  margin-left: -640px; margin-top: -390px; border-radius: 999px;
  background: radial-gradient(circle, rgba(212,179,137,0.19) 0%, rgba(212,179,137,0.04) 48%, rgba(0,0,0,0) 74%);
  pointer-events: none;
}
#cards-stage {
  position: absolute; inset: 0;
  transform-style: preserve-3d;
}
.feat-card {
  position: absolute; left: 50%; top: 50%;
  width: 1240px; height: 698px;
  margin-left: -620px; margin-top: -395px;
  border-radius: 22px; overflow: hidden;
  border: 1.5px solid rgba(212,179,137,0.36);
  box-shadow: 0 44px 110px rgba(0,0,0,0.68), 0 0 0 1px rgba(255,250,242,0.06) inset;
  background: #14110e;
  opacity: 0;
  will-change: transform, opacity;
}
.feat-card img {
  width: 100%; height: 100%; object-fit: cover; display: block;
}
.feat-card .card-sheen {
  position: absolute; inset: 0; pointer-events: none;
  background: linear-gradient(112deg, rgba(255,250,242,0) 34%, rgba(255,244,225,0.18) 50%, rgba(255,250,242,0) 66%);
  transform: translateX(-110%);
}
.feat-card .card-dim {
  position: absolute; inset: 0; pointer-events: none;
  background: rgba(12,9,7,0.52); opacity: 0;
}
.feat-card .card-mini-tag {
  position: absolute; right: 18px; bottom: 16px;
  padding: 6px 16px; border-radius: 999px;
  background: rgba(16,13,10,0.84);
  border: 1px solid rgba(212,179,137,0.44);
  color: #f4ede3; font-size: 21px; font-weight: 800;
  opacity: 0;
}

#cards-bottom-scrim {
  position: absolute; left: 0; right: 0; bottom: 0; height: 245px; z-index: 50;
  background: linear-gradient(to top, rgba(12,9,7,0.94) 0%, rgba(12,9,7,0.56) 54%, rgba(12,9,7,0) 100%);
  display: flex; flex-direction: column; align-items: center; justify-content: flex-end;
  padding-bottom: 40px; gap: 10px;
  pointer-events: none;
}
#cards-title-row {
  display: flex; align-items: center; gap: 14px;
}
#cards-accent-bar {
  width: 10px; height: 10px; border-radius: 999px;
  background: ${brand.darkAccent || '#d4b389'};
  box-shadow: 0 0 18px rgba(212,179,137,0.9);
}
#cards-title {
  font-size: 46px; font-weight: 900; letter-spacing: -0.02em;
  color: ${brand.darkFg || '#f4ede3'};
  text-shadow: 0 6px 26px rgba(0,0,0,0.85);
}
#cards-subtitle {
  font-size: 24px; font-weight: 500;
  color: ${brand.darkAccent || '#d4b389'};
  opacity: 0.94;
}
#cards-dots {
  display: flex; align-items: center; gap: 9px; margin-top: 8px;
}
.c-dot {
  width: 8px; height: 8px; border-radius: 999px;
  background: rgba(212,179,137,0.28);
}
.c-dot.active {
  width: 28px; background: #d4b389;
  box-shadow: 0 0 12px rgba(212,179,137,0.75);
}
#bento-headline {
  position: absolute; left: 50%; top: 52px; transform: translateX(-50%);
  z-index: 60; white-space: nowrap; text-align: center;
  font-size: 52px; font-weight: 900; letter-spacing: -0.025em;
  color: ${brand.darkFg || '#f4ede3'};
  text-shadow: 0 10px 36px rgba(0,0,0,0.88);
  opacity: 0;
}
#bento-headline span {
  color: ${brand.darkAccent || '#d4b389'};
}

/* ===== ACT 4: HIGH-ENERGY KINETIC CLIMAX ===== */
#act-climax {
  background: radial-gradient(circle at 50% 50%, #261e17 0%, #14110e 68%, #0b0806 100%);
  display: flex; align-items: center; justify-content: center;
  overflow: hidden;
}
#climax-ring {
  position: absolute; left: 50%; top: 50%; width: 280px; height: 280px;
  margin-left: -140px; margin-top: -140px; border-radius: 999px;
  border: 2.5px solid rgba(212,179,137,0.68);
  box-shadow: 0 0 36px rgba(212,179,137,0.35), inset 0 0 24px rgba(212,179,137,0.25);
  opacity: 0; pointer-events: none;
}
#climax-burst {
  position: absolute; left: 50%; top: 50%; width: 900px; height: 900px;
  margin-left: -450px; margin-top: -450px; border-radius: 999px;
  background: radial-gradient(circle, rgba(212,179,137,0.26) 0%, rgba(212,179,137,0) 64%);
  opacity: 0; pointer-events: none;
}
#climax-sparkle {
  position: absolute; left: 50%; top: 50%; width: 136px; height: 136px;
  margin-left: -68px; margin-top: -68px; pointer-events: none;
  filter: drop-shadow(0 0 32px rgba(212,179,137,0.92));
  opacity: 0;
}
#climax-word {
  position: relative; z-index: 6;
  font-size: 148px; font-weight: 900; letter-spacing: -0.03em;
  color: ${brand.darkFg || '#f4ede3'};
  text-shadow: 0 16px 56px rgba(212,179,137,0.34);
  opacity: 0; will-change: transform, opacity;
}

/* ===== ACT 5: SIGNATURE BRAND OUTRO + RADIAL-MASKED "LIKE WEEEE DOOOO IT!" TEXTURE ===== */
#act-outro {
  background: radial-gradient(circle at 50% 44%, #2d2219 0%, #16110d 56%, #0a0806 100%);
  display: flex; flex-direction: column; align-items: center; justify-content: center;
  overflow: hidden;
  isolation: isolate;
}
#outro-aura {
  position: absolute; width: 840px; height: 840px; border-radius: 999px; z-index: 0;
  background: radial-gradient(circle, rgba(212,179,137,0.28) 0%, rgba(212,179,137,0) 68%);
  pointer-events: none;
}
/* Radial-masked soft-light typographic background texture (strictly behind logo & carved out in center!) */
#outro-lyric-wall {
  position: absolute; inset: -40px; z-index: 2; pointer-events: none;
  display: flex; flex-direction: column; justify-content: space-between;
  padding: 18px 0;
  direction: ltr;
  mix-blend-mode: soft-light;
  filter: blur(0.65px);
  opacity: 0;
  -webkit-mask-image: radial-gradient(ellipse 35% 43% at 50% 50%, rgba(0,0,0,0.0) 0%, rgba(0,0,0,0.04) 44%, rgba(0,0,0,0.58) 70%, rgba(0,0,0,1) 96%);
  mask-image: radial-gradient(ellipse 35% 43% at 50% 50%, rgba(0,0,0,0.0) 0%, rgba(0,0,0,0.04) 44%, rgba(0,0,0,0.58) 70%, rgba(0,0,0,1) 96%);
  will-change: opacity, transform;
}
.lyric-row {
  font-family: 'Segoe UI', 'Impact', system-ui, sans-serif;
  font-weight: 900;
  font-style: italic;
  font-size: 112px;
  line-height: 0.92;
  letter-spacing: -0.02em;
  text-transform: uppercase;
  white-space: nowrap;
  color: rgba(246, 224, 192, 0.92);
  text-align: center;
  will-change: transform;
}
.lyric-row.alt {
  color: rgba(212, 179, 137, 0.78);
  font-size: 102px;
}
/* Giant oversized IT! perimeter flank texture right on the final vocal punch! */
#outro-big-it-layer {
  position: absolute; inset: 0; z-index: 4; pointer-events: none;
  display: flex; align-items: center; justify-content: space-between;
  padding: 0 54px;
  direction: ltr;
  opacity: 0;
  -webkit-mask-image: radial-gradient(ellipse 23% 38% at 50% 50%, rgba(0,0,0,0.06) 0%, rgba(0,0,0,0.35) 58%, rgba(0,0,0,1) 88%);
  mask-image: radial-gradient(ellipse 23% 38% at 50% 50%, rgba(0,0,0,0.06) 0%, rgba(0,0,0,0.35) 58%, rgba(0,0,0,1) 88%);
}
.big-it-box {
  position: relative;
  width: 470px;
  height: 320px;
  display: flex;
  align-items: center;
  justify-content: center;
  filter: drop-shadow(0 0 32px rgba(212,179,137,0.42)) drop-shadow(0 12px 38px rgba(0,0,0,0.65));
}
.big-it-svg {
  width: 100%;
  height: 100%;
  overflow: visible;
  display: block;
}
.big-it-svg text {
  font-family: 'Segoe UI', 'Arial Black', 'Impact', system-ui, sans-serif;
  font-weight: 900;
  font-style: italic;
  font-size: 252px;
  letter-spacing: -0.04em;
}
#outro-foreground {
  position: relative; z-index: 12;
  display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 18px;
}
#outro-logo-wrap {
  position: relative; width: 166px; height: 166px; border-radius: 38px; overflow: hidden;
  box-shadow: 0 28px 80px rgba(0,0,0,0.68), 0 0 0 1.5px rgba(212,179,137,0.42);
  background: #1f1a15;
}
#outro-logo {
  width: 100%; height: 100%; object-fit: contain; display: block;
}
#outro-logo-sheen {
  position: absolute; inset: 0; pointer-events: none;
  background: linear-gradient(115deg, rgba(255,255,255,0) 32%, rgba(255,246,230,0.44) 50%, rgba(255,255,255,0) 68%);
  transform: translateX(-140%);
}
#outro-brand {
  display: flex; align-items: baseline; gap: 20px; direction: rtl;
  font-size: 98px; font-weight: 900; color: ${brand.darkFg || '#f4ede3'};
  letter-spacing: -0.03em; line-height: 1.1;
  text-shadow: 0 10px 36px rgba(8,6,4,0.88);
}
#outro-brand .en {
  font-size: 58px; font-weight: 700; color: ${brand.darkAccent || '#d4b389'};
  letter-spacing: 0.02em;
}
#outro-tagline {
  font-size: 40px; font-weight: 600; color: ${brand.darkAccent || '#d4b389'};
  letter-spacing: -0.01em;
  text-shadow: 0 6px 24px rgba(8,6,4,0.88);
}
#outro-url {
  margin-top: 14px;
  font-family: 'Segoe UI', system-ui, sans-serif;
  font-weight: 800; font-size: 36px; letter-spacing: 0.24em; direction: ltr;
  color: #e8cfb0;
  padding: 10px 32px; border-radius: 999px;
  border: 1.5px solid rgba(212,179,137,0.42);
  background: rgba(20,16,12,0.58);
}
#fade-tail {
  position: absolute; inset: 0; z-index: 98; background: #0a0806; opacity: 0; pointer-events: none;
}
</style>
</head>
<body>
<!-- Hidden SVG Filter Definition for True Vertical Directional Scroll Motion Blur -->
<svg width="0" height="0" style="position:absolute">
  <defs>
    <filter id="vs-scroll-blur" x="-5%" y="-12%" width="110%" height="124%">
      <feGaussianBlur id="vs-scroll-blur-node" in="SourceGraphic" stdDeviation="0,0" />
    </filter>
  </defs>
</svg>

<div id="stage">
  <!-- ACT 1: INTRO -->
  <div id="act-intro" class="act">
    <div id="intro-grain"></div>
    <div id="intro-glow"></div>
    <div id="intro-canvas-group">
      <svg id="intro-svg" viewBox="0 0 ${width} ${height}">
        <defs>
          <linearGradient id="zigGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stop-color="#8a5d32" stop-opacity="0.18" />
            <stop offset="50%" stop-color="#8a5d32" stop-opacity="0.72" />
            <stop offset="100%" stop-color="#a87642" stop-opacity="0.48" />
          </linearGradient>
        </defs>
        <path id="zig-path" fill="none" stroke="url(#zigGrad)" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" />
      </svg>
      <div id="intro-words"></div>
    </div>
    <div id="intro-punch-wrap">
      <div id="intro-punch-1"></div>
      <div id="intro-punch-2"></div>
    </div>
  </div>

  <!-- ACT 2: FLOATING STUDIO BEZEL + 120FPS CURSOR + VERTICAL MOTION BLUR -->
  <div id="act-cinema" class="act">
    <div id="cinema-light-aura"></div>
    <div id="cinema-glow"></div>
    <div id="camera-rig">
      <div id="browser-bezel">
        <canvas id="one-take-canvas" width="${width}" height="${height}"></canvas>
        <div id="browser-sheen"></div>
        <div id="theme-flash"></div>
        <div id="native-ripple"></div>
        <img id="native-cursor" src="${cursorNormalUri}" alt="" />
      </div>
    </div>
  </div>
  <div id="beat-hit-layer"><div id="beat-hit-word"></div></div>

  <!-- ACT 3: ALL-FEATURES 3D SHOWCASE + BENTO WALL -->
  <div id="act-cards" class="act">
    <div id="cards-ambient-glow"></div>
    <div id="bento-headline">${bentoHeadlineHtml}</div>
    <div id="cards-stage"></div>
    <div id="cards-bottom-scrim">
      <div id="cards-title-row">
        <div id="cards-accent-bar"></div>
        <div id="cards-title"></div>
      </div>
      <div id="cards-subtitle"></div>
      <div id="cards-dots"></div>
    </div>
  </div>

  <!-- ACT 4: HIGH-ENERGY KINETIC CLIMAX -->
  <div id="act-climax" class="act">
    <div id="climax-burst"></div>
    <div id="climax-ring"></div>
    <svg id="climax-sparkle" viewBox="0 0 120 120">
      <path d="M60 4 C64 42 78 56 116 60 C78 64 64 78 60 116 C56 78 42 64 4 60 C42 56 56 42 60 4 Z" fill="#d4b389" />
    </svg>
    <div id="climax-word"></div>
  </div>

  <!-- ACT 5: SIGNATURE BRAND OUTRO + RADIAL-MASKED "LIKE WEEEE DOOOO IT!" TEXTURE -->
  <div id="act-outro" class="act">
    <div id="outro-aura"></div>
    <div id="outro-lyric-wall"></div>
    <div id="outro-big-it-layer">
      <div class="big-it-box">
        <svg class="big-it-svg" viewBox="0 0 470 320">
          <defs>
            <filter id="it-bloom" x="-40%" y="-40%" width="180%" height="180%">
              <feGaussianBlur in="SourceGraphic" stdDeviation="11" result="blurWide" />
              <feGaussianBlur in="SourceGraphic" stdDeviation="3.4" result="blurTight" />
              <feMerge>
                <feMergeNode in="blurWide" />
                <feMergeNode in="blurTight" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
            <linearGradient id="it-fill-grad" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stop-color="rgba(255,244,224,0.34)" />
              <stop offset="52%" stop-color="rgba(232,196,144,0.22)" />
              <stop offset="100%" stop-color="rgba(180,128,72,0.14)" />
            </linearGradient>
            <linearGradient id="it-rim-grad" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stop-color="#fff0d4" stop-opacity="0.92" />
              <stop offset="50%" stop-color="#e2b980" stop-opacity="0.82" />
              <stop offset="100%" stop-color="#ffe7c2" stop-opacity="0.90" />
            </linearGradient>
            <linearGradient id="it-sweep-grad" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stop-color="#ffffff" />
              <stop offset="45%" stop-color="#ffe1a8" />
              <stop offset="100%" stop-color="#fff8ea" />
            </linearGradient>
          </defs>
          <text x="235" y="250" text-anchor="middle" fill="url(#it-fill-grad)" stroke="url(#it-rim-grad)" stroke-width="3.2" stroke-linejoin="round">IT!</text>
          <text class="it-stroke-halo" x="235" y="250" text-anchor="middle" fill="none" stroke="url(#it-sweep-grad)" stroke-width="11" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="220 1200" stroke-dashoffset="240" filter="url(#it-bloom)" opacity="0">IT!</text>
          <text class="it-stroke-core" x="235" y="250" text-anchor="middle" fill="none" stroke="#fffefb" stroke-width="4.2" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="220 1200" stroke-dashoffset="240" opacity="0">IT!</text>
        </svg>
      </div>
      <div class="big-it-box">
        <svg class="big-it-svg" viewBox="0 0 470 320">
          <text x="235" y="250" text-anchor="middle" fill="url(#it-fill-grad)" stroke="url(#it-rim-grad)" stroke-width="3.2" stroke-linejoin="round">IT!</text>
          <text class="it-stroke-halo" x="235" y="250" text-anchor="middle" fill="none" stroke="url(#it-sweep-grad)" stroke-width="11" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="220 1200" stroke-dashoffset="240" filter="url(#it-bloom)" opacity="0">IT!</text>
          <text class="it-stroke-core" x="235" y="250" text-anchor="middle" fill="none" stroke="#fffefb" stroke-width="4.2" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="220 1200" stroke-dashoffset="240" opacity="0">IT!</text>
        </svg>
      </div>
    </div>
    <div id="outro-foreground">
      ${iconDataUri ? `<div id="outro-logo-wrap"><img id="outro-logo" src="${iconDataUri}" alt="Bookzi" /><div id="outro-logo-sheen"></div></div>` : ''}
      <div id="outro-brand"><span>${brand.nameFa || 'بوکزی'}</span><span class="en">${brand.nameEn || 'Bookzi'}</span></div>
      <div id="outro-tagline">${brand.tagline || 'زیست‌بومِ کتاب‌های دوزبانه'}</div>
      <div id="outro-url">${brand.url || 'COMING SOON'}</div>
    </div>
  </div>

  <div id="studio-vignette"></div>
  <div id="fade-tail"></div>
</div>

<script>
const CFG = ${safeData};
const W = CFG.width, H = CFG.height;
const SW = CFG.srcWidth || W, SH = CFG.srcHeight || H;
const STUDIO_BASE_SCALE = 0.915;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const easeOutCubic = (t) => 1 - Math.pow(1 - clamp(t, 0, 1), 3);
const easeOutQuart = (t) => 1 - Math.pow(1 - clamp(t, 0, 1), 4);
const smootherstep = (t) => {
  const x = clamp(t, 0, 1);
  return x * x * x * (x * (x * 6 - 15) + 10);
};
const springPop = (t) => {
  const x = clamp(t, 0, 1);
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  return 1 - Math.exp(-7.4 * x) * Math.cos(10.0 * x);
};
const toFa = (s) => String(s).replace(/[0-9]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]);

function frameUrlByIdx(idx) {
  const safe = clamp(idx, 1, CFG.totalFrames);
  return CFG.frameBaseUrl + 'f_' + String(safe).padStart(5, '0') + '.jpg';
}

const imgCache = new Map();
const MAX_CACHE = 32;
function loadDecodedImage(idx) {
  const safe = clamp(idx, 1, CFG.totalFrames);
  if (imgCache.has(safe)) return imgCache.get(safe);
  const p = new Promise((resolve) => {
    const im = new Image();
    im.decoding = 'async';
    im.onload = () => {
      if (im.decode) im.decode().then(() => resolve(im)).catch(() => resolve(im));
      else resolve(im);
    };
    im.onerror = () => resolve(null);
    im.src = frameUrlByIdx(safe);
  });
  imgCache.set(safe, p);
  if (imgCache.size > MAX_CACHE) {
    const oldest = imgCache.keys().next().value;
    imgCache.delete(oldest);
  }
  return p;
}

const canvas = document.getElementById('one-take-canvas');
const ctx = canvas.getContext('2d', { alpha: false });
ctx.imageSmoothingEnabled = true;
ctx.imageSmoothingQuality = 'high';
const blurNode = document.getElementById('vs-scroll-blur-node');

// Sample exact 120fps cursor position at source time \`srcT\`
const curPts = (CFG.cursorTrack && CFG.cursorTrack.length) ? CFG.cursorTrack : [{ t: 0, x: SW / 2, y: SH / 2, click: 0 }];
function sampleCursorAtSrc(srcT) {
  if (srcT <= curPts[0].t) return curPts[0];
  const last = curPts[curPts.length - 1];
  if (srcT >= last.t) return last;
  let lo = 0, hi = curPts.length - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (curPts[mid].t <= srcT) lo = mid;
    else hi = mid;
  }
  const a = curPts[lo], b = curPts[hi];
  const span = Math.max(1e-5, b.t - a.t);
  const frac = clamp((srcT - a.t) / span, 0, 1);
  return {
    x: lerp(a.x, b.x, frac),
    y: lerp(a.y, b.y, frac),
    click: a.click ? 1 : 0,
  };
}

// Sample vertical scroll velocity (px/sec) at source time \`srcT\` for true directional vertical motion blur!
const scrollPts = (CFG.scrollTrack && CFG.scrollTrack.length) ? CFG.scrollTrack : [{ t: 0, v: 0 }];
function sampleScrollVelAtSrc(srcT) {
  if (srcT <= scrollPts[0].t) return 0;
  const last = scrollPts[scrollPts.length - 1];
  if (srcT >= last.t) return 0;
  let lo = 0, hi = scrollPts.length - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (scrollPts[mid].t <= srcT) lo = mid;
    else hi = mid;
  }
  const a = scrollPts[lo], b = scrollPts[hi];
  const span = Math.max(1e-5, b.t - a.t);
  if (span > 0.35) return 0;
  const frac = clamp((srcT - a.t) / span, 0, 1);
  return lerp(a.v, b.v, frac);
}

let lastDrawnKey = '';
async function drawCinemaFrame(srcSec, speed, scrollVel) {
  const exactF = clamp(srcSec * CFG.extractFps + 1, 1, CFG.totalFrames);
  const i0 = Math.floor(exactF);
  const i1 = Math.min(CFG.totalFrames, i0 + 1);
  const frac = exactF - i0;

  loadDecodedImage(i0 + 1);
  loadDecodedImage(i0 + 2);
  loadDecodedImage(i0 + 3);
  loadDecodedImage(i0 + 4);

  // Apply true vertical-only SVG Gaussian motion blur when scrolling rapidly (falling smoothly through chapter!)
  const vBlur = scrollVel > 240 ? clamp((scrollVel - 240) / 220, 0, 11.5) : 0;
  if (vBlur > 0.25) {
    blurNode.setAttribute('stdDeviation', '0,' + vBlur.toFixed(2));
    canvas.style.filter = 'url(#vs-scroll-blur)';
  } else {
    canvas.style.filter = 'none';
  }

  if (speed > 1.55 && i0 > 1 && i0 < CFG.totalFrames) {
    const key = 'b_' + i0;
    if (key === lastDrawnKey) return;
    lastDrawnKey = key;
    const [imPrev, imCur, imNext] = await Promise.all([
      loadDecodedImage(i0 - 1),
      loadDecodedImage(i0),
      loadDecodedImage(i1),
    ]);
    ctx.globalAlpha = 1.0;
    if (imPrev) ctx.drawImage(imPrev, 0, 0, W, H);
    if (imCur) { ctx.globalAlpha = 0.62; ctx.drawImage(imCur, 0, 0, W, H); }
    if (imNext) { ctx.globalAlpha = 0.28; ctx.drawImage(imNext, 0, 0, W, H); }
    ctx.globalAlpha = 1.0;
  } else if (frac > 0.03 && frac < 0.97 && i1 !== i0) {
    const key = 'f_' + i0 + '_' + Math.round(frac * 24);
    if (key === lastDrawnKey) return;
    lastDrawnKey = key;
    const [im0, im1] = await Promise.all([loadDecodedImage(i0), loadDecodedImage(i1)]);
    ctx.globalAlpha = 1.0;
    if (im0) ctx.drawImage(im0, 0, 0, W, H);
    if (im1) { ctx.globalAlpha = frac; ctx.drawImage(im1, 0, 0, W, H); }
    ctx.globalAlpha = 1.0;
  } else {
    const idx = frac >= 0.5 ? i1 : i0;
    const key = 's_' + idx;
    if (key === lastDrawnKey) return;
    lastDrawnKey = key;
    const im = await loadDecodedImage(idx);
    if (im) { ctx.globalAlpha = 1.0; ctx.drawImage(im, 0, 0, W, H); }
  }
}

function sampleRamp(u) {
  const plan = CFG.rampPlan;
  const n = plan.srcLut.length - 1;
  const f = clamp(u / plan.outDuration, 0, 1) * n;
  const i0 = Math.floor(f);
  const i1 = Math.min(n, i0 + 1);
  const frac = f - i0;
  return {
    srcT: lerp(plan.srcLut[i0], plan.srcLut[i1], frac),
    speed: lerp(plan.spdLut[i0], plan.spdLut[i1], frac),
  };
}

// 11-tap Gaussian C2 Cinema Gimbal + Cursor-Follow support during Home -> #theme-toggle!
function computeCameraAt(u) {
  const ms = CFG.rampPlan.mappedMarkers || [];
  if (!ms.length) return { x: SW / 2, y: SH / 2, zoom: 1.0, rotY: 0, rotX: 0, activeBeat: null };

  const evalRaw = (t) => {
    const tt = clamp(t, 0, CFG.rampPlan.outDuration);
    if (tt <= ms[0].outT) {
      const k = smootherstep(tt / Math.max(0.24, ms[0].outT));
      return { x: lerp(SW / 2, ms[0].x, k), y: lerp(SH / 2, ms[0].y, k), zoom: lerp(1.0, ms[0].zoom, k) };
    }
    for (let i = 0; i < ms.length; i++) {
      const cur = ms[i];
      const next = ms[i + 1];
      const holdEnd = cur.outT + cur.outHold;
      if (tt >= cur.outT && tt <= holdEnd) {
        const hp = (tt - cur.outT) / Math.max(0.30, cur.outHold);
        if (cur.cameraMode === 'followCursor') {
          // Camera softly glides WITH the 120fps cursor while keeping the same subtle zoom (~1.11x)!
          const st = sampleRamp(tt).srcT;
          const cp = sampleCursorAtSrc(st);
          const blendIn = smootherstep(clamp(hp / 0.22, 0, 1));
          const blendOut = 1 - smootherstep(clamp((hp - 0.80) / 0.20, 0, 1));
          const w = blendIn * blendOut;
          return {
            x: lerp(SW / 2, cp.x, 0.78 * w),
            y: lerp(SH / 2, cp.y, 0.78 * w),
            zoom: lerp(1.0, cur.zoom, w),
          };
        }
        const drift = cur.zoom > 1.03 ? smootherstep(hp) * 0.012 : 0;
        return { x: cur.x, y: cur.y, zoom: cur.zoom + drift };
      }
      if (next && tt > holdEnd && tt < next.outT) {
        const span = Math.max(0.22, next.outT - holdEnd);
        const p = smootherstep((tt - holdEnd) / span);
        const curX = cur.cameraMode === 'followCursor' ? SW / 2 : cur.x;
        const curY = cur.cameraMode === 'followCursor' ? SH / 2 : cur.y;
        const curZ = cur.cameraMode === 'followCursor' ? 1.0 : (cur.zoom + (cur.zoom > 1.03 ? 0.012 : 0));
        const dip = (curZ > 1.06 && next.zoom > 1.06) ? Math.sin(p * Math.PI) * 0.03 : 0;
        return {
          x: lerp(curX, next.x, p),
          y: lerp(curY, next.y, p),
          zoom: Math.max(1.0, lerp(curZ, next.zoom, p) - dip),
        };
      }
    }
    const last = ms[ms.length - 1];
    return { x: last.x, y: last.y, zoom: last.zoom + (last.zoom > 1.03 ? 0.012 : 0) };
  };

  const taps = [-0.20, -0.16, -0.12, -0.08, -0.04, 0, 0.04, 0.08, 0.12, 0.16, 0.20];
  const weights = [0.015, 0.038, 0.076, 0.125, 0.168, 0.156, 0.168, 0.125, 0.076, 0.038, 0.015];
  const evalSmooth = (tCenter) => {
    let sx = 0, sy = 0, sz = 0;
    for (let i = 0; i < taps.length; i++) {
      const s = evalRaw(tCenter + taps[i]);
      sx += s.x * weights[i];
      sy += s.y * weights[i];
      sz += s.zoom * weights[i];
    }
    return { x: sx, y: sy, zoom: sz };
  };

  const curSm = evalSmooth(u);
  const prevSm = evalSmooth(u - 0.07);
  const nextSm = evalSmooth(u + 0.07);
  const vx = (nextSm.x - prevSm.x) / 0.14;
  const vy = (nextSm.y - prevSm.y) / 0.14;
  const tiltFactor = smootherstep(clamp((curSm.zoom - 1.01) / 0.09, 0, 1));
  const rotY = clamp(-vx * 0.0020, -2.5, 2.5) * tiltFactor;
  const rotX = clamp(vy * 0.0018, -2.0, 2.0) * tiltFactor;

  let activeBeat = null;
  for (const m of ms) {
    if (!m.beatWord) continue;
    const dt = u - m.outT;
    if (dt >= 0 && dt <= 1.75) {
      activeBeat = { word: m.beatWord, dt, id: m.id };
      break;
    }
  }
  return { x: curSm.x, y: curSm.y, zoom: curSm.zoom, rotY, rotX, activeBeat };
}

// ===== INITIALIZE DOM =====
const acts = CFG.storyboard.acts;
const introAct = acts.find((a) => a.type === 'curiosity_zigzag');
const cardsAct = acts.find((a) => a.type === 'feature_cards');
const outroAct = acts.find((a) => a.type === 'brand_outro');

let zigPathLen = 1;
const zigWordEls = [];
const zigDotEls = [];
if (introAct) {
  const wrap = document.getElementById('intro-words');
  const pts = introAct.words || [];
  let dPath = '';
  pts.forEach((w, idx) => {
    const px = w.x * W;
    const py = w.y * H;
    const dotY = py + (w.dotOffsetY ?? 72);
    if (idx === 0) dPath += 'M ' + px.toFixed(1) + ' ' + dotY.toFixed(1);
    else {
      const prev = pts[idx - 1];
      const ppx = prev.x * W;
      const ppy = prev.y * H + (prev.dotOffsetY ?? 72);
      const cx1 = lerp(ppx, px, 0.42);
      const cx2 = lerp(ppx, px, 0.58);
      dPath += ' C ' + cx1.toFixed(1) + ' ' + (ppy + 24).toFixed(1) + ', ' + cx2.toFixed(1) + ' ' + (dotY - 12).toFixed(1) + ', ' + px.toFixed(1) + ' ' + dotY.toFixed(1);
    }
    const el = document.createElement('div');
    el.className = 'zig-word';
    el.style.left = px.toFixed(1) + 'px';
    el.style.top = py.toFixed(1) + 'px';
    el.style.fontSize = (w.size || 66) + 'px';
    // Darker rich espresso-brown for the accented line so it contrasts cleanly over the faded ink line behind it!
    if (w.accent) el.style.color = '#4e2b10';
    el.textContent = toFa(w.text);
    wrap.appendChild(el);
    zigWordEls.push({ el, t: w.t });

    const dot = document.createElement('div');
    dot.className = 'zig-dot';
    dot.style.left = px.toFixed(1) + 'px';
    dot.style.top = dotY.toFixed(1) + 'px';
    wrap.appendChild(dot);
    zigDotEls.push({ el: dot, t: w.t });
  });
  const pathEl = document.getElementById('zig-path');
  pathEl.setAttribute('d', dPath);
  zigPathLen = Math.max(1, pathEl.getTotalLength());
  pathEl.style.strokeDasharray = zigPathLen;
  pathEl.style.strokeDashoffset = zigPathLen;

  document.getElementById('intro-punch-1').textContent = toFa(introAct.punchline1 || '');
  document.getElementById('intro-punch-2').textContent = toFa(introAct.punchline2 || '');
}

// Build Act 5 Outro 9-row radial-masked background texture wall!
const outroLyricRows = [];
if (outroAct) {
  const wall = document.getElementById('outro-lyric-wall');
  for (let r = 0; r < 9; r++) {
    const row = document.createElement('div');
    row.className = 'lyric-row' + (r % 2 === 1 ? ' alt' : '');
    wall.appendChild(row);
    outroLyricRows.push({ el: row, dir: r % 2 === 0 ? 1 : -1, idx: r });
  }
}

const cardItems = [];
const dotEls = [];
if (cardsAct) {
  const stage = document.getElementById('cards-stage');
  const dotsWrap = document.getElementById('cards-dots');
  const list = CFG.cards || [];
  const entries = [
    { dx: 1120, dy: -80, rotY: -22, rotZ: 4.5 },
    { dx: -1120, dy: 90, rotY: 22, rotZ: -4.5 },
    { dx: 0, dy: 740, rotY: 0, rotZ: 2.5 },
    { dx: 1080, dy: 140, rotY: -20, rotZ: -3.5 },
    { dx: -1080, dy: -120, rotY: 20, rotZ: 3.5 },
    { dx: 0, dy: -740, rotY: 0, rotZ: -2.8 },
    { dx: 1100, dy: -60, rotY: -18, rotZ: 4.0 },
    { dx: -1100, dy: 80, rotY: 18, rotZ: -4.0 },
    { dx: 0, dy: 720, rotY: 0, rotZ: 0 },
  ];

  const total = list.length;
  const cols = total <= 4 ? 2 : 3;
  const rows = Math.ceil(total / cols);
  const gridCardScale = cols === 3 ? 0.415 : 0.56;
  const cellW = cols === 3 ? 556 : 740;
  const cellH = rows === 3 ? 305 : 420;

  list.forEach((c, i) => {
    const card = document.createElement('div');
    card.className = 'feat-card';
    card.style.zIndex = String(10 + i);
    const img = document.createElement('img');
    img.src = c.url;
    const sheen = document.createElement('div');
    sheen.className = 'card-sheen';
    const dim = document.createElement('div');
    dim.className = 'card-dim';
    const miniTag = document.createElement('div');
    miniTag.className = 'card-mini-tag';
    miniTag.textContent = toFa(c.title || '');
    card.appendChild(img);
    card.appendChild(sheen);
    card.appendChild(dim);
    card.appendChild(miniTag);
    stage.appendChild(card);

    const dot = document.createElement('div');
    dot.className = 'c-dot';
    dotsWrap.appendChild(dot);
    dotEls.push(dot);

    const col = i % cols;
    const row = Math.floor(i / cols);
    const gx = (col - (cols - 1) / 2) * cellW;
    const gy = (row - (rows - 1) / 2) * cellH + 86;

    cardItems.push({
      el: card,
      sheen,
      dim,
      miniTag,
      title: c.title || '',
      subtitle: c.subtitle || '',
      entry: entries[i % entries.length],
      gridX: gx,
      gridY: gy,
      gridScale: gridCardScale,
    });
  });
}

window.preloadStaticAssets = async function() {
  const imgs = Array.from(document.querySelectorAll('#act-cards img, #act-outro img, #native-cursor'));
  await Promise.all(imgs.map((im) => (im.decode ? im.decode().catch(() => {}) : Promise.resolve())));
  await loadDecodedImage(1);
};

const themeMarker = (CFG.rampPlan.mappedMarkers || []).find((m) => m.id === 'theme_dark');
const themeDarkOutT = themeMarker ? themeMarker.outT : 1.7;

const timeline = [];
let cursorT = 0;
for (const act of acts) {
  const start = cursorT;
  const end = cursorT + act.duration;
  timeline.push({ ...act, start, end });
  cursorT = end;
}

const elIntro = document.getElementById('act-intro');
const elIntroGroup = document.getElementById('intro-canvas-group');
const elCinema = document.getElementById('act-cinema');
const elCards = document.getElementById('act-cards');
const elClimax = document.getElementById('act-climax');
const elOutro = document.getElementById('act-outro');
const elBeatWord = document.getElementById('beat-hit-word');
const elCamRig = document.getElementById('camera-rig');
const elBezel = document.getElementById('browser-bezel');
const elCinemaLightAura = document.getElementById('cinema-light-aura');
const elCinemaGlow = document.getElementById('cinema-glow');
const elThemeFlash = document.getElementById('theme-flash');
const elNativeCursor = document.getElementById('native-cursor');
const elNativeRipple = document.getElementById('native-ripple');
const elZigPath = document.getElementById('zig-path');
const elPunchWrap = document.getElementById('intro-punch-wrap');
const elPunch1 = document.getElementById('intro-punch-1');
const elPunch2 = document.getElementById('intro-punch-2');
const elCardsTitle = document.getElementById('cards-title');
const elCardsSub = document.getElementById('cards-subtitle');
const elCardsScrim = document.getElementById('cards-bottom-scrim');
const elBentoHead = document.getElementById('bento-headline');
const elSparkle = document.getElementById('climax-sparkle');
const elClimaxWord = document.getElementById('climax-word');
const elClimaxRing = document.getElementById('climax-ring');
const elClimaxBurst = document.getElementById('climax-burst');
const elOutroLyricWall = document.getElementById('outro-lyric-wall');
const elOutroBigIt = document.getElementById('outro-big-it-layer');
const elItStrokeHalos = Array.from(document.querySelectorAll('.it-stroke-halo'));
const elItStrokeCores = Array.from(document.querySelectorAll('.it-stroke-core'));
const elOutroLogoWrap = document.getElementById('outro-logo-wrap');
const elOutroSheen = document.getElementById('outro-logo-sheen');
const elOutroBrand = document.getElementById('outro-brand');
const elOutroTag = document.getElementById('outro-tagline');
const elOutroUrl = document.getElementById('outro-url');
const elOutroAura = document.getElementById('outro-aura');
const elFadeTail = document.getElementById('fade-tail');

const ripples = CFG.clickRipples || [];

window.renderAtTime = async function(globalT) {
  elIntro.style.opacity = '0';
  elCinema.style.opacity = '0';
  elCards.style.opacity = '0';
  elClimax.style.opacity = '0';
  elOutro.style.opacity = '0';
  elBeatWord.style.opacity = '0';
  elFadeTail.style.opacity = '0';

  const cur = timeline.find((a) => globalT >= a.start && globalT < a.end) || timeline[timeline.length - 1];
  const localT = clamp(globalT - cur.start, 0, cur.duration);

  // ===== ACT 1: INTRO =====
  if (cur.type === 'curiosity_zigzag') {
    elIntro.style.opacity = '1';
    const snapT = cur.snapAt || 2.25;
    const whipStart = cur.duration - 0.38;

    if (localT < snapT) {
      elIntroGroup.style.opacity = '1';
      elIntroGroup.style.transform = 'scale(' + lerp(0.985, 1.022, smootherstep(localT / snapT)).toFixed(4) + ')';
      elPunchWrap.style.opacity = '0';
      const drawP = smootherstep(localT / (snapT * 0.86));
      elZigPath.style.strokeDashoffset = (zigPathLen * (1 - drawP)).toFixed(1);

      zigWordEls.forEach((w) => {
        const dt = localT - w.t;
        const a = easeOutCubic(dt / 0.24);
        const s = lerp(0.84, 1.0, springPop(dt / 0.34));
        const yOff = lerp(22, 0, smootherstep(dt / 0.30));
        w.el.style.opacity = String(a);
        w.el.style.transform = 'translate(-50%, calc(-50% + ' + yOff.toFixed(1) + 'px)) scale(' + s.toFixed(4) + ')';
      });
      zigDotEls.forEach((d) => {
        const dt = localT - d.t;
        const s = springPop(dt / 0.26);
        d.el.style.transform = 'translate(-50%, -50%) scale(' + s.toFixed(4) + ')';
      });
      elIntro.style.transform = 'scale(1)';
    } else {
      const fadeOutGroup = 1 - smootherstep((localT - snapT) / 0.24);
      elIntroGroup.style.opacity = String(fadeOutGroup);
      elIntroGroup.style.transform = 'scale(' + lerp(1.022, 0.92, 1 - fadeOutGroup).toFixed(4) + ')';

      const p1 = springPop((localT - snapT) / 0.36);
      const p2 = springPop((localT - (snapT + 0.64)) / 0.38);
      elPunchWrap.style.opacity = '1';
      elPunch1.style.opacity = String(easeOutCubic((localT - snapT) / 0.16));
      elPunch1.style.transform = 'scale(' + lerp(0.84, 1.0, p1).toFixed(4) + ')';
      elPunch2.style.opacity = String(easeOutCubic((localT - (snapT + 0.64)) / 0.18));
      elPunch2.style.transform = 'translateY(' + lerp(20, 0, smootherstep((localT - (snapT + 0.64)) / 0.28)).toFixed(1) + 'px) scale(' + lerp(0.92, 1.0, p2).toFixed(4) + ')';

      if (localT >= whipStart) {
        const wp = smootherstep((localT - whipStart) / (cur.duration - whipStart));
        elIntro.style.transform = 'scale(' + lerp(1.0, 2.35, wp).toFixed(4) + ')';
        elIntro.style.opacity = String(1 - wp);
        await drawCinemaFrame(0, 1.0, 0);
        elCinema.style.opacity = String(wp);
        elCinema.style.background = CFG.brand.lightBg || '#f5f2ed';
        elCinemaLightAura.style.opacity = '1';
        elCinemaGlow.style.opacity = '0';
        elBezel.style.borderRadius = '22px';
        elCamRig.style.transform = 'scale(' + lerp(0.84, STUDIO_BASE_SCALE, wp).toFixed(4) + ')';
      } else {
        elIntro.style.transform = 'scale(1)';
      }
    }
    return;
  }

  // ===== ACT 2: FLOATING BEZEL + 120FPS CURSOR + CURSOR-GUIDED CAMERA + SCROLL BLUR =====
  if (cur.type === 'one_take_cinema') {
    elCinema.style.opacity = '1';
    const { srcT, speed } = sampleRamp(localT);
    const scrollVel = sampleScrollVelAtSrc(srcT);
    await drawCinemaFrame(srcT, speed, scrollVel);

    // Render TRUE 120FPS native cursor + bronze click ripple!
    const cp = sampleCursorAtSrc(srcT);
    const cx = cp.x * (W / SW);
    const cy = cp.y * (H / SH);
    const isClick = Boolean(cp.click);
    const curScale = isClick ? 0.84 : 1.0;
    const targetSrc = isClick ? CFG.cursorClickUri : CFG.cursorNormalUri;
    if (elNativeCursor.getAttribute('src') !== targetSrc) elNativeCursor.setAttribute('src', targetSrc);
    elNativeCursor.style.transform =
      'translate3d(' + cx.toFixed(2) + 'px,' + cy.toFixed(2) + 'px,0) translate(-18.7px,-16.2px) scale(' + curScale.toFixed(3) + ')';

    // Active ripple within 0.36s after any click
    let ripActive = null;
    for (let r = ripples.length - 1; r >= 0; r--) {
      const dtR = srcT - ripples[r].t;
      if (dtR >= 0 && dtR <= 0.36) {
        ripActive = { x: ripples[r].x * (W / SW), y: ripples[r].y * (H / SH), p: dtR / 0.36 };
        break;
      }
    }
    if (ripActive) {
      const rp = easeOutCubic(ripActive.p);
      elNativeRipple.style.opacity = ((1 - rp) * 0.92).toFixed(3);
      elNativeRipple.style.transform =
        'translate3d(' + ripActive.x.toFixed(1) + 'px,' + ripActive.y.toFixed(1) + 'px,0) translate(-50%,-50%) scale(' + lerp(0.32, 1.62, rp).toFixed(3) + ')';
    } else {
      elNativeRipple.style.opacity = '0';
    }

    const cam = computeCameraAt(localT);
    const darkMix = smootherstep((localT - (themeDarkOutT - 0.20)) / 0.65);
    const bgR = Math.round(lerp(245, 20, darkMix));
    const bgG = Math.round(lerp(242, 17, darkMix));
    const bgB = Math.round(lerp(237, 14, darkMix));
    elCinema.style.background = 'rgb(' + bgR + ',' + bgG + ',' + bgB + ')';
    elCinemaLightAura.style.opacity = String(1 - darkMix);
    elCinemaGlow.style.opacity = String(darkMix * 0.95);

    const shAlpha = lerp(0.22, 0.56, darkMix).toFixed(2);
    const rimR = Math.round(lerp(138, 212, darkMix));
    const rimG = Math.round(lerp(93, 179, darkMix));
    const rimB = Math.round(lerp(50, 137, darkMix));
    const rimA = lerp(0.18, 0.26, darkMix).toFixed(2);
    elBezel.style.boxShadow =
      '0 40px 104px rgba(10,7,4,' + shAlpha + '), 0 0 0 1.5px rgba(' + rimR + ',' + rimG + ',' + rimB + ',' + rimA + ')';

    const flashDt = localT - themeDarkOutT;
    if (flashDt >= -0.06 && flashDt <= 0.48) {
      const fp = clamp((flashDt + 0.06) / 0.54, 0, 1);
      elThemeFlash.style.opacity = String(Math.sin(fp * Math.PI) * 0.48);
    } else {
      elThemeFlash.style.opacity = '0';
    }

    const zoom = Math.max(1.0, cam.zoom);
    const effectiveScale = STUDIO_BASE_SCALE * zoom;
    const zoomAmount = clamp((zoom - 1.0) / 0.18, 0, 1);
    const rawDx = (W / 2 - (cam.x * W / SW)) * 0.62 * zoomAmount;
    const rawDy = (H / 2 - (cam.y * H / SH)) * 0.62 * zoomAmount;
    const maxDx = W * 0.18 * zoomAmount;
    const maxDy = H * 0.18 * zoomAmount;
    const dx = clamp(rawDx, -maxDx, maxDx);
    const dy = clamp(rawDy, -maxDy, maxDy);

    const exitStart = cur.duration - 0.52;
    let exitScale = 1.0, exitTx = 0, exitRotY = 0;
    if (localT > exitStart) {
      const ep = smootherstep((localT - exitStart) / 0.52);
      exitScale = lerp(1.0, 0.70, ep);
      exitTx = lerp(0, -340, ep);
      exitRotY = lerp(0, 16, ep);
      elCinema.style.opacity = String(1 - ep * 0.88);
      elCards.style.opacity = String(ep * 0.92);
      elCardsScrim.style.opacity = '0';
      elBentoHead.style.opacity = '0';
    }

    elBezel.style.borderRadius = '22px';
    elCamRig.style.transform =
      'translate3d(' + exitTx.toFixed(2) + 'px, 0px, 0px) ' +
      'scale(' + (effectiveScale * exitScale).toFixed(5) + ') ' +
      'translate3d(' + dx.toFixed(2) + 'px, ' + dy.toFixed(2) + 'px, 0px) ' +
      'rotateY(' + (cam.rotY + exitRotY).toFixed(3) + 'deg) ' +
      'rotateX(' + cam.rotX.toFixed(3) + 'deg)';

    if (cam.activeBeat && localT <= exitStart) {
      const dt = cam.activeBeat.dt;
      const inP = smootherstep(dt / 0.30);
      const outP = dt > 1.30 ? smootherstep((dt - 1.30) / 0.42) : 0;
      const op = clamp(inP, 0, 1) * (1 - outP);
      const tx = lerp(22, 0, inP) - outP * 14;
      const raw = toFa(cam.activeBeat.word);
      const punct = raw.slice(-1);
      elBeatWord.innerHTML = (punct === '.' || punct === '!' || punct === '؟')
        ? raw.slice(0, -1) + '<span class="accent-dot">' + punct + '</span>'
        : raw;
      elBeatWord.style.opacity = op.toFixed(3);
      elBeatWord.style.transform = 'translate3d(' + tx.toFixed(2) + 'px, ' + lerp(10, 0, inP).toFixed(2) + 'px, 0)';
    }
    return;
  }

  // ===== ACT 3: ALL-FEATURES 3D SHOWCASE + 3x3 BENTO WALL =====
  if (cur.type === 'feature_cards') {
    elCards.style.opacity = '1';
    const n = cardItems.length || 1;
    const bentoDur = Math.min(3.6, cur.bentoDuration || 3.13);
    const carouselDur = Math.max(2.0, cur.duration - bentoDur);
    const step = carouselDur / n;

    if (localT < carouselDur) {
      elBentoHead.style.opacity = '0';
      elCardsScrim.style.opacity = '1';

      const activeIdx = clamp(Math.floor(localT / step), 0, n - 1);
      const activeDt = localT - activeIdx * step;

      cardItems.forEach((c, i) => {
        const dt = localT - i * step;
        if (dt < 0) {
          c.el.style.opacity = '0';
          return;
        }
        c.miniTag.style.opacity = '0';

        if (i === activeIdx) {
          const sp = springPop(dt / 0.42);
          const x = lerp(c.entry.dx, 0, sp);
          const y = lerp(c.entry.dy, 0, sp);
          const rotY = lerp(c.entry.rotY, Math.sin(dt * 1.35) * 1.5, sp);
          const rotZ = lerp(c.entry.rotZ, 0, sp);
          const sc = lerp(0.86, 1.0, sp) + smootherstep(clamp(dt / step, 0, 1)) * 0.022;
          c.el.style.opacity = String(clamp(dt / 0.11, 0, 1));
          c.el.style.zIndex = String(40 + i);
          c.el.style.transform =
            'translate3d(' + x.toFixed(2) + 'px, ' + y.toFixed(2) + 'px, 40px) ' +
            'rotateY(' + rotY.toFixed(2) + 'deg) rotateZ(' + rotZ.toFixed(2) + 'deg) scale(' + sc.toFixed(4) + ')';
          c.dim.style.opacity = '0';
          const sheenP = clamp((dt - 0.10) / 0.56, 0, 1);
          c.sheen.style.transform = 'translateX(' + lerp(-120, 140, smootherstep(sheenP)).toFixed(1) + '%)';
        } else {
          const backRank = activeIdx - i;
          const recP = smootherstep(clamp((localT - (i + 1) * step) / 0.36, 0, 1));
          const side = i % 2 === 0 ? -1 : 1;
          const x = side * (95 + backRank * 55) * recP;
          const y = -28 * backRank * recP;
          const z = -(120 + backRank * 90) * recP;
          const rotY = side * 9 * recP;
          const sc = Math.max(0.72, 1.0 - backRank * 0.08 * recP);
          const op = backRank <= 2 ? lerp(1.0, backRank === 1 ? 0.52 : 0.24, recP) : 0;
          c.el.style.opacity = op.toFixed(3);
          c.el.style.zIndex = String(30 - backRank);
          c.el.style.transform =
            'translate3d(' + x.toFixed(2) + 'px, ' + y.toFixed(2) + 'px, ' + z.toFixed(2) + 'px) ' +
            'rotateY(' + rotY.toFixed(2) + 'deg) scale(' + sc.toFixed(4) + ')';
          c.dim.style.opacity = String(0.55 * recP);
          c.sheen.style.transform = 'translateX(150%)';
        }
      });

      const actCard = cardItems[activeIdx];
      if (actCard) {
        const lp = smootherstep(clamp(activeDt / 0.24, 0, 1));
        elCardsTitle.textContent = toFa(actCard.title);
        elCardsSub.textContent = toFa(actCard.subtitle);
        elCardsTitle.style.opacity = lp.toFixed(3);
        elCardsTitle.style.transform = 'translateY(' + lerp(16, 0, lp).toFixed(1) + 'px)';
        elCardsSub.style.opacity = (lp * 0.92).toFixed(3);
        elCardsSub.style.transform = 'translateY(' + lerp(12, 0, lp).toFixed(1) + 'px)';
        dotEls.forEach((d, idx) => {
          if (idx === activeIdx) d.classList.add('active');
          else d.classList.remove('active');
        });
      }
    } else {
      const bt = localT - carouselDur;
      const fanP = smootherstep(clamp(bt / 0.66, 0, 1));
      const exitP = bt > bentoDur - 0.44 ? smootherstep((bt - (bentoDur - 0.44)) / 0.44) : 0;

      elCardsScrim.style.opacity = String(1 - clamp(bt / 0.24, 0, 1));
      const headOp = smootherstep(clamp((bt - 0.16) / 0.32, 0, 1)) * (1 - exitP);
      elBentoHead.style.opacity = headOp.toFixed(3);
      elBentoHead.style.transform = 'translateX(-50%) translateY(' + lerp(-18, 0, smootherstep(clamp((bt - 0.16) / 0.36, 0, 1))).toFixed(1) + 'px)';

      const wallRotX = lerp(0, 6.2, fanP) * (1 - exitP * 0.5);
      const wallRotY = Math.sin((bt / bentoDur) * Math.PI) * 5.0;
      const wallZoom = lerp(1.0, 1.04, clamp(bt / bentoDur, 0, 1)) * lerp(1.0, 1.38, exitP);

      cardItems.forEach((c, i) => {
        const x = lerp(0, c.gridX, fanP) * wallZoom;
        const y = lerp(0, c.gridY, fanP) * wallZoom;
        const sc = lerp(0.96, c.gridScale, fanP) * wallZoom;
        const cardOp = clamp(fanP * 1.4, 0, 1) * (1 - exitP);
        c.el.style.opacity = cardOp.toFixed(3);
        c.el.style.zIndex = String(20 + i);
        c.el.style.transform =
          'translate3d(' + x.toFixed(2) + 'px, ' + y.toFixed(2) + 'px, 0px) ' +
          'rotateX(' + wallRotX.toFixed(2) + 'deg) rotateY(' + wallRotY.toFixed(2) + 'deg) ' +
          'scale(' + sc.toFixed(4) + ')';
        c.dim.style.opacity = '0.08';
        c.miniTag.style.opacity = String(clamp((bt - 0.25) / 0.30, 0, 1));
        c.sheen.style.transform = 'translateX(150%)';
      });
    }
    return;
  }

  // ===== ACT 4: CHORUS #2 EXACT-TIMED KINETIC CLIMAX =====
  if (cur.type === 'kinetic_climax') {
    elClimax.style.opacity = '1';
    const beats = cur.beats || ['داستانت رو.', 'راحت.', 'زندگی کن.'];
    const edges = (Array.isArray(cur.beatTimes) && cur.beatTimes.length === beats.length + 1)
      ? cur.beatTimes
      : beats.map((_, i) => (i * cur.duration) / beats.length).concat([cur.duration]);

    let idx = beats.length - 1;
    for (let k = 0; k < beats.length; k++) {
      if (localT >= edges[k] && localT < edges[k + 1]) { idx = k; break; }
    }
    const bStart = edges[idx];
    const bDur = Math.max(0.3, edges[idx + 1] - bStart);
    const bt = localT - bStart;
    const bp = clamp(bt / bDur, 0, 1);

    const arcX = lerp(480, -480, smootherstep(bp)) * (idx % 2 === 0 ? 1 : -1);
    const arcY = -195 * Math.sin(bp * Math.PI) - 32;
    const spRot = bp * 210 + idx * 90;
    const spScale = Math.sin(bp * Math.PI) * 1.25;
    elSparkle.style.opacity = String(clamp(Math.sin(bp * Math.PI) * 1.4, 0, 1));
    elSparkle.style.transform =
      'translate(' + arcX.toFixed(1) + 'px, ' + arcY.toFixed(1) + 'px) ' +
      'rotate(' + spRot.toFixed(1) + 'deg) scale(' + spScale.toFixed(3) + ')';

    const ringP = easeOutQuart(clamp(bt / 0.65, 0, 1));
    elClimaxRing.style.opacity = String((1 - ringP) * 0.72);
    elClimaxRing.style.transform = 'scale(' + lerp(0.55, 4.4, ringP).toFixed(3) + ')';

    elClimaxBurst.style.opacity = String(clamp(1 - bt / 0.55, 0, 1) * 0.95);
    elClimaxBurst.style.transform = 'scale(' + lerp(0.85, 1.35, ringP).toFixed(3) + ')';

    const pop = springPop(bt / 0.28);
    const out = bp > 0.80 ? smootherstep((bp - 0.80) / 0.20) : 0;
    const raw = toFa(beats[idx]);
    elClimaxWord.innerHTML = raw.endsWith('.')
      ? raw.slice(0, -1) + '<span style="color:#d4b389">.</span>'
      : raw;
    elClimaxWord.style.opacity = String(clamp(bt / 0.08, 0, 1) * (1 - out));
    elClimaxWord.style.transform = 'scale(' + (lerp(0.72, 1.0, pop) * lerp(1.0, 1.14, out)).toFixed(4) + ')';
    return;
  }

  // ===== ACT 5: BRAND OUTRO + RADIAL-MASKED "LIKE WEEEEEEE DOOOOOOO IT!" TEXTURE =====
  if (cur.type === 'brand_outro') {
    elOutro.style.opacity = '1';
    const pLogo = springPop(localT / 0.48);
    const pBrand = springPop((localT - 0.18) / 0.46);
    const pTag = smootherstep((localT - 0.44) / 0.38);
    const pUrl = smootherstep((localT - 0.72) / 0.40);

    // Vocal texture timing (relative to Act 5 start = 55.296s):
    // 0.65s (55.946s): "LIKE..."
    // 0.90s (56.196s): "WEEEEEEEE..."
    // 1.30s -> 2.15s (56.596s -> 57.446s): "DOOOOOOOOOOOOOOOOOOOOO..."
    // 2.15s (57.446s): HUGE "IT!" slam (500ms earlier + stays luminous!)
    const tLike = Number(cur.lyricStartLocal ?? 0.65);
    const tWe = tLike + 0.25;
    const tDo = tLike + 0.65;
    const tIt = tLike + 1.50;

    // Ease-in-out quintic curve: slow start -> sharp crisp mid whip -> slow silky finish!
    const easeInOutQuint = (x) => {
      const k = clamp(x, 0, 1);
      return k < 0.5 ? 16 * k * k * k * k * k : 1 - Math.pow(-2 * k + 2, 5) / 2;
    };

    let auraScale = lerp(0.74, 1.10, easeOutCubic(localT / cur.duration));
    if (localT >= tIt) {
      const itPop = Math.sin(clamp((localT - tIt) / 0.55, 0, 1) * Math.PI);
      auraScale += itPop * 0.28;
    }
    elOutroAura.style.transform = 'scale(' + auraScale.toFixed(3) + ')';

    // Kinetic Radial-Masked Background Typography — invisible until exact final vocal!
    if (localT >= tLike) {
      const dtV = localT - tLike;
      const wallFadeIn = smootherstep(clamp(dtV / 0.28, 0, 1));
      const wallFadeOut = localT > cur.duration - 0.85 ? 1 - smootherstep((localT - (cur.duration - 0.85)) / 0.85) : 1;
      const baseOp = localT >= tIt ? 0.26 : 0.19;
      elOutroLyricWall.style.opacity = (baseOp * wallFadeIn * wallFadeOut).toFixed(3);
      elOutroLyricWall.style.transform = 'scale(' + lerp(1.04, 1.0, wallFadeIn).toFixed(4) + ')';

      // Build vocal-synced phrase string dynamically!
      let phrase = 'LIKE';
      if (localT >= tWe && localT < tDo) {
        const eCount = 1 + Math.round(clamp((localT - tWe) / (tDo - tWe), 0, 1) * 7);
        phrase = 'LIKE W' + 'E'.repeat(eCount);
      } else if (localT >= tDo && localT < tIt) {
        const oCount = 2 + Math.round(clamp((localT - tDo) / (tIt - tDo), 0, 1) * 14);
        phrase = 'LIKE WEEEEEE D' + 'O'.repeat(oCount);
      } else if (localT >= tIt) {
        phrase = 'LIKE WEEEEEE DOOOOOOOOOOOOO IT!';
      }

      const repeatStr = (phrase + '   ·   ').repeat(4);
      outroLyricRows.forEach((r) => {
        if (r.el.textContent !== repeatStr) r.el.textContent = repeatStr;
        const drift = r.dir * (dtV * 44 + (r.idx % 3) * 38);
        r.el.style.transform = 'translate3d(' + drift.toFixed(1) + 'px, 0px, 0px)';
      });

      // Giant outer-flank "IT!" slam 500ms earlier, stays high-opacity with single luminous stroke orbit!
      if (localT >= tIt) {
        const itDt = localT - tIt;
        const itIn = springPop(clamp(itDt / 0.34, 0, 1));
        const opIn = clamp(itDt / 0.06, 0, 1);
        elOutroBigIt.style.opacity = (0.94 * opIn).toFixed(3);
        elOutroBigIt.style.transform = 'scale(' + lerp(0.84, 1.04, itIn).toFixed(4) + ')';

        // Single slow -> fast -> slow luminous stroke sweep around IT! glyphs + glossy bloom
        const sweepRaw = clamp((itDt - 0.03) / 1.42, 0, 1);
        const sweepP = easeInOutQuint(sweepRaw);
        const dashOffset = lerp(240, -1120, sweepP);
        const sweepActive = sweepRaw > 0 && sweepRaw < 1;
        const beamEnv = sweepActive ? Math.pow(Math.sin(sweepP * Math.PI), 0.65) : 0;
        const haloOp = (beamEnv * 0.98).toFixed(3);
        const coreOp = (beamEnv * 1.00).toFixed(3);
        for (let k = 0; k < elItStrokeHalos.length; k++) {
          elItStrokeHalos[k].setAttribute('stroke-dashoffset', dashOffset.toFixed(1));
          elItStrokeHalos[k].setAttribute('opacity', haloOp);
        }
        for (let k = 0; k < elItStrokeCores.length; k++) {
          elItStrokeCores[k].setAttribute('stroke-dashoffset', dashOffset.toFixed(1));
          elItStrokeCores[k].setAttribute('opacity', coreOp);
        }
      } else {
        elOutroBigIt.style.opacity = '0';
        for (let k = 0; k < elItStrokeHalos.length; k++) elItStrokeHalos[k].setAttribute('opacity', '0');
        for (let k = 0; k < elItStrokeCores.length; k++) elItStrokeCores[k].setAttribute('opacity', '0');
      }
    } else {
      elOutroLyricWall.style.opacity = '0';
      elOutroBigIt.style.opacity = '0';
      for (let k = 0; k < elItStrokeHalos.length; k++) elItStrokeHalos[k].setAttribute('opacity', '0');
      for (let k = 0; k < elItStrokeCores.length; k++) elItStrokeCores[k].setAttribute('opacity', '0');
    }

    if (elOutroLogoWrap) {
      elOutroLogoWrap.style.opacity = String(easeOutCubic(localT / 0.22));
      elOutroLogoWrap.style.transform = 'scale(' + lerp(0.70, 1.0, pLogo).toFixed(4) + ')';
      const shP = clamp((localT - 0.45) / 0.72, 0, 1);
      if (elOutroSheen) {
        elOutroSheen.style.transform = 'translateX(' + lerp(-140, 160, smootherstep(shP)).toFixed(1) + '%)';
      }
    }
    elOutroBrand.style.opacity = String(easeOutCubic((localT - 0.16) / 0.24));
    elOutroBrand.style.transform = 'translateY(' + lerp(24, 0, pBrand).toFixed(1) + 'px)';
    elOutroTag.style.opacity = String(pTag);
    elOutroTag.style.transform = 'translateY(' + lerp(16, 0, pTag).toFixed(1) + 'px)';
    elOutroUrl.style.opacity = String(pUrl);
    elOutroUrl.style.transform = 'translateY(' + lerp(12, 0, pUrl).toFixed(1) + 'px)';

    if (localT > cur.duration - 0.85) {
      elFadeTail.style.opacity = String(smootherstep((localT - (cur.duration - 0.85)) / 0.85));
    }
  }
};
</script>
</body>
</html>`;
}

export async function renderStoryboard({
  projectConfig,
  projectDir,
  storyboard,
  fps = 120,
  width = 1920,
  height = 1080,
  outFile = null,
  useMusic = true,
  musicPath = null,
  saveQaFrames = false,
}) {
  const cacheDir = path.join(projectDir, '.cache');
  const journeyMp4 = path.join(cacheDir, 'journey.mp4');
  const markersPath = path.join(cacheDir, 'markers.json');

  if (!fs.existsSync(journeyMp4) || !fs.existsSync(markersPath)) {
    throw new Error(
      `فایل ضبط تک‌برداشت (${journeyMp4}) یا مارکرها (${markersPath}) پیدا نشد.\n` +
      `ابتدا ضبط را انجام دهید:\n  node cli.mjs record`,
    );
  }

  const meta = JSON.parse(fs.readFileSync(markersPath, 'utf8'));
  const extractFps = Math.min(60, Math.max(24, Number(meta.fps) || 60));
  const framesDir = path.join(os.tmpdir(), `vs18-frames-${Date.now()}`);

  console.log(`\n🎞️  استخراج فریم‌های 1080p واقعی از journey.mp4 (${meta.duration}s @ ${extractFps}fps)...`);
  const totalExtracted = extractJourneyFrames(journeyMp4, framesDir, extractFps);
  console.log(`   ✅ ${totalExtracted} فریم واقعی آماده شد (${meta.markers?.length || 0} مارکر · ${(meta.cursorTrack || []).length} نقطه‌ی کرسر 120fps).`);

  const introActCfg = storyboard.acts.find((a) => a.type === 'curiosity_zigzag');
  const introDur = Number(introActCfg?.duration) || 4.17;
  const targetDrop2 = Number(storyboard.act2EndTargetSec) || 37.266;

  const rampPlan = buildSpeedRampPlan(meta.markers || [], meta.duration, {
    introDuration: introDur,
    targetAct2EndGlobalSec: targetDrop2,
  });
  console.log(
    `   🎵 قفل چندنقطه‌ای روی موزیک: ` +
    rampPlan.anchors.map((a) => `${a.id}@${(introDur + a.outT).toFixed(2)}s`).join(' -> '),
  );

  const frameBaseUrl = pathToFileURL(framesDir).href.replace(/\/?$/, '/');
  let resolvedCards = (meta.cards || [])
    .filter((c) => c.file && fs.existsSync(path.join(cacheDir, c.file)))
    .map((c) => ({
      ...c,
      url: pathToFileURL(path.join(cacheDir, c.file)).href,
    }));
  if (resolvedCards.length === 0) {
    const fallbackMarkers = (rampPlan.mappedMarkers || []).filter((m) => m.id !== 'home' && m.id !== 'theme_zoom').slice(0, 6);
    resolvedCards = fallbackMarkers.map((m) => {
      const idx = Math.max(1, Math.min(totalExtracted, Math.round((m.t + 0.4) * extractFps) + 1));
      return {
        id: m.id,
        title: m.cardLabel || m.beatWord || m.id,
        subtitle: '',
        url: `${frameBaseUrl}f_${String(idx).padStart(5, '0')}.jpg`,
      };
    });
  }

  const acts = storyboard.acts.map((a) => {
    if (a.type === 'one_take_cinema') {
      return { ...a, duration: rampPlan.outDuration };
    }
    if (a.type === 'feature_cards') {
      // Lock Act 3's total duration so Act 4 starts RIGHT on Chorus #2 ("If you want it!" @ 50.296s)!
      const fixedDur = Number(a.duration) || 13.03;
      const bento = Number(a.bentoDuration) || 3.13;
      return { ...a, duration: fixedDur, bentoDuration: bento };
    }
    return { ...a };
  });
  const effectiveStoryboard = { ...storyboard, acts };

  const fontAbs = projectConfig.fontRel && projectConfig.publicDir
    ? path.join(projectConfig.publicDir, projectConfig.fontRel)
    : null;
  const iconAbs = projectConfig.iconRel && projectConfig.publicDir
    ? path.join(projectConfig.publicDir, projectConfig.iconRel)
    : null;
  const fontDataUri = fontAbs && fs.existsSync(fontAbs)
    ? `data:font/woff2;base64,${fs.readFileSync(fontAbs).toString('base64')}`
    : '';
  const iconDataUri = iconAbs && fs.existsSync(iconAbs)
    ? `data:image/png;base64,${fs.readFileSync(iconAbs).toString('base64')}`
    : '';
  const cursorNormalUri = toDataUri(path.join(STUDIO_ROOT, 'assets', 'cursor-normal.png'));
  const cursorClickUri = toDataUri(path.join(STUDIO_ROOT, 'assets', 'cursor-click.png'));

  const stageHtml = buildStageHTML({
    width,
    height,
    srcWidth: meta.width || 1920,
    srcHeight: meta.height || 1080,
    brand: projectConfig.brand || {},
    fontDataUri,
    iconDataUri,
    cursorNormalUri,
    cursorClickUri,
    storyboard: effectiveStoryboard,
    rampPlan,
    cursorTrack: meta.cursorTrack || [],
    clickRipples: meta.clickRipples || [],
    scrollTrack: meta.scrollTrack || [],
    cards: resolvedCards,
    totalFrames: totalExtracted,
    extractFps,
    frameBaseUrl,
  });
  const stageHtmlPath = path.join(framesDir, 'stage.html');
  fs.writeFileSync(stageHtmlPath, stageHtml, 'utf8');
  const stageUrl = pathToFileURL(stageHtmlPath).href;

  const outDir = path.join(projectDir, 'output');
  fs.mkdirSync(outDir, { recursive: true });
  const finalOut = outFile || path.join(outDir, `${storyboard.id || 'bookzi-trailer-v18'}.mp4`);
  const rawOut = path.join(os.tmpdir(), `vs18-raw-${Date.now()}.mp4`);
  const qaDir = path.join(outDir, 'qa-frames');
  if (saveQaFrames) fs.mkdirSync(qaDir, { recursive: true });

  const totalDuration = acts.reduce((sum, a) => sum + a.duration, 0);
  const totalOutFrames = Math.ceil(totalDuration * fps);

  const browser = await launchHeadlessChrome({ width, height, dpr: 1, profileName: `vs-comp-${projectConfig.id}` });
  try {
    const { cdp } = browser;
    await cdp.send('Page.navigate', { url: stageUrl });
    await new Promise((r) => setTimeout(r, 750));
    await cdp.send('Runtime.evaluate', { expression: 'document.fonts ? document.fonts.ready : Promise.resolve()', awaitPromise: true });
    await cdp.send('Runtime.evaluate', { expression: 'window.preloadStaticAssets ? window.preloadStaticAssets() : Promise.resolve()', awaitPromise: true });

    console.log(`\n🎬 شروع رندر سینمایی v18.0 (${totalDuration.toFixed(2)}s · ${width}×${height} @ ${fps}fps · ${totalOutFrames} فریم)...`);
    console.log(`   🃏 تعداد کارت‌های فیچر 1080p در اکت ۳: ${resolvedCards.length} فیچر واقعی`);

    const ff = spawn('ffmpeg', [
      '-y', '-loglevel', 'error',
      '-f', 'image2pipe', '-vcodec', 'mjpeg', '-r', String(fps), '-i', '-',
      '-c:v', 'libx264', '-preset', 'fast', '-crf', '16', '-pix_fmt', 'yuv420p',
      '-movflags', '+faststart',
      rawOut,
    ], { stdio: ['pipe', 'ignore', 'pipe'] });

    let ffErr = '';
    ff.stderr.on('data', (d) => (ffErr += d.toString()));

    const qaSampleTimes = saveQaFrames
      ? Array.from({ length: 14 }, (_, idx) => Number(((idx + 0.5) * (totalDuration / 14)).toFixed(2)))
      : [];
    const savedQa = new Set();
    const tRenderStart = Date.now();

    for (let i = 0; i < totalOutFrames; i++) {
      const t = i / fps;
      await cdp.send('Runtime.evaluate', {
        expression: `window.renderAtTime(${t.toFixed(5)})`,
        awaitPromise: true,
      });
      const { data } = await cdp.send('Page.captureScreenshot', {
        format: 'jpeg',
        quality: 92,
        optimizeForSpeed: true,
      });
      const buf = Buffer.from(data, 'base64');
      if (!ff.stdin.write(buf)) {
        await new Promise((r) => ff.stdin.once('drain', r));
      }

      if (saveQaFrames) {
        for (let qIdx = 0; qIdx < qaSampleTimes.length; qIdx++) {
          if (!savedQa.has(qIdx) && Math.abs(t - qaSampleTimes[qIdx]) <= 0.6 / fps + 0.08) {
            savedQa.add(qIdx);
            fs.writeFileSync(path.join(qaDir, `qa_${String(qIdx + 1).padStart(2, '0')}_${t.toFixed(1)}s.jpg`), buf);
          }
        }
      }

      if (i % 15 === 0 || i === totalOutFrames - 1) {
        const done = i + 1;
        const pct = ((done / totalOutFrames) * 100).toFixed(1);
        const elapsedSec = Math.max(0.1, (Date.now() - tRenderStart) / 1000);
        const rate = done / elapsedSec;
        const etaSec = Math.max(0, Math.round((totalOutFrames - done) / Math.max(0.1, rate)));
        const etaM = Math.floor(etaSec / 60);
        const etaS = String(etaSec % 60).padStart(2, '0');
        process.stdout.write(`\r   ⏳ رندر ${fps}fps: ${pct}% (${done}/${totalOutFrames}) · ${rate.toFixed(1)} f/s · باقی‌مانده: ${etaM}m ${etaS}s   `);
      }
    }
    console.log('');

    ff.stdin.end();
    await new Promise((resolve, reject) => {
      ff.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`FFmpeg encode failed: ${ffErr}`))));
    });

    const sfxEvents = [];
    let actStart = 0;
    let musicRampSec = 0;
    for (const act of acts) {
      if (act.type === 'curiosity_zigzag') {
        for (const w of act.words || []) {
          sfxEvents.push({ time: actStart + w.t, type: w.sfx || 'bubble', vol: 0.78 });
        }
        const snapT = act.snapAt || 2.25;
        sfxEvents.push({ time: actStart + snapT, type: 'pop', vol: 0.92 });
        sfxEvents.push({ time: actStart + snapT + 0.64, type: 'clink', vol: 0.85 });
        sfxEvents.push({ time: actStart + act.duration - 0.55, type: 'riser', dur: 0.52, vol: 0.75 });
        sfxEvents.push({ time: actStart + act.duration - 0.20, type: 'whoosh', vol: 1.0 });
        musicRampSec = actStart + act.duration;
      } else if (act.type === 'one_take_cinema') {
        for (const m of rampPlan.mappedMarkers) {
          if (m.sfx) sfxEvents.push({ time: actStart + m.outT, type: m.sfx, vol: 0.90 });
        }
        sfxEvents.push({ time: Math.max(actStart, actStart + act.duration - 0.42), type: 'whoosh_deep', dur: 0.52, vol: 0.92 });
      } else if (act.type === 'feature_cards') {
        const n = Math.max(1, resolvedCards.length);
        const bentoDur = Math.min(3.6, act.bentoDuration || 3.13);
        const carouselDur = Math.max(2.0, act.duration - bentoDur);
        const step = carouselDur / n;
        for (let k = 0; k < n; k++) {
          sfxEvents.push({ time: actStart + k * step, type: 'card_fly', vol: 0.86 });
        }
        sfxEvents.push({ time: actStart + carouselDur, type: 'bento_reveal', vol: 0.96 });
        sfxEvents.push({ time: actStart + act.duration - 0.35, type: 'whoosh', dur: 0.35, vol: 0.92 });
      } else if (act.type === 'kinetic_climax') {
        const beats = act.beats || ['داستانت رو.', 'راحت.', 'زندگی کن.'];
        const edges = (Array.isArray(curBeatTimes(act)) && curBeatTimes(act).length === beats.length + 1)
          ? curBeatTimes(act)
          : beats.map((_, i) => (i * act.duration) / beats.length);
        beats.forEach((_, idx) => {
          sfxEvents.push({ time: actStart + edges[idx], type: idx === beats.length - 1 ? 'impact' : 'sparkle', vol: 1.0 });
        });
      } else if (act.type === 'brand_outro') {
        sfxEvents.push({ time: actStart + 0.04, type: 'chime', vol: 0.98 });
        // Crisp sub impact right on the giant final "IT!" slam (500ms earlier)
        const tIt = Number(act.lyricStartLocal ?? 0.65) + 1.50;
        sfxEvents.push({ time: actStart + tIt, type: 'impact', vol: 0.95 });
      }
      actStart += act.duration;
    }

    const mapSrcToOut = (srcT) => {
      const lut = rampPlan.srcLut;
      if (!lut || lut.length < 2) return srcT;
      for (let i = 0; i < lut.length - 1; i++) {
        if (srcT >= lut[i] && srcT <= lut[i + 1]) {
          const frac = (srcT - lut[i]) / Math.max(1e-6, lut[i + 1] - lut[i]);
          return ((i + frac) / (lut.length - 1)) * rampPlan.outDuration;
        }
      }
      return rampPlan.outDuration;
    };
    let cinemaStart = 0;
    for (const a of acts) {
      if (a.type === 'one_take_cinema') break;
      cinemaStart += a.duration;
    }
    const appAudioClips = (meta.audioClips || []).map((clip) => ({
      ...clip,
      timeSec: typeof clip.pinGlobalSec === 'number'
        ? Number(clip.pinGlobalSec.toFixed(3))
        : Number((cinemaStart + mapSrcToOut(clip.timeSec)).toFixed(3)),
    }));
    if (appAudioClips.length > 0) {
      console.log(`🔊 همگام‌سازی ${appAudioClips.length} کلیپ تلفظ واقعی با فیلتر Low-Pass و ریورب:`, appAudioClips.map((c) => `${c.label}@${c.timeSec}s`));
    }

    console.log('🔊 میکس و مستر صوتی نهایی (Foley + تلفظ + Underwater Low-Pass & Reverb Ducking)...');
    await masterAndMux({
      rawVideoPath: rawOut,
      outVideoPath: finalOut,
      duration: totalDuration,
      sfxEvents,
      appAudioClips,
      musicPath,
      useMusic,
      musicVolume: storyboard.musicVolume ?? 0.45,
      musicStart: storyboard.musicStart ?? 0,
      musicDelaySec: 0,
      musicRampSec,
    });

    console.log(`\n🎉 تریلر نهایی سینمایی v18 آماده شد: ${finalOut}`);
    return { outFile: finalOut, duration: totalDuration, frames: totalOutFrames, qaDir: saveQaFrames ? qaDir : null };
  } finally {
    browser.close();
    fs.rmSync(framesDir, { recursive: true, force: true });
    if (fs.existsSync(rawOut)) fs.rmSync(rawOut, { force: true });
  }
}

function curBeatTimes(act) {
  return act.beatTimes;
}
