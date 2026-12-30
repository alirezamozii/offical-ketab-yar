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
import { fileURLToPath, pathToFileURL } from 'node:url';
import { launchHeadlessChrome } from './recorder.mjs';
import { masterAndMux } from './audio.mjs';
import {
  createMasterVideoPipe,
  extractFramesLossless,
  getOutputExtension,
  getCodecLabel,
  exportPreviewMp4,
} from './media-codec.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const STUDIO_ROOT = path.resolve(__dirname, '..');

function toDataUri(filePath) {
  if (!fs.existsSync(filePath)) return '';
  return `data:image/png;base64,${fs.readFileSync(filePath).toString('base64')}`;
}

// Frame extraction now handled by core/media-codec.mjs (extractFramesLossless)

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
  srcPixelWidth,
  srcPixelHeight,
  brand,
  fontDataUri,
  iconDataUri,
  cursorNormalUri,
  cursorClickUri,
  cursorLightNormalUri,
  cursorLightClickUri,
  storyboard,
  rampPlan,
  cursorTrack,
  clickRipples,
  scrollTrack,
  cards,
  totalFrames,
  extractFps,
  frameBaseUrl,
  lbFrameCount = 0,
  lbFrameBaseUrl = '',
  lbVelocityTrack = [],
  lbPodiumRatio = 0.78,
}) {
  const safeData = JSON.stringify({
    width,
    height,
    srcWidth,
    srcHeight,
    srcPixelWidth: srcPixelWidth || srcWidth,
    srcPixelHeight: srcPixelHeight || srcHeight,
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
    lbFrameCount,
    lbFrameBaseUrl,
    lbVelocityTrack,
    lbPodiumRatio,
    cursorNormalUri,
    cursorClickUri,
    cursorLightNormalUri,
    cursorLightClickUri,
  }).replace(/<\/script/gi, '<\\/script');

  const fontFaceCss = fontDataUri
    ? `@font-face { font-family: 'Vazirmatn'; src: url('${fontDataUri}') format('woff2'); font-weight: 100 900; font-display: block; }`
    : '';

  const cardsActCfg = storyboard.acts.find((a) => a.type === 'feature_cards') || {};
  const bentoHeadlineHtml = cardsActCfg.bentoHeadlineHtml || 'یه دنیای کامل برای <span>عاشقان کتاب</span>';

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
/* Bold luxurious ribbon curve strictly BEHIND text (z-index: 1) */
#intro-svg {
  position: absolute; inset: 0; width: ${width}px; height: ${height}px; overflow: visible;
  z-index: 1; opacity: 0.72;
}
#intro-words {
  position: absolute; inset: 0; width: ${width}px; height: ${height}px;
  z-index: 6;
}
.zig-word {
  position: absolute; transform: translate(-50%, -50%);
  color: #160d07;
  font-weight: 900; letter-spacing: -0.028em; white-space: nowrap;
  z-index: 8;
  text-shadow: 0 4px 22px rgba(250,245,238,0.92), 0 1px 0 rgba(255,252,247,0.85);
  will-change: transform, opacity;
}
.zig-word.accent-grad {
  background: linear-gradient(110deg, #3c2b1e 0%, #6d523a 52%, #a2805b 100%);
  -webkit-background-clip: text;
  background-clip: text;
  -webkit-text-fill-color: transparent;
  color: #6d523a;
  filter: drop-shadow(0 6px 20px rgba(109,82,58,0.20));
  text-shadow: none;
}
.zig-dot {
  position: absolute; width: 15px; height: 15px; border-radius: 999px;
  background: linear-gradient(135deg, #b8956a 0%, #6d523a 100%);
  z-index: 2;
  transform: translate(-50%, -50%) scale(0);
  box-shadow: 0 0 0 9px rgba(138, 105, 73, 0.16), 0 4px 12px rgba(60, 43, 30, 0.22);
}
#intro-punch-wrap {
  position: absolute; inset: 0; display: flex; flex-direction: column;
  align-items: center; justify-content: center; gap: 22px; z-index: 10;
  opacity: 0; will-change: transform, opacity;
}
#intro-punch-1 {
  font-size: 112px; font-weight: 900; color: #140c06;
  letter-spacing: -0.032em; line-height: 1.12;
  text-shadow: 0 10px 34px rgba(120,74,30,0.12);
}
#intro-punch-2 {
  font-size: 62px; font-weight: 900;
  background: linear-gradient(105deg, #3a291c 0%, #6d523a 54%, #9e7c58 100%);
  -webkit-background-clip: text;
  background-clip: text;
  -webkit-text-fill-color: transparent;
  color: #6d523a;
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
.native-cursor-img {
  position: absolute; top: 0; left: 0; width: 52px; height: 52px;
  pointer-events: none; z-index: 35;
  transform-origin: 18.7px 16.2px;
  transform: translate3d(960px, 540px, 0) translate(-18.7px, -16.2px);
  will-change: transform, opacity;
}
#native-cursor-light {
  filter: drop-shadow(0 0 1.2px rgba(205,184,154,0.55)) drop-shadow(0 6px 14px rgba(20,14,8,0.28));
  opacity: 1;
}
#native-cursor-dark {
  filter: drop-shadow(0 0 1.5px rgba(184,149,106,0.42)) drop-shadow(0 7px 16px rgba(10,8,6,0.55));
  opacity: 0;
}

#beat-hit-layer {
  position: absolute; inset: 0; pointer-events: none; z-index: 45;
  display: flex; align-items: flex-end; justify-content: flex-start;
  padding: 0 64px 48px 64px;
}
#beat-hit-word,
#lb-climb-caption {
  font-size: 48px; font-weight: 900; letter-spacing: -0.025em; line-height: 1.15;
  color: ${brand.darkFg || '#f4ede3'};
  text-shadow: 0 8px 34px rgba(10,8,6,0.92), 0 2px 12px rgba(10,8,6,0.75);
  background: linear-gradient(90deg, rgba(16,13,10,0.0) 0%, rgba(16,13,10,0.62) 18%, rgba(16,13,10,0.78) 100%);
  padding: 10px 26px 12px 34px;
  border-right: 4px solid ${brand.darkAccent || '#d4b389'};
  border-radius: 14px 4px 4px 14px;
  opacity: 0; will-change: transform, opacity;
}
#beat-hit-word .accent-dot,
#lb-climb-caption .accent-dot {
  color: ${brand.darkAccent || '#d4b389'};
}
#lb-climb-caption {
  position: fixed; right: 64px; bottom: 48px; z-index: 110;
  pointer-events: none; direction: rtl; white-space: nowrap;
  transform: translate3d(22px, 10px, 0);
}
#lb-hero-stage {
  position: absolute; inset: 0; z-index: 48;
  perspective: 1450px;
  perspective-origin: 50% 60%;
  overflow: hidden;
  opacity: 0;
  pointer-events: none;
  background: transparent;
  will-change: opacity;
}
#lb-stage-backdrop {
  position: absolute; inset: 0; pointer-events: none; opacity: 0;
  background: radial-gradient(circle at 50% 56%, #221b15 0%, #120f0c 72%, #0a0806 100%);
  will-change: opacity;
}
#lb-camera-3d {
  position: absolute; left: 50%; top: 50%;
  width: ${width}px; height: ${height}px;
  margin-left: ${-width / 2}px; margin-top: ${-height / 2}px;
  transform-origin: 50% 58%;
  transform-style: preserve-3d;
  will-change: transform;
}
#lb-frame-shell {
  position: relative; width: ${width}px; height: ${height}px;
  overflow: hidden;
  border-radius: 34px;
  border: 2.3px solid rgba(212,179,137,0.36);
  background: #14110e;
  box-shadow: 0 44px 120px rgba(0,0,0,0.72);
  will-change: border-radius, border-color;
}
#lb-hero-canvas {
  display: block; width: ${width}px; height: ${height}px;
}
#lb-blur-canvas {
  position: absolute; inset: 0;
  display: block; width: ${width}px; height: ${height}px;
  filter: url(#vs-lb-motion-blur);
  opacity: 0;
  pointer-events: none;
  -webkit-mask-image:
    radial-gradient(ellipse 68% 42% at 50% 50%, rgba(0,0,0,0) 0%, rgba(0,0,0,0) 52%, rgba(0,0,0,0.58) 78%, rgba(0,0,0,0.96) 100%);
  mask-image:
    radial-gradient(ellipse 68% 42% at 50% 50%, rgba(0,0,0,0) 0%, rgba(0,0,0,0) 52%, rgba(0,0,0,0.58) 78%, rgba(0,0,0,0.96) 100%);
  will-change: opacity;
}
#lb-speed-vignette {
  position: absolute; inset: 0; pointer-events: none; opacity: 0;
  background:
    linear-gradient(to bottom, rgba(10,8,6,0.52) 0%, rgba(10,8,6,0) 20%, rgba(10,8,6,0) 80%, rgba(10,8,6,0.52) 100%),
    radial-gradient(ellipse 74% 58% at 50% 50%, rgba(212,179,137,0) 58%, rgba(10,8,6,0.44) 100%);
  will-change: opacity;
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
/* Atmospheric repeating LIKE WEEEEEE DOOOOOO background wall — clearly visible around perimeter! */
#outro-lyric-wall {
  position: absolute; inset: -40px; z-index: 2; pointer-events: none;
  display: flex; flex-direction: column; justify-content: space-between;
  padding: 16px 0;
  direction: ltr;
  mix-blend-mode: soft-light;
  filter: blur(1.0px);
  opacity: 0;
  -webkit-mask-image: radial-gradient(ellipse 35% 43% at 50% 50%, rgba(0,0,0,0) 0%, rgba(0,0,0,0.05) 45%, rgba(0,0,0,0.68) 72%, rgba(0,0,0,1) 96%);
  mask-image: radial-gradient(ellipse 35% 43% at 50% 50%, rgba(0,0,0,0) 0%, rgba(0,0,0,0.05) 45%, rgba(0,0,0,0.68) 72%, rgba(0,0,0,1) 96%);
  will-change: opacity, transform, filter;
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
  color: rgba(235, 206, 168, 0.92);
  text-align: center;
  will-change: transform;
}
.lyric-row.alt {
  color: rgba(186, 148, 104, 0.78);
  font-size: 100px;
}
/* Moody, darker smoked-bronze stacked DO (above) -> IT! (below) harmonized seamlessly with the lyric wall */
#outro-big-it-layer {
  position: absolute; inset: 0; z-index: 5; pointer-events: none;
  display: flex; align-items: center; justify-content: space-between;
  padding: 0 128px 0 58px;
  direction: ltr;
  -webkit-mask-image: radial-gradient(ellipse 31% 45% at 50% 50%, rgba(0,0,0,0) 0%, rgba(0,0,0,0.12) 48%, rgba(0,0,0,0.92) 78%, rgba(0,0,0,1) 100%);
  mask-image: radial-gradient(ellipse 31% 45% at 50% 50%, rgba(0,0,0,0) 0%, rgba(0,0,0,0.12) 48%, rgba(0,0,0,0.92) 78%, rgba(0,0,0,1) 100%);
}
.big-stack {
  display: flex; flex-direction: column; align-items: center; justify-content: center;
  width: 440px; text-align: center;
  gap: 0; line-height: 0.84;
  overflow: visible;
}
.big-do-word, .big-it-word {
  display: block;
  width: 100%;
  text-align: center;
  font-family: 'Segoe UI', 'Impact', system-ui, sans-serif;
  font-weight: 900; font-style: italic;
  letter-spacing: -0.045em;
  padding: 0 0.14em 0.04em 0.14em;
  overflow: visible;
  background: linear-gradient(180deg, #a68256 0%, #6b4e31 52%, #352314 100%);
  -webkit-background-clip: text;
  background-clip: text;
  -webkit-text-fill-color: transparent;
  color: #6b4e31;
  filter: drop-shadow(0 10px 28px rgba(10,7,4,0.82)) drop-shadow(0 0 22px rgba(166,130,86,0.16));
  opacity: 0;
  will-change: transform, opacity;
}
.big-do-word { font-size: 248px; }
.big-it-word { font-size: 296px; margin-top: -2px; }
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
    <filter id="vs-lb-motion-blur" x="-4%" y="-10%" width="108%" height="120%">
      <feGaussianBlur id="vs-lb-blur-node" in="SourceGraphic" stdDeviation="0,0" />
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
            <stop offset="0%" stop-color="#5a422e" stop-opacity="0.32" />
            <stop offset="52%" stop-color="#876647" stop-opacity="0.88" />
            <stop offset="100%" stop-color="#b8956a" stop-opacity="0.76" />
          </linearGradient>
        </defs>
        <path id="zig-path-glow" fill="none" stroke="#a68562" stroke-width="20" stroke-linecap="round" stroke-linejoin="round" opacity="0.16" />
        <path id="zig-path" fill="none" stroke="url(#zigGrad)" stroke-width="7.5" stroke-linecap="round" stroke-linejoin="round" />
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
        <canvas id="one-take-canvas" width="${srcPixelWidth || width}" height="${srcPixelHeight || height}"></canvas>
        <div id="browser-sheen"></div>
        <div id="theme-flash"></div>
        <div id="native-ripple"></div>
        <img id="native-cursor-light" class="native-cursor-img" src="${cursorLightNormalUri || cursorNormalUri}" alt="" />
        <img id="native-cursor-dark" class="native-cursor-img" src="${cursorNormalUri}" alt="" />
      </div>
    </div>
  </div>
  <div id="beat-hit-layer"><div id="beat-hit-word"></div></div>

  <!-- ACT 3: ALL-FEATURES 3D SHOWCASE + BENTO WALL -->
  <div id="act-cards" class="act">
    <div id="cards-ambient-glow"></div>
    <div id="bento-headline">${bentoHeadlineHtml}</div>
    <div id="cards-stage"></div>
    <div id="lb-hero-stage">
      <div id="lb-stage-backdrop"></div>
      <div id="lb-camera-3d">
        <div id="lb-frame-shell">
          <canvas id="lb-hero-canvas" width="${srcPixelWidth || width}" height="${srcPixelHeight || height}"></canvas>
          <canvas id="lb-blur-canvas" width="${srcPixelWidth || width}" height="${srcPixelHeight || height}"></canvas>
          <div id="lb-speed-vignette"></div>
        </div>
      </div>
    </div>
    <div id="lb-climb-caption">برای برنده شدن بیشتر تلاش کن<span class="accent-dot">.</span></div>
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
      <div class="big-stack">
        <div class="big-do-word">DO</div>
        <div class="big-it-word">IT!</div>
      </div>
      <div class="big-stack">
        <div class="big-do-word">DO</div>
        <div class="big-it-word">IT!</div>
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
  return CFG.frameBaseUrl + 'f_' + String(safe).padStart(5, '0') + '.png';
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
const CW = canvas.width, CH = canvas.height;
const ctx = canvas.getContext('2d', { alpha: false });
ctx.imageSmoothingEnabled = true;
ctx.imageSmoothingQuality = 'high';
const blurNode = document.getElementById('vs-scroll-blur-node');

const lbCanvas = document.getElementById('lb-hero-canvas');
const lbCtx = lbCanvas ? lbCanvas.getContext('2d', { alpha: false }) : null;
if (lbCtx) { lbCtx.imageSmoothingEnabled = true; lbCtx.imageSmoothingQuality = 'high'; }
const lbBlurCanvas = document.getElementById('lb-blur-canvas');
const lbBlurCtx = lbBlurCanvas ? lbBlurCanvas.getContext('2d', { alpha: false }) : null;
if (lbBlurCtx) { lbBlurCtx.imageSmoothingEnabled = true; lbBlurCtx.imageSmoothingQuality = 'high'; }
const lbBlurNode = document.getElementById('vs-lb-blur-node');

const lbImgCache = new Map();
function loadLbImage(idx) {
  if (!CFG.lbFrameCount || !CFG.lbFrameBaseUrl) return Promise.resolve(null);
  const safe = clamp(idx, 1, CFG.lbFrameCount);
  if (lbImgCache.has(safe)) return lbImgCache.get(safe);
  const p = new Promise((resolve) => {
    const im = new Image();
    im.decoding = 'async';
    im.onload = () => {
      if (im.decode) im.decode().then(() => resolve(im)).catch(() => resolve(im));
      else resolve(im);
    };
    im.onerror = () => resolve(null);
    im.src = CFG.lbFrameBaseUrl + 'f_' + String(safe).padStart(5, '0') + '.png';
  });
  lbImgCache.set(safe, p);
  if (lbImgCache.size > 24) {
    const oldest = lbImgCache.keys().next().value;
    lbImgCache.delete(oldest);
  }
  return p;
}

let lastLbDrawn = -1;
async function drawLeaderboardFrame(lbIdx, velNorm) {
  if (!lbCtx || !CFG.lbFrameCount) return;
  const safe = clamp(lbIdx, 1, CFG.lbFrameCount);
  loadLbImage(safe + 1);
  loadLbImage(safe + 2);
  loadLbImage(safe + 3);
  if (safe !== lastLbDrawn) {
    lastLbDrawn = safe;
    const im = await loadLbImage(safe);
    if (im) {
      lbCtx.drawImage(im, 0, 0, lbCanvas.width, lbCanvas.height);
      if (lbBlurCtx) lbBlurCtx.drawImage(im, 0, 0, lbBlurCanvas.width, lbBlurCanvas.height);
    }
  }
  const vBlur = velNorm > 0.08 ? clamp((velNorm - 0.08) * 8.6, 0, 8.2) : 0;
  if (lbBlurNode) lbBlurNode.setAttribute('stdDeviation', '0,' + vBlur.toFixed(2));
  if (lbBlurCanvas) lbBlurCanvas.style.opacity = vBlur > 0.2 ? clamp(velNorm * 0.90, 0, 0.86).toFixed(3) : '0';
}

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

  const vBlur = scrollVel > 220 ? clamp((scrollVel - 220) / 240, 0, 8.5) : 0;
  if (vBlur > 0.22) {
    blurNode.setAttribute('stdDeviation', '0,' + vBlur.toFixed(2));
    canvas.style.filter = 'url(#vs-scroll-blur)';
  } else {
    canvas.style.filter = 'none';
  }

  if (speed > 1.85 && i0 > 1 && i0 < CFG.totalFrames) {
    const key = 'b_' + i0;
    if (key === lastDrawnKey) return;
    lastDrawnKey = key;
    const [imPrev, imCur] = await Promise.all([
      loadDecodedImage(i0 - 1),
      loadDecodedImage(i0),
    ]);
    ctx.globalAlpha = 1.0;
    if (imPrev) ctx.drawImage(imPrev, 0, 0, CW, CH);
    if (imCur) { ctx.globalAlpha = 0.78; ctx.drawImage(imCur, 0, 0, CW, CH); }
    ctx.globalAlpha = 1.0;
  } else {
    const idx = frac >= 0.5 ? i1 : i0;
    const key = 's_' + idx;
    if (key === lastDrawnKey) return;
    lastDrawnKey = key;
    const im = await loadDecodedImage(idx);
    if (im) { ctx.globalAlpha = 1.0; ctx.drawImage(im, 0, 0, CW, CH); }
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
    if (w.accent) el.classList.add('accent-grad');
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
  const pathGlowEl = document.getElementById('zig-path-glow');
  pathEl.setAttribute('d', dPath);
  if (pathGlowEl) pathGlowEl.setAttribute('d', dPath);
  zigPathLen = Math.max(1, pathEl.getTotalLength());
  pathEl.style.strokeDasharray = zigPathLen;
  pathEl.style.strokeDashoffset = zigPathLen;
  if (pathGlowEl) {
    pathGlowEl.style.strokeDasharray = zigPathLen;
    pathGlowEl.style.strokeDashoffset = zigPathLen;
  }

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
  // Symmetric, non-colliding alternating entries so Card 1 -> Card 2 feels identical to Cards 2 -> 3 -> 4 -> 5
  const entries = [
    { dx: 1080, dy: -70, rotY: -20, rotZ: 3.5 },
    { dx: 1080, dy: 80, rotY: -20, rotZ: -3.5 },
    { dx: -1080, dy: 80, rotY: 20, rotZ: 3.5 },
    { dx: 1080, dy: -80, rotY: -20, rotZ: -3.5 },
    { dx: -1080, dy: -70, rotY: 20, rotZ: 3.5 },
    { dx: 0, dy: 640, rotY: 0, rotZ: 0 },
    { dx: 1080, dy: -60, rotY: -18, rotZ: 3.5 },
    { dx: -1080, dy: 80, rotY: 18, rotZ: -3.5 },
    { dx: 0, dy: 640, rotY: 0, rotZ: 0 },
  ];

  const total = list.length;
  const cols = total <= 4 ? 2 : 3;
  const rows = Math.ceil(total / cols);
  const gridCardScale = total === 6 ? 0.445 : (cols === 3 ? 0.405 : 0.55);
  const cellW = cols === 3 ? 592 : 740;
  const cellH = rows === 3 ? 328 : 378;
  const gridOffsetY = rows === 2 ? 128 : 86;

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
    const itemsInRow = (row === rows - 1 && total % cols !== 0) ? (total % cols) : cols;
    const gx = (col - (itemsInRow - 1) / 2) * cellW;
    const gy = (row - (rows - 1) / 2) * cellH + gridOffsetY;

    cardItems.push({
      id: c.id || '',
      el: card,
      img,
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
  const imgs = Array.from(document.querySelectorAll('#act-cards img, #act-outro img, .native-cursor-img'));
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
const elNativeCursorLight = document.getElementById('native-cursor-light');
const elNativeCursorDark = document.getElementById('native-cursor-dark');
const elNativeRipple = document.getElementById('native-ripple');
const elZigPath = document.getElementById('zig-path');
const elZigPathGlow = document.getElementById('zig-path-glow');
const elStudioVignette = document.getElementById('studio-vignette');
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
const elOutroBigDoEls = Array.from(document.querySelectorAll('.big-do-word'));
const elOutroBigItEls = Array.from(document.querySelectorAll('.big-it-word'));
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
  if (elStudioVignette) elStudioVignette.style.background = 'radial-gradient(ellipse at 50% 48%, rgba(0,0,0,0) 62%, rgba(12,9,6,0.22) 100%)';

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
      const drawP = smootherstep(localT / (snapT * 0.85));
      const dashOff = (zigPathLen * (1 - drawP)).toFixed(1);
      elZigPath.style.strokeDashoffset = dashOff;
      if (elZigPathGlow) elZigPathGlow.style.strokeDashoffset = dashOff;

      zigWordEls.forEach((w) => {
        const dt = localT - w.t;
        const a = easeOutCubic(dt / 0.28);
        const s = lerp(0.86, 1.0, springPop(dt / 0.42));
        const yOff = lerp(26, 0, smootherstep(dt / 0.38));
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
      const fadeOutGroup = 1 - smootherstep((localT - snapT) / 0.18);
      elIntroGroup.style.opacity = String(fadeOutGroup);
      elIntroGroup.style.transform = 'scale(' + lerp(1.022, 0.90, 1 - fadeOutGroup).toFixed(4) + ')';

      const punchStart = snapT + 0.16;
      const p1 = springPop((localT - punchStart) / 0.44);
      const p2 = springPop((localT - (punchStart + 0.56)) / 0.44);
      elPunchWrap.style.opacity = localT >= punchStart ? '1' : '0';
      elPunch1.style.opacity = String(easeOutCubic((localT - punchStart) / 0.18));
      elPunch1.style.transform = 'scale(' + lerp(0.84, 1.0, p1).toFixed(4) + ')';
      elPunch2.style.opacity = String(easeOutCubic((localT - (punchStart + 0.56)) / 0.20));
      elPunch2.style.transform = 'translateY(' + lerp(26, 0, smootherstep((localT - (punchStart + 0.56)) / 0.38)).toFixed(1) + 'px) scale(' + lerp(0.92, 1.0, p2).toFixed(4) + ')';

      if (localT >= whipStart) {
        const wp = smootherstep((localT - whipStart) / (cur.duration - whipStart));
        elIntro.style.transform = 'scale(' + lerp(1.0, 2.35, wp).toFixed(4) + ')';
        elIntro.style.opacity = String(1 - wp);
        await drawCinemaFrame(0, 1.0, 0);
        const c0 = curPts[0] || { x: SW / 2, y: SH / 2 };
        const initCurTf = 'translate3d(' + (c0.x * W / SW).toFixed(2) + 'px,' + (c0.y * H / SH).toFixed(2) + 'px,0) translate(-18.7px,-16.2px) scale(1)';
        if (elNativeCursorLight) { elNativeCursorLight.style.transform = initCurTf; elNativeCursorLight.style.opacity = '1'; }
        if (elNativeCursorDark) { elNativeCursorDark.style.transform = initCurTf; elNativeCursorDark.style.opacity = '0'; }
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

    // Render TRUE 120FPS dual-theme native cursors + bronze click ripple!
    const cp = sampleCursorAtSrc(srcT);
    const cx = cp.x * (W / SW);
    const cy = cp.y * (H / SH);
    const isClick = Boolean(cp.click);
    const curScale = isClick ? 0.84 : 1.0;
    const curTf = 'translate3d(' + cx.toFixed(2) + 'px,' + cy.toFixed(2) + 'px,0) translate(-18.7px,-16.2px) scale(' + curScale.toFixed(3) + ')';
    const targetDarkSrc = isClick ? CFG.cursorClickUri : CFG.cursorNormalUri;
    const targetLightSrc = isClick ? (CFG.cursorLightClickUri || CFG.cursorClickUri) : (CFG.cursorLightNormalUri || CFG.cursorNormalUri);
    if (elNativeCursorDark) {
      if (elNativeCursorDark.getAttribute('src') !== targetDarkSrc) elNativeCursorDark.setAttribute('src', targetDarkSrc);
      elNativeCursorDark.style.transform = curTf;
    }
    if (elNativeCursorLight) {
      if (elNativeCursorLight.getAttribute('src') !== targetLightSrc) elNativeCursorLight.setAttribute('src', targetLightSrc);
      elNativeCursorLight.style.transform = curTf;
    }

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

    // Crossfade user's ACTUAL light-mode (black) & dark-mode (cream) cursor PNGs in lockstep with theme switch!
    if (elNativeCursorLight) elNativeCursorLight.style.opacity = (1 - darkMix).toFixed(3);
    if (elNativeCursorDark) elNativeCursorDark.style.opacity = darkMix.toFixed(3);
    const glowR = Math.round(lerp(138, 212, darkMix));
    const glowG = Math.round(lerp(93, 179, darkMix));
    const glowB = Math.round(lerp(50, 137, darkMix));
    elNativeRipple.style.borderColor = 'rgba(' + glowR + ',' + glowG + ',' + glowB + ',0.95)';
    elNativeRipple.style.background = 'rgba(' + glowR + ',' + glowG + ',' + glowB + ',0.22)';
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

    const diveAmt = clamp((scrollVel - 260) / 1400, 0, 1);
    const diveScale = 1.0 + diveAmt * 0.056;
    const diveRotX = diveAmt * 4.4;
    if (elStudioVignette) {
      elStudioVignette.style.background =
        'radial-gradient(ellipse at 50% 48%, rgba(0,0,0,0) ' + Math.round(lerp(62, 46, diveAmt)) + '%, rgba(10,7,4,' + lerp(0.22, 0.44, diveAmt).toFixed(2) + ') 100%)';
    }

    elBezel.style.borderRadius = '22px';
    elCamRig.style.transform =
      'translate3d(' + exitTx.toFixed(2) + 'px, 0px, 0px) ' +
      'scale(' + (effectiveScale * diveScale * exitScale).toFixed(5) + ') ' +
      'translate3d(' + dx.toFixed(2) + 'px, ' + dy.toFixed(2) + 'px, 0px) ' +
      'rotateY(' + (cam.rotY + exitRotY).toFixed(3) + 'deg) ' +
      'rotateX(' + (cam.rotX + diveRotX).toFixed(3) + 'deg)';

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

    const lbWeight = Number(cur.leaderboardWeight || 7.45);
    const weights = cardItems.map((c) => (c.id === 'leaderboard' ? lbWeight : 1.0));
    const totalWeight = weights.reduce((s, w) => s + w, 0) || 1;
    const slots = [];
    let accT = 0;
    for (let i = 0; i < n; i++) {
      const dur = (weights[i] / totalWeight) * carouselDur;
      slots.push({ start: accT, end: accT + dur, dur });
      accT += dur;
    }
    const elLbCap = document.getElementById('lb-climb-caption');
    const elLbHeroStage = document.getElementById('lb-hero-stage');
    const elLbBackdrop = document.getElementById('lb-stage-backdrop');
    const elLbCam3d = document.getElementById('lb-camera-3d');
    const elLbShell = document.getElementById('lb-frame-shell');
    const elLbSpeedVig = document.getElementById('lb-speed-vignette');
    if (elLbHeroStage) elLbHeroStage.style.opacity = '0';
    if (elLbBackdrop) elLbBackdrop.style.opacity = '0';
    if (elLbCap) elLbCap.style.opacity = '0';

    if (localT < carouselDur) {
      elBentoHead.style.opacity = '0';
      elCardsScrim.style.opacity = '1';

      let activeIdx = n - 1;
      for (let i = 0; i < n; i++) {
        if (localT >= slots[i].start && localT < slots[i].end) { activeIdx = i; break; }
      }
      const activeSlot = slots[activeIdx];
      const activeDt = localT - activeSlot.start;
      const isLbActive = cardItems[activeIdx]?.id === 'leaderboard' && CFG.lbFrameCount > 0;

      if (isLbActive && elLbHeroStage && elLbCam3d && elLbShell) {
        const lbCard = cardItems[activeIdx];
        const flyP = springPop(clamp(activeDt / 0.58, 0, 1));
        const expandP = smootherstep(clamp((activeDt - 0.95) / 0.90, 0, 1));
        const lbOutP = activeDt > activeSlot.dur - 0.24
          ? smootherstep(clamp((activeDt - (activeSlot.dur - 0.24)) / 0.24, 0, 1))
          : 0;

        elLbHeroStage.style.opacity = String(clamp(activeDt / 0.14, 0, 1));
        if (elLbBackdrop) {
          elLbBackdrop.style.opacity = (expandP * (1 - lbOutP * 0.20)).toFixed(3);
        }

        const climbStartDt = Math.min(1.25, activeSlot.dur * 0.22);
        // Finish the full climb slightly BEFORE the slot exit fade so the podium is never cut off.
        const climbSpan = Math.max(0.8, activeSlot.dur - climbStartDt - 0.14);
        const climbNorm = activeDt <= climbStartDt ? 0 : clamp((activeDt - climbStartDt) / climbSpan, 0, 1);
        const lbP = activeDt <= climbStartDt ? 0.01 : lerp(0.045, 1.0, climbNorm);
        const lIdx = Math.max(1, Math.min(CFG.lbFrameCount, Math.round(1 + lbP * (CFG.lbFrameCount - 1))));
        const velArr = CFG.lbVelocityTrack || [];
        const rawVel = (activeDt <= climbStartDt || !velArr.length)
          ? 0
          : Number(velArr[Math.min(velArr.length - 1, lIdx - 1)] || 0);

        await drawLeaderboardFrame(lIdx, rawVel * expandP);

        const cardScale = 0.646;
        const cardEntryX = lerp(lbCard.entry.dx, 0, flyP);
        const cardEntryY = lerp(lbCard.entry.dy - 46, -46, flyP);
        const cardEntryScale = lerp(cardScale * 0.86, cardScale, flyP) + smootherstep(clamp(activeDt / 1.25, 0, 1)) * 0.012;

        const podiumAt = clamp(Number(CFG.lbPodiumRatio || 0.78), 0.55, 0.90);
        const flattenP = smootherstep(clamp((lbP - (podiumAt - 0.24)) / 0.24, 0, 1));
        const fullRotX = (18.5 + rawVel * 2.5) * (1 - flattenP);
        const fullRotY = Math.sin(climbNorm * Math.PI * 1.1) * 2.2 * (1 - flattenP);
        const fullScale = (1.0 + (0.105 * smootherstep(clamp(climbNorm / 0.22, 0, 1)) + 0.022 * rawVel) * (1 - flattenP)) * lerp(1.0, 0.97, lbOutP);
        const fullY = -14 * (1 - flattenP);

        const curX = lerp(cardEntryX, 0, expandP);
        const curY = lerp(cardEntryY, fullY, expandP);
        const curZ = lerp(40, 0, expandP);
        const curScale = lerp(cardEntryScale, fullScale, expandP);
        const curRotX = lerp(0, fullRotX, expandP);
        const curRotY = lerp(0, fullRotY, expandP);

        elLbShell.style.borderRadius = lerp(34, 0, expandP).toFixed(1) + 'px';
        elLbShell.style.borderColor = 'rgba(212,179,137,' + lerp(0.38, 0, expandP).toFixed(3) + ')';
        elLbCam3d.style.transform =
          'translate3d(' + curX.toFixed(2) + 'px, ' + curY.toFixed(2) + 'px, ' + curZ.toFixed(1) + 'px) ' +
          'rotateX(' + curRotX.toFixed(2) + 'deg) ' +
          'rotateY(' + curRotY.toFixed(2) + 'deg) ' +
          'scale(' + curScale.toFixed(4) + ')';

        if (elLbSpeedVig) {
          elLbSpeedVig.style.opacity = clamp(rawVel * 0.92 * expandP, 0, 0.84).toFixed(3);
        }
        if (elLbCap) {
          // Caption appears ONLY after the current user has actually reached the #3 podium, never mid-climb.
          const capStart = podiumAt + 0.005;
          const cp = lbP >= capStart ? smootherstep(clamp((lbP - capStart) / 0.10, 0, 1)) : 0;
          elLbCap.style.opacity = (cp * (1 - lbOutP)).toFixed(3);
          elLbCap.style.transform = 'translate3d(' + lerp(22, 0, cp).toFixed(1) + 'px, ' + lerp(10, 0, cp).toFixed(1) + 'px, 0)';
        }
      }

      cardItems.forEach((c, i) => {
        const sl = slots[i];
        const dt = localT - sl.start;
        if (dt < 0) {
          c.el.style.opacity = '0';
          return;
        }
        c.miniTag.style.opacity = '0';

        if (isLbActive && c.id === 'leaderboard') {
          c.el.style.opacity = '0';
          return;
        }

        if (i === activeIdx) {
          const sp = springPop(dt / 0.52);
          const x = lerp(c.entry.dx, 0, sp);
          const y = lerp(c.entry.dy, 0, sp);
          const rotY = lerp(c.entry.rotY, Math.sin(dt * 1.35) * 1.5, sp);
          const rotZ = lerp(c.entry.rotZ, 0, sp);
          const sc = lerp(0.86, 1.0, sp) + smootherstep(clamp(dt / sl.dur, 0, 1)) * 0.022;
          c.el.style.opacity = String(clamp(dt / 0.11, 0, 1));
          c.el.style.zIndex = String(40 + i);
          c.el.style.filter = 'none';
          c.el.style.borderRadius = '22px';
          c.el.style.transform =
            'translate3d(' + x.toFixed(2) + 'px, ' + y.toFixed(2) + 'px, 40px) ' +
            'rotateY(' + rotY.toFixed(2) + 'deg) rotateZ(' + rotZ.toFixed(2) + 'deg) scale(' + sc.toFixed(4) + ')';
          if (c.img) { c.img.style.transform = 'none'; c.img.style.filter = 'none'; }
          c.dim.style.opacity = '0';
          const sheenP = clamp((dt - 0.10) / 0.56, 0, 1);
          c.sheen.style.transform = 'translateX(' + lerp(-120, 140, smootherstep(sheenP)).toFixed(1) + '%)';
        } else {
          const backRank = activeIdx - i;
          const recP = smootherstep(clamp((localT - sl.end) / 0.36, 0, 1));
          const side = i % 2 === 0 ? -1 : 1;
          const endRotY = Math.sin(sl.dur * 1.35) * 1.5;
          const targetX = side * (95 + backRank * 55);
          const targetY = -28 * backRank;
          const targetZ = -(120 + backRank * 90);
          const targetRotY = side * 9;
          const targetSc = Math.max(0.72, 1.0 - backRank * 0.08);
          const x = lerp(0, targetX, recP);
          const y = lerp(0, targetY, recP);
          const z = lerp(40, targetZ, recP);
          const rotY = lerp(endRotY, targetRotY, recP);
          const sc = lerp(1.022, targetSc, recP);
          const baseOp = backRank <= 2 ? lerp(1.0, backRank === 1 ? 0.52 : 0.24, recP) : 0;
          const lbFade = isLbActive ? (1 - smootherstep(clamp((activeDt - 0.95) / 0.70, 0, 1))) : 1;
          c.el.style.opacity = (baseOp * lbFade).toFixed(3);
          c.el.style.zIndex = String(30 - backRank);
          c.el.style.filter = 'none';
          c.el.style.transform =
            'translate3d(' + x.toFixed(2) + 'px, ' + y.toFixed(2) + 'px, ' + z.toFixed(2) + 'px) ' +
            'rotateY(' + rotY.toFixed(2) + 'deg) scale(' + sc.toFixed(4) + ')';
          c.dim.style.opacity = String(0.55 * recP);
          c.sheen.style.transform = 'translateX(150%)';
        }
      });

      const actCard = cardItems[activeIdx];
      if (actCard) {
        const lp = smootherstep(clamp(activeDt / 0.28, 0, 1));
        if (actCard.id === 'leaderboard') {
          elCardsTitle.textContent = toFa('رفاقت و رقابت');
          elCardsSub.textContent = toFa('از رتبه‌ی ۱۰۰ بالا بیا و جایگاهت رو رو سکوی برترین‌ها بگیر');
          const scrimFade = 1 - smootherstep(clamp((activeDt - 1.15) / 0.50, 0, 1));
          elCardsScrim.style.opacity = scrimFade.toFixed(3);
        } else {
          elCardsTitle.textContent = toFa(actCard.title);
          elCardsSub.textContent = toFa(actCard.subtitle);
        }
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
      if (elLbHeroStage) elLbHeroStage.style.opacity = '0';
      if (elLbBackdrop) elLbBackdrop.style.opacity = '0';
      if (elLbCap) elLbCap.style.opacity = '0';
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
        c.el.style.filter = 'none';
        c.el.style.transform =
          'translate3d(' + x.toFixed(2) + 'px, ' + y.toFixed(2) + 'px, 0px) ' +
          'rotateX(' + wallRotX.toFixed(2) + 'deg) rotateY(' + wallRotY.toFixed(2) + 'deg) ' +
          'scale(' + sc.toFixed(4) + ')';
        c.dim.style.opacity = '0.08';
        c.miniTag.style.opacity = String(clamp((bt - 0.25) / 0.30, 0, 1));
        c.sheen.style.transform = 'translateX(150%)';
        if (c.img) { c.img.style.transform = 'none'; c.img.style.filter = 'none'; }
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

    // Verified directly from rendered trailer audio (Act 5 starts at 55.296s):
    //  tLike = 0.55s  (55.85s): "Like we..."
    //  tWe   = 0.78s  (56.08s): "WEEEEEE..."
    //  tDo   = 1.05s  (56.35s): "DOOOOO..." -> Stacked champagne-gold-bronze DO slams in FIRST!
    //  tIt   = 1.88s  (57.18s): "IT!"       -> Stacked champagne-gold-bronze IT! slams in RIGHT BELOW DO!
    const tLike = Number(cur.lyricStartLocal ?? 0.55);
    const tWe = Number(cur.weLocal ?? 0.78);
    const tDo = Number(cur.doLocal ?? 1.05);
    const tIt = Number(cur.itLocal ?? 1.88);

    let auraScale = lerp(0.74, 1.12, easeOutCubic(localT / cur.duration));
    if (localT >= tDo && localT < tIt) {
      auraScale += Math.sin(clamp((localT - tDo) / 0.35, 0, 1) * Math.PI) * 0.14;
    } else if (localT >= tIt) {
      auraScale += Math.sin(clamp((localT - tIt) / 0.44, 0, 1) * Math.PI) * 0.26;
    }
    elOutroAura.style.transform = 'scale(' + auraScale.toFixed(3) + ')';

    if (localT >= tLike) {
      const dtV = localT - tLike;
      const wallFadeIn = smootherstep(clamp(dtV / 0.24, 0, 1));
      const wallFadeOut = localT > cur.duration - 1.15 ? 1 - smootherstep((localT - (cur.duration - 1.15)) / 0.95) : 1;
      // Keep the LIKE WEEEEEE DOOOOOO background wall clearly visible & alive throughout!
      const recedeP = localT >= tDo ? smootherstep(clamp((localT - tDo) / 0.45, 0, 1)) : 0;
      const baseOp = lerp(0.27, 0.19, recedeP);
      elOutroLyricWall.style.opacity = (baseOp * wallFadeIn * wallFadeOut).toFixed(3);
      elOutroLyricWall.style.filter = 'blur(' + lerp(0.75, 1.55, recedeP).toFixed(2) + 'px)';
      elOutroLyricWall.style.transform = 'scale(' + lerp(1.03, 1.0, wallFadeIn).toFixed(4) + ')';

      let phrase = 'LIKE';
      if (localT >= tWe && localT < tDo) {
        const eCount = 1 + Math.round(clamp((localT - tWe) / Math.max(0.08, tDo - tWe), 0, 1) * 7);
        phrase = 'LIKE W' + 'E'.repeat(eCount);
      } else if (localT >= tDo && localT < tIt) {
        const oCount = 2 + Math.round(clamp((localT - tDo) / Math.max(0.1, tIt - tDo), 0, 1) * 14);
        phrase = 'LIKE WEEEEEE D' + 'O'.repeat(oCount);
      } else if (localT >= tIt) {
        phrase = 'LIKE WEEEEEE DOOOOOOOOOOOOO IT!';
      }

      const repeatStr = (phrase + '   ·   ').repeat(4);
      outroLyricRows.forEach((r) => {
        if (r.el.textContent !== repeatStr) r.el.textContent = repeatStr;
        const drift = r.dir * (dtV * 40 + (r.idx % 3) * 34);
        r.el.style.transform = 'translate3d(' + drift.toFixed(1) + 'px, 0px, 0px)';
      });

      const tailOut = localT > cur.duration - 1.1 ? 1 - smootherstep((localT - (cur.duration - 1.1)) / 0.9) : 1;

      if (localT >= tDo) {
        const doDt = localT - tDo;
        const doPop = springPop(clamp(doDt / 0.42, 0, 1));
        elOutroBigDoEls.forEach((el) => {
          el.style.opacity = (0.48 * clamp(doDt / 0.12, 0, 1) * tailOut).toFixed(3);
          el.style.transform = 'translateY(' + lerp(-32, 0, doPop).toFixed(1) + 'px) scale(' + lerp(0.82, 1.0, doPop).toFixed(4) + ')';
        });
      } else {
        elOutroBigDoEls.forEach((el) => { el.style.opacity = '0'; });
      }

      if (localT >= tIt) {
        const itDt = localT - tIt;
        const itPop = springPop(clamp(itDt / 0.40, 0, 1));
        elOutroBigItEls.forEach((el) => {
          el.style.opacity = (0.58 * clamp(itDt / 0.10, 0, 1) * tailOut).toFixed(3);
          el.style.transform = 'translateY(' + lerp(36, 0, itPop).toFixed(1) + 'px) scale(' + lerp(0.78, 1.0, itPop).toFixed(4) + ')';
        });
      } else {
        elOutroBigItEls.forEach((el) => { el.style.opacity = '0'; });
      }
    } else {
      elOutroLyricWall.style.opacity = '0';
      elOutroBigDoEls.forEach((el) => { el.style.opacity = '0'; });
      elOutroBigItEls.forEach((el) => { el.style.opacity = '0'; });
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
  outDpr = 1.333333,
  codec = 'mp4-master',
  previewMp4 = false,
  outFile = null,
  useMusic = true,
  musicPath = null,
  saveQaFrames = false,
  fastPreview = false,
  captureScale = 0.5,
}) {
  const fastScale = Math.max(0.25, Math.min(1, Number(captureScale) || 0.5));
  const cacheDir = path.join(projectDir, '.cache');
  const markersPath = path.join(cacheDir, 'markers.json');
  const journeyMkv = path.join(cacheDir, 'journey.mkv');
  const journeyMp4 = path.join(cacheDir, 'journey.mp4');
  const journeySrc = fs.existsSync(journeyMkv) ? journeyMkv : journeyMp4;

  if (!fs.existsSync(journeySrc) || !fs.existsSync(markersPath)) {
    throw new Error(
      `فایل ضبط تک‌برداشت (${journeySrc}) یا مارکرها (${markersPath}) پیدا نشد.\n` +
      `ابتدا ضبط را انجام دهید:\n  node cli.mjs record`,
    );
  }

  const meta = JSON.parse(fs.readFileSync(markersPath, 'utf8'));
  const extractFps = Math.min(120, Math.max(24, Number(meta.fps) || 120));
  const safeOutDpr = fastPreview ? 1 : Math.max(1, Math.min(2, Number(outDpr) || 1.333333));
  const srcPixelWidth = Number(meta.pixelWidth) || Math.round(((meta.width || 1920) * (meta.dpr || 1)) / 2) * 2;
  const srcPixelHeight = Number(meta.pixelHeight) || Math.round(((meta.height || 1080) * (meta.dpr || 1)) / 2) * 2;
  const framesDir = path.join(os.tmpdir(), `vs22-frames-${Date.now()}`);
  const fastExtractWidth = fastPreview ? Math.max(320, Math.round((width * fastScale) / 2) * 2) : 0;

  console.log(`\n🎞️  استخراج ${fastPreview ? 'سریع کم‌حجم' : 'بدون افت کیفیت'} فریم‌های ${fastPreview ? fastExtractWidth : srcPixelWidth}×${fastPreview ? 'auto' : srcPixelHeight} از ${path.basename(journeySrc)} (${meta.duration}s @ ${extractFps}fps)...`);
  const totalExtracted = extractFramesLossless(journeySrc, framesDir, { maxWidth: fastExtractWidth });
  console.log(`   ✅ ${totalExtracted} فریم نیتیو آماده شد (${meta.markers?.length || 0} مارکر · ${(meta.cursorTrack || []).length} نقطه‌ی کرسر 120fps).`);

  const lbMkv = path.join(cacheDir, 'leaderboard-climb.mkv');
  const lbMp4 = path.join(cacheDir, 'leaderboard-climb.mp4');
  const lbSrc = fs.existsSync(lbMkv) ? lbMkv : lbMp4;
  let lbFrameCount = 0;
  let lbFrameBaseUrl = '';
  let lbFramesDir = null;
  if (fs.existsSync(lbSrc)) {
    lbFramesDir = path.join(os.tmpdir(), `vs22-lb-frames-${Date.now()}`);
    lbFrameCount = extractFramesLossless(lbSrc, lbFramesDir, { maxWidth: fastExtractWidth });
    lbFrameBaseUrl = pathToFileURL(lbFramesDir).href.replace(/\/?$/, '/');
    console.log(`   🏆 ${lbFrameCount} فریم نیتیو ${srcPixelWidth}×${srcPixelHeight} صعود لیدربورد استخراج شد!`);
  }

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
        url: `${frameBaseUrl}f_${String(idx).padStart(5, '0')}.png`,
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
  const cursorLightNormalUri = toDataUri(path.join(STUDIO_ROOT, 'assets', 'cursor-normal - Copy.png'));
  const cursorLightClickUri = toDataUri(path.join(STUDIO_ROOT, 'assets', 'cursor-click - Copy.png'));

  const stageHtml = buildStageHTML({
    width,
    height,
    srcWidth: meta.width || 1920,
    srcHeight: meta.height || 1080,
    srcPixelWidth,
    srcPixelHeight,
    brand: projectConfig.brand || {},
    fontDataUri,
    iconDataUri,
    cursorNormalUri,
    cursorClickUri,
    cursorLightNormalUri,
    cursorLightClickUri,
    storyboard: effectiveStoryboard,
    rampPlan,
    cursorTrack: meta.cursorTrack || [],
    clickRipples: meta.clickRipples || [],
    scrollTrack: meta.scrollTrack || [],
    cards: resolvedCards,
    totalFrames: totalExtracted,
    extractFps,
    frameBaseUrl,
    lbFrameCount,
    lbFrameBaseUrl,
    lbVelocityTrack: Array.isArray(meta.lbClimb?.velocityTrack) ? meta.lbClimb.velocityTrack : [],
    lbPodiumRatio: Number(meta.lbClimb?.podiumReachRatio) || 0.78,
  });
  const stageHtmlPath = path.join(framesDir, 'stage.html');
  fs.writeFileSync(stageHtmlPath, stageHtml, 'utf8');
  const stageUrl = pathToFileURL(stageHtmlPath).href;

  const outDir = path.join(projectDir, 'output');
  fs.mkdirSync(outDir, { recursive: true });
  const outExt = getOutputExtension(codec);
  const outPixelW = fastPreview ? Math.round((width * fastScale) / 2) * 2 : Math.round((width * safeOutDpr) / 2) * 2;
  const outPixelH = fastPreview ? Math.round((height * fastScale) / 2) * 2 : Math.round((height * safeOutDpr) / 2) * 2;
  const resTag = fastPreview ? `FAST-${outPixelW}x${outPixelH}` : (outPixelW >= 3800 ? '4K' : (outPixelW >= 2500 ? '1440p-QHD' : '1080p-HQ'));
  const finalOut = outFile || path.join(outDir, fastPreview
    ? `${storyboard.id || 'bookzi-trailer-v22'}-FASTPREVIEW-${resTag}-${fps}fps-LOW${outExt}`
    : `${storyboard.id || 'bookzi-trailer-v22'}-${resTag}-${fps}fps-MASTER${outExt}`);
  const rawOut = path.join(os.tmpdir(), `vs22-master-raw-${Date.now()}${outExt}`);
  const qaDir = path.join(outDir, 'qa-frames');
  if (saveQaFrames) fs.mkdirSync(qaDir, { recursive: true });

  const totalDuration = acts.reduce((sum, a) => sum + a.duration, 0);
  const totalOutFrames = Math.ceil(totalDuration * fps);

  const browser = await launchHeadlessChrome({ width, height, dpr: fastPreview ? 1 : safeOutDpr, profileName: `vs-comp-${projectConfig.id}`, preferHardwareGpu: true });
  try {
    const { cdp } = browser;
    await cdp.send('Page.navigate', { url: stageUrl });
    await new Promise((r) => setTimeout(r, 750));
    await cdp.send('Runtime.evaluate', { expression: 'document.fonts ? document.fonts.ready : Promise.resolve()', awaitPromise: true });
    await cdp.send('Runtime.evaluate', { expression: 'window.preloadStaticAssets ? window.preloadStaticAssets() : Promise.resolve()', awaitPromise: true });

    console.log(`\n🎬 شروع رندر مستر نیتیو v22.0 (${totalDuration.toFixed(2)}s · ${outPixelW}×${outPixelH} @ ${fps}fps · ${totalOutFrames} فریم)...`);
    console.log(`   🖥️  موتور گرافیکی رندر: ${browser.gpuRenderer}`);
    console.log(`   🎞️ کدک خروجی: ${getCodecLabel(codec)}`);
    console.log(`   🃏 تعداد کارت‌های فیچر نیتیو در اکت ۳: ${resolvedCards.length} فیچر واقعی`);

    const masterPipe = createMasterVideoPipe({ outPath: rawOut, fps, codec, inputFormat: fastPreview ? 'jpeg' : 'png' });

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
      const { data } = await cdp.send('Page.captureScreenshot', fastPreview
        ? {
            format: 'jpeg',
            quality: 55,
            fromSurface: true,
            optimizeForSpeed: true,
            clip: { x: 0, y: 0, width, height, scale: fastScale },
          }
        : {
            format: 'png',
            fromSurface: true,
            optimizeForSpeed: true,
          });
      const buf = Buffer.from(data, 'base64');
      await masterPipe.writeBuffer(buf);

      if (saveQaFrames) {
        for (let qIdx = 0; qIdx < qaSampleTimes.length; qIdx++) {
          if (!savedQa.has(qIdx) && Math.abs(t - qaSampleTimes[qIdx]) <= 0.6 / fps + 0.08) {
            savedQa.add(qIdx);
            fs.writeFileSync(path.join(qaDir, `qa_${String(qIdx + 1).padStart(2, '0')}_${t.toFixed(1)}s.png`), buf);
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
        process.stdout.write(`\r   ⏳ رندر ${outPixelW}×${outPixelH} @ ${fps}fps: ${pct}% (${done}/${totalOutFrames}) · ${rate.toFixed(1)} f/s · باقی‌مانده: ${etaM}m ${etaS}s   `);
      }
    }
    console.log('');
    await masterPipe.finish();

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
          if (!m.sfx) continue;
          if (m.sfx === 'dive_whoosh') {
            sfxEvents.push({ time: actStart + m.outT, type: 'dive_whoosh', dur: Math.max(1.5, Math.min(2.6, m.outHold || 2.1)), vol: 0.96 });
          } else {
            sfxEvents.push({ time: actStart + m.outT, type: m.sfx, vol: 0.90 });
          }
        }
        sfxEvents.push({ time: Math.max(actStart, actStart + act.duration - 0.42), type: 'whoosh_deep', dur: 0.52, vol: 0.92 });
      } else if (act.type === 'feature_cards') {
        const n = Math.max(1, resolvedCards.length);
        const bentoDur = Math.min(3.6, act.bentoDuration || 3.13);
        const carouselDur = Math.max(2.0, act.duration - bentoDur);
        const lbWeight = Number(act.leaderboardWeight || 7.45);
        const weights = resolvedCards.map((c) => (c?.id === 'leaderboard' ? lbWeight : 1.0));
        const totalWeight = weights.reduce((s, w) => s + w, 0) || 1;
        const podiumRatio = Number(meta.lbClimb?.podiumReachRatio) || 0.78;
        let accT = 0;
        for (let k = 0; k < n; k++) {
          const slotDur = (weights[k] / totalWeight) * carouselDur;
          sfxEvents.push({ time: actStart + accT, type: 'card_fly', vol: 0.86 });
          if (resolvedCards[k]?.id === 'leaderboard') {
            const climbStartDt = Math.min(1.25, slotDur * 0.22);
            const climbSpan = Math.max(0.8, slotDur - climbStartDt);
            const podiumHitDt = climbStartDt + ((Math.max(0.05, podiumRatio - 0.045)) / 0.955) * climbSpan;
            sfxEvents.push({ time: actStart + accT + 0.95, type: 'whoosh', dur: 0.45, vol: 0.65 });
            sfxEvents.push({ time: actStart + accT + climbStartDt + 0.15, type: 'riser', dur: Math.max(0.8, climbSpan * 0.42), vol: 0.38 });
            sfxEvents.push({ time: actStart + accT + podiumHitDt, type: 'ding', vol: 0.96 });
          }
          accT += slotDur;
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
        const tDo = Number(act.doLocal ?? 1.05);
        const tIt = Number(act.itLocal ?? 1.88);
        sfxEvents.push({ time: actStart + tDo, type: 'whoosh_deep', dur: 0.48, vol: 0.72 });
        sfxEvents.push({ time: actStart + tIt, type: 'impact', vol: 1.0 });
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
    const diveMarker = rampPlan.mappedMarkers.find((m) => m.id === 'chapter_scroll');
    const diveWindow = diveMarker
      ? { start: cinemaStart + diveMarker.outT, end: cinemaStart + diveMarker.outT + Math.max(1.2, Math.min(2.6, diveMarker.outHold || 2.1)) }
      : null;

    await masterAndMux({
      rawVideoPath: rawOut,
      outVideoPath: finalOut,
      duration: totalDuration,
      sfxEvents,
      appAudioClips,
      diveWindow,
      musicPath,
      useMusic,
      musicVolume: storyboard.musicVolume ?? 0.45,
      musicStart: storyboard.musicStart ?? 0,
      musicDelaySec: 0,
      musicRampSec,
    });

    let previewOut = null;
    if (previewMp4 && !finalOut.toLowerCase().endsWith('.mp4')) {
      previewOut = finalOut.replace(/\.[^.]+$/, '-PREVIEW.mp4');
      console.log(`   📱 ساخت نسخه‌ی پیش‌نمایش سریع: ${path.basename(previewOut)} ...`);
      await exportPreviewMp4(finalOut, previewOut, fps);
    }

    const sizeMB = fs.existsSync(finalOut) ? (fs.statSync(finalOut).size / (1024 * 1024)).toFixed(1) : '?';
    console.log(`\n🎉 مستر نهایی نیتیو v22.0 آماده شد (${sizeMB} MB · آماده برای Adobe Premiere Pro):\n   ${finalOut}`);
    if (previewOut) console.log(`   📱 پیش‌نمایش سریع: ${previewOut}`);
    return { outFile: finalOut, previewOut, duration: totalDuration, frames: totalOutFrames, qaDir: saveQaFrames ? qaDir : null };
  } finally {
    browser.close();
    fs.rmSync(framesDir, { recursive: true, force: true });
    if (lbFramesDir) fs.rmSync(lbFramesDir, { recursive: true, force: true });
    if (fs.existsSync(rawOut)) fs.rmSync(rawOut, { force: true });
  }
}

function curBeatTimes(act) {
  return act.beatTimes;
}
