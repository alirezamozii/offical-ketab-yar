/**
 * Bookzi Video Studio v3.0 — Typed & Humanized Sound Design Cue Scheduler
 * Produces clean JSON event manifests for sfx.py v3.0 (15 studio SFX + ducking + stems).
 */

import { typewriterSfxTimes } from './typography.mjs';

export const SFX_TYPES = [
  'click',
  'click_soft',
  'type',
  'pop',
  'pop_low',
  'success',
  'theme',
  'ai',
  'whoosh',
  'whoosh_deep',
  'riser',
  'impact',
  'page_flip',
  'shutter',
  'heartbeat',
];

/** Create an organized, de-duplicated SFX cue sheet tied to a timeline */
export function createAudioCueSheet() {
  const events = [];

  const push = (type, time, extra = {}) => {
    const t = Math.max(0, Number(time));
    events.push({ type, time: Number(t.toFixed(3)), ...extra });
  };

  return {
    events,
    raw: push,
    click: (time, amp = 0.24, pitch = undefined) => push('click', time, { amp, ...(pitch ? { pitch } : {}) }),
    clickSoft: (time, amp = 0.16) => push('click_soft', time, { amp }),
    pop: (time, amp = 0.24, pitch = 1.0) => push('pop', time, { amp, pitch }),
    popLow: (time, amp = 0.22) => push('pop_low', time, { amp }),
    success: (time, amp = 0.20, pitch = 1.0) => push('success', time, { amp, pitch }),
    themeWave: (time, amp = 0.17) => push('theme', time, { amp }),
    aiStream: (time, dur = 2.8, amp = 0.08) => push('ai', time, { dur, amp }),
    whoosh: (time, dur = 0.48, amp = 0.12, reverse = false) => push('whoosh', time, { dur, amp, reverse }),
    whooshDeep: (time, dur = 0.65, amp = 0.15) => push('whoosh_deep', time, { dur, amp }),
    riser: (time, dur = 1.4, amp = 0.16) => push('riser', time, { dur, amp }),
    impact: (time, amp = 0.30) => push('impact', time, { amp }),
    pageFlip: (time, amp = 0.16) => push('page_flip', time, { amp }),
    shutter: (time, amp = 0.18) => push('shutter', time, { amp }),
    heartbeat: (time, amp = 0.20) => push('heartbeat', time, { amp }),

    /** Automatically place organic felt-keystroke clicks across a typewriter animation */
    typePhrase(text, startSec, durationSec, opts = {}) {
      for (const ev of typewriterSfxTimes(text, startSec, durationSec, opts)) {
        push(ev.type, ev.time, { amp: ev.amp });
      }
    },

    /** Return sorted events clipped to optional [startSec, endSec] range */
    sorted(startSec = 0, endSec = Infinity) {
      return [...events]
        .filter((e) => e.time >= startSec - 0.05 && e.time <= endSec + 0.05)
        .map((e) => ({ ...e, time: Math.max(0, Number((e.time - startSec).toFixed(3))) }))
        .sort((a, b) => a.time - b.time);
    },
  };
}
