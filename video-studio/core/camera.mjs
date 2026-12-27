/**
 * Bookzi Video Studio v3.0 — Virtual 3D Camera Rig
 * Gives every screenshot/card smooth Apple/LangEase 3D perspective, dolly zoom,
 * focal-point targeting (focusOnRect), and subtle specular glass sheen.
 */

import { clamp01, lerp, easeInOutCubic, easeOutExpo, springPreset, floatDrift } from './motion.mjs';

export const DEFAULT_CAMERA = {
  tx: 0,
  ty: 0,
  tz: 0,
  rx: 0,
  ry: 0,
  rz: 0,
  scale: 1,
  innerScale: 1,
  innerX: 50,
  innerY: 50,
  sheenPct: -40,
  sheenOpacity: 0,
  opacity: 1,
};

/** Merge partial camera parameters onto defaults */
export function mergeCamera(partial = {}) {
  return { ...DEFAULT_CAMERA, ...partial };
}

/** Blend smoothly between two camera states */
export function lerpCamera(from, to, t, ease = easeInOutCubic) {
  const p = ease(clamp01(t));
  const a = mergeCamera(from);
  const b = mergeCamera(to);
  const out = {};
  for (const key of Object.keys(DEFAULT_CAMERA)) {
    out[key] = lerp(a[key], b[key], p);
  }
  return out;
}

/**
 * Compute inner zoom & origin to smoothly center a real UI element rect inside a plate.
 * `rect` is in plate pixel space (default 1920x1080).
 */
export function focusOnRect(rect, { plateWidth = 1920, plateHeight = 1080, zoom = 1.65, paddingPct = 0 } = {}) {
  const cx = ((rect.x + rect.w * 0.5) / plateWidth) * 100;
  const cy = ((rect.y + rect.h * 0.5) / plateHeight) * 100;
  const clampedX = Math.max(8, Math.min(92, cx + paddingPct));
  const clampedY = Math.max(8, Math.min(92, cy + paddingPct));
  return {
    innerX: Number(clampedX.toFixed(2)),
    innerY: Number(clampedY.toFixed(2)),
    innerScale: Number(zoom.toFixed(4)),
  };
}

/** Studio camera motion presets returning a complete camera state for normalized `t` [0..1] */
export const CAMERA_PRESETS = {
  /** LangEase signature 3D entrance tilt that settles onto a subtle breathing float */
  heroTilt(t, { sec = 0, pulse = 0 } = {}) {
    const enter = springPreset(clamp01(t / 0.36), 'appleCard');
    const drift = floatDrift(sec, 0.72, 6, 4);
    return mergeCamera({
      opacity: clamp01(enter),
      scale: 0.87 + 0.13 * enter + pulse,
      rx: (1 - enter) * 15 + Math.sin(t * Math.PI) * 1.8,
      ry: (1 - enter) * -13 + lerp(4.5, -2.5, t),
      rz: drift.rz * 0.35,
      tx: drift.x * 0.6,
      ty: drift.y * 0.5,
      sheenPct: lerp(-35, 135, clamp01(t / 0.78)),
      sheenOpacity: t < 0.78 ? Math.sin(clamp01(t / 0.78) * Math.PI) * 0.18 : 0,
    });
  },

  /** Smooth dolly push-in towards a real feature card/button */
  pushFocus(t, targetRect = null, { zoom = 1.24, pulse = 0 } = {}) {
    const p = springPreset(t, 'gentle');
    const focus = targetRect ? focusOnRect(targetRect, { zoom }) : { innerX: 50, innerY: 46, innerScale: lerp(1, zoom, p) };
    return mergeCamera({
      scale: 0.98 + 0.06 * p + pulse,
      ry: lerp(-2.5, 2.0, t),
      rx: lerp(2.2, 0.4, p),
      innerX: focus.innerX,
      innerY: focus.innerY,
      innerScale: lerp(1, focus.innerScale, p),
    });
  },

  /** Cinematic lateral drift for gallery/list/leaderboard frames */
  dollyDrift(t, { direction = 1, tiltDeg = 5.5, pulse = 0 } = {}) {
    const p = easeInOutCubic(t);
    return mergeCamera({
      scale: 0.96 + Math.sin(p * Math.PI) * 0.045 + pulse,
      tx: lerp(-34 * direction, 34 * direction, p),
      ry: lerp(tiltDeg * direction, -tiltDeg * direction, p),
      rx: 2.2 - Math.sin(p * Math.PI) * 1.2,
      sheenPct: lerp(-25, 125, p),
      sheenOpacity: 0.11 * Math.sin(p * Math.PI),
    });
  },

  /** Rapid whip-in entrance aligned on a 120 BPM downbeat */
  whipIn(t, { direction = 1, pulse = 0 } = {}) {
    const p = easeOutExpo(clamp01(t / 0.34));
    return mergeCamera({
      opacity: clamp01(p * 1.4),
      tx: (1 - p) * 420 * direction,
      ry: (1 - p) * 18 * direction + lerp(-2, 2, t),
      scale: 0.92 + 0.08 * p + pulse,
    });
  },

  /** Subtle floating card orbit (Quote Studio, single UI card showcase) */
  orbitFloat(t, { sec = 0, maxTiltY = 12, pulse = 0 } = {}) {
    const drift = floatDrift(sec, 0.9, 6, 8);
    return mergeCamera({
      scale: 0.95 + 0.05 * Math.sin(t * Math.PI) + pulse,
      rx: 4.5 + Math.cos(t * Math.PI * 1.2) * 2.4,
      ry: lerp(-maxTiltY, maxTiltY, t),
      rz: drift.rz * 0.5,
      ty: drift.y,
      sheenPct: lerp(-20, 130, t),
      sheenOpacity: 0.16 * Math.sin(t * Math.PI),
    });
  },
};

/** Render CSS 3D transform string from a camera object */
export function cameraToCssTransform(cam) {
  const c = mergeCamera(cam);
  return `translate3d(${c.tx.toFixed(1)}px,${c.ty.toFixed(1)}px,${c.tz.toFixed(1)}px) rotateX(${c.rx.toFixed(2)}deg) rotateY(${c.ry.toFixed(2)}deg) rotateZ(${c.rz.toFixed(2)}deg) scale(${c.scale.toFixed(4)})`;
}

/** Optional soft diagonal glass specular sheen overlay matching Bookzi warm ivory */
export function renderSheenOverlay(cam) {
  const c = mergeCamera(cam);
  if (c.sheenOpacity <= 0.005) return '';
  return `<div style="position:absolute;inset:0;pointer-events:none;z-index:45;opacity:${c.sheenOpacity.toFixed(3)};background:linear-gradient(112deg,transparent ${(c.sheenPct - 18).toFixed(1)}%,rgba(255,249,238,0.65) ${c.sheenPct.toFixed(1)}%,transparent ${(c.sheenPct + 18).toFixed(1)}%);"></div>`;
}
