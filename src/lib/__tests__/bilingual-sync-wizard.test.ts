import { describe, it, expect } from 'vitest';

import {
  hydrateBlocksWithPageProse,
  syncProseToMetaBlocks,
} from '@/lib/reader/page-meta';
import { applyEpubTranslationsPayload } from '@/lib/epub-translation-apply';
import { computeRichTranslationProgress } from '@/lib/admin-helpers';
import { buildSmartFieldPrompt } from '@/lib/smart-field-prompt';
import { buildEpubBatchAiPrompt } from '@/payload/prompts/ai-prompts';
import type { ReaderBlock } from '@/lib/reader/types';

describe('bilingual reader sync, global EPUB apply, progress, and smart prompts', () => {
  it('hydrates heading/paragraph blocks from page prose and appends synthetic prose on image-only pages', () => {
    const blocks: ReaderBlock[] = [
      { id: 'b1', type: 'heading', level: 2, english: 'Chapter One' },
      { id: 'b2', type: 'paragraph', english: 'First sentence.' },
      {
        id: 'b3',
        type: 'image',
        url: '/uploads/fig.webp',
        alt: 'Diagram',
        presentation: 'diagram',
      },
    ];

    const hydrated = hydrateBlocksWithPageProse(
      blocks,
      '## Chapter One\n\nFirst sentence.',
      '## فصل اول\n\nجمله اول.',
    );

    expect(hydrated[0]).toMatchObject({ type: 'heading', english: 'Chapter One', farsi: 'فصل اول' });
    expect(hydrated[1]).toMatchObject({
      type: 'paragraph',
      english: 'First sentence.',
      farsi: 'جمله اول.',
    });
    expect(hydrated[2]).toMatchObject({ type: 'image', url: '/uploads/fig.webp' });

    const imageOnlyMeta = syncProseToMetaBlocks(
      {
        version: 1,
        blocks: [{ id: 'img-only', type: 'image', url: '/uploads/pic.webp', alt: 'Photo' }],
      },
      'Caption prose.',
      'متن فارسی زیر تصویر.',
    );

    expect(imageOnlyMeta?.blocks).toHaveLength(2);
    expect(imageOnlyMeta?.blocks?.[1]).toMatchObject({
      id: 'page-prose-0',
      type: 'paragraph',
      english: 'Caption prose.',
      farsi: 'متن فارسی زیر تصویر.',
    });
  });

  it('does not let heading/paragraph prose blocks double-count and distort rich translation progress', () => {
    const manyProseBlocks: ReaderBlock[] = Array.from({ length: 29 }, (_, idx) => ({
      id: `p-${idx}`,
      type: idx === 0 ? 'heading' : 'paragraph',
      level: idx === 0 ? (2 as const) : undefined,
      english: `Paragraph ${idx + 1}`,
      // Intentionally unhydrated `.farsi` on the block while page-level farsi is filled
    }));

    const progress = computeRichTranslationProgress([
      {
        english: 'Full page prose',
        farsi: 'ترجمه کامل صفحه',
        meta: {
          version: 1,
          blocks: manyProseBlocks,
        },
      },
      {
        english: 'Second page prose',
        farsi: '',
        meta: {
          version: 1,
          blocks: [{ id: 'p2-0', type: 'paragraph', english: 'Only prose' }],
        },
      },
    ]);

    expect(progress.pages).toEqual({ total: 2, translated: 1, percent: 50 });
    expect(progress.blocks).toEqual({ total: 0, translated: 0, percent: 50 });
    expect(progress.overallPercent).toBe(50);
  });

  it('globally applies EPUB translation JSON across pages, blocks, and chapters regardless of filter', () => {
    const parsedBook = {
      chapters: [
        { order: 1, title: 'The Surprising Power of Habits', titleFa: '', startPage: 1 },
        { order: 2, title: 'How Your Habits Shape Identity', titleFa: '', startPage: 2 },
      ],
      pages: [
        {
          pageNumber: 1,
          english: 'Habits are the compound interest of self-improvement.',
          farsi: '',
          meta: {
            version: 1 as const,
            blocks: [
              {
                id: 'c01-b0001',
                type: 'paragraph' as const,
                english: 'Habits are the compound interest of self-improvement.',
              },
              {
                id: 'c01-b0002',
                type: 'image' as const,
                url: '/uploads/chart.webp',
                alt: 'Compound growth',
                presentation: 'diagram' as const,
                ocrLines: [{ text: 'TIME', x: 10, y: 80, w: 12, h: 5, words: [] }],
              },
            ],
          },
        },
        {
          pageNumber: 2,
          english: 'True behavior change is identity change in the long run.',
          farsi: 'ترجمه قبلی',
          meta: {
            version: 1 as const,
            blocks: [
              {
                id: 'c02-b0001',
                type: 'paragraph' as const,
                english: 'True behavior change is identity change in the long run.',
                farsi: 'ترجمه قبلی',
              },
            ],
          },
        },
      ],
    };

    const result = applyEpubTranslationsPayload({
      parsedBook,
      payload: {
        chapters: [
          { order: 1, titleFa: 'قدرت شگفت‌انگیز عادت‌ها' },
          { order: 2, title: 'How Your Habits Shape Identity', titleFa: 'عادت‌ها چگونه هویت را می‌سازند' },
        ],
        pages: [
          {
            // Match page 1 by pageNumber
            pageNumber: 1,
            fa: 'عادت‌ها بهره مرکبِ خودسازی هستند.',
            blocks: {
              'c01-b0002': {
                altFa: 'رشد مرکب',
                ocrLinesFa: ['زمان'],
              },
            },
          },
          {
            // Match page 2 via English snippet even when pageNumber differs
            pageNumber: 999,
            en: 'True behavior change is identity change in the long run.',
            fa: 'تغییر واقعی رفتار، در بلندمدت تغییر هویت است.',
          },
        ],
      },
    });

    expect(result.matchedPagesCount).toBe(2);
    expect(result.chaptersPatchedCount).toBe(2);
    expect(result.blocksPatchedCount).toBe(1);
    expect(result.conflicts).toHaveLength(1);
    expect(result.conflicts[0]).toMatchObject({
      pageNumber: 2,
      oldFarsi: 'ترجمه قبلی',
      newFarsi: 'تغییر واقعی رفتار، در بلندمدت تغییر هویت است.',
      action: 'pending',
    });

    expect(result.mergedChapters?.[0].titleFa).toBe('قدرت شگفت‌انگیز عادت‌ها');
    expect(result.mergedChapters?.[1].titleFa).toBe('عادت‌ها چگونه هویت را می‌سازند');
    expect(result.mergedPages[0].farsi).toBe('عادت‌ها بهره مرکبِ خودسازی هستند.');
    expect(result.mergedPages[0].meta?.blocks?.[0]).toMatchObject({
      id: 'c01-b0001',
      farsi: 'عادت‌ها بهره مرکبِ خودسازی هستند.',
    });
    expect(result.mergedPages[0].meta?.blocks?.[1]).toMatchObject({
      id: 'c01-b0002',
      altFa: 'رشد مرکب',
    });
  });

  it('builds dedicated factCheckOnly smart field prompts even when all fields are unchecked', () => {
    const res = buildSmartFieldPrompt({
      entityLabel: 'این کتاب و نویسنده انتخاب‌شده',
      nestedBookAuthor: true,
      factCheckOnly: true,
      overrides: { title: false, name: false, birthYear: false },
      fields: [
        {
          key: 'title',
          label: 'عنوان انگلیسی',
          value: 'Atomic Habits',
          hint: 'عنوان رسمی انگلیسی کتاب',
          example: 'Atomic Habits',
          group: 'book',
        },
        {
          key: 'name',
          label: 'نام انگلیسی نویسنده',
          value: 'James Clear',
          hint: 'نام نویسنده',
          example: 'James Clear',
          group: 'author',
        },
        {
          key: 'birthYear',
          label: 'سال تولد',
          value: '1986',
          hint: 'سال تولد',
          example: 1986,
          group: 'author',
        },
        {
          key: 'website',
          label: 'وب‌سایت',
          value: '',
          hint: 'URL',
          example: '',
          group: 'author',
        },
      ],
    });

    expect(res.activeCount).toBe(0);
    expect(res.factCheckCount).toBe(3);
    expect(res.prompt).toContain('فکت‌چک');
    expect(res.prompt).toContain('book.title');
    expect(res.prompt).toContain('author.name');
    expect(res.prompt).toContain('1986');
    expect(res.prompt).not.toContain('author.website');
  });

  it('includes active chapters and image metadata fields (titleFa, creditFa) in EPUB batch AI prompt', () => {
    const pages = [
      {
        pageNumber: 3,
        english: 'Chapter body text.',
        meta: {
          version: 1 as const,
          blocks: [
            {
              id: 'c01-b0009',
              type: 'image' as const,
              url: '/uploads/fig.webp',
              alt: 'Habit chart',
              titleEn: 'Four Laws Chart',
              creditEn: 'James Clear',
              presentation: 'diagram' as const,
              ocrLines: [{ text: 'CUE', x: 5, y: 5, w: 10, h: 4, words: [] }],
            },
          ],
        },
      },
    ];
    const chapters = [{ order: 1, title: 'The Fundamentals', titleFa: '' }];

    const full = buildEpubBatchAiPrompt(pages, {
      bookTitle: 'Atomic Habits',
      chapters,
      includeRules: true,
    });
    expect(full).toContain('"chapters"');
    expect(full).toContain('The Fundamentals');
    expect(full).toContain('titleFa');
    expect(full).toContain('creditFa');

    const compact = buildEpubBatchAiPrompt(pages, {
      bookTitle: 'Atomic Habits',
      chapters,
      includeRules: false,
    });
    expect(compact).toContain('"chapters"');
    expect(compact).toContain('The Fundamentals');
    expect(compact).toContain('titleFa');
    expect(compact).toContain('creditFa');
  });
});
