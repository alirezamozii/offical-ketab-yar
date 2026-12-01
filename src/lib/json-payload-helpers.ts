import { slugify } from './utils'

export interface NormalizedPage {
  pageNumber: number
  english: string
  farsi: string
  type: string
  meta: string
}

export interface NormalizedChapter {
  title: string
  titleFa: string
  slug: string
  order: number
  startPage: number
}

export function normalizePages(rawPages: unknown): NormalizedPage[] {
  const list = Array.isArray(rawPages) ? rawPages : []
  const pages: NormalizedPage[] = []

  list.forEach((raw, idx) => {
    if (!raw || typeof raw !== 'object') return
    const p = raw as Record<string, unknown>
    const parsedNum = Number(p.pageNumber)
    pages.push({
      pageNumber: Number.isFinite(parsedNum) && parsedNum > 0 ? Math.floor(parsedNum) : idx + 1,
      english: String(p.english ?? p.en ?? p.eng ?? p.text ?? ''),
      farsi: String(p.farsi ?? p.fa ?? p.persian ?? p.textFa ?? p.translation ?? ''),
      type: typeof p.type === 'string' && p.type ? p.type : 'text',
      meta: typeof p.meta === 'string' ? p.meta : JSON.stringify(p.meta || {}),
    })
  })

  return pages.sort((a, b) => a.pageNumber - b.pageNumber)
}

export function normalizeChapters(rawChapters: unknown): NormalizedChapter[] {
  const list = Array.isArray(rawChapters) ? rawChapters : []
  const chapters: NormalizedChapter[] = []

  list.forEach((raw, idx) => {
    if (!raw || typeof raw !== 'object') return
    const c = raw as Record<string, unknown>
    const title = typeof c.title === 'string' && c.title.trim() ? c.title : `Chapter ${idx + 1}`
    const parsedOrder = c.order !== undefined ? Number(c.order) : NaN
    const parsedStart = c.startPage !== undefined ? Number(c.startPage) : NaN
    chapters.push({
      title,
      titleFa: typeof c.titleFa === 'string' ? c.titleFa : '',
      slug: typeof c.slug === 'string' && c.slug.trim() ? c.slug : slugify(title),
      order: Number.isFinite(parsedOrder) ? parsedOrder : idx + 1,
      startPage: Number.isFinite(parsedStart) && parsedStart > 0 ? Math.floor(parsedStart) : 1,
    })
  })

  return chapters
}

/**
 * Extract top-level balanced JSON object substrings (`{ ... }`) from a string
 * containing concatenated JSON objects. Properly ignores braces inside JSON
 * string literals and handles arbitrarily nested objects/arrays.
 */
function extractTopLevelJsonObjects(input: string): string[] {
  const blocks: string[] = []
  let depth = 0
  let start = -1
  let inString = false
  let escaped = false

  for (let i = 0; i < input.length; i++) {
    const ch = input[i]
    if (inString) {
      if (escaped) {
        escaped = false
      } else if (ch === '\\') {
        escaped = true
      } else if (ch === '"') {
        inString = false
      }
      continue
    }

    if (ch === '"') {
      inString = true
    } else if (ch === '{') {
      if (depth === 0) start = i
      depth++
    } else if (ch === '}') {
      if (depth > 0) {
        depth--
        if (depth === 0 && start !== -1) {
          blocks.push(input.slice(start, i + 1))
          start = -1
        }
      }
    }
  }

  return blocks
}

/**
 * Intelligently parse raw string that may contain:
 * - Markdown code blocks (```json ... ```)
 * - Multiple concatenated JSON blocks ({...} {...})
 * - Array of pages or single book object
 */
export function parseAnyJsonPayload(rawString: string): any {
  let cleaned = (rawString || '').trim()

  // Strip markdown code fences if present
  if (cleaned.startsWith('```json')) cleaned = cleaned.replace(/^```json\s*/i, '')
  if (cleaned.startsWith('```')) cleaned = cleaned.replace(/^```\s*/, '')
  if (cleaned.endsWith('```')) cleaned = cleaned.replace(/\s*```$/, '')
  cleaned = cleaned.trim()

  try {
    return JSON.parse(cleaned)
  } catch (initialErr) {
    // Check for concatenated JSON objects: { ... } { ... }
    const objectBlocks = extractTopLevelJsonObjects(cleaned)
    if (objectBlocks.length > 1) {
      let combinedBookSlug = ''
      let combinedTitle = ''
      let combinedTitleFa = ''
      const allChapters: unknown[] = []
      const allPages: unknown[] = []
      let lastAuthor: unknown = null
      let otherFields: Record<string, unknown> = {}

      for (const block of objectBlocks) {
        try {
          const parsed = JSON.parse(block)
          if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) continue
          const obj = parsed as Record<string, unknown>
          if (typeof obj.bookSlug === 'string' && obj.bookSlug) combinedBookSlug = obj.bookSlug
          if (typeof obj.slug === 'string' && obj.slug) combinedBookSlug = combinedBookSlug || obj.slug
          if (typeof obj.title === 'string' && obj.title) combinedTitle = obj.title
          if (typeof obj.titleFa === 'string' && obj.titleFa) combinedTitleFa = obj.titleFa
          if (obj.author) lastAuthor = obj.author
          if (Array.isArray(obj.chapters)) allChapters.push(...obj.chapters)
          if (Array.isArray(obj.pages)) allPages.push(...obj.pages)
          otherFields = { ...otherFields, ...obj }
        } catch {
          // continue to next block
        }
      }

      if (allPages.length > 0) {
        return {
          ...otherFields,
          bookSlug: combinedBookSlug || otherFields.bookSlug,
          title: combinedTitle || otherFields.title,
          titleFa: combinedTitleFa || otherFields.titleFa,
          author: lastAuthor || otherFields.author,
          chapters: allChapters.length > 0 ? allChapters : otherFields.chapters,
          pages: allPages,
        }
      }
    }
    throw initialErr
  }
}
