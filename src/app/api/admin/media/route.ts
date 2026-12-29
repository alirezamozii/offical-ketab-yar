import { NextRequest, NextResponse } from 'next/server'
import { randomUUID } from 'crypto'
import sharp from 'sharp'
import { getVerifiedAdminUser } from '@/lib/auth-session'

const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/avif',
  'image/gif',
])

const MIME_TO_EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/avif': 'avif',
  'image/gif': 'gif',
}

const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024 // 10 MB

async function assertAdminRequest(req: NextRequest): Promise<boolean> {
  try {
    const { getPayloadClient } = await import('@/lib/payload')
    const payload = await getPayloadClient()
    const { user: payloadUser } = await payload.auth({ headers: req.headers })
    if (payloadUser) return true
  } catch {
    // Fall through to NextAuth admin check
  }
  const nextAuthUser = await getVerifiedAdminUser()
  return Boolean(nextAuthUser)
}

/**
 * POST /api/admin/media
 * Uploads an image directly into Payload's `media` collection (generating
 * thumbnail/small/medium/large sizes and a tiny blurhash preview) so it can be
 * linked to `authors.photo` or `books.coverImage` and synced cleanly to Prisma.
 */
export async function POST(req: NextRequest) {
  try {
    const allowed = await assertAdminRequest(req)
    if (!allowed) {
      return NextResponse.json(
        { error: 'دسترسی غیرمجاز. لطفاً با حساب مدیر وارد شوید.' },
        { status: 401 },
      )
    }

    const formData = await req.formData()
    const file = formData.get('file')
    const altRaw = formData.get('alt')
    const alt = typeof altRaw === 'string' ? altRaw.trim().slice(0, 240) : ''

    if (!file || !(file instanceof File)) {
      return NextResponse.json({ error: 'فایل تصویر ارسال نشده است.' }, { status: 400 })
    }

    if (file.size === 0) {
      return NextResponse.json({ error: 'فایل انتخاب‌شده خالی است.' }, { status: 400 })
    }

    if (file.size > MAX_FILE_SIZE_BYTES) {
      return NextResponse.json(
        { error: 'حجم تصویر نباید بیشتر از ۱۰ مگابایت باشد.' },
        { status: 400 },
      )
    }

    const rawMime = file.type.toLowerCase()
    const mimeType = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime
    if (!ALLOWED_MIME_TYPES.has(mimeType)) {
      return NextResponse.json(
        { error: 'فرمت فایل پشتیبانی نمی‌شود. از JPG، PNG، WebP، AVIF یا GIF استفاده کنید.' },
        { status: 400 },
      )
    }

    const buffer = Buffer.from(await file.arrayBuffer())

    // Validate image bytes and compute compact base64 preview blurhash
    let blurhash = ''
    try {
      const tiny = await sharp(buffer, { limitInputPixels: 40_000_000 })
        .rotate()
        .resize({ width: 20, height: 20, fit: 'inside', withoutEnlargement: true })
        .webp({ quality: 45 })
        .toBuffer()
      blurhash = `data:image/webp;base64,${tiny.toString('base64')}`
    } catch {
      return NextResponse.json({ error: 'محتوای فایل یک تصویر معتبر نیست.' }, { status: 400 })
    }

    const ext = MIME_TO_EXT[mimeType] || 'webp'
    const baseName = (file.name || 'image')
      .replace(/\.[^.]+$/, '')
      .replace(/[^a-zA-Z0-9_-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || 'image'
    const safeName = `${baseName}-${randomUUID().slice(0, 8)}.${ext}`

    const { getPayloadClient } = await import('@/lib/payload')
    const payload = await getPayloadClient()

    const doc = await payload.create({
      collection: 'media',
      data: {
        alt: alt || baseName,
        blurhash,
      },
      file: {
        data: buffer,
        mimetype: mimeType,
        name: safeName,
        size: buffer.length,
      },
    })

    return NextResponse.json({
      success: true,
      id: String(doc.id),
      url: typeof doc.url === 'string' ? doc.url : `/api/media/file/${safeName}`,
      blurhash,
      filename: typeof doc.filename === 'string' ? doc.filename : safeName,
    })
  } catch (err: any) {
    console.error('[/api/admin/media] Upload error:', err)
    return NextResponse.json(
      { error: err?.message || 'خطا در آپلود تصویر. لطفاً دوباره تلاش کنید.' },
      { status: 500 },
    )
  }
}
