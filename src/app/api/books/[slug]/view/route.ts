import { NextRequest, NextResponse } from 'next/server';
import { incrementViewCount } from '@/lib/data';

export const dynamic = 'force-dynamic';

/**
 * POST /api/books/[slug]/view
 * Lightweight fire-and-forget view counter so ISR-cached book detail pages
 * still record real visits accurately on every view.
 */
export async function POST(
  _req: NextRequest,
  { params }: { params: Promise<{ slug: string }> },
) {
  const { slug } = await params;
  if (!slug || typeof slug !== 'string') {
    return NextResponse.json({ ok: false }, { status: 400 });
  }
  await incrementViewCount(slug);
  return NextResponse.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } });
}
