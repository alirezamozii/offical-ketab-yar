import type React from 'react';

export const THEME_STORAGE_KEY = 'theme';
export const THEME_CHANGE_EVENT = 'ky:theme-change';

/**
 * Silky, calm 3-layer ocean wave durations (ms).
 * Uses ONLY compositor-thread Web Animations API (`transform: translate3d(...)`)
 * on a single reusable DOM overlay — ZERO `document.startViewTransition`,
 * ZERO `clip-path`, ZERO `filter: drop-shadow`, ZERO JS per-frame rAF loop.
 * Runs at native 60/120fps even during heavy React re-renders and is 100%
 * immune to Chromium "Aw, Snap!" crashes under rapid spam toggling.
 */
export const COVER_DURATION_MS = 460;
export const EXIT_DURATION_MS = 540;

const WAVE_CREST_HEIGHT_PX = 180;

/** Match Bookzi's warm espresso dark & warm cream light palette + warm gold foam crest. */
const DARK_PALETTE = {
  body: '#17120e',
  mid: '#281f17',
  back: '#c89b5a',
  backOpacity: '0.28',
  rim: '#d4a96a',
};

const LIGHT_PALETTE = {
  body: '#f6f1e7',
  mid: '#e8dcc7',
  back: '#c89b5a',
  backOpacity: '0.26',
  rim: '#b68443',
};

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

type WavePhase = 'idle' | 'covering' | 'exiting';

interface WaveElements {
  overlay: HTMLDivElement;
  curtain: HTMLDivElement;
  body: HTMLDivElement;
  topFront: SVGPathElement;
  topMid: SVGPathElement;
  topBack: SVGPathElement;
  topRim: SVGPathElement;
  bottomFront: SVGPathElement;
  bottomMid: SVGPathElement;
  bottomBack: SVGPathElement;
  bottomRim: SVGPathElement;
  topSvg: SVGSVGElement;
  bottomSvg: SVGSVGElement;
}

interface WaveState {
  phase: WavePhase;
  /** Theme currently displayed on `document.documentElement` */
  baseIsDark: boolean;
  /** Latest requested target theme */
  targetIsDark: boolean;
  /** Color theme currently rendered by the wave curtain */
  curtainIsDark: boolean;
  /** Current direction: 1 = forward, -1 = reversed */
  direction: 1 | -1;
  /** Cover duration override */
  coverDurationMs: number;
  /** Latest commit callback invoked atomically behind the opaque curtain */
  pendingCommit: (() => void) | null;
  /** Compositor animation for vertical sweep */
  sweepAnim: Animation | null;
  /** Compositor animations for horizontal water ripple */
  driftTopAnim: Animation | null;
  driftBottomAnim: Animation | null;
  /** Timer used for the single silent paint frame during theme swap */
  swapRaf: number;
  els: WaveElements | null;
}

const wave: WaveState = {
  phase: 'idle',
  baseIsDark: false,
  targetIsDark: false,
  curtainIsDark: false,
  direction: 1,
  coverDurationMs: COVER_DURATION_MS,
  pendingCommit: null,
  sweepAnim: null,
  driftTopAnim: null,
  driftBottomAnim: null,
  swapRaf: 0,
  els: null,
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

/**
 * Builds a seamless 200%-wide repeating ocean wave SVG so horizontal drift
 * loops with zero visible seam.
 */
function createSeamlessWaveSvg(flipVertical: boolean) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 2880 180');
  svg.setAttribute('preserveAspectRatio', 'none');
  svg.setAttribute('aria-hidden', 'true');
  svg.style.cssText = [
    'display:block',
    'width:200%',
    `height:${WAVE_CREST_HEIGHT_PX}px`,
    'flex-shrink:0',
    'will-change:transform',
    flipVertical ? 'transform-origin:center' : '',
  ]
    .filter(Boolean)
    .join(';');

  // Back golden-tinted swell (highest peak, gives unmistakable sea wave depth)
  const back = document.createElementNS(ns, 'path');
  back.setAttribute(
    'd',
    'M0,96 C240,12 480,158 720,86 C960,14 1200,158 1440,96 C1680,12 1920,158 2160,86 C2400,14 2640,158 2880,96 L2880,180 L0,180 Z',
  );

  // Mid translucent swell
  const mid = document.createElementNS(ns, 'path');
  mid.setAttribute(
    'd',
    'M0,118 C220,168 460,42 720,108 C980,174 1220,46 1440,118 C1660,168 1900,42 2160,108 C2420,174 2660,46 2880,118 L2880,180 L0,180 Z',
  );
  mid.setAttribute('opacity', '0.72');

  // Front crisp wave body
  const front = document.createElementNS(ns, 'path');
  front.setAttribute(
    'd',
    'M0,140 C180,68 420,176 720,128 C1020,80 1260,176 1440,140 C1620,68 1860,176 2160,128 C2460,80 2700,176 2880,140 L2880,180 L0,180 Z',
  );

  // Subtle luminous gold foam rim along the front crest
  const rim = document.createElementNS(ns, 'path');
  rim.setAttribute(
    'd',
    'M0,140 C180,68 420,176 720,128 C1020,80 1260,176 1440,140 C1620,68 1860,176 2160,128 C2460,80 2700,176 2880,140',
  );
  rim.setAttribute('fill', 'none');
  rim.setAttribute('stroke-width', '3.5');
  rim.setAttribute('stroke-opacity', '0.65');

  svg.appendChild(back);
  svg.appendChild(mid);
  svg.appendChild(front);
  svg.appendChild(rim);

  // Wrap SVG in a clipped row so flipping vertical doesn't fight horizontal drift transform
  const row = document.createElement('div');
  row.style.cssText = [
    'width:100%',
    `height:${WAVE_CREST_HEIGHT_PX}px`,
    'overflow:hidden',
    'flex-shrink:0',
    flipVertical ? 'transform:scaleY(-1)' : '',
  ]
    .filter(Boolean)
    .join(';');
  row.appendChild(svg);

  return { row, svg, back, mid, front, rim };
}

function ensureWaveElements(): WaveElements | null {
  if (typeof document === 'undefined' || !document.body) return null;
  if (wave.els && wave.els.overlay.isConnected) return wave.els;

  const existing = document.getElementById(OVERLAY_ID);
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
    `top:-${WAVE_CREST_HEIGHT_PX}px`,
    `height:calc(100vh + ${WAVE_CREST_HEIGHT_PX * 2}px)`,
    'display:flex',
    'flex-direction:column',
    'will-change:transform',
    'transform:translate3d(0, -100%, 0)',
  ].join(';');

  const top = createSeamlessWaveSvg(false);
  const body = document.createElement('div');
  body.style.cssText = 'flex:1;width:100%;margin:-1px 0;';
  const bottom = createSeamlessWaveSvg(true);

  curtain.appendChild(top.row);
  curtain.appendChild(body);
  curtain.appendChild(bottom.row);
  overlay.appendChild(curtain);
  document.body.appendChild(overlay);

  wave.els = {
    overlay,
    curtain,
    body,
    topSvg: top.svg,
    topBack: top.back,
    topMid: top.mid,
    topFront: top.front,
    topRim: top.rim,
    bottomSvg: bottom.svg,
    bottomBack: bottom.back,
    bottomMid: bottom.mid,
    bottomFront: bottom.front,
    bottomRim: bottom.rim,
  };
  return wave.els;
}

function paintCurtain(isDark: boolean): void {
  wave.curtainIsDark = isDark;
  if (!wave.els) return;
  const p = isDark ? DARK_PALETTE : LIGHT_PALETTE;

  wave.els.body.style.backgroundColor = p.body;

  for (const [back, mid, front, rim] of [
    [wave.els.topBack, wave.els.topMid, wave.els.topFront, wave.els.topRim],
    [wave.els.bottomBack, wave.els.bottomMid, wave.els.bottomFront, wave.els.bottomRim],
  ] as const) {
    back.setAttribute('fill', p.back);
    back.setAttribute('opacity', p.backOpacity);
    mid.setAttribute('fill', p.mid);
    front.setAttribute('fill', p.body);
    rim.setAttribute('stroke', p.rim);
  }
}

function startDriftAnimations(): void {
  if (!wave.els) return;
  if (typeof wave.els.topSvg.animate !== 'function') return;
  if (!wave.driftTopAnim || wave.driftTopAnim.playState === 'finished') {
    wave.driftTopAnim = wave.els.topSvg.animate(
      [{ transform: 'translate3d(0%, 0, 0)' }, { transform: 'translate3d(-50%, 0, 0)' }],
      { duration: 1800, iterations: Infinity, easing: 'linear' },
    );
  }
  if (!wave.driftBottomAnim || wave.driftBottomAnim.playState === 'finished') {
    wave.driftBottomAnim = wave.els.bottomSvg.animate(
      [{ transform: 'translate3d(-50%, 0, 0)' }, { transform: 'translate3d(0%, 0, 0)' }],
      { duration: 1400, iterations: Infinity, easing: 'linear' },
    );
  }
}

function cancelAllAnimations(): void {
  if (typeof window !== 'undefined' && wave.swapRaf) {
    window.cancelAnimationFrame(wave.swapRaf);
    wave.swapRaf = 0;
  }
  if (wave.sweepAnim) {
    wave.sweepAnim.onfinish = null;
    wave.sweepAnim.oncancel = null;
    try {
      wave.sweepAnim.cancel();
    } catch {}
    wave.sweepAnim = null;
  }
  if (wave.driftTopAnim) {
    try {
      wave.driftTopAnim.cancel();
    } catch {}
    wave.driftTopAnim = null;
  }
  if (wave.driftBottomAnim) {
    try {
      wave.driftBottomAnim.cancel();
    } catch {}
    wave.driftBottomAnim = null;
  }
}

function stopWave(): void {
  cancelAllAnimations();
  wave.phase = 'idle';
  wave.direction = 1;
  wave.pendingCommit = null;
  if (wave.els) {
    wave.els.curtain.style.transform = 'translate3d(0, -100%, 0)';
    wave.els.overlay.style.display = 'none';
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
      // Never let caller callback break animation cleanup
    }
  }
}

function runExitPhase(): void {
  if (!wave.els) {
    stopWave();
    return;
  }
  wave.phase = 'exiting';
  wave.direction = 1;

  if (wave.sweepAnim) {
    wave.sweepAnim.onfinish = null;
    try {
      wave.sweepAnim.cancel();
    } catch {}
    wave.sweepAnim = null;
  }

  if (typeof wave.els.curtain.animate !== 'function') {
    stopWave();
    return;
  }

  wave.els.curtain.style.transform = 'translate3d(0, 0%, 0)';
  const anim = wave.els.curtain.animate(
    [{ transform: 'translate3d(0, 0%, 0)' }, { transform: 'translate3d(0, 100%, 0)' }],
    {
      duration: EXIT_DURATION_MS,
      easing: 'cubic-bezier(0.32, 0.0, 0.25, 1)',
      fill: 'forwards',
    },
  );
  wave.sweepAnim = anim;

  anim.onfinish = () => {
    if (wave.sweepAnim !== anim) return;
    if (wave.direction === -1) {
      // Reversed back to 0% (full cover) during exit -> swap to new requested target & exit again
      commitWaveTarget();
      runExitPhase();
      return;
    }
    stopWave();
  };
}

function runCoverPhase(): void {
  if (!wave.els) {
    commitWaveTarget();
    stopWave();
    return;
  }
  wave.phase = 'covering';
  wave.direction = 1;
  wave.els.overlay.style.display = 'block';
  startDriftAnimations();

  if (wave.sweepAnim) {
    wave.sweepAnim.onfinish = null;
    try {
      wave.sweepAnim.cancel();
    } catch {}
    wave.sweepAnim = null;
  }

  if (typeof wave.els.curtain.animate !== 'function') {
    commitWaveTarget();
    stopWave();
    return;
  }

  const anim = wave.els.curtain.animate(
    [{ transform: 'translate3d(0, -100%, 0)' }, { transform: 'translate3d(0, 0%, 0)' }],
    {
      duration: wave.coverDurationMs,
      easing: 'cubic-bezier(0.22, 0.61, 0.36, 1)',
      fill: 'forwards',
    },
  );
  wave.sweepAnim = anim;

  anim.onfinish = () => {
    if (wave.sweepAnim !== anim) return;
    if (wave.direction === -1) {
      // Reversed cleanly all the way back above the top edge — no DOM swap needed!
      stopWave();
      return;
    }
    // Pin curtain solidly at 0%, commit theme atomically, wait 1 paint frame, then glide down!
    if (wave.els) {
      wave.els.curtain.style.transform = 'translate3d(0, 0%, 0)';
    }
    commitWaveTarget();
    if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
      wave.swapRaf = window.requestAnimationFrame(() => {
        wave.swapRaf = 0;
        if (wave.phase === 'covering' && wave.direction === 1) {
          runExitPhase();
        }
      });
    } else {
      runExitPhase();
    }
  };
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
 * Runs or reverses the 3-layer flowing ocean wave curtain on Chromium's compositor thread.
 * Zero ViewTransition snapshots, zero `clip-path`, zero `filter`, zero lag.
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

  if (wave.phase !== 'idle' && wave.sweepAnim) {
    wave.targetIsDark = targetIsDark;

    if (wave.phase === 'covering') {
      if (targetIsDark === wave.baseIsDark) {
        wave.pendingCommit = null;
        wave.direction = -1;
        wave.sweepAnim.playbackRate = -1;
      } else {
        if (wave.curtainIsDark !== targetIsDark) {
          paintCurtain(targetIsDark);
        }
        wave.direction = 1;
        wave.sweepAnim.playbackRate = 1;
      }
      return;
    }

    if (wave.phase === 'exiting') {
      if (targetIsDark === wave.baseIsDark) {
        wave.pendingCommit = null;
        wave.direction = 1;
        wave.sweepAnim.playbackRate = 1;
      } else {
        paintCurtain(targetIsDark);
        wave.direction = -1;
        wave.sweepAnim.playbackRate = -1;
      }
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
  runCoverPhase();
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
  if (wave.els) {
    wave.els.overlay.remove();
  }
  wave.els = null;
  wave.baseIsDark = false;
  wave.targetIsDark = false;
  wave.curtainIsDark = false;
  wave.coverDurationMs = COVER_DURATION_MS;
}
