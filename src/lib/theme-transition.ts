import type React from 'react';

export const THEME_STORAGE_KEY = 'theme';
export const THEME_CHANGE_EVENT = 'ky:theme-change';

/**
 * Calm, soothing sea-wave durations (ms).
 * Full sweep = COVER_DURATION_MS + EXIT_DURATION_MS (~1100ms).
 * Uses ONLY compositor-friendly `transform: translate3d(...)` on a single
 * reusable DOM curtain — ZERO `document.startViewTransition`, ZERO `clip-path`,
 * ZERO `filter: drop-shadow`, so spamming the toggle 50x/sec CANNOT crash Chrome.
 */
export const COVER_DURATION_MS = 520;
export const EXIT_DURATION_MS = 580;

/** Match Bookzi's warm espresso dark & warm cream light palette. */
const DARK_WAVE_COLOR = '#17120e';
const DARK_WAVE_CREST = '#2a2018';
const LIGHT_WAVE_COLOR = '#f6f1e7';
const LIGHT_WAVE_CREST = '#e9dcc6';

const OVERLAY_ID = 'bz-theme-wave-overlay';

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
  /** Optional cover duration override in ms */
  duration?: number;
  /** Optional easing (kept for API compatibility) */
  easing?: string;
}

type WavePhase = 'idle' | 'covering' | 'reversing' | 'exiting' | 'returning';

interface WaveState {
  phase: WavePhase;
  /** 0..1 progress within current movement direction */
  progress: number;
  /** Theme currently displayed on `document.documentElement` */
  baseIsDark: boolean;
  /** Latest requested target theme */
  targetIsDark: boolean;
  /** Color theme currently rendered by the wave curtain */
  curtainIsDark: boolean;
  /** Duration of the cover phase in ms */
  coverDurationMs: number;
  /** Latest commit callback invoked atomically behind the opaque curtain */
  pendingCommit: (() => void) | null;
  lastFrameAt: number;
  rafId: number;
  overlay: HTMLDivElement | null;
  curtain: HTMLDivElement | null;
  topCrestPath: SVGPathElement | null;
  topCrestBackPath: SVGPathElement | null;
  bottomCrestPath: SVGPathElement | null;
  bottomCrestBackPath: SVGPathElement | null;
}

const wave: WaveState = {
  phase: 'idle',
  progress: 0,
  baseIsDark: false,
  targetIsDark: false,
  curtainIsDark: false,
  coverDurationMs: COVER_DURATION_MS,
  pendingCommit: null,
  lastFrameAt: 0,
  rafId: 0,
  overlay: null,
  curtain: null,
  topCrestPath: null,
  topCrestBackPath: null,
  bottomCrestPath: null,
  bottomCrestBackPath: null,
};

let pendingRaf = 0;
let pendingFallbackTimer: ReturnType<typeof setTimeout> | null = null;

function cancelPendingTransitionReset(): void {
  if (typeof window !== 'undefined' && pendingRaf) {
    window.cancelAnimationFrame(pendingRaf);
    pendingRaf = 0;
  }
  if (pendingFallbackTimer) {
    clearTimeout(pendingFallbackTimer);
    pendingFallbackTimer = null;
  }
}

function scheduleTransitionReset(root: HTMLElement): void {
  if (typeof window === 'undefined') {
    root.classList.remove('theme-switching');
    return;
  }
  cancelPendingTransitionReset();
  pendingRaf = window.requestAnimationFrame(() => {
    pendingRaf = 0;
    if (pendingFallbackTimer) {
      clearTimeout(pendingFallbackTimer);
      pendingFallbackTimer = null;
    }
    root.classList.remove('theme-switching');
  });
  pendingFallbackTimer = setTimeout(() => {
    cancelPendingTransitionReset();
    root.classList.remove('theme-switching');
  }, 120);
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
  if (root.classList.contains('dark') === shouldBeDark) return;

  if (suppressTransitions) {
    cancelPendingTransitionReset();
    root.classList.add('theme-switching');
    root.classList.toggle('dark', shouldBeDark);
    scheduleTransitionReset(root);
  } else {
    root.classList.toggle('dark', shouldBeDark);
  }
}

function easeInOutSine(t: number): number {
  return -(Math.cos(Math.PI * t) - 1) / 2;
}

function createWaveSvg(flipVertical: boolean): {
  svg: SVGSVGElement;
  front: SVGPathElement;
  back: SVGPathElement;
} {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 1440 96');
  svg.setAttribute('preserveAspectRatio', 'none');
  svg.setAttribute('aria-hidden', 'true');
  svg.style.cssText = [
    'display:block',
    'width:100%',
    'height:64px',
    'flex-shrink:0',
    flipVertical ? 'transform:scaleY(-1)' : '',
  ]
    .filter(Boolean)
    .join(';');

  const back = document.createElementNS(ns, 'path');
  back.setAttribute(
    'd',
    'M0,36 C180,92 360,0 540,42 C720,84 900,8 1080,46 C1260,82 1350,24 1440,34 L1440,96 L0,96 Z',
  );
  back.setAttribute('opacity', '0.55');

  const front = document.createElementNS(ns, 'path');
  front.setAttribute(
    'd',
    'M0,56 C200,8 400,92 600,48 C800,6 1000,90 1200,46 C1320,22 1380,40 1440,52 L1440,96 L0,96 Z',
  );

  svg.appendChild(back);
  svg.appendChild(front);
  return { svg, front, back };
}

function ensureWaveElements(): boolean {
  if (typeof document === 'undefined' || !document.body) return false;
  if (wave.overlay && wave.curtain && wave.overlay.isConnected) return true;

  const existing = document.getElementById(OVERLAY_ID) as HTMLDivElement | null;
  if (existing) existing.remove();

  const overlay = document.createElement('div');
  overlay.id = OVERLAY_ID;
  overlay.setAttribute('aria-hidden', 'true');
  overlay.style.cssText = [
    'position:fixed',
    'inset:0',
    'pointer-events:none',
    'z-index:2147483000',
    'overflow:hidden',
    'display:none',
    'contain:strict',
  ].join(';');

  const curtain = document.createElement('div');
  curtain.style.cssText = [
    'position:absolute',
    'left:0',
    'right:0',
    'top:-64px',
    'height:calc(100vh + 128px)',
    'display:flex',
    'flex-direction:column',
    'will-change:transform',
    'transform:translate3d(0, -100%, 0)',
  ].join(';');

  const topCrest = createWaveSvg(false);
  const body = document.createElement('div');
  body.style.cssText = 'flex:1;width:100%;';
  const bottomCrest = createWaveSvg(true);

  curtain.appendChild(topCrest.svg);
  curtain.appendChild(body);
  curtain.appendChild(bottomCrest.svg);
  overlay.appendChild(curtain);
  document.body.appendChild(overlay);

  wave.overlay = overlay;
  wave.curtain = curtain;
  wave.topCrestPath = topCrest.front;
  wave.topCrestBackPath = topCrest.back;
  wave.bottomCrestPath = bottomCrest.front;
  wave.bottomCrestBackPath = bottomCrest.back;
  return true;
}

function paintCurtain(isDark: boolean): void {
  wave.curtainIsDark = isDark;
  if (!wave.curtain) return;
  const fill = isDark ? DARK_WAVE_COLOR : LIGHT_WAVE_COLOR;
  const crest = isDark ? DARK_WAVE_CREST : LIGHT_WAVE_CREST;

  const body = wave.curtain.children[1] as HTMLDivElement | undefined;
  if (body) body.style.backgroundColor = fill;

  wave.topCrestPath?.setAttribute('fill', fill);
  wave.topCrestBackPath?.setAttribute('fill', crest);
  wave.bottomCrestPath?.setAttribute('fill', fill);
  wave.bottomCrestBackPath?.setAttribute('fill', crest);
}

function renderWavePosition(yPercent: number): void {
  if (!wave.curtain) return;
  wave.curtain.style.transform = `translate3d(0, ${yPercent.toFixed(3)}%, 0)`;
}

function stopWave(): void {
  if (typeof window !== 'undefined' && wave.rafId) {
    window.cancelAnimationFrame(wave.rafId);
    wave.rafId = 0;
  }
  wave.phase = 'idle';
  wave.progress = 0;
  wave.pendingCommit = null;
  if (wave.overlay) {
    wave.overlay.style.display = 'none';
  }
}

function commitWaveTarget(): void {
  wave.baseIsDark = wave.targetIsDark;
  applyRootDarkClass(wave.targetIsDark, true);
  const commit = wave.pendingCommit;
  wave.pendingCommit = null;
  if (commit) {
    try {
      commit();
    } catch {
      // Never let a caller callback stall the wave loop
    }
  }
}

function tickWave(now: number): void {
  wave.rafId = 0;
  const dt = Math.min(48, Math.max(0, now - (wave.lastFrameAt || now)));
  wave.lastFrameAt = now;

  if (wave.phase === 'covering') {
    wave.progress = Math.min(1, wave.progress + dt / wave.coverDurationMs);
    const eased = easeInOutSine(wave.progress);
    renderWavePosition(-100 + eased * 100);

    if (wave.progress >= 1) {
      commitWaveTarget();
      wave.phase = 'exiting';
      wave.progress = 0;
    }
  } else if (wave.phase === 'reversing') {
    wave.progress = Math.max(0, wave.progress - dt / wave.coverDurationMs);
    const eased = easeInOutSine(wave.progress);
    renderWavePosition(-100 + eased * 100);

    if (wave.progress <= 0) {
      stopWave();
      return;
    }
  } else if (wave.phase === 'exiting') {
    wave.progress = Math.min(1, wave.progress + dt / EXIT_DURATION_MS);
    const eased = easeInOutSine(wave.progress);
    renderWavePosition(eased * 100);

    if (wave.progress >= 1) {
      stopWave();
      return;
    }
  } else if (wave.phase === 'returning') {
    wave.progress = Math.max(0, wave.progress - dt / EXIT_DURATION_MS);
    const eased = easeInOutSine(wave.progress);
    renderWavePosition(eased * 100);

    if (wave.progress <= 0) {
      commitWaveTarget();
      wave.phase = 'exiting';
      wave.progress = 0;
    }
  } else {
    stopWave();
    return;
  }

  wave.rafId = window.requestAnimationFrame(tickWave);
}

function ensureWaveLoop(): void {
  if (typeof window === 'undefined') return;
  if (wave.rafId) return;
  wave.lastFrameAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
  wave.rafId = window.requestAnimationFrame(tickWave);
}

function canAnimateWave(): boolean {
  if (typeof window === 'undefined' || typeof document === 'undefined') return false;
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return false;
  return true;
}

/**
 * Returns true while the pure-DOM theme wave curtain is animating.
 */
export function isThemeTransitionActive(): boolean {
  return wave.phase !== 'idle';
}

/**
 * Returns the latest requested dark-mode boolean when a wave is active, or null when idle.
 */
export function getActiveWaveTargetIsDark(): boolean | null {
  return wave.phase !== 'idle' ? wave.targetIsDark : null;
}

/**
 * Updates cached theme baseline when theme changes outside the wave (e.g. storage/media sync).
 */
export function syncWaveBaseTheme(isDark: boolean): void {
  if (wave.phase !== 'idle') return;
  wave.baseIsDark = isDark;
  wave.targetIsDark = isDark;
}

/**
 * Runs or reverses the single, crash-proof, pure-DOM `translate3d` sea-wave curtain.
 * Zero ViewTransition snapshots, zero `clip-path`, zero `filter`.
 */
export function startOrReverseThemeWave(
  nextSelected: 'light' | 'dark' | 'system',
  targetIsDark: boolean,
  options?: {
    onCommit?: () => void;
    persistGlobal?: boolean;
    coverDurationMs?: number;
  },
): void {
  const persistGlobal = options?.persistGlobal ?? true;
  const nextResolved: 'light' | 'dark' = targetIsDark ? 'dark' : 'light';

  if (persistGlobal) {
    writeStoredTheme(nextSelected);
    dispatchThemeEvent(nextSelected, nextResolved);
  }

  if (!canAnimateWave() || !ensureWaveElements()) {
    stopWave();
    applyRootDarkClass(targetIsDark, true);
    wave.baseIsDark = targetIsDark;
    wave.targetIsDark = targetIsDark;
    options?.onCommit?.();
    return;
  }

  wave.coverDurationMs = Math.max(200, options?.coverDurationMs ?? COVER_DURATION_MS);
  wave.pendingCommit = options?.onCommit ?? null;

  if (wave.phase !== 'idle') {
    wave.targetIsDark = targetIsDark;

    if (wave.phase === 'covering' || wave.phase === 'reversing') {
      if (targetIsDark === wave.baseIsDark) {
        wave.pendingCommit = null;
        wave.phase = 'reversing';
      } else {
        if (wave.curtainIsDark !== targetIsDark) {
          paintCurtain(targetIsDark);
        }
        wave.phase = 'covering';
      }
      ensureWaveLoop();
      return;
    }

    if (wave.phase === 'exiting' || wave.phase === 'returning') {
      if (targetIsDark === wave.baseIsDark) {
        wave.pendingCommit = null;
        wave.phase = 'exiting';
      } else {
        paintCurtain(targetIsDark);
        wave.phase = 'returning';
      }
      ensureWaveLoop();
      return;
    }
  }

  const currentIsDark =
    typeof document !== 'undefined' ? document.documentElement.classList.contains('dark') : false;
  wave.baseIsDark = currentIsDark;
  wave.targetIsDark = targetIsDark;

  if (currentIsDark === targetIsDark) {
    options?.onCommit?.();
    return;
  }

  paintCurtain(targetIsDark);
  if (wave.overlay) {
    wave.overlay.style.display = 'block';
  }
  wave.phase = 'covering';
  wave.progress = 0;
  renderWavePosition(-100);
  ensureWaveLoop();
}

/**
 * Unified helper for any page (including `/auth/signin`) that wants to trigger
 * the exact same crash-proof pure-DOM wave transition.
 */
export function executeThemeTransition({
  theme,
  setTheme,
  duration,
}: ThemeTransitionOptions): void {
  const selected: 'light' | 'dark' | 'system' =
    theme === 'light' || theme === 'dark' ? theme : 'system';
  const targetIsDark = resolveThemeIsDark(selected);

  startOrReverseThemeWave(selected, targetIsDark, {
    persistGlobal: false,
    coverDurationMs: duration,
    onCommit: () => {
      setTheme(theme);
    },
  });
}

/**
 * Resets module-level transition state and removes the overlay (used in unit tests).
 */
export function _resetThemeTransitionStateForTesting(): void {
  cancelPendingTransitionReset();
  stopWave();
  if (wave.overlay) {
    wave.overlay.remove();
  }
  wave.overlay = null;
  wave.curtain = null;
  wave.topCrestPath = null;
  wave.topCrestBackPath = null;
  wave.bottomCrestPath = null;
  wave.bottomCrestBackPath = null;
  wave.baseIsDark = false;
  wave.targetIsDark = false;
  wave.curtainIsDark = false;
  wave.coverDurationMs = COVER_DURATION_MS;
  wave.lastFrameAt = 0;
}
