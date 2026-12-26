/**
 * src/lib/epub-media.ts
 * -----------------------------------------------------------------------------
 * Server-side image analysis & theme-aware optimization for EPUB imports.
 *
 * Goals:
 *  - Never drop a jarring white rectangle into Sepia, Dark, or High-Contrast
 *    reader themes.
 *  - Classify images into: cover | diagram | photo | logo | divider.
 *  - For monochrome / ink-on-white diagrams and charts:
 *      * Trim excess outer white margin (preserving breathing padding).
 *      * Convert white background pixels into a TRUE alpha transparency channel
 *        so the ink draws directly on Light & Sepia paper with zero box, and
 *        cleanly inverts to warm cream/white ink on Dark & High-Contrast themes.
 *  - For colored charts/photos/covers:
 *      * Preserve full color fidelity, optimize to WebP, and generate a tiny
 *        base64 WebP blur-up data URL matching Bookzi's `blurhash` convention.
 *  - For cover images:
 *      * Extract dominant gradient colors (`coverFrom`, `coverTo`, `coverAccent`)
 *        via Bookzi's existing `extractDominantColors`.
 * -----------------------------------------------------------------------------
 */

import sharp from 'sharp';
import { extractDominantColors, type DominantColors } from './extract-colors';
import type { ImagePresentation } from './reader/types';

export interface ImageAnalysis {
  width: number;
  height: number;
  aspectRatio: number;
  hasAlpha: boolean;
  whiteRatio: number;
  nearWhiteRatio: number;
  borderWhiteRatio: number;
  monochromeRatio: number;
  avgInkLum: number;
  presentation: ImagePresentation;
  hasLightBg: boolean;
  isMonochrome: boolean;
}

export interface ProcessedEpubImage {
  data: Buffer;
  mimeType: 'image/webp';
  ext: '.webp';
  width: number;
  height: number;
  aspectRatio: number;
  blurhash: string;
  presentation: ImagePresentation;
  hasLightBg: boolean;
  isMonochrome: boolean;
  isTransparent: boolean;
  sizeBytes: number;
  colors?: DominantColors;
}

export interface AnalyzeHints {
  sourceHref?: string;
  alt?: string;
  className?: string;
  isCover?: boolean;
  inBackmatter?: boolean;
  isInsideFigure?: boolean;
}

const MAX_INPUT_PIXELS = 40_000_000;
const MAX_DIAGRAM_WIDTH = 1600;
const MAX_PHOTO_WIDTH = 1400;
const MAX_COVER_WIDTH = 900;
const MAX_LOGO_WIDTH = 400;

/** Build a tiny blurred base64 WebP data URL for progressive blur-up placeholders. */
export async function generateBlurDataUrl(buffer: Buffer): Promise<string> {
  try {
    const tiny = await sharp(buffer, { limitInputPixels: MAX_INPUT_PIXELS })
      .resize(20, 20, { fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 45 })
      .toBuffer();
    return `data:image/webp;base64,${tiny.toString('base64')}`;
  } catch {
    return '';
  }
}

/**
 * Sample pixel statistics (white ratio, border whiteness, saturation, ink luminance)
 * and classify how the reader should present the image across Light/Sepia/Dark themes.
 */
export async function analyzeEpubImage(
  buffer: Buffer,
  hints: AnalyzeHints = {},
): Promise<ImageAnalysis> {
  const meta = await sharp(buffer, { limitInputPixels: MAX_INPUT_PIXELS }).metadata();
  const width = meta.width || 1;
  const height = meta.height || 1;
  const aspectRatio = Number((width / Math.max(1, height)).toFixed(3));
  const hasAlpha = Boolean(meta.hasAlpha);

  const { data: raw, info } = await sharp(buffer, { limitInputPixels: MAX_INPUT_PIXELS })
    .resize(180, 180, { fit: 'inside', withoutEnlargement: true })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  let whiteCount = 0;
  let nearWhiteCount = 0;
  let monoCount = 0;
  let borderWhite = 0;
  let borderTotal = 0;
  let inkLumSum = 0;
  let inkCount = 0;
  let opaqueCount = 0;

  const w = info.width;
  const h = info.height;
  const ch = info.channels;

  for (let y = 0; y < h; y++) {
    const isRowBorder = y < 4 || y >= h - 4;
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * ch;
      const r = raw[idx];
      const g = raw[idx + 1];
      const b = raw[idx + 2];
      const a = raw[idx + 3];

      const isBorder = isRowBorder || x < 4 || x >= w - 4;
      if (a < 20) {
        if (isBorder) {
          borderTotal++;
          borderWhite++;
        }
        continue;
      }

      opaqueCount++;
      const max = Math.max(r, g, b);
      const min = Math.min(r, g, b);
      const sat = max === 0 ? 0 : (max - min) / max;
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;

      if (lum > 238 && sat < 0.09) whiteCount++;
      if (lum > 218 && sat < 0.13) nearWhiteCount++;
      if (sat < 0.15) monoCount++;

      if (lum < 200) {
        inkLumSum += lum;
        inkCount++;
      }

      if (isBorder) {
        borderTotal++;
        if (lum > 230 && sat < 0.12) borderWhite++;
      }
    }
  }

  const denom = Math.max(1, opaqueCount);
  const whiteRatio = whiteCount / denom;
  const nearWhiteRatio = nearWhiteCount / denom;
  const monochromeRatio = monoCount / denom;
  const borderWhiteRatio = borderTotal > 0 ? borderWhite / borderTotal : 0;
  const avgInkLum = inkCount > 0 ? inkLumSum / inkCount : 128;

  const isMonochrome = monochromeRatio >= 0.88;
  const hasLightBg =
    !hasAlpha && ((borderWhiteRatio >= 0.55 && whiteRatio >= 0.5) || nearWhiteRatio >= 0.78);

  const hrefLower = (hints.sourceHref || '').toLowerCase();
  const altLower = (hints.alt || '').toLowerCase();
  const classLower = (hints.className || '').toLowerCase();

  let presentation: ImagePresentation = 'photo';

  if (hints.isCover) {
    presentation = 'cover';
  } else if (
    /(^|[/_\-.])(dots|divider|ornament|flourish|rule|sep|separator|stars|dingbat)([/_\-.]|$)/i.test(
      hrefLower,
    ) ||
    (aspectRatio >= 3.2 &&
      whiteRatio >= 0.88 &&
      monochromeRatio >= 0.95 &&
      !hints.isInsideFigure &&
      avgInkLum > 60)
  ) {
    presentation = 'divider';
  } else if (
    /(logo|imprint|colophon|publisher)/i.test(hrefLower) ||
    /(logo|publisher)/i.test(altLower) ||
    (/\bh2em\b|\bimage_h12\b/i.test(classLower) && Math.min(width, height) <= 600)
  ) {
    presentation = 'logo';
  } else if (
    (isMonochrome && borderWhiteRatio >= 0.5 && whiteRatio >= 0.5) ||
    (hints.isInsideFigure && hasLightBg && monochromeRatio >= 0.8) ||
    (hasLightBg && borderWhiteRatio >= 0.8 && whiteRatio >= 0.7) ||
    /(fig|figure|chart|graph|diagram|map|loop|curve|matrix|model|table)/i.test(hrefLower)
  ) {
    presentation = hasLightBg || hasAlpha ? 'diagram' : 'photo';
  } else if (hasAlpha && isMonochrome) {
    presentation = 'diagram';
  }

  return {
    width,
    height,
    aspectRatio,
    hasAlpha,
    whiteRatio,
    nearWhiteRatio,
    borderWhiteRatio,
    monochromeRatio,
    avgInkLum,
    presentation,
    hasLightBg,
    isMonochrome,
  };
}

/**
 * Convert a monochrome ink-on-white image into a crisp dark-ink transparent
 * alpha image. Preserves subtle gray shaded areas (e.g., cafeteria floorplan
 * boxes) as semi-transparent neutral fills so they blend seamlessly onto
 * Light/Sepia paper, AND cleanly invert via CSS filter to warm off-white ink
 * in Dark and High-Contrast modes with zero white halos or rectangular boxes.
 */
async function convertMonochromeToTransparentInk(
  input: Buffer,
  maxWidth: number,
  options: { trim?: boolean; pad?: number } = {},
): Promise<{ data: Buffer; width: number; height: number }> {
  let pipeline = sharp(input, { limitInputPixels: MAX_INPUT_PIXELS })
    .rotate()
    .flatten({ background: '#ffffff' });

  if (options.trim !== false) {
    try {
      const trimmed = await pipeline
        .clone()
        .trim({ background: '#ffffff', threshold: 14 })
        .toBuffer();
      const tMeta = await sharp(trimmed).metadata();
      if (tMeta.width && tMeta.height && tMeta.width >= 20 && tMeta.height >= 20) {
        pipeline = sharp(trimmed, { limitInputPixels: MAX_INPUT_PIXELS });
      }
    } catch {
      // If trim fails on a uniform image, proceed untrimmed
    }
  }

  const pad = options.pad ?? 24;
  const { data: grayRaw, info } = await pipeline
    .resize({ width: maxWidth - pad * 2, fit: 'inside', withoutEnlargement: true })
    .extend({
      top: pad,
      bottom: pad,
      left: pad,
      right: pad,
      background: '#ffffff',
    })
    .grayscale()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const out = Buffer.alloc(info.width * info.height * 4);
  // Soft knee at luminance 240->255 eliminates JPEG compression artifacts around
  // white backgrounds while keeping crisp anti-aliased strokes and gray fills.
  for (let i = 0; i < grayRaw.length; i++) {
    const lum = grayRaw[i];
    let alpha = 0;
    if (lum >= 242) {
      alpha = 0;
    } else if (lum <= 18) {
      alpha = 255;
    } else {
      const normalized = (242 - lum) / (242 - 18);
      // Gentle curve keeps thin lines solid and gray fills balanced
      alpha = Math.min(255, Math.max(0, Math.round(Math.pow(normalized, 0.92) * 255)));
    }
    const o = i * 4;
    // Pure rich charcoal ink (#171411) so even un-filtered renders look warm,
    // not harsh #000, and CSS invert() produces soft warm paper-white on Dark mode.
    out[o] = 23;
    out[o + 1] = 20;
    out[o + 2] = 17;
    out[o + 3] = alpha;
  }

  const encoded = await sharp(out, {
    raw: { width: info.width, height: info.height, channels: 4 },
  })
    .webp({ lossless: false, quality: 90, alphaQuality: 96, smartSubsample: true })
    .toBuffer({ resolveWithObject: true });

  return {
    data: encoded.data,
    width: encoded.info.width,
    height: encoded.info.height,
  };
}

/**
 * Full pipeline: analyze, classify, trim/knockout background for diagrams,
 * optimize to WebP, compute blur-up placeholder, and extract cover palette.
 */
export async function processEpubImage(
  buffer: Buffer,
  hints: AnalyzeHints = {},
): Promise<ProcessedEpubImage> {
  const analysis = await analyzeEpubImage(buffer, hints);

  // Cover: preserve full rich color & extract brand-matching gradient palette
  if (analysis.presentation === 'cover') {
    const colors = await extractDominantColors(buffer);
    const rendered = await sharp(buffer, { limitInputPixels: MAX_INPUT_PIXELS })
      .rotate()
      .resize({ width: MAX_COVER_WIDTH, height: 1400, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 86 })
      .toBuffer({ resolveWithObject: true });
    const blurhash = await generateBlurDataUrl(rendered.data);
    return {
      data: rendered.data,
      mimeType: 'image/webp',
      ext: '.webp',
      width: rendered.info.width,
      height: rendered.info.height,
      aspectRatio: Number((rendered.info.width / Math.max(1, rendered.info.height)).toFixed(3)),
      blurhash,
      presentation: 'cover',
      hasLightBg: analysis.hasLightBg,
      isMonochrome: analysis.isMonochrome,
      isTransparent: false,
      sizeBytes: rendered.data.length,
      colors,
    };
  }

  // Monochrome diagrams / logos / dividers on light background -> transparent alpha WebP!
  if (
    (analysis.presentation === 'diagram' ||
      analysis.presentation === 'logo' ||
      analysis.presentation === 'divider') &&
    analysis.isMonochrome &&
    (analysis.hasLightBg || analysis.hasAlpha)
  ) {
    const targetMax = analysis.presentation === 'logo' ? MAX_LOGO_WIDTH : MAX_DIAGRAM_WIDTH;
    const pad = analysis.presentation === 'divider' ? 8 : 24;
    const converted = await convertMonochromeToTransparentInk(buffer, targetMax, {
      trim: analysis.presentation !== 'divider',
      pad,
    });
    return {
      data: converted.data,
      mimeType: 'image/webp',
      ext: '.webp',
      width: converted.width,
      height: converted.height,
      aspectRatio: Number((converted.width / Math.max(1, converted.height)).toFixed(3)),
      blurhash: '',
      presentation: analysis.presentation,
      hasLightBg: true,
      isMonochrome: true,
      isTransparent: true,
      sizeBytes: converted.data.length,
    };
  }

  // Full-color photo or colored chart on white bg: preserve colors, trim charts slightly
  const targetMax = analysis.presentation === 'logo' ? MAX_LOGO_WIDTH : MAX_PHOTO_WIDTH;
  let pipe = sharp(buffer, { limitInputPixels: MAX_INPUT_PIXELS }).rotate();
  if (analysis.presentation === 'diagram' && analysis.hasLightBg) {
    try {
      const trimmed = await pipe
        .clone()
        .flatten({ background: '#ffffff' })
        .trim({ background: '#ffffff', threshold: 14 })
        .toBuffer();
      const tm = await sharp(trimmed).metadata();
      if (tm.width && tm.height && tm.width >= 20 && tm.height >= 20) {
        pipe = sharp(trimmed, { limitInputPixels: MAX_INPUT_PIXELS });
      }
    } catch {
      // keep untrimmed
    }
  }

  const rendered = await pipe
    .resize({ width: targetMax, height: 1800, fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 86, alphaQuality: 92 })
    .toBuffer({ resolveWithObject: true });
  const blurhash =
    analysis.presentation === 'photo' ? await generateBlurDataUrl(rendered.data) : '';

  return {
    data: rendered.data,
    mimeType: 'image/webp',
    ext: '.webp',
    width: rendered.info.width,
    height: rendered.info.height,
    aspectRatio: Number((rendered.info.width / Math.max(1, rendered.info.height)).toFixed(3)),
    blurhash,
    presentation: analysis.presentation,
    hasLightBg: analysis.hasLightBg,
    isMonochrome: analysis.isMonochrome,
    isTransparent: analysis.hasAlpha,
    sizeBytes: rendered.data.length,
  };
}

/** Generate a clean URL/file-safe slug stem from an EPUB image href. */
export function sanitizeMediaFilename(href: string): string {
  const base = href.split('/').pop() || 'image';
  const stem = base.replace(/\.[^.]+$/, '');
  return (
    stem
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 64) || 'image'
  );
}
