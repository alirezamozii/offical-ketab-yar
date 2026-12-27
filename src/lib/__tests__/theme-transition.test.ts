import { describe, expect, it, vi, beforeEach } from 'vitest';
import {
  buildWaveClipKeyframes,
  buildWavePolygon,
  executeThemeTransition,
  getActiveWaveTargetIsDark,
  isThemeTransitionActive,
  _resetThemeTransitionStateForTesting,
} from '@/lib/theme-transition';

function mockMatchMedia(prefersReducedMotion: boolean) {
  vi.spyOn(window, 'matchMedia').mockImplementation((query) => ({
    matches: prefersReducedMotion && query.includes('prefers-reduced-motion: reduce'),
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }));
}

function mockElementAnimate() {
  const calls: Array<{ keyframes: Keyframe[]; options: KeyframeAnimationOptions }> = [];
  const animations: Array<{
    cancel: ReturnType<typeof vi.fn>;
    onfinish: (() => void) | null;
    oncancel: (() => void) | null;
  }> = [];

  const animateMock = vi.fn((keyframes: Keyframe[], options: KeyframeAnimationOptions) => {
    calls.push({ keyframes, options });
    const anim = {
      cancel: vi.fn(),
      onfinish: null as (() => void) | null,
      oncancel: null as (() => void) | null,
    };
    animations.push(anim);
    return anim as unknown as Animation;
  });

  Object.defineProperty(Element.prototype, 'animate', {
    configurable: true,
    writable: true,
    value: animateMock,
  });

  return { animateMock, calls, animations };
}

function mockStartViewTransition() {
  const transitions: Array<{
    skipTransition: ReturnType<typeof vi.fn>;
    resolveReady: () => void;
    resolveFinished: () => void;
  }> = [];

  const startVTSpy = vi.fn((cb: () => void) => {
    cb();
    let resolveReady!: () => void;
    let resolveFinished!: () => void;
    const ready = new Promise<void>((res) => {
      resolveReady = res;
    });
    const finished = new Promise<void>((res) => {
      resolveFinished = res;
    });
    const skipTransition = vi.fn(() => {
      resolveReady();
      resolveFinished();
    });
    const entry = { skipTransition, resolveReady, resolveFinished };
    transitions.push(entry);
    return { ready, finished, skipTransition };
  });

  Object.defineProperty(document, 'startViewTransition', {
    configurable: true,
    writable: true,
    value: startVTSpy,
  });

  return { startVTSpy, transitions };
}

describe('directional ocean-wave theme transition', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    document.documentElement.classList.remove('dark', 'theme-switching');
    document.documentElement.removeAttribute('data-theme-wave');
    delete (document as unknown as { startViewTransition?: unknown }).startViewTransition;
    _resetThemeTransitionStateForTesting();
  });

  it('commits immediately without ViewTransition or overlay when prefers-reduced-motion is true', () => {
    mockMatchMedia(true);
    const { startVTSpy } = mockStartViewTransition();
    const setTheme = vi.fn();

    executeThemeTransition({ theme: 'dark', setTheme });

    expect(startVTSpy).not.toHaveBeenCalled();
    expect(setTheme).toHaveBeenCalledWith('dark');
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(isThemeTransitionActive()).toBe(false);
    expect(document.getElementById('bz-theme-wave-fallback')).toBeNull();
  });

  it('sweeps TOP to BOTTOM for DARK mode via startViewTransition wave clip-path', async () => {
    mockMatchMedia(false);
    const { calls } = mockElementAnimate();
    const { startVTSpy, transitions } = mockStartViewTransition();
    const setTheme = vi.fn();

    executeThemeTransition({ theme: 'dark', setTheme });

    expect(startVTSpy).toHaveBeenCalledTimes(1);
    expect(setTheme).toHaveBeenCalledWith('dark');
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(document.documentElement.getAttribute('data-theme-wave')).toBe('to-dark');
    expect(isThemeTransitionActive()).toBe(true);
    expect(getActiveWaveTargetIsDark()).toBe(true);

    transitions[0].resolveReady();
    await Promise.resolve();
    await Promise.resolve();

    expect(calls).toHaveLength(1);
    expect(calls[0].options.pseudoElement).toBe('::view-transition-new(root)');
    const first = String(calls[0].keyframes[0].clipPath);
    const last = String(calls[0].keyframes[calls[0].keyframes.length - 1].clipPath);
    expect(first.startsWith('polygon(0% -10%, 100% -10%')).toBe(true);
    expect(last).toContain('112.00%');

    transitions[0].resolveFinished();
    await Promise.resolve();
    await Promise.resolve();
    expect(isThemeTransitionActive()).toBe(false);
    expect(document.documentElement.getAttribute('data-theme-wave')).toBeNull();
  });

  it('sweeps BOTTOM to TOP for LIGHT mode via startViewTransition wave clip-path', async () => {
    document.documentElement.classList.add('dark');
    mockMatchMedia(false);
    const { calls } = mockElementAnimate();
    const { startVTSpy, transitions } = mockStartViewTransition();
    const setTheme = vi.fn();

    executeThemeTransition({ theme: 'light', setTheme });

    expect(startVTSpy).toHaveBeenCalledTimes(1);
    expect(setTheme).toHaveBeenCalledWith('light');
    expect(document.documentElement.classList.contains('dark')).toBe(false);
    expect(document.documentElement.getAttribute('data-theme-wave')).toBe('to-light');

    transitions[0].resolveReady();
    await Promise.resolve();
    await Promise.resolve();

    expect(calls).toHaveLength(1);
    expect(calls[0].options.pseudoElement).toBe('::view-transition-new(root)');
    const first = String(calls[0].keyframes[0].clipPath);
    const last = String(calls[0].keyframes[calls[0].keyframes.length - 1].clipPath);
    expect(first.startsWith('polygon(100% 112%, 0% 112%')).toBe(true);
    expect(last).toContain('-12.00%');

    transitions[0].resolveFinished();
    await Promise.resolve();
    await Promise.resolve();
    expect(isThemeTransitionActive()).toBe(false);
  });

  it('cancels previous active ViewTransition via skipTransition on rapid clicks', () => {
    mockMatchMedia(false);
    mockElementAnimate();
    const { startVTSpy, transitions } = mockStartViewTransition();
    const setTheme = vi.fn();

    executeThemeTransition({ theme: 'dark', setTheme });
    executeThemeTransition({ theme: 'light', setTheme });
    executeThemeTransition({ theme: 'dark', setTheme });

    expect(startVTSpy).toHaveBeenCalledTimes(3);
    expect(transitions[0].skipTransition).toHaveBeenCalledTimes(1);
    expect(transitions[1].skipTransition).toHaveBeenCalledTimes(1);
    expect(transitions[2].skipTransition).not.toHaveBeenCalled();
    expect(getActiveWaveTargetIsDark()).toBe(true);
    expect(document.documentElement.classList.contains('dark')).toBe(true);
  });

  it('uses directional fallback overlay when startViewTransition is unavailable', () => {
    mockMatchMedia(false);
    const { calls, animations } = mockElementAnimate();
    const setTheme = vi.fn();

    executeThemeTransition({ theme: 'dark', setTheme });

    const overlay = document.getElementById('bz-theme-wave-fallback');
    expect(overlay).not.toBeNull();
    expect(calls).toHaveLength(1);
    // Dark sweeps from negative top offset to positive bottom offset
    expect(String(calls[0].keyframes[0].transform)).toContain('-68vh');
    expect(String(calls[0].keyframes[2].transform)).toContain('108vh');

    animations[0].onfinish?.();
    expect(isThemeTransitionActive()).toBe(false);
    expect(document.getElementById('bz-theme-wave-fallback')).toBeNull();
  });

  it('builds consistent vertex counts and NaN-free wave polygons in both directions', () => {
    const darkFrames = buildWaveClipKeyframes(true, 16);
    const lightFrames = buildWaveClipKeyframes(false, 16);
    expect(darkFrames).toHaveLength(17);
    expect(lightFrames).toHaveLength(17);

    const expectedVertices = 2 + 33; // 2 anchors + (32 segments + 1)
    for (const f of [...darkFrames, ...lightFrames]) {
      const poly = String(f.clipPath);
      expect(poly).not.toContain('NaN');
      expect(poly.split(',')).toHaveLength(expectedVertices);
    }

    const midDark = buildWavePolygon(0.5, true);
    const midLight = buildWavePolygon(0.5, false);
    expect(midDark).toContain('0% -10%');
    expect(midLight).toContain('100% 112%');
  });
});
