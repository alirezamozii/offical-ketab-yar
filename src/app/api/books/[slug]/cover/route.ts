import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { processCoverImage } from '@/lib/extract-colors'
import { requireAdminApi } from '@/lib/auth-session'
import { writeFile, mkdir, unlink } from 'fs/promises'
import path from 'path'

/**
 * POST /api/books/[slug]/cover
 * ─────────────────────────────────────────────────────────────────────────
 * Upload a book cover image. The server:
 *   1. Validates the image (type, size ≤ 5MB)
 *   2. Converts it to WebP (600×900 max, quality 82) — saves to public/covers/
 *   3. AUTO-EXTRACTS the 2 dominant colors + accent from the image
 *      (see src/lib/extract-colors.ts)
 *   4. Updates the book's coverFrom, coverTo, coverAccent, AND coverImage
 *      fields in the database.
 *
 * After this, EVERYTHING that uses the book's colors — the bottom-nav
 * "ادامه" orb, the book detail page background glow, the BookCover
 * component — will AUTOMATICALLY reflect the uploaded image's palette.
 * No code changes needed.
 *
 * Request:
 *   multipart/form-data with a `file` field (PNG/JPEG/WebP, ≤5MB)
 *
 * Response:
 *   200 { slug, coverImage, coverFrom, coverTo, coverAccent }
 *   400 { error } — bad request (missing file, wrong type, too big)
 *   404 { error } — book not found
 *   500 { error } — server error
 */
const MAX_SIZE = 5 * 1024 * 1024 // 5MB
const ALLOWED_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif']
const COVERS_DIR = path.join(/* turbopackIgnore: true */ process.cwd(), 'public', 'covers')

/**
 * GET /api/books/[slug]/cover
 * Fetch cover color extraction attributes and image URL.
 */
export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ slug: string }> },
) {
  try {
    const { slug } = await params
    let book: any = null
    try {
      book = await db.book.findUnique({
        where: { slug },
        select: {
          slug: true,
          coverFrom: true,
          coverTo: true,
          coverAccent: true,
          coverImage: true,
          coverImageUrl: true,
          coverBlurhash: true,
        },
      })
    } catch {
      book = null
    }

    if (!book) {
      const { getBookBySlug } = await import('@/lib/data')
      const fallback = await getBookBySlug(slug)
      if (!fallback) {
        return NextResponse.json(
          { error: 'کتاب مورد نظر یافت نشد.' },
          { status: 404 },
        )
      }
      book = {
        slug: fallback.slug,
        coverFrom: fallback.coverFrom,
        coverTo: fallback.coverTo,
        coverAccent: fallback.coverAccent,
        coverImage: fallback.coverImage,
        coverImageUrl: fallback.coverImageUrl,
        coverBlurhash: fallback.coverBlurhash,
      }
    }

    return NextResponse.json(book, {
      headers: {
        'Cache-Control': 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800',
      },
    })
  } catch (err) {
    console.error('[cover get] error:', err)
    return NextResponse.json(
      { error: 'خطا در دریافت اطلاعات جلد.' },
      { status: 500 },
    )
  }
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ slug: string }> },
) {
  // 🔒 Admin-only — this mutates book DB fields and writes files to disk.
  // Returns 404 (not 401) to hide the endpoint's existence from non-admins,
  // matching the convention used by all /api/admin/* routes.
  // NOTE: must be OUTSIDE the try/catch below — notFound() throws a special
  // error that the catch block would otherwise swallow into a 500.
  const caller = await requireAdminApi()
  if (caller instanceof NextResponse) return caller

  try {
    const { slug } = await params
    if (!/^[a-zA-Z0-9_-]+$/.test(slug)) {
      return NextResponse.json(
        { error: 'شناسه کتاب نامعتبر است.' },
        { status: 400 },
      )
    }

    // 1. Verify the book exists.
    const book = await db.book.findUnique({ where: { slug }, select: { id: true } })
    if (!book) {
      return NextResponse.json(
        { error: 'کتاب مورد نظر یافت نشد.' },
        { status: 404 },
      )
    }

    // 2. Parse the multipart form.
    const formData = await req.formData()
    const file = formData.get('file')
    if (!file || !(file instanceof File)) {
      return NextResponse.json(
        { error: 'فایل تصویر ارسال نشده است.' },
        { status: 400 },
      )
    }

    // 3. Validate type + size.
    if (!ALLOWED_TYPES.includes(file.type)) {
      return NextResponse.json(
        { error: 'فرمت تصویر پشتیبانی نمی‌شود. PNG، JPEG، WebP یا GIF ارسال کنید.' },
        { status: 400 },
      )
    }
    if (file.size > MAX_SIZE) {
      return NextResponse.json(
        { error: 'حجم تصویر بیش از ۵ مگابایت است.' },
        { status: 400 },
      )
    }

    // 4. Read the file buffer.
    const arrayBuffer = await file.arrayBuffer()
    const buffer = Buffer.from(arrayBuffer)

    // 5. Process: convert to WebP + extract dominant colors.
    const { colors, imageUrl, imageBuffer } = await processCoverImage(
      buffer,
      slug,
      COVERS_DIR,
    )

    // 6. Ensure the covers directory exists, then write the WebP file safely inside COVERS_DIR.
    await mkdir(COVERS_DIR, { recursive: true })
    const safeFilename = `${path.basename(slug)}.webp`
    const outputPath = path.resolve(/* turbopackIgnore: true */ COVERS_DIR, safeFilename)
    if (!outputPath.startsWith(path.resolve(/* turbopackIgnore: true */ COVERS_DIR) + path.sep)) {
      return NextResponse.json({ error: 'شناسه کتاب نامعتبر است.' }, { status: 400 })
    }
    await writeFile(/* turbopackIgnore: true */ outputPath, imageBuffer)

    // 7. Update the book in the database with the extracted colors +
    //    the cover image URL.
    const updated = await db.book.update({
      where: { slug },
      data: {
        coverFrom: colors.from,
        coverTo: colors.to,
        coverAccent: colors.accent,
        coverImage: imageUrl,
      },
      select: {
        slug: true,
        coverImage: true,
        coverFrom: true,
        coverTo: true,
        coverAccent: true,
      },
    })

    return NextResponse.json(updated)
  } catch (err) {
    console.error('[cover upload] error:', err)
    return NextResponse.json(
      { error: 'خطا در پردازش تصویر. لطفاً دوباره تلاش کنید.' },
      { status: 500 },
    )
  }
}

/**
 * DELETE /api/books/[slug]/cover
 * ─────────────────────────────────────────────────────────────────────────
 * Remove the uploaded cover image + reset the colors to the procedural
 * defaults (the original coverFrom/coverTo/coverAccent that were set when
 * the book was seeded).
 *
 * For now this just nulls coverImage and keeps the current colors. If you
 * want to restore the original seeded colors, you'd need to store them
 * separately (e.g. in a `coverFromOriginal` field) — left as a TODO.
 */
export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ slug: string }> },
) {
  // 🔒 Admin-only — outside try/catch so notFound() isn't swallowed into 500.
  const caller = await requireAdminApi()
  if (caller instanceof NextResponse) return caller

  try {
    const { slug } = await params
    const book = await db.book.findUnique({ where: { slug }, select: { id: true, coverImage: true } })
    if (!book) {
      return NextResponse.json(
        { error: 'کتاب مورد نظر یافت نشد.' },
        { status: 404 },
      )
    }

    await db.book.update({
      where: { slug },
      data: { coverImage: null },
    })
    if (book.coverImage?.startsWith('/covers/')) {
      await unlink(path.join(/* turbopackIgnore: true */ COVERS_DIR, path.basename(book.coverImage))).catch(() => {})
    }

    return NextResponse.json({ slug, coverImage: null })
  } catch (err) {
    console.error('[cover delete] error:', err)
    return NextResponse.json(
      { error: 'خطا در حذف تصویر.' },
      { status: 500 },
    )
  }
}
