import { describe, it, expect } from 'vitest'
import {
  applyInlineFormat,
  checkParagraphParity,
  computeTranslationProgress,
  countParagraphs,
  createEmptyPage,
  filterManagedUsers,
  formatFaNumber,
  formatReadingDurationFa,
  getCefrLabelFa,
  makeCleanSlug,
  renumberPages,
  reorderItems,
  splitTextAtCursor,
  stripJsonFences,
  validateImportedJson,
} from '@/lib/admin-helpers'

describe('admin-helpers', () => {
  it('applies and toggles inline markdown formatting accurately', () => {
    const wrapped = applyInlineFormat('Hello world', 6, 11, 'bold')
    expect(wrapped.text).toBe('Hello **world**')
    expect(wrapped.selectionStart).toBe(8)
    expect(wrapped.selectionEnd).toBe(13)

    const toggledOff = applyInlineFormat(wrapped.text, 8, 13, 'bold')
    expect(toggledOff.text).toBe('Hello world')

    const heading = applyInlineFormat('Intro line\nSecond line', 14, 18, 'heading')
    expect(heading.text).toBe('Intro line\n## Second line')

    const vocab = applyInlineFormat('Key word here', 4, 8, 'vocab')
    expect(vocab.text).toBe('Key [[word]] here')

    const quote = applyInlineFormat('A wise thought', 0, 14, 'quote')
    expect(quote.text).toBe('> A wise thought')
  })

  it('checks bilingual paragraph parity and handles empty translations', () => {
    expect(countParagraphs('One\n\nTwo\n\n\nThree')).toBe(3)
    expect(checkParagraphParity('A\n\nB', 'الف\n\nب')).toEqual({
      englishCount: 2,
      farsiCount: 2,
      isMatched: true,
      isMissingTranslation: false,
      delta: 0,
    })
    expect(checkParagraphParity('A\n\nB', 'الف')).toEqual({
      englishCount: 2,
      farsiCount: 1,
      isMatched: false,
      isMissingTranslation: false,
      delta: -1,
    })
    expect(checkParagraphParity('A', '').isMissingTranslation).toBe(true)
  })

  it('splits, renumbers, creates, and reorders pages safely', () => {
    expect(splitTextAtCursor('First part. Second part.', 11)).toEqual([
      'First part.',
      'Second part.',
    ])
    const reordered = reorderItems(['a', 'b', 'c'], 2, 0)
    expect(reordered).toEqual(['c', 'a', 'b'])

    const pages = renumberPages([
      { ...createEmptyPage(5), english: 'p1' },
      { ...createEmptyPage(9), english: 'p2' },
    ])
    expect(pages.map((p) => p.pageNumber)).toEqual([1, 2])
  })

  it('strips json fences and validates prompt payloads with Persian feedback', () => {
    const fenced = '```json\n{"name":"Jane Austen","bioFa":"نویسنده"}\n```'
    expect(stripJsonFences(fenced)).toBe('{"name":"Jane Austen","bioFa":"نویسنده"}')

    const authorOk = validateImportedJson('author', fenced)
    expect(authorOk.valid).toBe(true)
    expect(authorOk.summary[0]).toContain('Jane Austen')
    expect(authorOk.warnings.length).toBe(1)

    const badJson = validateImportedJson('author', '{oops')
    expect(badJson.valid).toBe(false)
    expect(badJson.error).toContain('JSON')

    const parityWarn = validateImportedJson(
      'epub-batch',
      JSON.stringify({
        pages: [{ pageNumber: 1, en: 'One\n\nTwo', fa: 'یک' }],
      }),
    )
    expect(parityWarn.valid).toBe(true)
    expect(parityWarn.warnings[0]).toContain('۱'.replace('۱', '1'))
  })

  it('filters users by segment and search query', () => {
    const users = [
      { name: 'Sara', username: 'sara', email: 'sara@example.com', role: 'USER', banned: false },
      { name: 'Ali', username: 'ali', email: 'ali@example.com', role: 'ADMIN', banned: false },
      { name: 'Reza', username: 'reza', email: 'reza@example.com', role: 'USER', banned: true },
    ]
    expect(filterManagedUsers(users, 'active', '').length).toBe(2)
    expect(filterManagedUsers(users, 'banned', '').map((u) => u.username)).toEqual(['reza'])
    expect(filterManagedUsers(users, 'staff', '').map((u) => u.username)).toEqual(['ali'])
    expect(filterManagedUsers(users, 'all', 'sara').map((u) => u.username)).toEqual(['sara'])
  })

  it('formats Persian numbers, durations, CEFR labels, slugs, and progress', () => {
    expect(formatFaNumber(1234)).toBe('۱٬۲۳۴')
    expect(formatReadingDurationFa(45)).toBe('۴۵ دقیقه')
    expect(formatReadingDurationFa(120)).toBe('۲ ساعت')
    expect(formatReadingDurationFa(135)).toBe('۲ ساعت و ۱۵ دقیقه')
    expect(getCefrLabelFa('B2')).toBe('B2 · متوسط پیشرفته')
    expect(makeCleanSlug("Pride & Prejudice's")).toBe('pride-prejudices')
    expect(
      computeTranslationProgress([
        { english: 'a', farsi: 'الف' },
        { english: 'b', farsi: '' },
      ]),
    ).toEqual({ total: 2, translated: 1, percent: 50 })
  })
})
