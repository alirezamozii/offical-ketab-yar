export type AdminBookRecord = {
  id: string
  title: string
  slug: string
  authorId: string
  authorName: string
  authorNameFa: string
  description: string
  level: 'A1' | 'A2' | 'B1' | 'B2' | 'C1' | 'C2'
  genres: string[]
  pageCount: number
  pagesLength: number
  publishedYear: number
  coverFrom: string
  coverTo: string
  coverAccent: string
  coverImageId?: string
  coverImageUrl: string
  isPublished: boolean
  isPremium: boolean
  allowDownload: boolean
  viewCount: number
  rating: number
  reviewCount: number
}

export type AdminAuthorRecord = {
  id: string
  name: string
  nameFa: string
  slug: string
  bio: string
  bioFa: string
  biography: string
  biographyFa: string
  nationality: string
  nationalityFa: string
  era: 'Augustan' | 'Romantic' | 'Victorian' | 'Edwardian' | 'Modern' | 'Postmodern'
  eraFa: string
  birthYear: number | null
  deathYear: number | null
  notableWorks: string[]
  tags: string[]
  website: string
  wikipedia: string
  photoId?: string
  photoUrl: string
  featured: boolean
}

export type AdminQuoteRecord = {
  id: string
  slug: string
  text: string
  textFa: string
  bookId: string
  bookSlug: string
  bookTitle: string
  bookAuthor: string
  pageNumber: number
  themes: string[]
  length: 'کوتاه' | 'متوسط' | 'بلند'
  displayOrder: number
  isActive: boolean
}

export type AdminBlogPostRecord = {
  id: string
  title: string
  slug: string
  excerpt: string
  contentMarkdown: string
  tags: string[]
  relatedBookId: string
  relatedBookTitle: string
  publishedAt: string
  status: 'draft' | 'published'
  viewCount: number
  coverUrl: string
}

export type AdminActionResult<T = undefined> = {
  success: boolean
  message: string
  data?: T
}

export const CEFR_LEVELS: Array<{ value: AdminBookRecord['level']; label: string }> = [
  { value: 'A1', label: 'A1 — مبتدی کامل' },
  { value: 'A2', label: 'A2 — مقدماتی' },
  { value: 'B1', label: 'B1 — متوسط' },
  { value: 'B2', label: 'B2 — متوسط پیشرفته' },
  { value: 'C1', label: 'C1 — پیشرفته' },
  { value: 'C2', label: 'C2 — مسلط' },
]

export const AUTHOR_ERAS: Array<{ value: AdminAuthorRecord['era']; label: string }> = [
  { value: 'Augustan', label: 'آگوستین (Augustan)' },
  { value: 'Romantic', label: 'رمانتیک (Romantic)' },
  { value: 'Victorian', label: 'ویکتوریایی (Victorian)' },
  { value: 'Edwardian', label: 'ادواردی (Edwardian)' },
  { value: 'Modern', label: 'مدرن (Modern)' },
  { value: 'Postmodern', label: 'پساملرن (Postmodern)' },
]

export const QUOTE_LENGTHS: Array<{ value: AdminQuoteRecord['length']; label: string }> = [
  { value: 'کوتاه', label: 'کوتاه (کمتر از ۱۵ کلمه)' },
  { value: 'متوسط', label: 'متوسط (۱۵ تا ۴۰ کلمه)' },
  { value: 'بلند', label: 'بلند (بیش از ۴۰ کلمه)' },
]

export function splitCsvList(value: string): string[] {
  return value
    .split(/[,،\n]/g)
    .map((item) => item.trim())
    .filter(Boolean)
}

export function joinCsvList(values: string[] | undefined | null): string {
  return Array.isArray(values) ? values.filter(Boolean).join('، ') : ''
}
