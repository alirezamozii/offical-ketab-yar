/**
 * Bookzi Video Studio v3.0 — Render, Aspect Ratio & Audio Presets
 * Tuned for local PC rendering (fast draft iteration → 4K60 master export).
 */

export const ASPECT_PRESETS = {
  '16:9': {
    id: '16:9',
    label: 'یوتیوب / لندینگ (۱۶:۹)',
    width: 1920,
    height: 1080,
    stageFrame: { width: 1680, height: 945, radius: 26 },
    captionBottomPx: 44,
    captionFontPx: 32,
    kickerTopPx: 38,
    kickerSidePx: 56,
    safeMarginX: 80,
    safeMarginY: 60,
  },
  '9:16': {
    id: '9:16',
    label: 'ریلز / استوری / شورتس (۹:۱۶)',
    width: 1080,
    height: 1920,
    stageFrame: { width: 960, height: 1120, radius: 34 },
    captionBottomPx: 140,
    captionFontPx: 34,
    kickerTopPx: 88,
    kickerSidePx: 48,
    safeMarginX: 64,
    safeMarginY: 160,
  },
  '1:1': {
    id: '1:1',
    label: 'پست اینستاگرام / لینکدین (۱:۱)',
    width: 1080,
    height: 1080,
    stageFrame: { width: 960, height: 640, radius: 24 },
    captionBottomPx: 48,
    captionFontPx: 28,
    kickerTopPx: 34,
    kickerSidePx: 42,
    safeMarginX: 54,
    safeMarginY: 48,
  },
  '4:5': {
    id: '4:5',
    label: 'پست عمودی اینستاگرام (۴:۵)',
    width: 1080,
    height: 1350,
    stageFrame: { width: 960, height: 760, radius: 26 },
    captionBottomPx: 72,
    captionFontPx: 30,
    kickerTopPx: 52,
    kickerSidePx: 46,
    safeMarginX: 56,
    safeMarginY: 64,
  },
};

export const QUALITY_PRESETS = {
  draft: {
    id: 'draft',
    label: 'پیش‌نمایش سریع (720p · 24fps)',
    scale: 2 / 3,
    fps: 24,
    jpegQuality: 78,
    crf: 26,
    x264Preset: 'ultrafast',
    audioBitrate: '128k',
  },
  hd: {
    id: 'hd',
    label: 'استاندارد شبکه‌ها (1080p · 30fps)',
    scale: 1,
    fps: 30,
    jpegQuality: 90,
    crf: 19,
    x264Preset: 'fast',
    audioBitrate: '192k',
  },
  master: {
    id: 'master',
    label: 'مستر سینمایی (1080p · 60fps)',
    scale: 1,
    fps: 60,
    jpegQuality: 94,
    crf: 16,
    x264Preset: 'medium',
    audioBitrate: '256k',
  },
  '4k': {
    id: '4k',
    label: 'فوق‌وضوح (4K · 30fps)',
    scale: 2,
    fps: 30,
    jpegQuality: 94,
    crf: 17,
    x264Preset: 'medium',
    audioBitrate: '320k',
  },
};

export const AUDIO_MOODS = {
  trailer: { id: 'trailer', label: 'تریلر پرانرژی (120 BPM + دراپ + پیانو گرم)' },
  ambient: { id: 'ambient', label: 'آرام و کتابی (پد و پیانو نرم، بدون کیک سنگین)' },
  kinetic: { id: 'kinetic', label: 'تند و کات‌محور (128 BPM برای ریلز و شورتس)' },
  minimal: { id: 'minimal', label: 'مینیمال (فقط افکت‌های صوتی بدون موزیک)' },
  none: { id: 'none', label: 'بدون صدا (فقط ویدیو خام)' },
};

/** Resolve output pixel dimensions + scaled frame metrics for any aspect & quality combo */
export function resolveRenderProfile(aspectKey = '16:9', qualityKey = 'hd', fpsOverride = null) {
  const aspect = ASPECT_PRESETS[aspectKey] || ASPECT_PRESETS['16:9'];
  const quality = QUALITY_PRESETS[qualityKey] || QUALITY_PRESETS.hd;
  const width = Math.round((aspect.width * quality.scale) / 2) * 2;
  const height = Math.round((aspect.height * quality.scale) / 2) * 2;
  const fps = Number.isFinite(fpsOverride) && fpsOverride > 0 ? Math.round(fpsOverride) : quality.fps;
  return {
    aspect: aspect.id,
    aspectLabel: aspect.label,
    quality: quality.id,
    qualityLabel: quality.label,
    // Logical design space stays at aspect.width x aspect.height (crisp scaling via deviceScaleFactor!)
    designWidth: aspect.width,
    designHeight: aspect.height,
    // Actual encoded video dimensions
    outputWidth: width,
    outputHeight: height,
    deviceScaleFactor: quality.scale,
    fps,
    jpegQuality: quality.jpegQuality,
    crf: quality.crf,
    x264Preset: quality.x264Preset,
    audioBitrate: quality.audioBitrate,
    stageFrame: aspect.stageFrame,
    captionBottomPx: aspect.captionBottomPx,
    captionFontPx: aspect.captionFontPx,
    kickerTopPx: aspect.kickerTopPx,
    kickerSidePx: aspect.kickerSidePx,
    safeMarginX: aspect.safeMarginX,
    safeMarginY: aspect.safeMarginY,
  };
}

/** Built-in selector catalog for extracting real Bookzi UI components on local PC */
export const DEFAULT_ELEMENT_SELECTORS = [
  { key: 'header', route: '/', theme: 'dark', selector: 'header', pad: 0 },
  { key: 'hero-cta', route: '/', theme: 'light', selector: 'main a[href*="/library"], main a[href*="/start"]', pad: 18 },
  { key: 'first-book-card', route: '/library', theme: 'dark', selector: 'a[href*="/books/"]', pad: 16 },
  { key: 'book-detail-cta', route: '/books/atomic-habits', theme: 'dark', selector: 'a[href*="/books/read/"], main button', pad: 20 },
  { key: 'quote-card', route: '/quotes', theme: 'dark', selector: '[data-quote-card], main article, main section > div > div', pad: 16 },
  { key: 'leaderboard-top', route: '/leaderboard', theme: 'dark', selector: 'main section, main [role="list"], main ul', pad: 14 },
  { key: 'dashboard-hero', route: '/dashboard', theme: 'dark', selector: 'main section', pad: 14 },
  { key: 'vocab-summary', route: '/vocabulary', theme: 'dark', selector: 'main section', pad: 14 },
];
