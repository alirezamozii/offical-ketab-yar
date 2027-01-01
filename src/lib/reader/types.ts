import type { AlignmentPair, QuoteSpan } from '@/types/alignment';

export type ReaderTheme = 'light' | 'sepia' | 'paper' | 'dark' | 'high-contrast';

export type ReaderLanguage = 'english' | 'farsi';

/** Translation display mode when subtitles are enabled. */
export type TranslationMode = 'paragraph' | 'sentence';

/** Horizontal width of the reading column. */
export type ColumnWidth = 'narrow' | 'normal' | 'wide';

/** Density of the breathing room around the text. */
export type MarginDensity = 'compact' | 'normal' | 'comfortable';

/** Reading layout: continuous scroll vs. paginated (page-flip). */
export type ReadingLayout = 'continuous' | 'paginated';

/** Font family for the reading column. */
export type ReaderFontFamily = 'vazirmatn' | 'serif' | 'sans';
export type ReaderFontFamilyEn =
  | 'vazirmatn'
  | 'georgia'
  | 'palatino'
  | 'garamond'
  | 'baskerville'
  | 'literata';
export type ReaderFontFamilyFa = 'vazirmatn' | 'naskh' | 'amiri' | 'markazi' | 'lalezar' | 'tahoma';

export type ImagePresentation = 'diagram' | 'photo' | 'cover' | 'logo' | 'divider';
export type ImageBlockAlign = 'center' | 'left' | 'right' | 'float-left' | 'float-right';
export type ImageBlockSpacing = 'compact' | 'normal' | 'relaxed';

export type InlineRun =
  | { type: 'text'; text: string }
  | { type: 'bold'; text: string }
  | { type: 'italic'; text: string }
  | { type: 'code'; text: string }
  | { type: 'sup'; text: string; refId?: string }
  | { type: 'sub'; text: string }
  | { type: 'noteRef'; text: string; refId: string }
  | { type: 'link'; text: string; href: string };

export interface DiagramLabelPair {
  en: string;
  fa?: string;
}

export interface OcrWordBox {
  text: string;
  /** Normalized percentages (0..100) relative to natural image dimensions */
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface OcrLineBox {
  text: string;
  x: number;
  y: number;
  w: number;
  h: number;
  words: OcrWordBox[];
  fa?: string;
}

export interface TableSection {
  headingEn: string;
  headingFa?: string;
  itemsEn: string[];
  itemsFa?: string[];
  itemsRunsEn?: InlineRun[][];
  itemsRunsFa?: InlineRun[][];
}

export type ReaderBlock =
  | {
      id: string;
      type: 'heading';
      level: 1 | 2 | 3 | 4 | 5 | 6;
      english: string;
      farsi?: string;
      runsEn?: InlineRun[];
      runsFa?: InlineRun[];
    }
  | {
      id: string;
      type: 'paragraph';
      english: string;
      farsi?: string;
      runsEn?: InlineRun[];
      runsFa?: InlineRun[];
      leadIn?: boolean;
      role?: 'narrator';
      /** Optional phrase-level EN <-> FA UTF-16 alignment map (raw text remains untagged). */
      a?: AlignmentPair[];
    }
  | {
      id: string;
      type: 'image';
      url: string;
      alt: string;
      /** Localized Persian alt text for accessibility */
      altFa?: string;
      /** Label above the image, e.g. "FIGURE 1" */
      figureLabel?: string;
      figureLabelFa?: string;
      /** Optional title/heading directly above the image */
      titleEn?: string;
      titleFa?: string;
      /** Optional side-by-side labels above a comparison image, e.g. ["BEFORE", "AFTER"] */
      sideLabelsEn?: string[];
      sideLabelsFa?: string[];
      /** Caption / explanation below the image */
      captionEn?: string;
      captionFa?: string;
      /** Attribution / credit line below caption */
      creditEn?: string;
      creditFa?: string;
      /** Optional glossary for text baked inside raster diagrams */
      labels?: DiagramLabelPair[];
      /** Precomputed Apple-Live-Text-style selectable OCR bounding boxes (0..100%) */
      ocrLines?: OcrLineBox[];
      width?: number;
      height?: number;
      aspectRatio?: number;
      blurhash?: string;
      presentation: ImagePresentation;
      hasLightBg: boolean;
      isMonochrome: boolean;
      isTransparent?: boolean;
      maxWidthPct?: number;
      /** Horizontal alignment or text-wrapping float placement on sm+ screens */
      align?: ImageBlockAlign;
      /** Vertical spacing preset around the figure */
      spacing?: ImageBlockSpacing;
      /** Set false to strip border/background frame */
      showFrame?: boolean;
      /** Original filename inside the EPUB (for matching/dedup) */
      sourceHref?: string;
    }
  | {
      id: string;
      type: 'table';
      tableLabel?: string;
      tableLabelFa?: string;
      titleEn?: string;
      titleFa?: string;
      captionEn?: string;
      captionFa?: string;
      creditEn?: string;
      creditFa?: string;
      headersEn?: string[];
      headersFa?: string[];
      rowsEn: string[][];
      rowsFa?: string[][];
      /** Structured grouped card-table sections (for EPUB div.table layouts) */
      sections?: TableSection[];
      borderless?: boolean;
    }
  | {
      id: string;
      type: 'list';
      ordered: boolean;
      titleEn?: string;
      titleFa?: string;
      itemsEn: string[];
      itemsFa?: string[];
      itemsRunsEn?: InlineRun[][];
      itemsRunsFa?: InlineRun[][];
    }
  | {
      id: string;
      type: 'quote';
      english: string;
      farsi?: string;
      attributionEn?: string;
      attributionFa?: string;
    }
  | {
      id: string;
      type: 'callout';
      variant?: 'summary' | 'tip' | 'note' | 'law' | 'epigraph';
      titleEn?: string;
      titleFa?: string;
      itemsEn: string[];
      itemsFa?: string[];
      itemsRunsEn?: InlineRun[][];
      itemsRunsFa?: InlineRun[][];
    }
  | {
      id: string;
      type: 'code';
      content: string;
      language?: string;
    }
  | {
      id: string;
      type: 'footnote';
      refId: string;
      label: string;
      english: string;
      farsi?: string;
      imageUrl?: string;
      imageCaption?: string;
      imageCaptionFa?: string;
    }
  | {
      id: string;
      type: 'divider';
      style?: 'dots' | 'line' | 'stars';
    };

export interface ReaderPageMeta {
  version?: number;
  chapterOrder?: number;
  chapterTitle?: string;
  printPage?: string;
  blocks?: ReaderBlock[];
  /** Optional page-level phrase alignment map for legacy single-prose pages. */
  a?: AlignmentPair[];
  [key: string]: unknown;
}

export type BilingualItemType =
  | 'text'
  | 'heading'
  | 'image'
  | 'quote'
  | 'table'
  | 'list'
  | 'callout'
  | 'code'
  | 'footnote'
  | 'divider'
  | 'mixed';

export interface BilingualItem {
  english: string;
  farsi: string;
  type: BilingualItemType;
  role?: 'narrator';
  meta?: ReaderPageMeta;
  /** Optional phrase-level EN <-> FA UTF-16 alignment map. */
  a?: AlignmentPair[];
}

export interface ReaderPage {
  pageNumber: number;
  items: BilingualItem[];
  meta?: ReaderPageMeta;
  /** True while this page slot awaits its chunk from /api/books/[slug]/pages or IndexedDB. */
  isPlaceholder?: boolean;
}

export interface ReaderBook {
  slug: string;
  title: string;
  author: string;
  /** Persian name of the author (CMS-managed via the Author table). */
  authorNameFa?: string;
  /** Slug of the Author row — used for `/authors/<slug>` links from the reader. */
  authorSlug?: string;
  /** Optional portrait URL of the author (used as narrator/stage-direction avatar). */
  authorPhotoUrl?: string;
  pages: ReaderPage[];
  level?: string;
  /** Optional uploaded high-quality cover image (CMS-managed). */
  coverImageUrl?: string;
  /** Blur-up placeholder for `coverImageUrl`. */
  coverBlurhash?: string;
  /** Total page count — surfaced so the reader UI doesn't have to read pages.length. */
  pageCount?: number;
  /** Chapter (چپتر) list — replaces the old per-N-pages "بخش" grouping. */
  chapters?: Array<{
    id: string;
    title: string;
    titleFa?: string;
    slug: string;
    order: number;
    startPage: number;
  }>;
}

export type HighlightColor = 'yellow' | 'orange' | 'gold' | 'green' | 'pink' | 'blue';

export interface Highlight {
  id: string;
  /**
   * Index of the paragraph this highlight belongs to in `ReaderBook.pages`.
   * (Historically named `page` because the reader used to be page-flip;
   * in the continuous-scroll model it is the paragraph index.)
   */
  page: number;
  text: string;
  color: HighlightColor;
  /**
   * Sentence pair ids (from `data-pair-id` spans) the selection intersects.
   * Lets the reader mirror the highlight onto the counterpart sentences in
   * the other language ("هایلایت دوزبانه").
   */
  pairIds?: string[];
  /** Stable block id inside `ReaderPage.meta.blocks` (scopes multi-paragraph pages). */
  blockId?: string;
  /** Index of the `BilingualItem` within `ReaderPage.items` (defaults to 0). */
  itemIndex?: number;
  /** Counterpart text in the other language (joined mirror sentences). */
  mirrorText?: string;
  /** Human-readable book title captured at highlight time (for `/quotes` fallback). */
  bookTitle?: string;
  /** Book author captured at highlight time (for `/quotes` fallback). */
  bookAuthor?: string;
  /** Real printed page number captured at highlight time. */
  pageNumber?: number;
  /** Optional user note attached to the highlight. */
  note?: string;
  /** Source language the user originally selected ('en' | 'fa'). */
  sourceLang?: 'en' | 'fa';
  /** Exact UTF-16 spans in the English paragraph(s). */
  enSpans?: QuoteSpan[];
  /** Exact UTF-16 spans in the Persian paragraph(s) (may be discontinuous for split verbs). */
  faSpans?: QuoteSpan[];
  /** Extracted English quote text (joined with `...` if discontinuous). */
  enText?: string;
  /** Extracted Persian quote text (joined with `...` if discontinuous). */
  faText?: string;
  /** True if the user manually adjusted the mapped counterpart spans. */
  isCustomAdjusted?: boolean;
  timestamp: number;
}

export interface ReaderBookmark {
  id: string;
  /** Paragraph index in `ReaderBook.pages`. */
  page: number;
  /** Short snippet of the paragraph's first text item, for display. */
  label: string;
  timestamp: number;
}

export interface ReadingPreferences {
  fontSize: number;
  lineHeight: number;
  /** Letter-spacing in em (e.g. -0.02 means slightly tightened). */
  letterSpacing: number;
  theme: ReaderTheme;
  showSubtitles: boolean;
  /** Show inline footnote / commentary note highlights & popovers (default true). */
  showNotes?: boolean;
  /** Show character portrait avatars beside speaker names in plays/drama (default true). */
  showCharacterAvatars?: boolean;
  /** Paragraph-by-paragraph (default) vs. interleaved sentence/line-by-line translation. */
  translationMode: TranslationMode;
  language: ReaderLanguage;
  /** seconds between auto-scroll advances (5–60) */
  autoScrollInterval: number;
  /** Horizontal width of the reading column. */
  columnWidth: ColumnWidth;
  /** Density of the breathing room around the text. */
  margin: MarginDensity;
  /** Continuous vs. paginated layout. */
  layout: ReadingLayout;
  /** Font family for the reading column. */
  fontFamily: ReaderFontFamily;
  /** Independent English font family override (optional). */
  fontFamilyEn?: ReaderFontFamilyEn;
  /** True once the user explicitly picked an English font in settings. */
  fontFamilyEnCustom?: boolean;
  /** Independent Persian font family override (optional). */
  fontFamilyFa?: ReaderFontFamilyFa;
  /** True once the user explicitly picked a Persian font in settings. */
  fontFamilyFaCustom?: boolean;
  /** Show paragraph numbers in the margin. */
  showParagraphNumbers: boolean;
  /** Render the first letter of each paragraph as a drop cap. */
  dropCaps: boolean;
}

export const DEFAULT_PREFERENCES: ReadingPreferences = {
  fontSize: 20,
  lineHeight: 1.8,
  letterSpacing: 0,
  theme: 'sepia',
  showSubtitles: true,
  showNotes: true,
  showCharacterAvatars: true,
  translationMode: 'paragraph',
  language: 'english',
  autoScrollInterval: 15,
  columnWidth: 'normal',
  margin: 'normal',
  layout: 'continuous',
  fontFamily: 'vazirmatn',
  fontFamilyEn: 'vazirmatn',
  fontFamilyFa: 'vazirmatn',
  showParagraphNumbers: false,
  dropCaps: false,
};

export const HIGHLIGHT_COLORS: Record<Highlight['color'], string> = {
  yellow: 'rgba(251, 209, 32, 0.4)',
  orange: 'rgba(252, 156, 74, 0.4)',
  gold: 'rgba(202, 172, 105, 0.45)',
  green: 'rgba(34, 197, 94, 0.4)',
  pink: 'rgba(244, 114, 182, 0.4)',
  blue: 'rgba(56, 189, 248, 0.4)',
};

/** Solid swatch colors used by the text-selection menu buttons. */
export const HIGHLIGHT_SWATCHES: Record<Highlight['color'], { bg: string; border: string }> = {
  yellow: {
    bg: 'linear-gradient(135deg, rgb(251,209,32), rgb(241,199,22))',
    border: 'rgb(241,199,22)',
  },
  orange: {
    bg: 'linear-gradient(135deg, rgb(252,156,74), rgb(242,146,64))',
    border: 'rgb(242,146,64)',
  },
  gold: {
    bg: 'linear-gradient(135deg, rgb(202,172,105), rgb(192,162,95))',
    border: 'rgb(192,162,95)',
  },
  green: {
    bg: 'linear-gradient(135deg, rgb(34,197,94), rgb(22,163,74))',
    border: 'rgb(22,163,74)',
  },
  pink: {
    bg: 'linear-gradient(135deg, rgb(244,114,182), rgb(219,39,119))',
    border: 'rgb(219,39,119)',
  },
  blue: {
    bg: 'linear-gradient(135deg, rgb(56,189,248), rgb(14,165,233))',
    border: 'rgb(14,165,233)',
  },
};

/** Label + accent for each highlight color, used by the highlights panel. */
export const HIGHLIGHT_LABELS: Record<Highlight['color'], string> = {
  yellow: 'زرد',
  orange: 'نارنجی',
  gold: 'طلایی',
  green: 'سبز',
  pink: 'صورتی',
  blue: 'آبی',
};

export const THEME_STYLES: Record<
  ReaderTheme,
  { bg: string; text: string; accent: string; accentFg: string; border: string; muted: string }
> = {
  light: {
    bg: '#faf8f3',
    text: '#2a2a2a',
    accent: '#734d26',
    accentFg: '#ffffff',
    border: '#e4dcc8',
    muted: '#595043',
  },
  sepia: {
    bg: '#f4ecd8',
    text: '#3d2e1d',
    accent: '#66482f',
    accentFg: '#ffffff',
    border: '#d9c8a6',
    muted: '#5e4835',
  },
  paper: {
    bg: '#fbfaf4',
    text: '#19232c',
    accent: '#1f5368',
    accentFg: '#ffffff',
    border: '#c2d1d8',
    muted: '#4b616e',
  },
  dark: {
    bg: '#1a1814',
    text: '#e8e4dc',
    accent: '#cdb89a',
    accentFg: '#1a140e',
    border: '#3d3830',
    muted: '#b5aea2',
  },
  'high-contrast': {
    bg: '#000000',
    text: '#ffffff',
    accent: '#ffd54a',
    accentFg: '#000000',
    border: '#ffffff',
    muted: '#e0e0e0',
  },
};

/** CSS font-family stack for each `fontFamily` preference. */
export const READER_FONT_FAMILIES: Record<ReaderFontFamily, string> = {
  vazirmatn: "var(--font-vazirmatn), 'Vazirmatn', 'IRANSansX', 'Segoe UI', Tahoma, system-ui, sans-serif",
  serif: "Georgia, 'Times New Roman', serif",
  sans: "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif",
};

/** Separate English literary font choices for the reader. */
export const READER_FONT_FAMILIES_EN: Record<ReaderFontFamilyEn, string> = {
  vazirmatn: "var(--font-vazirmatn), 'Vazirmatn', system-ui, sans-serif",
  georgia: "Georgia, 'Times New Roman', serif",
  palatino: "'Palatino Linotype', 'Book Antiqua', Palatino, Georgia, serif",
  garamond: "'EB Garamond', Garamond, Georgia, serif",
  baskerville: "'Libre Baskerville', Baskerville, Georgia, serif",
  literata: "'Literata', Georgia, serif",
};

/** Separate Persian readable font choices for the reader. */
export const READER_FONT_FAMILIES_FA: Record<ReaderFontFamilyFa, string> = {
  vazirmatn: "var(--font-vazirmatn), 'Vazirmatn', 'IRANSansX', Tahoma, sans-serif",
  naskh: "'Noto Naskh Arabic', 'Traditional Arabic', Tahoma, serif",
  amiri: "'Amiri', 'Traditional Arabic', Georgia, serif",
  markazi: "'Markazi Text', 'Noto Naskh Arabic', Tahoma, serif",
  lalezar: "'Harmattan', 'Noto Naskh Arabic', 'Vazirmatn', sans-serif",
  tahoma: "Tahoma, 'Segoe UI', 'Vazirmatn', sans-serif",
};

/** Map `columnWidth` preference → CSS max-width value. */
export const COLUMN_WIDTH_PX: Record<ColumnWidth, string> = {
  narrow: '36rem', // 576px — phone-comfortable on desktop
  normal: '48rem', // 768px — the historical max-w-3xl default
  wide: '64rem', // 1024px — for large monitors / dense reading
};

/** Map `margin` preference → horizontal padding + vertical gap between paragraphs. */
export const MARGIN_STYLES: Record<MarginDensity, { paddingX: string; paragraphGap: string }> = {
  compact: { paddingX: '1rem', paragraphGap: '1.25rem' },
  normal: { paddingX: '1.5rem', paragraphGap: '1.75rem' },
  comfortable: { paddingX: '2.5rem', paragraphGap: '2.5rem' },
};

/**
 * Rough reading-time estimate: ~0.5 minutes per remaining paragraph.
 * Returns whole minutes, minimum 1 (so the UI never shows "0 دقیقه").
 */
export function estimateReadingMinutes(remainingParagraphs: number): number {
  if (remainingParagraphs <= 0) return 0;
  return Math.max(1, Math.round(remainingParagraphs * 0.5));
}

// `toPersianDigits` is re-exported from `@/lib/typography` (the canonical
// implementation) for backward compatibility with reader sub-components
// that historically imported it from this module. The local copy was removed
// — see INVEST-3 item C.5 / W1-C.
export { toPersianDigits } from '@/lib/typography';

/** Empty-state copy shown when a book has no pages. */
export const EMPTY_READER_COPY = {
  title: 'این کتاب هنوز محتوایی ندارد',
  subtitle: 'در حال آماده‌سازی متن دوزبانه هستیم.',
  cta: 'بازگشت به صفحهٔ کتاب',
};
