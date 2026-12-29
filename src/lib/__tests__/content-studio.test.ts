import { describe, it, expect } from 'vitest'
import {
  AUTHOR_PROMPT,
  BOOK_INFO_PROMPT,
  BOOK_CONTENT_PAGES_PROMPT,
  FULL_BOOK_BUNDLE_PROMPT,
  BLOG_POST_PROMPT,
  QUOTES_PROMPT,
  ALL_AI_PROMPTS,
  SHARED_TRANSLATION_MASTERCLASS_CHARTER,
  buildEpubBatchAiPrompt,
  buildSingleBlockTranslatePrompt,
} from '@/payload/prompts/ai-prompts'
import { SYSTEM_PROMPTS } from '@/lib/ai'
import {
  normalizeTextList,
  parseAuthorNameAndInput,
  buildBookData,
} from '@/payload/components/action-helpers'

describe('AI Prompts & Schemas Validation Suite', () => {
  it('should have all 7 core prompt definitions configured', () => {
    expect(ALL_AI_PROMPTS.length).toBe(7)
    const ids = ALL_AI_PROMPTS.map((p) => p.id)
    expect(ids).toContain('author')
    expect(ids).toContain('book-info')
    expect(ids).toContain('book-content')
    expect(ids).toContain('full-bundle')
    expect(ids).toContain('blog-post')
    expect(ids).toContain('quotes')
    expect(ids).toContain('epub-batch')
  })

  it('should have valid JSON schemas in all sample JSONs', () => {
    // 1. Author sample
    expect(AUTHOR_PROMPT.sampleJson.name).toBeTruthy()
    expect(AUTHOR_PROMPT.sampleJson.slug).toBeTruthy()

    // 2. Book info sample
    expect(BOOK_INFO_PROMPT.sampleJson.title).toBeTruthy()
    expect(BOOK_INFO_PROMPT.sampleJson.level).toMatch(/^(A1|A2|B1|B2|C1|C2)$/)
    expect(Array.isArray(BOOK_INFO_PROMPT.sampleJson.genres)).toBe(true)

    // 3. Book content pages sample
    expect(BOOK_CONTENT_PAGES_PROMPT.sampleJson.bookSlug).toBeTruthy()
    expect(Array.isArray(BOOK_CONTENT_PAGES_PROMPT.sampleJson.chapters)).toBe(true)
    expect(Array.isArray(BOOK_CONTENT_PAGES_PROMPT.sampleJson.pages)).toBe(true)
    expect(BOOK_CONTENT_PAGES_PROMPT.sampleJson.pages[0].pageNumber).toBe(1)
    expect(BOOK_CONTENT_PAGES_PROMPT.sampleJson.pages[0].english).toBeTruthy()
    expect(BOOK_CONTENT_PAGES_PROMPT.sampleJson.pages[0].farsi).toBeTruthy()

    // 4. Full bundle sample
    expect(FULL_BOOK_BUNDLE_PROMPT.sampleJson.book.title).toBeTruthy()
    expect(FULL_BOOK_BUNDLE_PROMPT.sampleJson.author.name).toBeTruthy()
    expect(Array.isArray(FULL_BOOK_BUNDLE_PROMPT.sampleJson.pages)).toBe(true)

    // 5. Blog post sample
    expect(BLOG_POST_PROMPT.sampleJson.title).toBeTruthy()
    expect(BLOG_POST_PROMPT.sampleJson.content).toBeTruthy()
    expect(Array.isArray(BLOG_POST_PROMPT.sampleJson.tags)).toBe(true)

    // 6. Quotes sample
    expect(Array.isArray(QUOTES_PROMPT.sampleJson.quotes)).toBe(true)
    expect(QUOTES_PROMPT.sampleJson.quotes[0].text).toBeTruthy()
    expect(QUOTES_PROMPT.sampleJson.quotes[0].textFa).toBeTruthy()
  })

  it('should verify all prompt instructions enforce JSON output and CEFR rules', () => {
    expect(AUTHOR_PROMPT.systemPrompt).toContain('JSON')
    expect(BOOK_INFO_PROMPT.systemPrompt).toContain('CEFR')
    expect(BOOK_CONTENT_PAGES_PROMPT.systemPrompt).toContain('ترجمه')
    expect(FULL_BOOK_BUNDLE_PROMPT.systemPrompt).toContain('پکیج کامل')
    expect(BLOG_POST_PROMPT.systemPrompt).toContain('Markdown')
    expect(QUOTES_PROMPT.systemPrompt).toContain('نقل‌قول')
  })

  it('embeds the adaptive, genre-independent Persian translation super-prompt across translation surfaces', () => {
    expect(SHARED_TRANSLATION_MASTERCLASS_CHARTER).toContain('متن را ترجمه کن، نه اینکه واژه‌هایش را جابه‌جا کنی')
    expect(SHARED_TRANSLATION_MASTERCLASS_CHARTER).toContain('هرگز صرفاً بر اساس عنوان کتاب لحن را قفل نکن')
    expect(SHARED_TRANSLATION_MASTERCLASS_CHARTER).toContain('اولویت‌های تصمیم‌گیری هنگام تعارض')
    expect(SHARED_TRANSLATION_MASTERCLASS_CHARTER).toContain('می‌باشد')

    const batchWithSample = buildEpubBatchAiPrompt(
      [{ pageNumber: 1, english: 'The findings suggest that sleep may help.' }],
      {
        bookTitle: 'Sleep Notes',
        genres: ['Science'],
        includeRules: true,
        styleSample: 'نتایج نشان می‌دهد خواب ممکن است بر تمرکز اثر بگذارد.',
      },
    )
    expect(batchWithSample).toContain('نمونهٔ سبک مطلوب کاربر')
    expect(batchWithSample).toContain('فقط نقطهٔ شروع‌اند')
    expect(batchWithSample).toContain('نتایج نشان می‌دهد خواب ممکن است بر تمرکز اثر بگذارد.')
    expect(batchWithSample).toContain('قالب الزامی خروجی')

    const single = buildSingleBlockTranslatePrompt(
      { id: 'p1', type: 'paragraph', english: 'He was at a loss for words.' },
      { bookTitle: 'Sample' },
    )
    expect(single.system).toContain('genre-adaptive')
    expect(single.system).toContain('association and causation')

    expect(SYSTEM_PROMPTS.TRANSLATE).toContain('genre-adaptive')
    expect(SYSTEM_PROMPTS.TRANSLATE).toContain('STRICT JSON only')
    expect(SYSTEM_PROMPTS.TRANSLATE).toContain('correlation vs causation')
  })

  it('normalizes text lists, parses author inputs, and builds book data accurately', () => {
    expect(normalizeTextList([' Classic ', '', 'Drama'])).toEqual(['Classic', 'Drama'])
    expect(normalizeTextList('Fantasy, Adventure , ')).toEqual(['Fantasy', 'Adventure'])
    expect(normalizeTextList([])).toBeUndefined()
    expect(normalizeTextList(null)).toBeUndefined()

    expect(parseAuthorNameAndInput({ author: ' George Orwell ' })).toEqual({
      authorName: 'George Orwell',
      authorInput: null,
    })
    expect(parseAuthorNameAndInput({ author: { name: 'Jane Austen', nationalityFa: 'انگلیسی' } })).toEqual({
      authorName: 'Jane Austen',
      authorInput: { name: 'Jane Austen', nationalityFa: 'انگلیسی' },
    })
    expect(() => parseAuthorNameAndInput({ author: '' })).toThrow()

    const built = buildBookData(
      { title: '1984', genres: ['Dystopian'], isPublished: false, isPremium: true },
      '1984',
      42,
      [{ pageNumber: 1, english: 'It was a bright cold day.', farsi: 'روز سردی بود.' }],
      [{ title: 'Part 1', startPage: 1 }],
    )
    expect(built.slug).toBe('1984')
    expect(built.author).toBe(42)
    expect(built.pageCount).toBe(1)
    expect(built.isPublished).toBe(false)
    expect(built.isPremium).toBe(true)
  })
})

