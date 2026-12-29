import { ProfessionalReader } from '@/components/reader/professional-reader'
import { getVerifiedAdminUser } from '@/lib/auth-session'
import { getReaderBook, incrementViewCount } from '@/lib/data'
import type { Metadata } from 'next'
import { headers } from 'next/headers'
import { notFound } from 'next/navigation'
import { SITE } from '@/lib/site'

export const revalidate = 0 // always fresh — new CMS content must appear on the next click

export async function generateStaticParams() {
  const { getHighestRatedBooks } = await import('@/lib/data')
  const books = await getHighestRatedBooks(10)
  return books.map((b) => ({ slug: b.slug }))
}

interface PageProps {
  params: Promise<{ slug: string }>
  searchParams: Promise<{ mode?: string }>
}

export async function generateMetadata({
  params,
}: PageProps): Promise<Metadata> {
  const { slug } = await params
  const book = await getReaderBook(slug, 1, 20)
  if (!book) {
    return {
      title: 'کتاب یافت نشد',
      robots: { index: false, follow: false },
    }
  }
  const canonical = `${SITE.url}/books/read/${slug}`
  const title = `مطالعه دوزبانه ${book.title} اثر ${book.author}`
  const description = `متن کامل انگلیسی و ترجمه فارسی کتاب ${book.title} اثر ${book.author}. مطالعه دوزبانه همراه با سیستم هوشمند تلفظ صوتی و دیکشنری.`
  const ogImage =
    book.coverImageUrl ||
    `/api/og?title=${encodeURIComponent(book.title)}&subtitle=${encodeURIComponent(book.author)}`
  return {
    title,
    description,
    keywords: [book.title, book.author, 'مطالعه دوزبانه', 'کتاب انگلیسی با ترجمه'],
    alternates: { canonical },
    openGraph: {
      title,
      description,
      url: canonical,
      siteName: SITE.name,
      locale: SITE.locale,
      type: 'article',
      images: [
        {
          url: ogImage,
          width: 1200,
          height: 630,
          alt: book.title,
        },
      ],
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: [ogImage],
    },
    robots: { index: true, follow: true },
  }
}

async function detectIsAdmin(): Promise<boolean> {
  try {
    const nextAuthAdmin = await getVerifiedAdminUser()
    if (nextAuthAdmin) return true
  } catch {
    // continue checking Payload session
  }
  try {
    const { getPayloadClient } = await import('@/lib/payload')
    const payload = await getPayloadClient()
    const reqHeaders = await headers()
    const { user } = await payload.auth({ headers: reqHeaders })
    return Boolean(user && ['owner', 'admin', 'editor'].includes(String(user.role || '')))
  } catch {
    return false
  }
}

export default async function ReaderRoute({ params, searchParams }: PageProps) {
  const { slug } = await params
  const { mode } = await searchParams
  const isEditRequest = mode === 'edit'
  const isAdmin = isEditRequest ? await detectIsAdmin() : false
  const book = isAdmin && isEditRequest ? await getReaderBook(slug) : await getReaderBook(slug, 1, 20)
  if (!book) notFound()

  incrementViewCount(slug)

  return (
    <>
      <h1 className="sr-only">خواندن کتاب {book.title} اثر {book.author}</h1>
      <ProfessionalReader
        book={book}
        adminMode={
          isAdmin && mode === 'edit'
            ? {
                enabled: true,
                initialMode: 'edit',
                backHref: '/admin?tab=library',
                backLabel: 'پنل مدیریت',
              }
            : undefined
        }
      />
    </>
  )
}
