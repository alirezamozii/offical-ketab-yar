/**
 * Video Studio v15.0 — Core Motion, Spring Physics & Cinema Gimbal Math
 *
 * Analytical critically/under-damped spring solver + Cubic Bézier trajectories
 * + smooth temporal filtering for zero-snap cinematic camera motion.
 */

export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export const clamp01 = (v) => clamp(v, 0, 1);
export const lerp = (a, b, t) => a + (b - a) * t;

export const easeOutExpo = (t) => (t >= 1 ? 1 : t <= 0 ? 0 : 1 - Math.pow(2, -10 * t));
export const easeInOutExpo = (t) =>
  t <= 0 ? 0 : t >= 1 ? 1 : t < 0.5 ? Math.pow(2, 20 * t - 10) / 2 : (2 - Math.pow(2, -20 * t + 10)) / 2;
export const easeOutCubic = (t) => 1 - Math.pow(1 - clamp01(t), 3);
export const easeInOutCubic = (t) => {
  const x = clamp01(t);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
};
export const easeOutQuart = (t) => 1 - Math.pow(1 - clamp01(t), 4);
export const easeInOutQuart = (t) => {
  const x = clamp01(t);
  return x < 0.5 ? 8 * x * x * x * x : 1 - Math.pow(-2 * x + 2, 4) / 2;
};
export const easeInOutQuint = (t) => {
  const x = clamp01(t);
  return x < 0.5 ? 16 * x * x * x * x * x : 1 - Math.pow(-2 * x + 2, 5) / 2;
};

export function springValue(tSec, { stiffness = 190, damping = 22, mass = 1 } = {}) {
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

export function bezierPoint(x0, y0, x1, y1, t, curveDir = 1) {
  const e = easeInOutQuint(clamp01(t));
  const dx = x1 - x0;
  const dy = y1 - y0;
  const dist = Math.hypot(dx, dy);
  const mag = Math.min(90, dist * 0.16) * curveDir;
  const nx = dist > 1 ? -dy / dist : 0;
  const ny = dist > 1 ? dx / dist : 0;

  const c1x = x0 + dx * 0.30 + nx * mag;
  const c1y = y0 + dy * 0.30 + ny * mag;
  const c2x = x0 + dx * 0.72 + nx * mag * 0.42;
  const c2y = y0 + dy * 0.72 + ny * mag * 0.42;

  const inv = 1 - e;
  return {
    x: inv * inv * inv * x0 + 3 * inv * inv * e * c1x + 3 * inv * e * e * c2x + e * e * e * x1,
    y: inv * inv * inv * y0 + 3 * inv * inv * e * c1y + 3 * inv * e * e * c2y + e * e * e * y1,
  };
}

export function makeBeatGrid(bpm = 124) {
  const beatSec = 60 / bpm;
  return {
    bpm,
    beatSec,
    beats: (n) => Number((n * beatSec).toFixed(3)),
    bars: (n) => Number((n * 4 * beatSec).toFixed(3)),
  };
}
