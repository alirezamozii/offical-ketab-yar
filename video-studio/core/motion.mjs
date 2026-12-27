/**
 * Bookzi Video Studio v3.0 — Motion, Spring Physics, Easings & Cursor Choreography
 * Pure deterministic math (zero DOM dependencies) — fully unit-tested.
 */

export const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
export const clamp01 = (v) => clamp(v, 0, 1);
export const lerp = (a, b, t) => a + (b - a) * t;
export const invLerp = (a, b, v) => (a === b ? 0 : clamp01((v - a) / (b - a)));
export const remap = (v, inMin, inMax, outMin, outMax, ease = null) => {
  const raw = invLerp(inMin, inMax, v);
  const t = ease ? ease(raw) : raw;
  return lerp(outMin, outMax, t);
};

// Classic editorial & keynote easing curves
export const linear = (t) => clamp01(t);
export const easeInQuad = (t) => { const x = clamp01(t); return x * x; };
export const easeOutQuad = (t) => { const x = clamp01(t); return 1 - (1 - x) * (1 - x); };
export const easeInOutQuad = (t) => { const x = clamp01(t); return x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2; };
export const easeInCubic = (t) => { const x = clamp01(t); return x * x * x; };
export const easeOutCubic = (t) => { const x = clamp01(t); return 1 - Math.pow(1 - x, 3); };
export const easeInOutCubic = (t) => { const x = clamp01(t); return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; };
export const easeInQuart = (t) => { const x = clamp01(t); return x * x * x * x; };
export const easeOutQuart = (t) => { const x = clamp01(t); return 1 - Math.pow(1 - x, 4); };
export const easeInOutQuart = (t) => { const x = clamp01(t); return x < 0.5 ? 8 * x * x * x * x : 1 - Math.pow(-2 * x + 2, 4) / 2; };
export const easeOutQuint = (t) => { const x = clamp01(t); return 1 - Math.pow(1 - x, 5); };
export const easeInExpo = (t) => { const x = clamp01(t); return x === 0 ? 0 : Math.pow(2, 10 * x - 10); };
export const easeOutExpo = (t) => { const x = clamp01(t); return x === 1 ? 1 : 1 - Math.pow(2, -10 * x); };
export const easeInOutExpo = (t) => {
  const x = clamp01(t);
  if (x === 0 || x === 1) return x;
  return x < 0.5 ? Math.pow(2, 20 * x - 10) / 2 : (2 - Math.pow(2, -20 * x + 10)) / 2;
};
export const easeOutBack = (t, overshoot = 1.45) => {
  const x = clamp01(t);
  const c3 = overshoot + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + overshoot * Math.pow(x - 1, 2);
};
export const easeInBack = (t, overshoot = 1.35) => {
  const x = clamp01(t);
  const c3 = overshoot + 1;
  return c3 * x * x * x - overshoot * x * x;
};
export const easeOutElastic = (t) => {
  const x = clamp01(t);
  if (x === 0 || x === 1) return x;
  const c4 = (2 * Math.PI) / 3;
  return Math.pow(2, -10 * x) * Math.sin((x * 10 - 0.75) * c4) + 1;
};

/** Exact CSS cubic-bezier(x1, y1, x2, y2) solver via Newton-Raphson + bisection fallback */
export function cubicBezier(x1, y1, x2, y2) {
  const cx = 3 * x1;
  const bx = 3 * (x2 - x1) - cx;
  const ax = 1 - cx - bx;
  const cy = 3 * y1;
  const by = 3 * (y2 - y1) - cy;
  const ay = 1 - cy - by;
  const sampleX = (t) => ((ax * t + bx) * t + cx) * t;
  const sampleY = (t) => ((ay * t + by) * t + cy) * t;
  const derivX = (t) => (3 * ax * t + 2 * bx) * t + cx;

  return (x) => {
    const target = clamp01(x);
    if (target === 0 || target === 1) return target;
    let t = target;
    for (let i = 0; i < 6; i++) {
      const err = sampleX(t) - target;
      const d = derivX(t);
      if (Math.abs(err) < 1e-6 || Math.abs(d) < 1e-6) break;
      t = clamp01(t - err / d);
    }
    // Bisection fallback for steep slopes
    if (Math.abs(sampleX(t) - target) > 1e-4) {
      let lo = 0;
      let hi = 1;
      t = target;
      for (let i = 0; i < 14; i++) {
        const val = sampleX(t);
        if (val < target) lo = t;
        else hi = t;
        t = (lo + hi) * 0.5;
      }
    }
    return sampleY(t);
  };
}

/** Named studio curves matching Apple Keynote, LangEase, and Addx Studio motion feel */
export const CURVES = {
  appleDecel: cubicBezier(0.22, 1, 0.36, 1),
  appleStd: cubicBezier(0.4, 0, 0.2, 1),
  whipSnap: cubicBezier(0.16, 1, 0.3, 1),
  editorialDrift: cubicBezier(0.25, 0.1, 0.25, 1),
  popOut: cubicBezier(0.34, 1.56, 0.64, 1),
};

/** Damped harmonic spring (Remotion-grade feel). Always starts at 0 and settles cleanly at 1. */
export function springEase(t, stiffness = 7.5, damping = 0.78) {
  const x = clamp01(t);
  if (x === 0 || x === 1) return x;
  const omega = stiffness;
  const zeta = clamp(damping, 0.12, 0.99);
  const decay = Math.exp(-zeta * omega * x);
  const omegaD = omega * Math.sqrt(Math.max(0.02, 1 - zeta * zeta));
  const cos = Math.cos(omegaD * x);
  return 1 - decay * cos;
}

/** Physical spring config presets */
export const SPRINGS = {
  gentle: { stiffness: 6.2, damping: 0.85 },
  snappy: { stiffness: 8.6, damping: 0.74 },
  bouncy: { stiffness: 9.2, damping: 0.58 },
  heavy: { stiffness: 5.4, damping: 0.88 },
  appleCard: { stiffness: 7.4, damping: 0.79 },
};

export const springPreset = (t, presetName = 'appleCard') => {
  const p = SPRINGS[presetName] || SPRINGS.appleCard;
  return springEase(t, p.stiffness, p.damping);
};

/** Stagger progress for item `index` out of `total` inside normalized progress `t` [0..1] */
export function stagger(t, index, total, overlap = 0.45, ease = easeOutCubic) {
  if (total <= 1) return ease(clamp01(t));
  const step = (1 - overlap) / Math.max(1, total - 1);
  const span = Math.max(0.08, 1 - step * (total - 1));
  const local = invLerp(index * step, index * step + span, clamp01(t));
  return ease(local);
}

/** Symmetric fade-in / hold / fade-out envelope inside normalized [0..1] */
export function envelope(t, fadeInEnd = 0.14, fadeOutStart = 0.86, ease = easeOutCubic) {
  const x = clamp01(t);
  if (x <= fadeInEnd) return fadeInEnd <= 0 ? 1 : ease(x / fadeInEnd);
  if (x >= fadeOutStart) return fadeOutStart >= 1 ? 1 : 1 - ease((x - fadeOutStart) / (1 - fadeOutStart));
  return 1;
}

/** Smooth human Cubic Bézier cursor trajectory between two points */
export function bezierPoint(p0, p1, t, arcPx = 58, ease = easeInOutCubic) {
  const u = ease(clamp01(t));
  const dx = p1.x - p0.x;
  const dy = p1.y - p0.y;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  const curve = Math.min(Math.abs(arcPx), len * 0.18) * Math.sign(arcPx || 1);
  const c1 = { x: p0.x + dx * 0.28 + nx * curve, y: p0.y + dy * 0.28 + ny * curve };
  const c2 = { x: p0.x + dx * 0.72 + nx * curve * 0.52, y: p0.y + dy * 0.72 + ny * curve * 0.52 };
  const m = 1 - u;
  return {
    x: m * m * m * p0.x + 3 * m * m * u * c1.x + 3 * m * u * u * c2.x + u * u * u * p1.x,
    y: m * m * m * p0.y + 3 * m * m * u * c1.y + 3 * m * u * u * c2.y + u * u * u * p1.y,
  };
}

/**
 * Multi-waypoint choreographed cursor controller.
 * Each step: { at: sec, x, y, click?: boolean, clickDur?: sec, arc?: number, mode?: 'dark'|'light' }
 */
export function sampleCursorTrack(sec, steps = [], options = {}) {
  if (!steps.length) return { x: -300, y: -300, opacity: 0, scale: 1, tilt: 0, clicking: false, ripple: null, mode: options.defaultMode || 'dark' };
  const sorted = [...steps].sort((a, b) => a.at - b.at);
  const first = sorted[0];
  const last = sorted[sorted.length - 1];

  if (sec < first.at - 0.15) {
    return { x: first.x, y: first.y, opacity: 0, scale: 1, tilt: 0, clicking: false, ripple: null, mode: first.mode || options.defaultMode || 'dark' };
  }

  let cur = { x: first.x, y: first.y };
  let mode = first.mode || options.defaultMode || 'dark';
  let tilt = 0;
  let clicking = false;
  let ripple = null;
  const opacity = sec < first.at ? clamp01((sec - (first.at - 0.15)) / 0.15) : options.fadeOutAfter && sec > last.at + options.fadeOutAfter ? clamp01(1 - (sec - (last.at + options.fadeOutAfter)) / 0.25) : 1;

  for (let i = 0; i < sorted.length; i++) {
    const step = sorted[i];
    const next = sorted[i + 1];
    if (sec >= step.at) mode = step.mode || mode;

    if (step.click) {
      const dur = step.clickDur ?? 0.12;
      const dt = sec - step.at;
      if (dt >= 0 && dt <= dur) clicking = true;
      if (dt >= 0 && dt <= 0.42) ripple = { x: step.x, y: step.y, p: dt / 0.42 };
    }

    if (next && sec >= step.at && sec < next.at) {
      const holdDur = step.holdDur ?? 0.18;
      const moveStart = step.at + (step.click ? Math.max(holdDur, 0.14) : holdDur);
      const moveEnd = next.at - 0.04;
      if (sec <= moveStart) {
        cur = { x: step.x, y: step.y };
      } else if (sec >= moveEnd) {
        cur = { x: next.x, y: next.y };
      } else {
        const p = (sec - moveStart) / Math.max(0.05, moveEnd - moveStart);
        cur = bezierPoint(step, next, p, next.arc ?? 48);
        const pAhead = bezierPoint(step, next, Math.min(1, p + 0.03), next.arc ?? 48);
        const vx = pAhead.x - cur.x;
        tilt = clamp(vx * 0.18, -10, 10) * Math.sin(p * Math.PI);
      }
      break;
    } else if (!next && sec >= step.at) {
      cur = { x: step.x, y: step.y };
    }
  }

  return {
    x: cur.x,
    y: cur.y,
    opacity,
    scale: clicking ? 0.84 : 1,
    tilt,
    clicking,
    ripple,
    mode,
  };
}

/** Beat-locked subtle camera breathe pulse (LangEase energy) */
export function beatPulse(sec, bpm = 120, strength = 0.012, beatDropSec = 0) {
  if (sec < beatDropSec) return 0;
  const beatDur = 60 / bpm;
  const phase = ((sec - beatDropSec) % beatDur) / beatDur;
  return Math.max(0, 1 - phase * 2.6) ** 2 * strength;
}

/** Deterministic pseudo-random float in [-1, 1] for subtle organic handheld drift */
export function pseudoNoise(seed) {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return (x - Math.floor(x)) * 2 - 1;
}

/** Gentle organic micro-float (never static dead pixels!) */
export function floatDrift(sec, speed = 0.8, ampX = 8, ampY = 10, phase = 0) {
  return {
    x: Math.sin(sec * speed + phase) * ampX,
    y: Math.cos(sec * speed * 0.78 + phase * 1.3) * ampY,
    rz: Math.sin(sec * speed * 0.55 + phase) * 0.65,
  };
}
