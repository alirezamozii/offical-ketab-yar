import type React from 'react';
import { flushSync } from 'react-dom';

export const THEME_STORAGE_KEY = 'theme';
export const THEME_CHANGE_EVENT = 'ky:theme-change';

/**
 * Silky directional ocean-wave theme transition.
 *
 * Direction (explicit product contract):
 * - Switching to DARK  -> wave sweeps TOP to BOTTOM.
 * - Switching to LIGHT -> wave sweeps BOTTOM to TOP.
 *
 * Primary path: native `document.startViewTransition()` with a multi-harmonic
 * traveling wave `clip-path: polygon(...)` on `::view-transition-new(root)`.
 * Both old and new UI remain 100% live and visible across the wave crest —
 * zero blinding curtain, zero UI jump, zero crossfade flicker.
 *
 * Safety:
 * - Only one ViewTransition can ever be active at a time (`skipTransition()`
 *   cleanly cancels any previous in-flight transition on rapid clicks).
 * - Automatic cleanup in `finished.finally` + safety timeout so
 *   `data-theme-wave` and `theme-switching` can never get stuck.
 * - Respects `prefers-reduced-motion: reduce` with an instant clean switch.
 * - Graceful directional fallback when `startViewTransition` is unavailable.
 */
export const WAVE_DURATION_MS = 780;
export const WAVE_EASING = 'cubic-bezier(0.37, 0.0, 0.22, 1)';
/** Kept exported for backward compatibility with older callers. */
export const COVER_DURATION_MS = WAVE_DURATION_MS;
export const EXIT_DURATION_MS = 0;

const WAVE_SEGMENTS = 32;
const WAVE_KEYFRAME_STEPS = 20;
const WAVE_MAX_AMP_PERCENT = 8.5;
const WAVE_TILT_PERCENT = 2.4;
const FALLBACK_OVERLAY_ID = 'bz-theme-wave-fallback';
const THEME_WAVE_ATTR = 'data-theme-wave';

export interface ThemeTransitionOptions {
  /** Target theme to switch to ('light' | 'dark' | 'system') */
  theme: string;
  /** Function to apply the theme change (e.g. React state or localStorage) */
  setTheme: (theme: string) => void;
  /** Optional click or touch event (kept for API compatibility) */
  event?:
    | React.MouseEvent
    | MouseEvent
    | TouchEvent
    | { clientX: number; clientY: number; currentTarget?: EventTarget | null }
    | null;
  /** Optional duration override in ms */
  duration?: number;
  /** Optional easing override */
  easing?: string;
}

interface ActiveViewTransition {
  skipTransition?: () => void;
  ready: Promise<void>;
  finished: Promise<void>;
}

interface WaveRuntimeState {
  active: boolean;
  /** Latest requested dark-mode target while animating */
  targetIsDark: boolean;
  /** Baseline dark-mode state last committed to the DOM */
  baseIsDark: boolean;
  /** Currently active ViewTransition handle (at most 1 at a time) */
  vt: ActiveViewTransition | null;
  /** Currently active WAAPI clip-path animation */
  clipAnim: Animation | null;
  /** Fallback directional wave animation (when ViewTransition is unavailable) */
  fallbackAnim: Animation | null;
  /** Fallback DOM node */
  fallbackEl: HTMLDivElement | null;
  /** Safety timeout to guarantee cleanup even if browser never resolves finished */
  cleanupTimer: ReturnType<typeof setTimeout> | null;
  /** Monotonic run id to ignore stale callbacks from cancelled transitions */
  runId: number;
}

const state: WaveRuntimeState = {
  active: false,
  targetIsDark: false,
  baseIsDark: false,
  vt: null,
  clipAnim: null,
  fallbackAnim: null,
  fallbackEl: null,
  cleanupTimer: null,
  runId: 0,
};

let pendingSwitchResetRaf = 0;
let pendingSwitchResetTimer: ReturnType<typeof setTimeout> | null = null;

function cancelThemeSwitchingReset(): void {
  if (typeof window !== 'undefined' && pendingSwitchResetRaf) {
    window.cancelAnimationFrame(pendingSwitchResetRaf);
    pendingSwitchResetRaf = 0;
  }
  if (pendingSwitchResetTimer) {
    clearTimeout(pendingSwitchResetTimer);
    pendingSwitchResetTimer = null;
  }
}

function releaseThemeSwitchingClass(): void {
  cancelThemeSwitchingReset();
  if (typeof document !== 'undefined') {
    document.documentElement.classList.remove('theme-switching');
  }
}

function scheduleThemeSwitchingRelease(delayMs = 120): void {
  if (typeof window === 'undefined') {
    releaseThemeSwitchingClass();
    return;
  }
  cancelThemeSwitchingReset();
  pendingSwitchResetRaf = window.requestAnimationFrame(() => {
    releaseThemeSwitchingClass();
  });
  pendingSwitchResetTimer = setTimeout(() => {
    releaseThemeSwitchingClass();
  }, delayMs);
}

function clearCleanupTimer(): void {
  if (state.cleanupTimer) {
    clearTimeout(state.cleanupTimer);
    state.cleanupTimer = null;
  }
}

function removeFallbackOverlay(): void {
  if (state.fallbackAnim) {
    state.fallbackAnim.onfinish = null;
    state.fallbackAnim.oncancel = null;
    try {
      state.fallbackAnim.cancel();
    } catch {}
    state.fallbackAnim = null;
  }
  if (state.fallbackEl) {
    state.fallbackEl.remove();
    state.fallbackEl = null;
  }
  if (typeof document !== 'undefined') {
    const stray = document.getElementById(FALLBACK_OVERLAY_ID);
    if (stray) stray.remove();
  }
}

function clearWaveDomArtifacts(): void {
  if (state.clipAnim) {
    try {
      state.clipAnim.cancel();
    } catch {}
    state.clipAnim = null;
  }
  if (typeof document !== 'undefined') {
    document.documentElement.removeAttribute(THEME_WAVE_ATTR);
  }
  removeFallbackOverlay();
}

function cancelInFlightTransition(): void {
  state.runId += 1;
  clearCleanupTimer();
  const prevVt = state.vt;
  state.vt = null;
  clearWaveDomArtifacts();
  releaseThemeSwitchingClass();
  if (prevVt && typeof prevVt.skipTransition === 'function') {
    try {
      prevVt.skipTransition();
    } catch {
      // Safe to ignore if Chromium already ended the transition.
    }
  }
  state.active = false;
}

function finalizeRun(runId: number): void {
  if (state.runId !== runId) return;
  clearCleanupTimer();
  state.vt = null;
  state.active = false;
  clearWaveDomArtifacts();
  releaseThemeSwitchingClass();
}

export function writeStoredTheme(selected: 'light' | 'dark' | 'system'): void {
  try {
    const prev = localStorage.getItem(THEME_STORAGE_KEY);
    if (selected === 'system') {
      if (prev !== null) localStorage.removeItem(THEME_STORAGE_KEY);
    } else if (prev !== selected) {
      localStorage.setItem(THEME_STORAGE_KEY, selected);
    }
  } catch {
    // Ignore storage errors in private browsing or restricted contexts.
  }
}

export function resolveThemeIsDark(theme: string): boolean {
  if (theme === 'dark') return true;
  if (theme === 'light') return false;
  if (typeof window !== 'undefined' && window.matchMedia) {
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  }
  return false;
}

export function dispatchThemeEvent(
  theme: 'light' | 'dark' | 'system',
  resolved: 'light' | 'dark',
): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(
    new CustomEvent(THEME_CHANGE_EVENT, {
      detail: { theme, resolved },
    }),
  );
}

export function applyRootDarkClass(shouldBeDark: boolean, suppressTransitions: boolean): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;

  if (suppressTransitions) {
    cancelThemeSwitchingReset();
    root.classList.add('theme-switching');
    root.classList.toggle('dark', shouldBeDark);
    scheduleThemeSwitchingRelease();
  } else {
    root.classList.toggle('dark', shouldBeDark);
  }
}

/**
 * Generates a single smooth organic ocean-wave `polygon(...)` clip-path frame.
 *
 * - `fromTop = true`  (DARK):  sweeps top (-10% anchor) -> bottom (past 106%).
 * - `fromTop = false` (LIGHT): sweeps bottom (112% anchor) -> top (past -6%).
 *
 * Always emits the exact same vertex count so WAAPI interpolates smoothly.
 */
export function buildWavePolygon(
  progress: number,
  fromTop: boolean,
  segments: number = WAVE_SEGMENTS,
): string {
  const t = Math.max(0, Math.min(1, progress));
  // Swell smoothly from flat edge -> lush ocean crest mid-screen -> flat exit.
  const envelope = Math.sin(t * Math.PI);
  const amp = WAVE_MAX_AMP_PERCENT * envelope;
  // Continuous sideways travel so the wave visibly rolls across the viewport.
  const phase = t * Math.PI * 2.25;
  const tiltAmt = WAVE_TILT_PERCENT * envelope;

  // Sweep bounds chosen so even maximum wave trough/peak starts & finishes fully off-screen.
  const baseY = fromTop ? -4 + t * 116 : 104 - t * 116;

  const waveY = (u: number): string => {
    const primary = Math.sin(u * Math.PI * 2 + phase);
    const secondary = 0.36 * Math.sin(u * Math.PI * 4 - phase * 1.45 + 0.9);
    const tilt = (u - 0.5) * tiltAmt * (fromTop ? 1 : -1);
    const y = baseY + (primary + secondary) * amp + tilt;
    return `${y.toFixed(2)}%`;
  };

  const points: string[] = [];
  if (fromTop) {
    points.push('0% -10%', '100% -10%');
    for (let i = segments; i >= 0; i--) {
      const u = i / segments;
      points.push(`${(u * 100).toFixed(2)}% ${waveY(u)}`);
    }
  } else {
    points.push('100% 112%', '0% 112%');
    for (let i = 0; i <= segments; i++) {
      const u = i / segments;
      points.push(`${(u * 100).toFixed(2)}% ${waveY(u)}`);
    }
  }

  return `polygon(${points.join(', ')})`;
}

/**
 * Generates evenly-spaced keyframes for the rolling liquid wave reveal.
 */
export function buildWaveClipKeyframes(
  fromTop: boolean,
  steps: number = WAVE_KEYFRAME_STEPS,
): Keyframe[] {
  const frames: Keyframe[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    frames.push({
      clipPath: buildWavePolygon(t, fromTop),
      offset: t,
    });
  }
  return frames;
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined') return true;
  return Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
}

function getStartViewTransition():
  | ((cb: () => void) => ActiveViewTransition)
  | null {
  if (typeof document === 'undefined') return null;
  const doc = document as Document & {
    startViewTransition?: (cb: () => void) => ActiveViewTransition;
  };
  return typeof doc.startViewTransition === 'function'
    ? doc.startViewTransition.bind(doc)
    : null;
}

function commitAtomic(
  nextSelected: 'light' | 'dark' | 'system',
  targetIsDark: boolean,
  persistGlobal: boolean,
  onCommit?: () => void,
): void {
  const nextResolved: 'light' | 'dark' = targetIsDark ? 'dark' : 'light';
  const root = typeof document !== 'undefined' ? document.documentElement : null;

  if (root) {
    cancelThemeSwitchingReset();
    root.classList.add('theme-switching');
    root.classList.toggle('dark', targetIsDark);
  }

  state.baseIsDark = targetIsDark;
  state.targetIsDark = targetIsDark;

  if (persistGlobal) {
    writeStoredTheme(nextSelected);
    dispatchThemeEvent(nextSelected, nextResolved);
  }

  if (onCommit) {
    try {
      flushSync(() => {
        onCommit();
      });
    } catch {
      try {
        onCommit();
      } catch {
        // Never allow caller errors to leave transition state stuck.
      }
    }
  }
}

/**
 * Fallback directional feathered wave sweep for browsers without `startViewTransition`.
 * Dark -> top to bottom, Light -> bottom to top. Zero solid screen pause.
 */
function runFallbackWave(
  runId: number,
  targetIsDark: boolean,
  durationMs: number,
  easing: string,
  applyCommit: () => void,
): void {
  if (typeof document === 'undefined' || !document.body) {
    applyCommit();
    releaseThemeSwitchingClass();
    finalizeRun(runId);
    return;
  }

  removeFallbackOverlay();

  const overlay = document.createElement('div');
  overlay.id = FALLBACK_OVERLAY_ID;
  overlay.setAttribute('aria-hidden', 'true');
  const fromTop = targetIsDark;
  const washColor = targetIsDark ? '#17120e' : '#f6f1e7';
  const rimColor = targetIsDark ? 'rgba(212, 169, 106, 0.45)' : 'rgba(182, 132, 67, 0.42)';

  overlay.style.cssText = [
    'position:fixed',
    'inset:0',
    'pointer-events:none',
    'z-index:2147483000',
    'overflow:hidden',
  ].join(';');

  const waveBand = document.createElement('div');
  waveBand.style.cssText = [
    'position:absolute',
    'left:-6%',
    'width:112%',
    'height:64vh',
    'top:0',
    'will-change:transform,opacity',
    `background:linear-gradient(${fromTop ? '180deg' : '0deg'}, transparent 0%, ${washColor} 38%, ${washColor} 62%, ${rimColor} 88%, transparent 100%)`,
    'border-radius:42% / 14%',
    `transform:translate3d(0, ${fromTop ? '-70vh' : '110vh'}, 0)`,
    'opacity:0.92',
  ].join(';');

  overlay.appendChild(waveBand);
  document.body.appendChild(overlay);
  state.fallbackEl = overlay;

  if (typeof waveBand.animate !== 'function') {
    applyCommit();
    releaseThemeSwitchingClass();
    finalizeRun(runId);
    return;
  }

  const startY = fromTop ? '-68vh' : '108vh';
  const endY = fromTop ? '108vh' : '-68vh';

  const anim = waveBand.animate(
    [
      { transform: `translate3d(0, ${startY}, 0)`, opacity: 0.7 },
      { transform: 'translate3d(0, 18vh, 0)', opacity: 0.96, offset: 0.5 },
      { transform: `translate3d(0, ${endY}, 0)`, opacity: 0.15 },
    ],
    { duration: durationMs, easing, fill: 'forwards' },
  );
  state.fallbackAnim = anim;

  // Swap theme cleanly right as the soft wave band crosses the center.
  const swapTimer = setTimeout(() => {
    if (state.runId !== runId) return;
    applyCommit();
    scheduleThemeSwitchingRelease();
  }, Math.round(durationMs * 0.44));

  state.cleanupTimer = setTimeout(() => {
    clearTimeout(swapTimer);
    finalizeRun(runId);
  }, durationMs + 160);

  anim.onfinish = () => {
    clearTimeout(swapTimer);
    finalizeRun(runId);
  };
  anim.oncancel = () => {
    clearTimeout(swapTimer);
  };
}

/**
 * Returns true while a theme wave animation is active.
 */
export function isThemeTransitionActive(): boolean {
  return state.active;
}

/**
 * Returns the latest requested dark-mode target when a wave is active, or null when idle.
 */
export function getActiveWaveTargetIsDark(): boolean | null {
  return state.active ? state.targetIsDark : null;
}

/**
 * Keeps cached theme baseline synced when theme changes outside the wave.
 */
export function syncWaveBaseTheme(isDark: boolean): void {
  if (state.active) return;
  state.baseIsDark = isDark;
  state.targetIsDark = isDark;
}

/**
 * Runs the silky directional ocean-wave theme transition.
 *
 * - DARK target  (`targetIsDark === true`)  -> TOP to BOTTOM wave.
 * - LIGHT target (`targetIsDark === false`) -> BOTTOM to TOP wave.
 */
export function startOrReverseThemeWave(
  nextSelected: 'light' | 'dark' | 'system',
  targetIsDark: boolean,
  options?: {
    onCommit?: () => void;
    persistGlobal?: boolean;
    coverDurationMs?: number;
    durationMs?: number;
    easing?: string;
  },
): void {
  const persistGlobal = options?.persistGlobal ?? true;
  const durationMs = Math.max(
    280,
    options?.durationMs ?? options?.coverDurationMs ?? WAVE_DURATION_MS,
  );
  const easing = options?.easing ?? WAVE_EASING;

  const currentIsDark =
    typeof document !== 'undefined'
      ? document.documentElement.classList.contains('dark')
      : state.baseIsDark;

  const hasActive = state.active;

  // If already in the requested theme and no transition is in flight, just sync preference.
  if (!hasActive && currentIsDark === targetIsDark) {
    commitAtomic(nextSelected, targetIsDark, persistGlobal, options?.onCommit);
    releaseThemeSwitchingClass();
    return;
  }

  // Cancel any prior in-flight transition cleanly so rapid clicks never stack snapshots.
  if (hasActive) {
    cancelInFlightTransition();
  }

  // Respect prefers-reduced-motion: instant crisp switch.
  if (prefersReducedMotion()) {
    commitAtomic(nextSelected, targetIsDark, persistGlobal, options?.onCommit);
    releaseThemeSwitchingClass();
    return;
  }

  const runId = (state.runId += 1);
  state.active = true;
  state.targetIsDark = targetIsDark;

  const startVT = getStartViewTransition();
  const root = typeof document !== 'undefined' ? document.documentElement : null;

  if (!startVT || !root || typeof root.animate !== 'function') {
    runFallbackWave(runId, targetIsDark, durationMs, easing, () => {
      commitAtomic(nextSelected, targetIsDark, persistGlobal, options?.onCommit);
    });
    return;
  }

  const waveAttrValue = targetIsDark ? 'to-dark' : 'to-light';
  root.setAttribute(THEME_WAVE_ATTR, waveAttrValue);

  let vt: ActiveViewTransition;
  try {
    vt = startVT(() => {
      commitAtomic(nextSelected, targetIsDark, persistGlobal, options?.onCommit);
    });
  } catch {
    clearWaveDomArtifacts();
    commitAtomic(nextSelected, targetIsDark, persistGlobal, options?.onCommit);
    releaseThemeSwitchingClass();
    finalizeRun(runId);
    return;
  }

  state.vt = vt;

  // Safety net in case a browser suspends the tab mid-transition.
  state.cleanupTimer = setTimeout(() => {
    finalizeRun(runId);
  }, durationMs + 500);

  vt.ready
    .then(() => {
      if (state.runId !== runId) return;
      // Snapshot of the new theme is captured — re-enable normal UI transitions right away.
      releaseThemeSwitchingClass();

      const fromTop = targetIsDark;
      const keyframes = buildWaveClipKeyframes(fromTop);
      try {
        const anim = root.animate(keyframes, {
          duration: durationMs,
          easing,
          fill: 'forwards',
          pseudoElement: '::view-transition-new(root)',
        });
        state.clipAnim = anim;
      } catch {
        // If pseudo-element WAAPI isn't supported, finish cleanly.
        finalizeRun(runId);
      }
    })
    .catch(() => {
      if (state.runId !== runId) return;
      releaseThemeSwitchingClass();
    });

  vt.finished
    .catch(() => {
      // Aborted/skipped transitions are expected during rapid clicks.
    })
    .finally(() => {
      finalizeRun(runId);
    });
}

/**
 * Unified helper for any page (including `/auth/signin`) to trigger the exact
 * same directional ocean-wave transition.
 */
export function executeThemeTransition({
  theme,
  setTheme,
  duration,
  easing,
}: ThemeTransitionOptions): void {
  const selected: 'light' | 'dark' | 'system' =
    theme === 'light' || theme === 'dark' ? theme : 'system';
  const targetIsDark = resolveThemeIsDark(selected);

  startOrReverseThemeWave(selected, targetIsDark, {
    persistGlobal: false,
    durationMs: duration,
    easing,
    onCommit: () => {
      setTheme(theme);
    },
  });
}

/**
 * Resets module-level transition state and removes any DOM artifacts (unit tests).
 */
export function _resetThemeTransitionStateForTesting(): void {
  cancelInFlightTransition();
  state.baseIsDark = false;
  state.targetIsDark = false;
}
