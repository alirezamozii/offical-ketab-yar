import { NextResponse } from 'next/server';
import { getAuthors } from '@/lib/data';

export const revalidate = 300;

/**
 * Public authors directory endpoint.
 * Previously missing (causing `/api/authors` to fall through to Payload CMS
 * catch-all and return HTTP 500 in the browser console).
 */
export async function GET() {
  try {
    const authors = await getAuthors();
    const payload = authors.map((a) => ({
      id: a.slug,
      name: a.name,
      nameFa: a.nameFa || null,
      slug: a.slug,
      photoUrl: a.photoUrl || null,
      nationality: a.nationality || null,
      nationalityFa: a.nationalityFa || null,
      flagEmoji: a.flagEmoji || null,
      bookCount: a.bookCount,
    }));
    return NextResponse.json(payload, {
      headers: {
        'Cache-Control': 'public, max-age=60, s-maxage=300, stale-while-revalidate=600',
      },
    });
  } catch (err) {
    console.error('[GET /api/authors] error:', err);
    return NextResponse.json({ error: 'Failed to load authors' }, { status: 500 });
  }
}
