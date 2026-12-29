import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import JSZip from 'jszip';
import sharp from 'sharp';

import { expandSelfClosingNonVoidTags, parseEpubRichBuffer } from '@/lib/epub-parser';
import { analyzeEpubImage, processEpubImage } from '@/lib/epub-media';
import { deriveDiagramLabels, normalizeOcrLines } from '@/lib/ocr-extract';
import {
  applyBlockPatches,
  extractTranslatableBlocks,
  hasUntranslatedBlockContent,
  mergeBlockTranslations,
  parsePageMeta,
} from '@/lib/reader/page-meta';
import {
  computeFittedOcrFontSize,
  computeOverlayColors,
  getDiagramImageStyle,
} from '@/components/reader/reader-blocks';
import { computeRichTranslationProgress } from '@/lib/admin-helpers';
import {
  buildEpubBatchAiPrompt,
  buildSingleBlockTranslatePrompt,
} from '@/payload/prompts/ai-prompts';
import type { ReaderBlock } from '@/lib/reader/types';

async function makeWhiteBgChartBuffer(): Promise<Buffer> {
  // White 200x120 canvas with a crisp dark line across the center
  const w = 200;
  const h = 120;
  const raw = Buffer.alloc(w * h * 4, 255);
  for (let x = 20; x < 180; x++) {
    for (let t = 0; t < 4; t++) {
      const y = 60 + t;
      const idx = (y * w + x) * 4;
      raw[idx] = 15;
      raw[idx + 1] = 15;
      raw[idx + 2] = 15;
      raw[idx + 3] = 255;
    }
  }
  return sharp(raw, { raw: { width: w, height: h, channels: 4 } })
    .jpeg()
    .toBuffer();
}

async function makeColorPhotoBuffer(): Promise<Buffer> {
  const w = 120;
  const h = 120;
  const raw = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * 4;
      raw[idx] = Math.round((x / w) * 200);
      raw[idx + 1] = Math.round((y / h) * 180);
      raw[idx + 2] = 160;
      raw[idx + 3] = 255;
    }
  }
  return sharp(raw, { raw: { width: w, height: h, channels: 4 } })
    .jpeg()
    .toBuffer();
}

describe('Rich EPUB pipeline', () => {
  it('expands XML self-closing non-void tags without breaking void tags', () => {
    const input =
      '<p class="x08-Table-Title"><span epub:type="pagebreak" id="page_19" title="19"/>TITLE TEXT</p><img src="a.jpg"/><br/>';
    const output = expandSelfClosingNonVoidTags(input);
    expect(output).toContain(
      '<span epub:type="pagebreak" id="page_19" title="19"></span>TITLE TEXT',
    );
    expect(output).toContain('<img src="a.jpg"/>');
    expect(output).toContain('<br/>');
  });

  it('classifies monochrome white-bg charts as transparent diagrams and preserves color photos', async () => {
    const chartBuf = await makeWhiteBgChartBuffer();
    const chartInfo = await analyzeEpubImage(chartBuf, {
      sourceHref: 'images/chart1.jpg',
      isInsideFigure: true,
    });
    expect(chartInfo.presentation).toBe('diagram');
    expect(chartInfo.isMonochrome).toBe(true);
    expect(chartInfo.hasLightBg).toBe(true);

    const processedChart = await processEpubImage(chartBuf, {
      sourceHref: 'images/chart1.jpg',
      isInsideFigure: true,
    });
    expect(processedChart.isTransparent).toBe(true);
    expect(processedChart.mimeType).toBe('image/webp');

    // Verify top-left corner pixel became transparent (alpha === 0)
    const { data, info } = await sharp(processedChart.data)
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    expect(info.channels).toBe(4);
    expect(data[3]).toBe(0);

    const photoBuf = await makeColorPhotoBuffer();
    const photoInfo = await analyzeEpubImage(photoBuf, { sourceHref: 'images/sunset.jpg' });
    expect(photoInfo.presentation).toBe('photo');
    expect(photoInfo.isMonochrome).toBe(false);
  });

  it('extracts figure labels above, side labels, captions below, tables, pseudo-tables, footnotes, and cover', async () => {
    const zip = new JSZip();
    const coverBuf = await makeColorPhotoBuffer();
    const chartBuf = await makeWhiteBgChartBuffer();

    zip.file(
      'META-INF/container.xml',
      `<?xml version="1.0"?><container version="1.0"><rootfiles><rootfile full-path="OEBPS/book.opf"/></rootfiles></container>`,
    );
    zip.file(
      'OEBPS/book.opf',
      `<?xml version="1.0"?>
      <package version="3.0">
        <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
          <dc:title>Design Test: Full Edition</dc:title>
          <dc:creator>Jane Doe</dc:creator>
          <dc:language>en-US</dc:language>
          <dc:date>2022-05-01</dc:date>
        </metadata>
        <manifest>
          <item id="cover-img" href="images/cover.jpg" media-type="image/jpeg" properties="cover-image"/>
          <item id="fig1" href="images/fig1.jpg" media-type="image/jpeg"/>
          <item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
          <item id="ch1" href="xhtml/ch1.xhtml" media-type="application/xhtml+xml"/>
          <item id="fn1" href="xhtml/01_Footnote.xhtml" media-type="application/xhtml+xml"/>
        </manifest>
        <spine>
          <itemref idref="ch1"/>
          <itemref idref="fn1"/>
        </spine>
      </package>`,
    );
    zip.file(
      'OEBPS/nav.xhtml',
      `<?xml version="1.0"?><html><body><nav epub:type="toc"><ol><li><a href="xhtml/ch1.xhtml">Chapter 1: Foundations</a></li></ol></nav></body></html>`,
    );
    zip.file('OEBPS/images/cover.jpg', coverBuf);
    zip.file('OEBPS/images/fig1.jpg', chartBuf);
    zip.file(
      'OEBPS/xhtml/01_Footnote.xhtml',
      `<html><body><div epub:type="footnote" id="f1"><p><a href="ch1.xhtml">*</a> Verified footnote text.</p></div></body></html>`,
    );
    zip.file(
      'OEBPS/xhtml/ch1.xhtml',
      `<html><body>
        <h1>Chapter 1: Foundations</h1>
        <p>Intro paragraph with a note<a epub:type="noteref" href="01_Footnote.xhtml#f1">*</a> and <b>bold</b> words.</p>
        <h3 class="x05-Head-A-2">BEFORE <span class="FR">AFTER</span></h3>
        <figure>
          <img src="../images/fig1.jpg" alt="Comparison chart"/>
          <figcaption><p class="x12-Caption"><span epub:type="pagebreak" title="12"/>FIGURE 1: Left versus right comparison.</p></figcaption>
        </figure>
        <p class="x08-Table-Title"><span epub:type="pagebreak" title="13"/>KEY TAKEAWAYS TABLE</p>
        <div class="table">
          <p class="x08-Table-Column-Head-3-First">Phase 1</p>
          <p class="x08-Table-Body">First action step.</p>
        </div>
        <table>
          <thead><tr><th>Easy</th><th>Hard</th></tr></thead>
          <tbody><tr><td>Walk</td><td>Marathon</td></tr></tbody>
        </table>
      </body></html>`,
    );

    const epubBuf = await zip.generateAsync({ type: 'nodebuffer' });
    const parsed = await parseEpubRichBuffer(epubBuf, { slugOverride: 'design-test' });

    expect(parsed.title).toBe('Design Test');
    expect(parsed.subtitle).toBe('Full Edition');
    expect(parsed.author.name).toBe('Jane Doe');
    expect(parsed.publishedYear).toBe(2022);
    expect(parsed.cover?.colors.from).toMatch(/^#[0-9a-f]{6}$/i);
    expect(parsed.chapters).toHaveLength(1);
    expect(parsed.chapters[0].title).toBe('Chapter 1: Foundations');

    const allBlocks = parsed.pages.flatMap((p) => p.meta?.blocks || []);
    const imgBlock = allBlocks.find((b) => b.type === 'image') as Extract<
      ReaderBlock,
      { type: 'image' }
    >;
    expect(imgBlock).toBeDefined();
    expect(imgBlock.figureLabel).toBe('FIGURE 1');
    expect(imgBlock.sideLabelsEn).toEqual(['BEFORE', 'AFTER']);
    expect(imgBlock.captionEn).toBe('Left versus right comparison.');
    expect(imgBlock.isTransparent).toBe(true);

    const tables = allBlocks.filter((b) => b.type === 'table') as Array<
      Extract<ReaderBlock, { type: 'table' }>
    >;
    expect(tables).toHaveLength(2);
    expect(tables[0].titleEn).toBe('KEY TAKEAWAYS TABLE');
    expect(tables[0].sections?.[0].headingEn).toBe('Phase 1');
    expect(tables[1].headersEn).toEqual(['Easy', 'Hard']);
    expect(tables[1].rowsEn).toEqual([['Walk', 'Marathon']]);

    const fn = allBlocks.find((b) => b.type === 'footnote') as Extract<
      ReaderBlock,
      { type: 'footnote' }
    >;
    expect(fn.english).toBe('Verified footnote text.');
  });

  it('merges AI per-block translations cleanly without touching image URLs', () => {
    const blocks: ReaderBlock[] = [
      {
        id: 'c01-b0001',
        type: 'image',
        url: '/uploads/books/test/fig1.webp',
        alt: 'Chart',
        figureLabel: 'FIGURE 1',
        sideLabelsEn: ['BEFORE', 'AFTER'],
        captionEn: 'Before and after.',
        presentation: 'diagram',
        hasLightBg: true,
        isMonochrome: true,
        isTransparent: true,
      },
      {
        id: 'c01-b0002',
        type: 'table',
        titleEn: 'Summary',
        headersEn: ['A'],
        rowsEn: [['One']],
      },
    ];

    const promptPayload = extractTranslatableBlocks(blocks);
    expect(JSON.stringify(promptPayload)).not.toContain('/uploads/');

    const merged = mergeBlockTranslations(blocks, {
      'c01-b0001': {
        figureLabelFa: 'شکل ۱',
        sideLabelsFa: ['قبل', 'بعد'],
        captionFa: 'قبل و بعد.',
        labels: [{ en: 'TIME', fa: 'زمان' }],
      },
      'c01-b0002': {
        titleFa: 'خلاصه',
        headersFa: ['الف'],
        rowsFa: [['یک']],
      },
    });

    const img = merged[0] as Extract<ReaderBlock, { type: 'image' }>;
    expect(img.url).toBe('/uploads/books/test/fig1.webp');
    expect(img.figureLabelFa).toBe('شکل ۱');
    expect(img.sideLabelsFa).toEqual(['قبل', 'بعد']);
    expect(img.captionFa).toBe('قبل و بعد.');
    expect(img.labels).toEqual([{ en: 'TIME', fa: 'زمان' }]);

    const tbl = merged[1] as Extract<ReaderBlock, { type: 'table' }>;
    expect(tbl.titleFa).toBe('خلاصه');
    expect(tbl.rowsFa).toEqual([['یک']]);

    const roundTrip = parsePageMeta(JSON.stringify({ version: 1, blocks: merged }));
    expect(roundTrip?.blocks?.length).toBe(2);
  });

  it('never uses white background frame for transparent monochrome diagrams on any theme', () => {
    const diagram: Extract<ReaderBlock, { type: 'image' }> = {
      id: 'd1',
      type: 'image',
      url: '/uploads/x.webp',
      alt: '',
      presentation: 'diagram',
      hasLightBg: true,
      isMonochrome: true,
      isTransparent: true,
    };
    for (const theme of ['light', 'sepia', 'dark', 'high-contrast'] as const) {
      const style = getDiagramImageStyle(diagram, theme);
      expect(style.frameClass).toContain('bg-transparent');
      if (theme === 'dark' || theme === 'high-contrast') {
        expect(String(style.imgStyle.filter)).toContain('invert(');
      }
    }
  });

  it('normalizes OCR bounding boxes to percentages and filters geometric circle noise', () => {
    const lines = normalizeOcrLines(
      [
        {
          text: '1% IMPROVEMENT',
          words: [
            { text: '1%', x: 20, y: 100, w: 40, h: 20 },
            { text: 'IMPROVEMENT', x: 70, y: 100, w: 180, h: 20 },
          ],
        },
        {
          text: 'O',
          words: [{ text: 'O', x: 500, y: 50, w: 40, h: 40 }],
        },
        {
          text: 'TIME',
          words: [{ text: 'TIME', x: 400, y: 450, w: 80, h: 25 }],
        },
      ],
      1000,
      500,
    );

    expect(lines).toHaveLength(2);
    expect(lines[0].text).toBe('1% IMPROVEMENT');
    expect(lines[0].words[0]).toEqual({ text: '1%', x: 2, y: 20, w: 4, h: 4 });
    expect(lines[1].text).toBe('TIME');

    const labels = deriveDiagramLabels(lines);
    expect(labels).toEqual([{ en: '1% IMPROVEMENT' }, { en: 'TIME' }]);
  });

  it('parses the actual Atomic Habits EPUB cleanly if present on disk', async () => {
    const epubPath =
      'C:\\Users\\Mozart\\Downloads\\Atomic Habits (James Clear) (z-library.sk, 1lib.sk, z-lib.sk).epub';
    if (!fs.existsSync(epubPath)) return;
    const parsed = await parseEpubRichBuffer(fs.readFileSync(epubPath), {
      skipMediaProcessing: true,
    });
    expect(parsed.title).toContain('Atomic Habits');
    expect(parsed.author.name).toBe('James Clear');
    expect(parsed.stats.tables).toBeGreaterThanOrEqual(20);
    expect(parsed.stats.callouts).toBeGreaterThanOrEqual(18);
    expect(parsed.stats.footnotes).toBeGreaterThanOrEqual(30);
  });

  it('extracts OCR-only images, merges ocrLinesFa + altFa, and backfills glossary labels without touching coords', () => {
    const blocks: ReaderBlock[] = [
      {
        id: 'img-ocr-only',
        type: 'image',
        url: '/uploads/books/demo/diagram.webp',
        alt: 'Progress curve',
        presentation: 'diagram',
        hasLightBg: true,
        isMonochrome: true,
        isTransparent: true,
        labels: [{ en: 'TIME' }, { en: 'RESULTS' }],
        ocrLines: [
          {
            text: 'TIME',
            x: 10,
            y: 80,
            w: 15,
            h: 6,
            words: [{ text: 'TIME', x: 10, y: 80, w: 15, h: 6 }],
          },
          {
            text: 'RESULTS',
            x: 5,
            y: 20,
            w: 22,
            h: 6,
            words: [{ text: 'RESULTS', x: 5, y: 20, w: 22, h: 6 }],
          },
        ],
      },
      {
        id: 'logo-skip',
        type: 'image',
        url: '/uploads/books/demo/logo.webp',
        alt: 'Publisher logo',
        presentation: 'logo',
        hasLightBg: true,
        isMonochrome: true,
        ocrLines: [{ text: 'PRESS', x: 0, y: 0, w: 10, h: 10, words: [] }],
      },
    ];

    const extracted = extractTranslatableBlocks(blocks);
    expect(extracted).toHaveLength(1);
    expect(extracted[0]).toMatchObject({
      id: 'img-ocr-only',
      type: 'image',
      alt: 'Progress curve',
      ocrText: ['TIME', 'RESULTS'],
    });
    expect(hasUntranslatedBlockContent(blocks[0])).toBe(true);

    const res = applyBlockPatches(blocks, {
      'img-ocr-only': {
        altFa: 'منحنی پیشرفت',
        ocrLinesFa: ['زمان', 'نتایج'],
      },
    });
    expect(res.warnings).toHaveLength(0);
    expect(res.appliedCount).toBe(1);

    const updated = res.blocks[0] as Extract<ReaderBlock, { type: 'image' }>;
    expect(updated.altFa).toBe('منحنی پیشرفت');
    expect(updated.ocrLines?.[0].fa).toBe('زمان');
    expect(updated.ocrLines?.[1].fa).toBe('نتایج');
    // Coordinates & word boxes stay untouched
    expect(updated.ocrLines?.[0].x).toBe(10);
    expect(updated.ocrLines?.[0].words).toHaveLength(1);
    // Labels backfilled automatically from ocrLinesFa
    expect(updated.labels).toEqual([
      { en: 'TIME', fa: 'زمان' },
      { en: 'RESULTS', fa: 'نتایج' },
    ]);
    expect(hasUntranslatedBlockContent(updated)).toBe(false);
  });

  it('collects actionable warnings for unknown block IDs and mismatched array lengths', () => {
    const blocks: ReaderBlock[] = [
      {
        id: 'img-1',
        type: 'image',
        url: '/x.webp',
        alt: 'A',
        presentation: 'diagram',
        hasLightBg: true,
        isMonochrome: true,
        sideLabelsEn: ['BEFORE', 'AFTER'],
        ocrLines: [
          { text: 'ONE', x: 1, y: 1, w: 10, h: 5, words: [] },
          { text: 'TWO', x: 1, y: 10, w: 10, h: 5, words: [] },
        ],
      },
      {
        id: 'tbl-1',
        type: 'table',
        headersEn: ['Col 1', 'Col 2'],
        rowsEn: [['a', 'b']],
      },
      {
        id: 'list-1',
        type: 'list',
        ordered: false,
        itemsEn: ['First', 'Second'],
      },
    ];

    const res = applyBlockPatches(blocks, {
      'does-not-exist': { fa: 'ناموجود' },
      'img-1': { ocrLinesFa: ['یک'], sideLabelsFa: ['قبل'] },
      'tbl-1': { headersFa: ['ستون ۱'], rowsFa: [['الف'], ['ب']] },
      'list-1': { itemsFa: ['اول'] },
    });

    expect(res.warnings.length).toBeGreaterThanOrEqual(6);
    expect(res.warnings.some((w) => w.includes('does-not-exist'))).toBe(true);
    expect(res.warnings.some((w) => w.includes('ocrLinesFa'))).toBe(true);
    expect(res.warnings.some((w) => w.includes('headersFa'))).toBe(true);
    expect(res.warnings.some((w) => w.includes('rowsFa'))).toBe(true);
    expect(res.warnings.some((w) => w.includes('itemsFa'))).toBe(true);
  });

  it('builds structured OCR-aware batch and single-block translation prompts', () => {
    const imgBlock: Extract<ReaderBlock, { type: 'image' }> = {
      id: 'c01-b0004',
      type: 'image',
      url: '/uploads/books/atomic/fig1.webp',
      alt: 'Habit loop',
      presentation: 'diagram',
      hasLightBg: true,
      isMonochrome: true,
      ocrLines: [
        { text: 'CUE', x: 10, y: 10, w: 10, h: 5, words: [] },
        { text: '1%', x: 20, y: 20, w: 10, h: 5, words: [] },
      ],
    };

    const fullPrompt = buildEpubBatchAiPrompt(
      [{ pageNumber: 5, english: 'Sample paragraph.', meta: { version: 1, blocks: [imgBlock] } }],
      { bookTitle: 'Atomic Habits', level: 'B2' },
    );
    expect(fullPrompt).toContain('ocrLinesFa');
    expect(fullPrompt).toContain('ocrText');
    expect(fullPrompt).toContain('CUE');
    expect(fullPrompt).not.toContain('/uploads/');

    const compactPrompt = buildEpubBatchAiPrompt(
      [{ pageNumber: 5, english: 'Sample paragraph.', meta: { version: 1, blocks: [imgBlock] } }],
      { bookTitle: 'Atomic Habits', level: 'B2', includeRules: false },
    );
    expect(compactPrompt).toContain('ocrLinesFa');

    const single = buildSingleBlockTranslatePrompt(imgBlock, { bookTitle: 'Atomic Habits' });
    expect(single.system).toContain('ocrLinesFa');
    expect(single.user).toContain('CUE');
    expect(single.user).not.toContain('/uploads/');
  });

  it('computes high-contrast Google-Lens OCR overlay colors and bounded font sizes', () => {
    // Transparent diagram always adopts reader paper background
    const darkTransparent = computeOverlayColors([255, 255, 255], 'dark', true, false);
    expect(darkTransparent.background).toBe('#1a1814');
    expect(darkTransparent.color).toBe('#e8e4dc');

    // Light opaque photo patch picks dark ink
    const onLight = computeOverlayColors([240, 238, 230], 'light', false, false);
    expect(onLight.color).toBe('#1f1912');

    // Dark opaque photo patch picks light ink
    const onDark = computeOverlayColors([28, 30, 35], 'light', false, false);
    expect(onDark.color).toBe('#f6f3ec');

    // Font sizing remains bounded and legible
    const shortSize = computeFittedOcrFontSize('زمان', 100, 24);
    const longSize = computeFittedOcrFontSize('این یک برچسب نسبتاً طولانی روی نمودار است', 90, 22);
    expect(shortSize).toBeGreaterThan(longSize);
    expect(shortSize).toBeLessThanOrEqual(22);
    expect(longSize).toBeGreaterThanOrEqual(8);
  });

  it('counts pages, structured blocks, and OCR lines in computeRichTranslationProgress', () => {
    const progress = computeRichTranslationProgress([
      {
        english: 'Page 1',
        farsi: 'صفحه ۱',
        meta: {
          version: 1,
          blocks: [
            {
              id: 'i1',
              type: 'image',
              url: '/a.webp',
              alt: 'Chart',
              presentation: 'diagram',
              hasLightBg: true,
              isMonochrome: true,
              ocrLines: [
                { text: 'TIME', fa: 'زمان', x: 1, y: 1, w: 10, h: 5, words: [] },
                { text: 'EFFORT', x: 1, y: 10, w: 10, h: 5, words: [] },
              ],
            },
          ],
        },
      },
      {
        english: 'Page 2',
        farsi: '',
        meta: JSON.stringify({
          version: 1,
          blocks: [{ id: 't1', type: 'table', rowsEn: [['A']], rowsFa: [['الف']] }],
        }),
      },
    ]);

    expect(progress.pages).toEqual({ total: 2, translated: 1, percent: 50 });
    expect(progress.blocks).toEqual({ total: 2, translated: 1, percent: 50 });
    expect(progress.ocrLines).toEqual({ total: 2, translated: 1, percent: 50 });
    expect(progress.overallPercent).toBe(50);
  });
});
