import { NextRequest, NextResponse } from 'next/server'
import { getReaderBook } from '@/lib/data'

/**
 * GET /api/books/[slug]/snippet — returns the first-page English snippet for
 * a book, used by the BookCard hover preview to give users a quick taste of
 * the writing style without loading the full reader.
 *
 * Response: { slug, snippet, length }
 *   • snippet — first ~220 chars of the first page's English text, with
 *     ellipsis if truncated. Empty string if the book has no pages.
 *
 * Caching: `public, s-maxage=3600, stale-while-revalidate=86400` — the
 * snippet never changes for a given book so a long TTL is safe.
 */
function cleanInlineText(parts: string[], maxChars: number): string {
  const joined = parts
    .map((p) => p.replace(/[\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .join(' ')
    .trim()
  if (!joined) return ''
  if (joined.length <= maxChars) return joined
  const sliced = joined.slice(0, maxChars).trimEnd()
  const lastSpace = sliced.lastIndexOf(' ')
  const clean = lastSpace > maxChars * 0.65 ? sliced.slice(0, lastSpace).trimEnd() : sliced
  return `${clean}…`
}

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ slug: string }> },
) {
  try {
    const { slug } = await params
    const book = await getReaderBook(slug)
    if (!book) {
      return NextResponse.json(
        { error: 'کتاب یافت نشد.' },
        { status: 404 },
      )
    }

    // Collect actual body text items (skip headings, images, dividers, etc.)
    // from the opening pages so the preview shows real prose — never titles,
    // cover captions, or descriptions.
    const enParts: string[] = []
    const faParts: string[] = []
    const MAX_PREVIEW_CHARS = 320

    for (const page of book.pages.slice(0, 6)) {
      if (!page || page.isPlaceholder) continue
      for (const item of page.items) {
        if (item.type !== 'text' && item.type !== 'quote') continue
        if (item.english && item.english.trim()) enParts.push(item.english)
        if (item.farsi && item.farsi.trim()) faParts.push(item.farsi)
      }
      if (enParts.join(' ').length >= MAX_PREVIEW_CHARS && faParts.join(' ').length >= MAX_PREVIEW_CHARS) {
        break
      }
    }

    const snippet = cleanInlineText(enParts, MAX_PREVIEW_CHARS)
    const snippetFa = cleanInlineText(faParts, MAX_PREVIEW_CHARS)

    return NextResponse.json(
      { slug, snippet, snippetFa, length: snippet.length },
      {
        headers: {
          'Cache-Control':
            'public, s-maxage=3600, stale-while-revalidate=86400',
        },
      },
    )
  } catch (err) {
    console.error('[/api/books/[slug]/snippet] GET failed:', err)
    return NextResponse.json(
      { error: 'بارگذاری پیش‌نمایش کتاب ناموفق بود.' },
      { status: 500 },
    )
  }
}
