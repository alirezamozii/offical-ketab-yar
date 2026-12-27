/**
 * Bookzi Video Studio v3.0 — Cinematic Transition Library (14 GPU Transitions)
 * Strictly warm sepia/bronze/cream accents — ZERO foreign blue!
 */

import { clamp01, easeInOutCubic, easeOutExpo, easeInCubic, lerp } from './motion.mjs';

export const TRANSITION_NAMES = [
  'crossfade',
  'circleWave',
  'whipLeft',
  'whipRight',
  'whipUp',
  'zoomThrough',
  'irisReveal',
  'cardFlip',
  'wipeDiag',
  'splitCurtain',
  'blurDissolve',
  'beatFlash',
  'glitchWarm',
  'dipToPaper',
];

/**
 * Render a GPU-composited transition between two HTML layers `fromHtml` and `toHtml` at progress `progress` [0..1].
 */
export function renderTransition(type, fromHtml, toHtml, progress, opts = {}) {
  const p = clamp01(progress);
  const eased = easeInOutCubic(p);

  switch (type) {
    case 'circleWave': {
      // Signature Bookzi Light→Dark circular wave radiating from `originX%, originY%`
      const ox = opts.originX ?? 13.5;
      const oy = opts.originY ?? 4;
      const radiusPct = eased * 155;
      const ringColor = opts.ringColor || 'rgba(213,168,100';
      const showRing = p > 0.01 && p < 0.98;
      const ring = showRing
        ? `<div style="position:absolute;left:${ox}%;top:${oy}%;width:${(radiusPct * 23).toFixed(0)}px;height:${(radiusPct * 23).toFixed(0)}px;transform:translate(-50%,-50%);border-radius:50%;border:3px solid ${ringColor},${((1 - p) * 0.88).toFixed(3)});box-shadow:0 0 44px ${ringColor},${((1 - p) * 0.48).toFixed(3)});pointer-events:none;z-index:30;"></div>`
        : '';
      return `
        <div style="position:relative;width:100%;height:100%;overflow:hidden;">
          <div style="position:absolute;inset:0;">${fromHtml}</div>
          <div style="position:absolute;inset:0;clip-path:circle(${radiusPct.toFixed(2)}% at ${ox}% ${oy}%);">${toHtml}</div>
          ${ring}
        </div>
      `;
    }

    case 'whipLeft':
    case 'whipRight': {
      const dir = type === 'whipLeft' ? -1 : 1;
      const ex = easeInOutCubic(p);
      const blurPx = Math.sin(p * Math.PI) * (opts.blur ?? 8);
      return `
        <div style="position:relative;width:100%;height:100%;overflow:hidden;">
          <div style="position:absolute;inset:0;transform:translate3d(${(ex * 100 * dir).toFixed(2)}%,0,0);filter:blur(${blurPx.toFixed(1)}px);opacity:${(1 - ex * 0.4).toFixed(3)};">${fromHtml}</div>
          <div style="position:absolute;inset:0;transform:translate3d(${((ex - 1) * 100 * dir).toFixed(2)}%,0,0);filter:blur(${blurPx.toFixed(1)}px);">${toHtml}</div>
        </div>
      `;
    }

    case 'whipUp': {
      const ex = easeInOutCubic(p);
      const blurPx = Math.sin(p * Math.PI) * (opts.blur ?? 7);
      return `
        <div style="position:relative;width:100%;height:100%;overflow:hidden;">
          <div style="position:absolute;inset:0;transform:translate3d(0,${(-ex * 100).toFixed(2)}%,0);filter:blur(${blurPx.toFixed(1)}px);">${fromHtml}</div>
          <div style="position:absolute;inset:0;transform:translate3d(0,${((1 - ex) * 100).toFixed(2)}%,0);filter:blur(${blurPx.toFixed(1)}px);">${toHtml}</div>
        </div>
      `;
    }

    case 'zoomThrough': {
      const outScale = 1 + easeInCubic(p) * 0.48;
      const inScale = lerp(0.84, 1, easeOutExpo(p));
      return `
        <div style="position:relative;width:100%;height:100%;overflow:hidden;">
          <div style="position:absolute;inset:0;transform:scale(${outScale.toFixed(4)});opacity:${(1 - eased).toFixed(3)};">${fromHtml}</div>
          <div style="position:absolute;inset:0;transform:scale(${inScale.toFixed(4)});opacity:${eased.toFixed(3)};">${toHtml}</div>
        </div>
      `;
    }

    case 'irisReveal': {
      const ox = opts.originX ?? 50;
      const oy = opts.originY ?? 50;
      const r = easeOutExpo(p) * 145;
      return `
        <div style="position:relative;width:100%;height:100%;overflow:hidden;">
          <div style="position:absolute;inset:0;">${fromHtml}</div>
          <div style="position:absolute;inset:0;clip-path:circle(${r.toFixed(2)}% at ${ox}% ${oy}%);">${toHtml}</div>
        </div>
      `;
    }

    case 'cardFlip': {
      const angle = eased * 180;
      const showBack = angle >= 90;
      const rot = showBack ? angle - 180 : angle;
      return `
        <div style="position:relative;width:100%;height:100%;perspective:1800px;">
          <div style="position:absolute;inset:0;transform:rotateY(${rot.toFixed(2)}deg);backface-visibility:hidden;">
            ${showBack ? toHtml : fromHtml}
          </div>
        </div>
      `;
    }

    case 'wipeDiag': {
      const pct = eased * 145;
      const poly = `polygon(0 0, ${Math.min(145, pct).toFixed(1)}% 0, ${Math.max(0, pct - 35).toFixed(1)}% 100%, 0 100%)`;
      return `
        <div style="position:relative;width:100%;height:100%;overflow:hidden;">
          <div style="position:absolute;inset:0;">${fromHtml}</div>
          <div style="position:absolute;inset:0;clip-path:${poly};">${toHtml}</div>
        </div>
      `;
    }

    case 'splitCurtain': {
      const gap = eased * 50;
      return `
        <div style="position:relative;width:100%;height:100%;overflow:hidden;">
          <div style="position:absolute;inset:0;">${fromHtml}</div>
          <div style="position:absolute;inset:0;clip-path:inset(0 ${(50 - gap).toFixed(2)}% 0 ${(50 - gap).toFixed(2)}%);">${toHtml}</div>
        </div>
      `;
    }

    case 'blurDissolve': {
      const bOut = eased * 18;
      const bIn = (1 - eased) * 18;
      return `
        <div style="position:relative;width:100%;height:100%;overflow:hidden;">
          <div style="position:absolute;inset:0;opacity:${(1 - eased).toFixed(3)};filter:blur(${bOut.toFixed(1)}px);">${fromHtml}</div>
          <div style="position:absolute;inset:0;opacity:${eased.toFixed(3)};filter:blur(${bIn.toFixed(1)}px);">${toHtml}</div>
        </div>
      `;
    }

    case 'dipToPaper': {
      const color = opts.color || '#f1ece3';
      const showTo = p >= 0.5;
      const dipOp = Math.sin(p * Math.PI);
      return `
        <div style="position:relative;width:100%;height:100%;overflow:hidden;">
          <div style="position:absolute;inset:0;">${showTo ? toHtml : fromHtml}</div>
          <div style="position:absolute;inset:0;background:${color};opacity:${dipOp.toFixed(3)};pointer-events:none;"></div>
        </div>
      `;
    }

    case 'glitchWarm': {
      // Tasteful warm sepia-gold offset snap (strictly zero blue/cyan RGB split!)
      const intensity = Math.sin(p * Math.PI);
      const shift = intensity * 18 * Math.sin(p * 42);
      const showTo = p >= 0.5;
      return `
        <div style="position:relative;width:100%;height:100%;overflow:hidden;">
          <div style="position:absolute;inset:0;transform:translate3d(${shift.toFixed(1)}px,0,0);">${showTo ? toHtml : fromHtml}</div>
          <div style="position:absolute;inset:0;background:linear-gradient(90deg,rgba(213,168,100,${(intensity * 0.22).toFixed(3)}),transparent,rgba(135,92,39,${(intensity * 0.18).toFixed(3)}));mix-blend-mode:screen;pointer-events:none;"></div>
        </div>
      `;
    }

    case 'beatFlash': {
      const showTo = p >= 0.45;
      const flash = Math.pow(1 - Math.abs(p - 0.45) / 0.55, 2) * 0.55;
      return `
        <div style="position:relative;width:100%;height:100%;overflow:hidden;">
          <div style="position:absolute;inset:0;">${showTo ? toHtml : fromHtml}</div>
          <div style="position:absolute;inset:0;background:radial-gradient(circle at 50% 50%, rgba(236,216,184,${Math.max(0, flash).toFixed(3)}), transparent 72%);pointer-events:none;"></div>
        </div>
      `;
    }

    case 'crossfade':
    default: {
      return `
        <div style="position:relative;width:100%;height:100%;overflow:hidden;">
          <div style="position:absolute;inset:0;opacity:${(1 - eased).toFixed(3)};">${fromHtml}</div>
          <div style="position:absolute;inset:0;opacity:${eased.toFixed(3)};">${toHtml}</div>
        </div>
      `;
    }
  }
}

/** Standalone warm transition flash opacity helper synchronized with a beat cut */
export function beatFlashEnvelope(localSec, durSec = 0.28, maxOpacity = 0.36) {
  if (localSec < 0 || localSec > durSec) return 0;
  return (1 - localSec / durSec) ** 2 * maxOpacity;
}

/** Build a CSS clip-path string for circular Light→Dark wave transitions on real plates */
export function circleWaveClip(progress, originX = 13.5, originY = 4, maxPct = 155) {
  return `circle(${(easeInOutCubic(clamp01(progress)) * maxPct).toFixed(2)}% at ${originX}% ${originY}%)`;
}
