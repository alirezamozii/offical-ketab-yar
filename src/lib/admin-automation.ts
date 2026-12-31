import type {
  AdminAuthorRecord,
  AdminBlogPostRecord,
  AdminBookRecord,
  AdminQuoteRecord,
} from '@/payload/components/admin-types'

export type BookNextStep = {
  kind: 'content' | 'publish' | 'metadata' | 'ready'
  label: string
  hint: string
  action: 'epub' | 'publish' | 'wizard' | 'reader'
}

export type BookCompleteness = {
  hasPages: boolean
  hasDescription: boolean
  hasGenres: boolean
  hasAuthor: boolean
  hasCover: boolean
  score: number
  total: number
  percent: number
  nextStep: BookNextStep
}

export function computeBookCompleteness(book: AdminBookRecord): BookCompleteness {
  const pageTotal = Math.max(book.pagesLength || 0, book.pageCount || 0)
  const hasPages = pageTotal > 0
  const hasDescription = (book.description || '').trim().length >= 20
  const hasGenres = Array.isArray(book.genres) && book.genres.length > 0
  const hasAuthor = Boolean(book.authorId || book.authorName || book.authorNameFa)
  const hasCover = Boolean(book.coverImageUrl || (book.coverFrom && book.coverTo))

  const checks = [hasPages, hasDescription, hasGenres, hasAuthor, hasCover]
  const score = checks.filter(Boolean).length
  const total = checks.length
  const percent = Math.round((score / total) * 100)

  let nextStep: BookNextStep
  if (!hasPages) {
    nextStep = {
      kind: 'content',
      label: 'افزودن محتوا',
      hint: 'بدون صفحه',
      action: 'epub',
    }
  } else if (!book.isPublished) {
    nextStep = {
      kind: 'publish',
      label: 'آماده انتشار',
      hint: 'پیش‌نویس دارای متن',
      action: 'publish',
    }
  } else if (!hasDescription || !hasGenres) {
    nextStep = {
      kind: 'metadata',
      label: 'تکمیل مشخصات',
      hint: !hasDescription ? 'بدون خلاصه' : 'بدون ژانر',
      action: 'wizard',
    }
  } else {
    nextStep = {
      kind: 'ready',
      label: 'مشاهده در کتاب‌خوان',
      hint: 'کامل و منتشرشده',
      action: 'reader',
    }
  }

  return {
    hasPages,
    hasDescription,
    hasGenres,
    hasAuthor,
    hasCover,
    score,
    total,
    percent,
    nextStep,
  }
}

export function buildSmartSlug(input: string): string {
  return (input || '')
    .toLowerCase()
    .trim()
    .replace(/[\u200c\u200b]/g, '-')
    .replace(/[^\w\s\u0600-\u06FF-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
}

export function countWords(text: string): number {
  const cleaned = (text || '').trim()
  if (!cleaned) return 0
  return cleaned.split(/\s+/).filter(Boolean).length
}

export function classifyQuoteLength(text: string): AdminQuoteRecord['length'] {
  const words = countWords(text)
  if (words < 15) return 'کوتاه'
  if (words <= 40) return 'متوسط'
  return 'بلند'
}

export function estimateReadingMinutes(text: string): number {
  const words = countWords(text)
  if (words === 0) return 0
  return Math.max(1, Math.round(words / 180))
}

export function findDuplicateBook(
  books: AdminBookRecord[],
  title: string,
  slug: string,
  excludeId?: string,
): AdminBookRecord | null {
  const t = title.trim().toLowerCase()
  const s = slug.trim().toLowerCase()
  if (!t && !s) return null
  return (
    books.find((b) => {
      if (excludeId && b.id === excludeId) return false
      return (
        (t.length >= 2 && b.title.trim().toLowerCase() === t) ||
        (s.length >= 2 && b.slug.trim().toLowerCase() === s)
      )
    }) || null
  )
}

export function findDuplicateAuthor(
  authors: AdminAuthorRecord[],
  name: string,
  slug: string,
  excludeId?: string,
): AdminAuthorRecord | null {
  const n = name.trim().toLowerCase()
  const s = slug.trim().toLowerCase()
  if (!n && !s) return null
  return (
    authors.find((a) => {
      if (excludeId && a.id === excludeId) return false
      return (
        (n.length >= 2 && a.name.trim().toLowerCase() === n) ||
        (s.length >= 2 && a.slug.trim().toLowerCase() === s)
      )
    }) || null
  )
}

export type TriageItem = {
  id: string
  category: 'book-empty' | 'book-draft' | 'book-meta' | 'author-bio' | 'blog-draft' | 'quote-inactive'
  title: string
  subtitle: string
  actionLabel: string
  priority: 'high' | 'medium' | 'low'
  targetTab: 'books' | 'authors' | 'quotes' | 'blog'
  booksView?: 'list' | 'wizard' | 'epub' | 'reader'
  bookSlug?: string
  recordId?: string
}

export function buildAdminTriageQueue(params: {
  books: AdminBookRecord[]
  authors: AdminAuthorRecord[]
  quotes: AdminQuoteRecord[]
  posts: AdminBlogPostRecord[]
}): TriageItem[] {
  const items: TriageItem[] = []

  for (const book of params.books) {
    const comp = computeBookCompleteness(book)
    if (!comp.hasPages) {
      items.push({
        id: `book-empty-${book.id}`,
        category: 'book-empty',
        title: book.title,
        subtitle: 'هنوز صفحه‌ای ثبت نشده — آماده ورود EPUB یا JSON',
        actionLabel: 'افزودن متن',
        priority: 'high',
        targetTab: 'books',
        booksView: 'epub',
        bookSlug: book.slug,
        recordId: book.id,
      })
    } else if (!book.isPublished) {
      items.push({
        id: `book-draft-${book.id}`,
        category: 'book-draft',
        title: book.title,
        subtitle: `پیش‌نویس با ${Math.max(book.pagesLength, book.pageCount).toLocaleString('fa-IR')} صفحه — آماده بازبینی و انتشار`,
        actionLabel: 'بازبینی',
        priority: 'high',
        targetTab: 'books',
        booksView: 'reader',
        bookSlug: book.slug,
        recordId: book.id,
      })
    } else if (!comp.hasDescription || !comp.hasGenres) {
      items.push({
        id: `book-meta-${book.id}`,
        category: 'book-meta',
        title: book.title,
        subtitle: !comp.hasDescription ? 'خلاصه کتاب هنوز تکمیل نشده' : 'ژانر کتاب مشخص نشده',
        actionLabel: 'ویرایش مشخصات',
        priority: 'medium',
        targetTab: 'books',
        booksView: 'wizard',
        bookSlug: book.slug,
        recordId: book.id,
      })
    }
  }

  for (const author of params.authors) {
    if (!author.bioFa?.trim() && !author.biographyFa?.trim()) {
      items.push({
        id: `author-bio-${author.id}`,
        category: 'author-bio',
        title: author.nameFa || author.name,
        subtitle: 'بیوگرافی فارسی نویسنده تکمیل نشده است',
        actionLabel: 'تکمیل بیوگرافی',
        priority: 'medium',
        targetTab: 'authors',
        recordId: author.id,
      })
    }
  }

  for (const post of params.posts) {
    if (post.status === 'draft') {
      items.push({
        id: `blog-draft-${post.id}`,
        category: 'blog-draft',
        title: post.title,
        subtitle: 'مقاله در وضعیت پیش‌نویس است',
        actionLabel: 'ویرایش و انتشار',
        priority: 'low',
        targetTab: 'blog',
        recordId: post.id,
      })
    }
  }

  const inactiveQuotesCount = params.quotes.filter((q) => !q.isActive).length
  if (inactiveQuotesCount > 0) {
    items.push({
      id: 'quotes-inactive-summary',
      category: 'quote-inactive',
      title: `${inactiveQuotesCount.toLocaleString('fa-IR')} نقل‌قول غیرفعال`,
      subtitle: 'منتظر بازبینی یا فعال‌سازی در سایت',
      actionLabel: 'بررسی نقل‌قول‌ها',
      priority: 'low',
      targetTab: 'quotes',
    })
  }

  const rank = { high: 0, medium: 1, low: 2 }
  return items.sort((a, b) => rank[a.priority] - rank[b.priority])
}

function escapeCsvCell(value: unknown): string {
  const str = String(value ?? '').replace(/\r?\n/g, ' ')
  if (/[",\n;]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`
  }
  return str
}

export function downloadCsvFile(
  filename: string,
  headers: string[],
  rows: Array<Array<unknown>>,
): void {
  const lines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((row) => row.map(escapeCsvCell).join(',')),
  ]
  // UTF-8 BOM ensures Microsoft Excel displays Persian text properly.
  const blob = new Blob([`\uFEFF${lines.join('\r\n')}`], {
    type: 'text/csv;charset=utf-8;',
  })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename.endsWith('.csv') ? filename : `${filename}.csv`
  link.click()
  URL.revokeObjectURL(url)
}

export const BOOK_COVER_PRESETS: Array<{
  label: string
  from: string
  to: string
  accent: string
}> = [
  { label: 'چرم کلاسیک', from: '#3b2d1f', to: '#1a140e', accent: '#d4a843' },
  { label: 'سبز جنگلی', from: '#1f3b32', to: '#0e1d18', accent: '#d9c496' },
  { label: 'آبی نیمه‌شب', from: '#1f2e45', to: '#0f1724', accent: '#e0b973' },
  { label: 'زرشکی عتیقه', from: '#4d2024', to: '#210d10', accent: '#e6c88c' },
  { label: 'خاکستری سنگی', from: '#383836', to: '#191918', accent: '#c9b492' },
  { label: 'کهربایی گرم', from: '#694422', to: '#2b1a0c', accent: '#f0d8a8' },
]

export const COMMON_GENRE_SUGGESTIONS = [
  'Classic',
  'Novel',
  'Philosophy',
  'Psychology',
  'Self-Help',
  'History',
  'Science',
  'Short Story',
  'Biography',
  'Drama',
]

export function findNextUntranslatedRange(
  pages: Array<{ pageNumber?: number; english?: string; farsi?: string }>,
  batchSize = 20,
  afterPage = 0,
): { start: number; end: number; remaining: number } | null {
  if (!Array.isArray(pages) || pages.length === 0) return null
  const untranslated = pages
    .filter((p) => String(p.english || '').trim().length > 0 && !String(p.farsi || '').trim())
    .map((p, idx) => Number(p.pageNumber) || idx + 1)
    .sort((a, b) => a - b)

  if (untranslated.length === 0) return null
  const forward = afterPage > 0 ? untranslated.filter((n) => n > afterPage) : untranslated
  const pool = forward.length > 0 ? forward : untranslated
  const start = pool[0]
  let end = start
  for (let i = 1; i < pool.length && i < batchSize; i++) {
    if (pool[i] <= end + 2) {
      end = pool[i]
    } else {
      break
    }
  }
  return { start, end, remaining: untranslated.length }
}
