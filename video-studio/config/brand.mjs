/**
 * Bookzi Video Studio — Brand Design Tokens
 * Synced directly with src/app/globals.css (warm sepia cream, deep charcoal, bronze-gold).
 * STRICT RULE: Zero foreign blue hues anywhere in the video studio!
 */

export const BRAND = {
  nameFa: 'بوکزی',
  nameEn: 'Bookzi',
  tagline: 'کتاب‌های انگلیسی، با زیرنویس فارسی',
  demoUrl: 'bookzi.ir',

  // Light Mode — soft warm sepia cream (from :root in globals.css)
  light: {
    bg: '#f1ece3',          // hsl(38 30% 93%)
    bgBright: '#fdfcfa',    // --color-beige-50
    bgEdge: '#e6ded0',      // warm aged paper vignette
    card: '#f8f5ef',        // hsl(38 35% 96%)
    popover: '#fbf9f6',     // hsl(38 40% 98%)
    fg: '#33291f',          // hsl(30 25% 16%)
    mutedFg: '#675c51',     // hsl(32 12% 36%)
    border: '#dcd2c2',      // hsl(36 24% 82%)
    primary: '#875c27',     // hsl(35 55% 34%) WCAG AA bronze-gold
    primarySoft: '#f0e2cc', // hsl(36 50% 88%)
  },

  // Dark Mode — deep warm charcoal (from .dark in globals.css)
  dark: {
    bg: '#15110e',          // hsl(26 14% 7%)
    bgDeep: '#0d0a08',      // editorial stage depth
    card: '#1f1a16',        // hsl(26 12% 11%)
    popover: '#2b251f',     // hsl(26 14% 15%)
    fg: '#ece6db',          // hsl(38 28% 90%)
    mutedFg: '#a39b90',     // hsl(36 10% 60%)
    border: '#443c35',      // hsl(28 12% 24%)
    primary: '#ca9e5d',     // hsl(38 50% 58%) warm bronze gold
    primaryGlow: 'rgba(184, 149, 106, 0.34)',
  },

  // Raw gold/bronze ramp from globals.css
  gold: {
    50: '#faf9f7',
    100: '#f5f2ed',
    200: '#ebe4d9',
    300: '#ddd0bd',
    400: '#cdb89a',
    500: '#b8956a',
    600: '#a67f56',
    700: '#8a6847',
    800: '#6d523a',
    900: '#523d2c',
    950: '#3a2b20',
  },

  // Subtle semantic warm sage for correct game matches (harmonized with sepia)
  semantic: {
    success: '#4e8a62',
    successSoft: 'rgba(78, 138, 98, 0.18)',
    highlightYellow: 'rgba(251, 209, 32, 0.38)',
    highlightGold: 'rgba(202, 172, 105, 0.44)',
    highlightOrange: 'rgba(252, 156, 74, 0.36)',
  },

  // Cursor visual polish — Bookzi matte-black rounded pointer PNG
  cursor: {
    sizePx: 48,
    hotspotX: 18.8, // tuned for 1000x1080 asset scaled to 48px wide
    hotspotY: 15.6,
    shadowLight: 'drop-shadow(0 0 2px rgba(255,255,255,0.92)) drop-shadow(0 6px 14px rgba(18,15,12,0.32)) drop-shadow(0 0 8px rgba(184,149,106,0.22))',
    shadowDark: 'drop-shadow(0 0 2.5px rgba(255,250,240,0.95)) drop-shadow(0 0 12px rgba(205,184,154,0.58)) drop-shadow(0 8px 18px rgba(0,0,0,0.48))',
    rippleColor: 'rgba(184, 149, 106, 0.88)',
    rippleFill: 'rgba(184, 149, 106, 0.16)',
  },

  // Rhythm & timing — 120 BPM (LangEase-inspired trailer energy)
  audio: {
    bpm: 120,
    beatDropSec: 10.0, // Beat drops right as Act 1 question hook resolves into Bookzi logo!
    beatSec: 0.5,      // 60 / 120 = 0.5s per beat
    barSec: 2.0,       // 4 beats per bar
  },
};

export const W = 1920;
export const H = 1080;
export const FPS = 30;

export const beatFrame = (beatIndex, offsetSec = 0) =>
  Math.round((offsetSec + beatIndex * BRAND.audio.beatSec) * FPS);
