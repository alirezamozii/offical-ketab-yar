import { describe, expect, it, vi, beforeEach } from 'vitest';
import {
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
  const animations: Array<{
    playbackRate: number;
    cancel: ReturnType<typeof vi.fn>;
    onfinish: (() => void) | null;
    oncancel: (() => void) | null;
    playState: string;
  }> = [];
  const animateMock = vi.fn(() => {
    const anim = {
      playbackRate: 1,
      playState: 'running',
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
  return { animateMock, animations };
}

describe('compositor-native 3-layer ocean wave theme transition', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    document.documentElement.classList.remove('dark', 'theme-switching');
    _resetThemeTransitionStateForTesting();
  });

  it('commits immediately without overlay when prefers-reduced-motion is true', () => {
    mockMatchMedia(true);
    const setTheme = vi.fn();

    executeThemeTransition({ theme: 'dark', setTheme });

    expect(setTheme).toHaveBeenCalledWith('dark');
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(isThemeTransitionActive()).toBe(false);
    expect(document.getElementById('bz-theme-wave-overlay')).toBeNull();
  });

  it('creates a single reusable 3-layer overlay using element.animate without startViewTransition', () => {
    mockMatchMedia(false);
    const { animateMock } = mockElementAnimate();
    const startViewTransitionSpy = vi.fn();
    (document as unknown as { startViewTransition?: unknown }).startViewTransition =
      startViewTransitionSpy;
    const setTheme = vi.fn();

    executeThemeTransition({ theme: 'dark', setTheme });

    expect(startViewTransitionSpy).not.toHaveBeenCalled();
    expect(animateMock).toHaveBeenCalled();
    expect(isThemeTransitionActive()).toBe(true);
    expect(getActiveWaveTargetIsDark()).toBe(true);

    const overlay = document.getElementById('bz-theme-wave-overlay');
    expect(overlay).not.toBeNull();
    expect(overlay?.style.display).toBe('block');
  });

  it('reverses playbackRate smoothly on rapid spam clicks without creating extra overlays', () => {
    mockMatchMedia(false);
    const { animations } = mockElementAnimate();
    const setTheme = vi.fn();

    for (let i = 0; i < 20; i++) {
      executeThemeTransition({ theme: i % 2 === 0 ? 'dark' : 'light', setTheme });
    }

    const overlays = document.querySelectorAll('#bz-theme-wave-overlay');
    expect(overlays).toHaveLength(1);
    expect(isThemeTransitionActive()).toBe(true);
    expect(getActiveWaveTargetIsDark()).toBe(false);
    // Last animation (curtain sweep) should be reversed (-1)
    const sweep = animations[animations.length - 1];
    expect(sweep.playbackRate).toBe(-1);
  });

  it('cleans up cleanly when reset', () => {
    mockMatchMedia(false);
    mockElementAnimate();

    executeThemeTransition({ theme: 'dark', setTheme: vi.fn() });
    expect(isThemeTransitionActive()).toBe(true);

    _resetThemeTransitionStateForTesting();
    expect(isThemeTransitionActive()).toBe(false);
    expect(getActiveWaveTargetIsDark()).toBeNull();
    expect(document.getElementById('bz-theme-wave-overlay')).toBeNull();
  });
});
