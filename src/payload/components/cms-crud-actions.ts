'use server'

import { headers } from 'next/headers'
import { getVerifiedAdminUser } from '@/lib/auth-session'
import { lexicalToMarkdown } from '@/lib/lexical-to-markdown'
import { slugify } from '@/lib/utils'
import { revalidateAuthor, revalidateBlog, revalidateBook, revalidateQuotes } from '@/lib/revalidate'
import type {
  AdminActionResult,
  AdminAuthorRecord,
  AdminBlogPostRecord,
  AdminBookRecord,
  AdminQuoteRecord,
} from './admin-types'

async function assertAdminAccess(): Promise<{ id: string; role: string }> {
  try {
    const { getPayloadClient } = await import('@/lib/payload')
    const payload = await getPayloadClient()
    const reqHeaders = await headers()
    const { user: payloadUser } = await payload.auth({ headers: reqHeaders })
    if (payloadUser) {
      return { id: String(payloadUser.id), role: payloadUser.role || 'admin' }
    }
  } catch {
    // Fall through to NextAuth verification
  }

  const nextAuthUser = await getVerifiedAdminUser()
  if (nextAuthUser) {
    return { id: nextAuthUser.id, role: nextAuthUser.role }
  }

  throw new Error('دسترسی غیرمجاز. لطفاً با حساب مدیر وارد شوید.')
}

function normalizeStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return value.map((item) => String(item ?? '').trim()).filter(Boolean)
}

function plainTextToLexical(text: string) {
  const paragraphs = text
    .split(/\n{2,}/)
    .map((block) => block.trim())
    .filter(Boolean)

  const children = (paragraphs.length > 0 ? paragraphs : ['']).map((para) => {
    if (para.startsWith('## ')) {
      return {
        type: 'heading',
        tag: 'h2',
        format: '',
        indent: 0,
        version: 1,
        direction: 'rtl',
        children: [
          {
            type: 'text',
            text: para.slice(3).trim(),
            detail: 0,
            format: 0,
            mode: 'normal',
            style: '',
            version: 1,
          },
        ],
      }
    }
    if (para.startsWith('### ')) {
      return {
        type: 'heading',
        tag: 'h3',
        format: '',
        indent: 0,
        version: 1,
        direction: 'rtl',
        children: [
          {
            type: 'text',
            text: para.slice(4).trim(),
            detail: 0,
            format: 0,
            mode: 'normal',
            style: '',
            version: 1,
          },
        ],
      }
    }
    return {
      type: 'paragraph',
      format: '',
      indent: 0,
      version: 1,
      direction: 'rtl',
      children: [
        {
          type: 'text',
          text: para,
          detail: 0,
          format: 0,
          mode: 'normal',
          style: '',
          version: 1,
        },
      ],
    }
  })

  return {
    root: {
      type: 'root',
      format: '',
      indent: 0,
      version: 1,
      direction: 'rtl',
      children,
    },
  }
}

function mapAuthorDoc(doc: any): AdminAuthorRecord {
  const photo = doc.photo && typeof doc.photo === 'object' ? doc.photo : null
  return {
    id: String(doc.id),
    name: doc.name || '',
    nameFa: doc.nameFa || '',
    slug: doc.slug || '',
    bio: doc.bio || '',
    bioFa: doc.bioFa || '',
    biography: doc.biography || '',
    biographyFa: doc.biographyFa || '',
    nationality: doc.nationality || '',
    nationalityFa: doc.nationalityFa || '',
    era: (doc.era as AdminAuthorRecord['era']) || 'Modern',
    eraFa: doc.eraFa || '',
    birthYear: typeof doc.birthYear === 'number' ? doc.birthYear : null,
    deathYear: typeof doc.deathYear === 'number' ? doc.deathYear : null,
    notableWorks: normalizeStringArray(doc.notableWorks),
    tags: normalizeStringArray(doc.tags),
    website: doc.website || '',
    wikipedia: doc.wikipedia || '',
    photoId: photo?.id !== undefined && photo?.id !== null ? String(photo.id) : '',
    photoUrl: photo?.url || '',
    featured: Boolean(doc.featured),
  }
}

function mapBookDoc(doc: any): AdminBookRecord {
  const author = doc.author && typeof doc.author === 'object' ? doc.author : null
  const cover = doc.coverImage && typeof doc.coverImage === 'object' ? doc.coverImage : null
  return {
    id: String(doc.id),
    title: doc.title || '',
    slug: doc.slug || '',
    authorId: author ? String(author.id) : doc.author ? String(doc.author) : '',
    authorName: author?.name || '',
    authorNameFa: author?.nameFa || '',
    description: doc.description || '',
    level: (doc.level as AdminBookRecord['level']) || 'B1',
    genres: normalizeStringArray(doc.genres),
    pageCount: Number(doc.pageCount) || (Array.isArray(doc.pages) ? doc.pages.length : 0),
    pagesLength: Array.isArray(doc.pages) ? doc.pages.length : 0,
    publishedYear: typeof doc.publishedYear === 'number' ? doc.publishedYear : 1900,
    coverFrom: doc.coverFrom || '',
    coverTo: doc.coverTo || '',
    coverAccent: doc.coverAccent || '',
    coverImageId: cover?.id !== undefined && cover?.id !== null ? String(cover.id) : '',
    coverImageUrl: cover?.url || '',
    isPublished: doc.isPublished !== false,
    isPremium: Boolean(doc.isPremium),
    allowDownload: doc.allowDownload !== false,
    viewCount: Number(doc.viewCount) || 0,
    rating: Number(doc.rating) || 0,
    reviewCount: Number(doc.reviewCount) || 0,
  }
}

function mapQuoteDoc(doc: any): AdminQuoteRecord {
  const book = doc.book && typeof doc.book === 'object' ? doc.book : null
  return {
    id: String(doc.id),
    slug: doc.slug || '',
    text: doc.text || '',
    textFa: doc.textFa || '',
    bookId: book ? String(book.id) : doc.book ? String(doc.book) : '',
    bookSlug: doc.bookSlug || book?.slug || '',
    bookTitle: doc.bookTitle || book?.title || '',
    bookAuthor: doc.bookAuthor || '',
    pageNumber: typeof doc.pageNumber === 'number' ? doc.pageNumber : 1,
    themes: normalizeStringArray(doc.themes),
    length: (doc.length as AdminQuoteRecord['length']) || 'متوسط',
    displayOrder: typeof doc.displayOrder === 'number' ? doc.displayOrder : 0,
    isActive: doc.isActive !== false,
  }
}

function mapBlogPostDoc(doc: any): AdminBlogPostRecord {
  const related = doc.relatedBook && typeof doc.relatedBook === 'object' ? doc.relatedBook : null
  const cover = doc.cover && typeof doc.cover === 'object' ? doc.cover : null
  let contentMarkdown = ''
  if (doc.content) {
    try {
      contentMarkdown = lexicalToMarkdown(doc.content)
    } catch {
      contentMarkdown = ''
    }
  }
  return {
    id: String(doc.id),
    title: doc.title || '',
    slug: doc.slug || '',
    excerpt: doc.excerpt || '',
    contentMarkdown,
    tags: normalizeStringArray(doc.tags),
    relatedBookId: related ? String(related.id) : doc.relatedBook ? String(doc.relatedBook) : '',
    relatedBookTitle: related?.title || '',
    publishedAt: doc.publishedAt ? String(doc.publishedAt).slice(0, 10) : '',
    status: doc._status === 'published' ? 'published' : 'draft',
    viewCount: Number(doc.viewCount) || 0,
    coverUrl: cover?.url || '',
  }
}

// ── Authors ──────────────────────────────────────────────────────────────────

export async function listAuthorsAdminAction(): Promise<AdminAuthorRecord[]> {
  await assertAdminAccess()
  try {
    const { getPayloadClient } = await import('@/lib/payload')
    const payload = await getPayloadClient()
    const res = await payload.find({
      collection: 'authors',
      limit: 250,
      sort: 'name',
      depth: 1,
    })
    return res.docs.map(mapAuthorDoc)
  } catch (err) {
    console.error('[admin] listAuthorsAdminAction failed:', err)
    return []
  }
}

export interface SaveAuthorInput {
  id?: string
  name: string
  nameFa?: string
  slug?: string
  bio?: string
  bioFa?: string
  biography?: string
  biographyFa?: string
  nationality?: string
  nationalityFa?: string
  era?: AdminAuthorRecord['era']
  eraFa?: string
  birthYear?: number | null
  deathYear?: number | null
  notableWorks?: string[]
  tags?: string[]
  website?: string
  wikipedia?: string
  /** Pass media ID to set/replace, null or '' to remove, or undefined to keep unchanged */
  photoId?: string | null
  featured?: boolean
}

export async function saveAuthorAdminAction(
  input: SaveAuthorInput,
): Promise<AdminActionResult<AdminAuthorRecord>> {
  await assertAdminAccess()
  const name = input.name?.trim()
  if (!name) {
    return { success: false, message: 'نام انگلیسی نویسنده الزامی است.' }
  }

  try {
    const { getPayloadClient } = await import('@/lib/payload')
    const payload = await getPayloadClient()
    const data: Record<string, unknown> = {
      name,
      nameFa: input.nameFa?.trim() || '',
      slug: input.slug?.trim() || slugify(name),
      bio: input.bio?.trim() || '',
      bioFa: input.bioFa?.trim() || '',
      biography: input.biography?.trim() || '',
      biographyFa: input.biographyFa?.trim() || '',
      nationality: input.nationality?.trim() || '',
      nationalityFa: input.nationalityFa?.trim() || '',
      era: input.era || 'Modern',
      eraFa: input.eraFa?.trim() || '',
      birthYear: typeof input.birthYear === 'number' && !Number.isNaN(input.birthYear) ? input.birthYear : null,
      deathYear: typeof input.deathYear === 'number' && !Number.isNaN(input.deathYear) ? input.deathYear : null,
      notableWorks: normalizeStringArray(input.notableWorks),
      tags: normalizeStringArray(input.tags),
      website: input.website?.trim() || '',
      wikipedia: input.wikipedia?.trim() || '',
      featured: Boolean(input.featured),
    }

    if (input.photoId !== undefined) {
      const trimmedPhotoId = input.photoId ? String(input.photoId).trim() : ''
      data.photo = trimmedPhotoId
        ? /^\d+$/.test(trimmedPhotoId)
          ? Number(trimmedPhotoId)
          : trimmedPhotoId
        : null
    }

    const doc = input.id
      ? await payload.update({ collection: 'authors', id: input.id, data, depth: 1 })
      : await payload.create({ collection: 'authors', data, depth: 1 })

    const mapped = mapAuthorDoc(doc)
    revalidateAuthor(mapped.slug)
    return {
      success: true,
      message: input.id ? 'مشخصات نویسنده به‌روزرسانی شد.' : 'نویسنده جدید با موفقیت ثبت شد.',
      data: mapped,
    }
  } catch (err: any) {
    return { success: false, message: err?.message || 'خطا در ذخیره اطلاعات نویسنده.' }
  }
}

export async function deleteAuthorAdminAction(id: string): Promise<AdminActionResult> {
  await assertAdminAccess()
  try {
    const { getPayloadClient } = await import('@/lib/payload')
    const payload = await getPayloadClient()
    // Soft delete -> archive. Trashing an author also archives their books
    // (handled in the Authors collection hook) so nothing remains on the site.
    await payload.update({
      collection: 'authors',
      id,
      data: { deletedAt: new Date().toISOString() },
      depth: 0,
    })
    revalidateAuthor()
    return { success: true, message: 'نویسنده به آرشیو منتقل شد.' }
  } catch (err: any) {
    return { success: false, message: err?.message || 'خطا در انتقال نویسنده به آرشیو.' }
  }
}

// ── Books ────────────────────────────────────────────────────────────────────

export async function listBooksAdminAction(): Promise<AdminBookRecord[]> {
  await assertAdminAccess()
  try {
    const { getPayloadClient } = await import('@/lib/payload')
    const payload = await getPayloadClient()
    const res = await payload.find({
      collection: 'books',
      limit: 250,
      sort: '-createdAt',
      depth: 1,
    })
    return res.docs.map(mapBookDoc)
  } catch (err) {
    console.error('[admin] listBooksAdminAction failed:', err)
    return []
  }
}

export interface SaveBookWithAuthorInput {
  id?: string
  title: string
  slug?: string
  description?: string
  level: AdminBookRecord['level']
  genres?: string[]
  publishedYear?: number
  coverFrom?: string
  coverTo?: string
  coverAccent?: string
  /** Pass media ID to set/replace, null or '' to remove, or undefined to keep unchanged */
  coverImageId?: string | null
  isPublished?: boolean
  isPremium?: boolean
  allowDownload?: boolean
  authorMode: 'existing' | 'new'
  authorId?: string
  newAuthor?: SaveAuthorInput
}

export async function saveBookWithAuthorAdminAction(
  input: SaveBookWithAuthorInput,
): Promise<AdminActionResult<{ book: AdminBookRecord; author?: AdminAuthorRecord }>> {
  await assertAdminAccess()
  const title = input.title?.trim()
  if (!title) {
    return { success: false, message: 'عنوان انگلیسی کتاب الزامی است.' }
  }

  try {
    const { getPayloadClient } = await import('@/lib/payload')
    const payload = await getPayloadClient()

    let resolvedAuthorId = input.authorId?.trim() || ''
    let createdAuthor: AdminAuthorRecord | undefined

    if (input.authorMode === 'new') {
      const na = input.newAuthor
      if (!na?.name?.trim()) {
        return { success: false, message: 'برای ثبت نویسنده جدید، نام انگلیسی نویسنده الزامی است.' }
      }
      const authorSlug = na.slug?.trim() || slugify(na.name.trim())
      const existingAuthor = await payload.find({
        collection: 'authors',
        where: {
          or: [{ slug: { equals: authorSlug } }, { name: { equals: na.name.trim() } }],
        },
        limit: 1,
      })
      const authorData: Record<string, unknown> = {
        name: na.name.trim(),
        nameFa: na.nameFa?.trim() || '',
        slug: authorSlug,
        bio: na.bio?.trim() || '',
        bioFa: na.bioFa?.trim() || '',
        biography: na.biography?.trim() || '',
        biographyFa: na.biographyFa?.trim() || '',
        nationality: na.nationality?.trim() || '',
        nationalityFa: na.nationalityFa?.trim() || '',
        era: na.era || 'Modern',
        eraFa: na.eraFa?.trim() || '',
        birthYear: typeof na.birthYear === 'number' && !Number.isNaN(na.birthYear) ? na.birthYear : null,
        deathYear: typeof na.deathYear === 'number' && !Number.isNaN(na.deathYear) ? na.deathYear : null,
        notableWorks: normalizeStringArray(na.notableWorks),
        tags: normalizeStringArray(na.tags),
        website: na.website?.trim() || '',
        wikipedia: na.wikipedia?.trim() || '',
        featured: Boolean(na.featured),
      }
      if (na.photoId !== undefined) {
        const trimmedPhotoId = na.photoId ? String(na.photoId).trim() : ''
        authorData.photo = trimmedPhotoId
          ? /^\d+$/.test(trimmedPhotoId)
            ? Number(trimmedPhotoId)
            : trimmedPhotoId
          : null
      }
      const authorDoc =
        existingAuthor.docs.length > 0
          ? await payload.update({
              collection: 'authors',
              id: existingAuthor.docs[0].id,
              data: authorData,
              depth: 1,
            })
          : await payload.create({
              collection: 'authors',
              data: authorData,
              depth: 1,
            })
      resolvedAuthorId = String(authorDoc.id)
      createdAuthor = mapAuthorDoc(authorDoc)
      revalidateAuthor(createdAuthor.slug)
    }

    if (!resolvedAuthorId) {
      return { success: false, message: 'لطفاً یک نویسنده انتخاب کنید یا نویسنده جدید ثبت نمایید.' }
    }

    const bookSlug = input.slug?.trim() || slugify(title)
    const numericAuthorId = /^\d+$/.test(resolvedAuthorId)
      ? Number(resolvedAuthorId)
      : resolvedAuthorId

    const bookData: Record<string, unknown> = {
      title,
      slug: bookSlug,
      author: numericAuthorId,
      description: input.description?.trim() || '',
      level: input.level || 'B1',
      genres: normalizeStringArray(input.genres),
      publishedYear:
        typeof input.publishedYear === 'number' && !Number.isNaN(input.publishedYear)
          ? input.publishedYear
          : 1900,
      isPublished: input.isPublished !== false,
      isPremium: Boolean(input.isPremium),
      allowDownload: input.allowDownload !== false,
    }

    if (input.coverFrom?.trim()) bookData.coverFrom = input.coverFrom.trim()
    if (input.coverTo?.trim()) bookData.coverTo = input.coverTo.trim()
    if (input.coverAccent?.trim()) bookData.coverAccent = input.coverAccent.trim()
    if (input.coverImageId !== undefined) {
      const trimmedCoverId = input.coverImageId ? String(input.coverImageId).trim() : ''
      bookData.coverImage = trimmedCoverId
        ? /^\d+$/.test(trimmedCoverId)
          ? Number(trimmedCoverId)
          : trimmedCoverId
        : null
    }

    const doc = input.id
      ? await payload.update({ collection: 'books', id: input.id, data: bookData, depth: 1 })
      : await payload.create({ collection: 'books', data: bookData, depth: 1 })

    const mappedBook = mapBookDoc(doc)
    revalidateBook(mappedBook.slug)

    return {
      success: true,
      message: input.id
        ? 'اطلاعات کتاب به‌روزرسانی شد.'
        : createdAuthor
          ? 'نویسنده جدید و کتاب با موفقیت ثبت شدند. حالا می‌توانید متن و ترجمه را اضافه کنید.'
          : 'کتاب با موفقیت ثبت شد. حالا می‌توانید متن و ترجمه را اضافه کنید.',
      data: { book: mappedBook, author: createdAuthor },
    }
  } catch (err: any) {
    return { success: false, message: err?.message || 'خطا در ذخیره کتاب.' }
  }
}

export async function toggleBookPublishAdminAction(
  id: string,
  isPublished: boolean,
): Promise<AdminActionResult<AdminBookRecord>> {
  await assertAdminAccess()
  try {
    const { getPayloadClient } = await import('@/lib/payload')
    const payload = await getPayloadClient()
    const doc = await payload.update({
      collection: 'books',
      id,
      data: { isPublished },
      depth: 1,
    })
    const mapped = mapBookDoc(doc)
    revalidateBook(mapped.slug)
    return {
      success: true,
      message: isPublished ? 'کتاب منتشر شد.' : 'کتاب به حالت پیش‌نویس منتقل شد.',
      data: mapped,
    }
  } catch (err: any) {
    return { success: false, message: err?.message || 'خطا در تغییر وضعیت انتشار کتاب.' }
  }
}

export async function deleteBookAdminAction(id: string): Promise<AdminActionResult> {
  await assertAdminAccess()
  try {
    const { getPayloadClient } = await import('@/lib/payload')
    const payload = await getPayloadClient()
    await payload.update({
      collection: 'books',
      id,
      data: { deletedAt: new Date().toISOString() },
      depth: 0,
    })
    revalidateBook()
    return { success: true, message: 'کتاب به آرشیو منتقل شد.' }
  } catch (err: any) {
    return { success: false, message: err?.message || 'خطا در انتقال کتاب به آرشیو.' }
  }
}

// ── Quotes ───────────────────────────────────────────────────────────────────

export async function listQuotesAdminAction(): Promise<AdminQuoteRecord[]> {
  await assertAdminAccess()
  try {
    const { getPayloadClient } = await import('@/lib/payload')
    const payload = await getPayloadClient()
    const res = await payload.find({
      collection: 'quotes',
      limit: 250,
      sort: 'displayOrder',
      depth: 1,
    })
    return res.docs.map(mapQuoteDoc)
  } catch (err) {
    console.error('[admin] listQuotesAdminAction failed:', err)
    return []
  }
}

export interface SaveQuoteInput {
  id?: string
  slug?: string
  text: string
  textFa?: string
  bookId?: string
  bookSlug?: string
  bookTitle?: string
  bookAuthor?: string
  pageNumber?: number
  themes?: string[]
  length?: AdminQuoteRecord['length']
  displayOrder?: number
  isActive?: boolean
}

export async function saveQuoteAdminAction(
  input: SaveQuoteInput,
): Promise<AdminActionResult<AdminQuoteRecord>> {
  await assertAdminAccess()
  const text = input.text?.trim()
  if (!text) {
    return { success: false, message: 'متن انگلیسی نقل‌قول الزامی است.' }
  }

  try {
    const { getPayloadClient } = await import('@/lib/payload')
    const payload = await getPayloadClient()
    const rawBookId = input.bookId?.trim() || ''
    const data: Record<string, unknown> = {
      slug: input.slug?.trim() || slugify(text.slice(0, 32)),
      text,
      textFa: input.textFa?.trim() || '',
      bookSlug: input.bookSlug?.trim() || '',
      bookTitle: input.bookTitle?.trim() || '',
      bookAuthor: input.bookAuthor?.trim() || '',
      pageNumber: typeof input.pageNumber === 'number' && !Number.isNaN(input.pageNumber) ? input.pageNumber : 1,
      themes: normalizeStringArray(input.themes),
      length: input.length || 'متوسط',
      displayOrder:
        typeof input.displayOrder === 'number' && !Number.isNaN(input.displayOrder)
          ? input.displayOrder
          : 0,
      isActive: input.isActive !== false,
    }
    if (rawBookId) {
      data.book = /^\d+$/.test(rawBookId) ? Number(rawBookId) : rawBookId
    }

    const doc = input.id
      ? await payload.update({ collection: 'quotes', id: input.id, data, depth: 1 })
      : await payload.create({ collection: 'quotes', data, depth: 1 })

    const mapped = mapQuoteDoc(doc)
    revalidateQuotes()
    return {
      success: true,
      message: input.id ? 'نقل‌قول به‌روزرسانی شد.' : 'نقل‌قول جدید ثبت شد.',
      data: mapped,
    }
  } catch (err: any) {
    return { success: false, message: err?.message || 'خطا در ذخیره نقل‌قول.' }
  }
}

export async function toggleQuoteActiveAdminAction(
  id: string,
  isActive: boolean,
): Promise<AdminActionResult<AdminQuoteRecord>> {
  await assertAdminAccess()
  try {
    const { getPayloadClient } = await import('@/lib/payload')
    const payload = await getPayloadClient()
    const doc = await payload.update({ collection: 'quotes', id, data: { isActive }, depth: 1 })
    revalidateQuotes()
    return {
      success: true,
      message: isActive ? 'نقل‌قول فعال شد.' : 'نقل‌قول غیرفعال شد.',
      data: mapQuoteDoc(doc),
    }
  } catch (err: any) {
    return { success: false, message: err?.message || 'خطا در تغییر وضعیت نقل‌قول.' }
  }
}

export async function deleteQuoteAdminAction(id: string): Promise<AdminActionResult> {
  await assertAdminAccess()
  try {
    const { getPayloadClient } = await import('@/lib/payload')
    const payload = await getPayloadClient()
    await payload.update({
      collection: 'quotes',
      id,
      data: { deletedAt: new Date().toISOString() },
      depth: 0,
    })
    revalidateQuotes()
    return { success: true, message: 'نقل‌قول به آرشیو منتقل شد.' }
  } catch (err: any) {
    return { success: false, message: err?.message || 'خطا در انتقال نقل‌قول به آرشیو.' }
  }
}

// ── Blog Posts ───────────────────────────────────────────────────────────────

export async function listBlogPostsAdminAction(): Promise<AdminBlogPostRecord[]> {
  await assertAdminAccess()
  try {
    const { getPayloadClient } = await import('@/lib/payload')
    const payload = await getPayloadClient()
    const res = await payload.find({
      collection: 'blogPosts',
      limit: 200,
      sort: '-createdAt',
      depth: 1,
      draft: true,
    })
    return res.docs.map(mapBlogPostDoc)
  } catch (err) {
    console.error('[admin] listBlogPostsAdminAction failed:', err)
    return []
  }
}

export interface SaveBlogPostInput {
  id?: string
  title: string
  slug?: string
  excerpt?: string
  contentMarkdown?: string
  tags?: string[]
  relatedBookId?: string
  publishedAt?: string
  status?: 'draft' | 'published'
}

export async function saveBlogPostAdminAction(
  input: SaveBlogPostInput,
): Promise<AdminActionResult<AdminBlogPostRecord>> {
  await assertAdminAccess()
  const title = input.title?.trim()
  if (!title) {
    return { success: false, message: 'عنوان مقاله الزامی است.' }
  }

  try {
    const { getPayloadClient } = await import('@/lib/payload')
    const payload = await getPayloadClient()
    const rawBookId = input.relatedBookId?.trim() || ''
    const data: Record<string, unknown> = {
      title,
      slug: input.slug?.trim() || slugify(title),
      excerpt: input.excerpt?.trim() || '',
      content: plainTextToLexical(input.contentMarkdown?.trim() || ''),
      tags: normalizeStringArray(input.tags),
      publishedAt: input.publishedAt?.trim() ? new Date(input.publishedAt).toISOString() : undefined,
      _status: input.status === 'published' ? 'published' : 'draft',
    }
    if (rawBookId) {
      data.relatedBook = /^\d+$/.test(rawBookId) ? Number(rawBookId) : rawBookId
    }

    const doc = input.id
      ? await payload.update({
          collection: 'blogPosts',
          id: input.id,
          data,
          depth: 1,
          draft: input.status !== 'published',
        })
      : await payload.create({
          collection: 'blogPosts',
          data,
          depth: 1,
          draft: input.status !== 'published',
        })

    const mapped = mapBlogPostDoc(doc)
    revalidateBlog(mapped.slug)
    return {
      success: true,
      message: input.id ? 'مقاله به‌روزرسانی شد.' : 'مقاله جدید ثبت شد.',
      data: mapped,
    }
  } catch (err: any) {
    return { success: false, message: err?.message || 'خطا در ذخیره مقاله.' }
  }
}

export async function deleteBlogPostAdminAction(id: string): Promise<AdminActionResult> {
  await assertAdminAccess()
  try {
    const { getPayloadClient } = await import('@/lib/payload')
    const payload = await getPayloadClient()
    await payload.update({
      collection: 'blogPosts',
      id,
      data: { deletedAt: new Date().toISOString() },
      depth: 0,
    })
    revalidateBlog()
    return { success: true, message: 'مقاله به آرشیو منتقل شد.' }
  } catch (err: any) {
    return { success: false, message: err?.message || 'خطا در انتقال مقاله به آرشیو.' }
  }
}

// ── Archive (Trash) ──────────────────────────────────────────────────────────

export type AdminArchiveEntity = 'books' | 'authors' | 'quotes' | 'blogPosts'

export interface AdminArchiveItem {
  key: string
  entity: AdminArchiveEntity
  entityLabel: string
  id: string
  title: string
  subtitle: string
  slug: string
  deletedAt: string
}

const ARCHIVE_ENTITY_LABELS: Record<AdminArchiveEntity, string> = {
  books: 'کتاب',
  authors: 'نویسنده',
  quotes: 'نقل‌قول',
  blogPosts: 'مقاله',
}

export async function listArchiveAdminAction(): Promise<AdminArchiveItem[]> {
  await assertAdminAccess()
  try {
    const { getPayloadClient } = await import('@/lib/payload')
    const payload = await getPayloadClient()
    const [booksRes, authorsRes, quotesRes, postsRes] = await Promise.all([
      payload.find({ collection: 'books', trash: true, limit: 250, depth: 0, sort: '-deletedAt' }),
      payload.find({ collection: 'authors', trash: true, limit: 250, depth: 0, sort: '-deletedAt' }),
      payload.find({ collection: 'quotes', trash: true, limit: 250, depth: 0, sort: '-deletedAt' }),
      payload.find({ collection: 'blogPosts', trash: true, limit: 250, depth: 0, draft: true, sort: '-deletedAt' }),
    ])

    const items: AdminArchiveItem[] = []

    for (const doc of booksRes.docs as any[]) {
      if (!doc?.deletedAt) continue
      items.push({
        key: `books:${doc.id}`,
        entity: 'books',
        entityLabel: ARCHIVE_ENTITY_LABELS.books,
        id: String(doc.id),
        title: doc.title || 'کتاب بدون عنوان',
        subtitle: [doc.slug, doc.level].filter(Boolean).join(' · '),
        slug: doc.slug || '',
        deletedAt: new Date(doc.deletedAt).toISOString(),
      })
    }
    for (const doc of authorsRes.docs as any[]) {
      if (!doc?.deletedAt) continue
      items.push({
        key: `authors:${doc.id}`,
        entity: 'authors',
        entityLabel: ARCHIVE_ENTITY_LABELS.authors,
        id: String(doc.id),
        title: doc.nameFa || doc.name || 'نویسنده بدون نام',
        subtitle: [doc.name, doc.slug].filter(Boolean).join(' · '),
        slug: doc.slug || '',
        deletedAt: new Date(doc.deletedAt).toISOString(),
      })
    }
    for (const doc of quotesRes.docs as any[]) {
      if (!doc?.deletedAt) continue
      const text = String(doc.text || '')
      items.push({
        key: `quotes:${doc.id}`,
        entity: 'quotes',
        entityLabel: ARCHIVE_ENTITY_LABELS.quotes,
        id: String(doc.id),
        title: text.length > 90 ? `${text.slice(0, 90)}…` : text || 'نقل‌قول بدون متن',
        subtitle: [doc.bookTitle, doc.slug].filter(Boolean).join(' · '),
        slug: doc.slug || '',
        deletedAt: new Date(doc.deletedAt).toISOString(),
      })
    }
    for (const doc of postsRes.docs as any[]) {
      if (!doc?.deletedAt) continue
      items.push({
        key: `blogPosts:${doc.id}`,
        entity: 'blogPosts',
        entityLabel: ARCHIVE_ENTITY_LABELS.blogPosts,
        id: String(doc.id),
        title: doc.title || 'مقاله بدون عنوان',
        subtitle: [doc.slug, doc._status === 'published' ? 'منتشرشده' : 'پیش‌نویس']
          .filter(Boolean)
          .join(' · '),
        slug: doc.slug || '',
        deletedAt: new Date(doc.deletedAt).toISOString(),
      })
    }

    items.sort((a, b) => new Date(b.deletedAt).getTime() - new Date(a.deletedAt).getTime())
    return items
  } catch (err) {
    console.error('[admin] listArchiveAdminAction failed:', err)
    return []
  }
}

export async function restoreArchivedAdminAction(
  entity: AdminArchiveEntity,
  id: string,
): Promise<AdminActionResult> {
  await assertAdminAccess()
  try {
    const { getPayloadClient } = await import('@/lib/payload')
    const payload = await getPayloadClient()
    await payload.update({
      collection: entity,
      id,
      data: { deletedAt: null },
      trash: true,
      depth: 0,
    })
    if (entity === 'books') revalidateBook()
    else if (entity === 'authors') revalidateAuthor()
    else if (entity === 'quotes') revalidateQuotes()
    else revalidateBlog()
    return { success: true, message: 'مورد انتخاب‌شده به بخش اصلی بازگردانده شد.' }
  } catch (err: any) {
    return { success: false, message: err?.message || 'خطا در بازگردانی از آرشیو.' }
  }
}

export async function permanentlyDeleteArchivedAdminAction(
  entity: AdminArchiveEntity,
  id: string,
): Promise<AdminActionResult> {
  await assertAdminAccess()
  try {
    const { getPayloadClient } = await import('@/lib/payload')
    const payload = await getPayloadClient()

    // Hard-deleting an author also permanently deletes their archived books
    // so no orphaned books stay behind in the archive.
    if (entity === 'authors') {
      const booksRes = await payload.find({
        collection: 'books',
        trash: true,
        where: { author: { equals: id } },
        limit: 500,
        depth: 0,
      })
      for (const book of booksRes.docs as any[]) {
        await payload.delete({ collection: 'books', id: book.id, trash: true })
      }
    }

    await payload.delete({ collection: entity, id, trash: true })
    if (entity === 'books') revalidateBook()
    else if (entity === 'authors') revalidateAuthor()
    else if (entity === 'quotes') revalidateQuotes()
    else revalidateBlog()
    return { success: true, message: 'برای همیشه حذف شد.' }
  } catch (err: any) {
    return { success: false, message: err?.message || 'خطا در حذف قطعی.' }
  }
}
