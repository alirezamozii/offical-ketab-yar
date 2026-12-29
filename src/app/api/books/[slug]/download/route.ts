/**
 * /api/books/[slug]/download — offline book download as JSON
 *
 * Registered users can download the full book as a single JSON file for
 * offline reading. The download is logged in BookDownload for analytics.
 *
 * Auth: required (any logged-in user). Book must have allowDownload=true.
 *
 * Returns: a JSON file attachment with the full book + all pages.
 */

import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { requireUserApi } from '@/lib/auth-session';
import { parseGenres } from '@/lib/books-query';
import { getPreferredBilingualText, parseBilingualText } from '@/lib/bilingual-text';
import { parsePageMeta } from '@/lib/reader/page-meta';

export async function GET(_req: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;

  const user = await requireUserApi();
  if (user instanceof NextResponse) return user;

  const book = await db.book.findUnique({
    where: { slug },
    select: {
      id: true,
      slug: true,
      title: true,
      description: true,
      coverFrom: true,
      coverTo: true,
      coverAccent: true,
      coverImageUrl: true,
      coverBlurhash: true,
      genres: true,
      level: true,
      language: true,
      publishedYear: true,
      pageCount: true,
      allowDownload: true,
      isPublished: true,
      author: { select: { name: true, nameFa: true, slug: true, bio: true, bioFa: true } },
      chapters: { orderBy: { order: 'asc' } },
      pages: { orderBy: { pageNumber: 'asc' } },
    },
  });

  if (!book || !book.isPublished) {
    return NextResponse.json({ error: 'Book not found' }, { status: 404 });
  }

  if (!book.allowDownload) {
    return NextResponse.json({ error: 'این کتاب اجازه دانلود ندارد.' }, { status: 403 });
  }

  // Log the download (best-effort so analytics hiccups don't block download)
  await db.bookDownload
    .create({
      data: {
        bookId: book.id,
        userId: user.id,
        format: 'json',
      },
    })
    .catch((err) => {
      console.warn('[/api/books/[slug]/download] log insert failed:', err);
    });

  const descParts = parseBilingualText(book.description);
  const payload = {
    title: book.title,
    slug: book.slug,
    description: getPreferredBilingualText(book.description, 'fa'),
    descriptionFa: descParts.fa || undefined,
    descriptionEn: descParts.en || undefined,
    coverFrom: book.coverFrom,
    coverTo: book.coverTo,
    coverAccent: book.coverAccent,
    coverImageUrl: book.coverImageUrl,
    coverBlurhash: book.coverBlurhash,
    genres: parseGenres(book.genres),
    level: book.level,
    language: book.language,
    publishedYear: book.publishedYear,
    pageCount: book.pageCount,
    author: {
      name: book.author.name,
      nameFa: book.author.nameFa,
      slug: book.author.slug,
      bio: book.author.bio,
      bioFa: book.author.bioFa,
    },
    chapters: book.chapters.map((c) => ({
      title: c.title,
      titleFa: c.titleFa,
      slug: c.slug,
      order: c.order,
      startPage: c.startPage,
    })),
    pages: book.pages.map((p) => ({
      pageNumber: p.pageNumber,
      english: p.english,
      farsi: p.farsi,
      type: p.type,
      meta: parsePageMeta(p.meta),
    })),
    downloadedAt: new Date().toISOString(),
    downloadedBy: user.username || user.email || user.id,
  };

  const safeFilename = book.slug.replace(/[^a-zA-Z0-9_-]/g, '_') || 'book';
  return new NextResponse(JSON.stringify(payload, null, 2), {
    status: 200,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Disposition': `attachment; filename="${safeFilename}.json"`,
      'Cache-Control': 'private, no-cache',
    },
  });
}
