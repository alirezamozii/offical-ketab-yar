/**
 * Bookzi Video Studio v3.0 — Declarative Timeline, Beat Grid & Keyframe Engine
 * Gives Remotion-like precision: compose Acts, Scenes, Keyframes & BPM cues cleanly.
 */

import { clamp01, lerp, easeInOutCubic, invLerp } from './motion.mjs';

/** Format seconds as MM:SS.ff editorial timecode */
export function formatTimecode(sec, fps = 30) {
  const safe = Math.max(0, sec);
  const mins = Math.floor(safe / 60);
  const s = Math.floor(safe % 60);
  const f = Math.floor((safe - Math.floor(safe)) * fps);
  return `${String(mins).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(f).padStart(2, '0')}`;
}

/** Create a BPM-synced rhythmic grid helper */
export function createBeatGrid(bpm = 120, offsetSec = 0) {
  const beatSec = 60 / bpm;
  const barSec = beatSec * 4;
  return {
    bpm,
    offsetSec,
    beatSec,
    barSec,
    beat: (n) => offsetSec + n * beatSec,
    bar: (n) => offsetSec + n * barSec,
    snap: (sec, subdivision = 1) => {
      const step = beatSec / subdivision;
      return offsetSec + Math.round((sec - offsetSec) / step) * step;
    },
    isDownbeat: (sec, toleranceSec = 0.045) => {
      if (sec < offsetSec - toleranceSec) return false;
      const dist = Math.abs((sec - offsetSec) % beatSec);
      return dist <= toleranceSec || beatSec - dist <= toleranceSec;
    },
    phase: (sec) => {
      if (sec < offsetSec) return 0;
      return ((sec - offsetSec) % beatSec) / beatSec;
    },
  };
}

/**
 * Evaluate keyframed numeric or object tracks at time `sec`.
 * Example: keyframes = [{ at: 0, v: 0 }, { at: 1.2, v: 100, ease: easeOutExpo }, { at: 3, v: 60 }]
 */
export function sampleKeyframes(sec, keyframes = [], defaultEase = easeInOutCubic) {
  if (!keyframes.length) return 0;
  const sorted = [...keyframes].sort((a, b) => a.at - b.at);
  if (sec <= sorted[0].at) return sorted[0].v;
  const last = sorted[sorted.length - 1];
  if (sec >= last.at) return last.v;

  for (let i = 0; i < sorted.length - 1; i++) {
    const k0 = sorted[i];
    const k1 = sorted[i + 1];
    if (sec >= k0.at && sec <= k1.at) {
      const ease = k1.ease || defaultEase;
      const p = ease(invLerp(k0.at, k1.at, sec));
      if (typeof k0.v === 'number' && typeof k1.v === 'number') {
        return lerp(k0.v, k1.v, p);
      }
      if (k0.v && typeof k0.v === 'object' && k1.v && typeof k1.v === 'object') {
        const out = {};
        for (const key of new Set([...Object.keys(k0.v), ...Object.keys(k1.v)])) {
          const a = typeof k0.v[key] === 'number' ? k0.v[key] : 0;
          const b = typeof k1.v[key] === 'number' ? k1.v[key] : a;
          out[key] = lerp(a, b, p);
        }
        return out;
      }
      return p < 0.5 ? k0.v : k1.v;
    }
  }
  return last.v;
}

/**
 * Multi-scene declarative Timeline builder.
 * Supports:
 *   - sequential or explicit start/end acts
 *   - range slicing (--from / --to / --act) so re-rendering 1 act takes seconds
 *   - metadata export for the interactive Preview Studio UI
 */
export function createTimeline({ fps = 30, bpm = 120, beatDropSec = 0 } = {}) {
  const scenes = [];
  let cursorSec = 0;

  return {
    fps,
    bpm,
    beatDropSec,
    grid: createBeatGrid(bpm, beatDropSec),

    addScene({ id, label = '', durationSec, startSec = null, style = '', render }) {
      const start = startSec === null ? cursorSec : startSec;
      const end = start + durationSec;
      if (end > cursorSec) cursorSec = end;
      scenes.push({
        id,
        label: label || id,
        style,
        startSec: Number(start.toFixed(4)),
        endSec: Number(end.toFixed(4)),
        durationSec: Number(durationSec.toFixed(4)),
        render,
      });
      return this;
    },

    get durationSec() {
      return Number(cursorSec.toFixed(4));
    },

    get totalFrames() {
      return Math.round(cursorSec * fps);
    },

    getScenes() {
      return scenes.map(({ render: _r, ...meta }) => meta);
    },

    /** Resolve active scene + normalized progress [0..1] at global time `sec` */
    at(sec) {
      const clamped = Math.max(0, Math.min(cursorSec, sec));
      const scene = scenes.find((s) => clamped >= s.startSec && clamped < s.endSec) || scenes[scenes.length - 1] || null;
      if (!scene) return null;
      const localSec = clamped - scene.startSec;
      const t = clamp01(scene.durationSec <= 0 ? 1 : localSec / scene.durationSec);
      return { scene, localSec, t, globalSec: clamped };
    },

    /** Compute clamped frame window from CLI range flags (--from, --to, --act) */
    resolveFrameRange({ fromSec = null, toSec = null, act = null } = {}) {
      let startS = 0;
      let endS = cursorSec;
      if (act !== null && act !== undefined) {
        const idx = typeof act === 'number' ? act - 1 : -1;
        const found = scenes.find((s) => s.id === act) || scenes[idx];
        if (!found) throw new Error(`Act/scene not found: ${act}`);
        startS = found.startSec;
        endS = found.endSec;
      }
      if (Number.isFinite(fromSec)) startS = Math.max(0, fromSec);
      if (Number.isFinite(toSec)) endS = Math.min(cursorSec, toSec);
      const startFrame = Math.max(0, Math.round(startS * fps));
      const endFrame = Math.min(Math.round(cursorSec * fps), Math.max(startFrame + 1, Math.round(endS * fps)));
      return {
        startSec: startFrame / fps,
        endSec: endFrame / fps,
        startFrame,
        endFrame,
        frameCount: endFrame - startFrame,
      };
    },
  };
}
