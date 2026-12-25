import { NextRequest, NextResponse } from 'next/server';
import { getPublishedGenres } from '@/lib/data';

export const dynamic = 'force-dynamic';

/**
 * Genre aggregation endpoint — strictly derived from published books in the DB.
 */
export async function GET(req: NextRequest) {
  try {
    const sortParam = req.nextUrl.searchParams.get('sort');
    const sort = sortParam === 'views' ? 'views' : 'count';
    const genres = await getPublishedGenres(sort);

    return NextResponse.json(genres, {
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch (err) {
    console.warn('[/api/genres] DB offline or query error, returning fallback:', err);
    return NextResponse.json([], {
      status: 200,
      headers: { 'x-db-fallback': 'true', 'Cache-Control': 'no-store' },
    });
  }
}
