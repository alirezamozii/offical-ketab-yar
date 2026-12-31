import { NextRequest, NextResponse } from 'next/server';
import { getVerifiedAdminUser } from '@/lib/auth-session';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import sharp from 'sharp';

async function isAuthorizedAdmin(req: NextRequest): Promise<boolean> {
  try {
    const { getPayloadClient } = await import('@/lib/payload');
    const payload = await getPayloadClient();
    const { user: payloadUser } = await payload.auth({ headers: req.headers });
    if (payloadUser) return true;
  } catch {
    // Fallback to NextAuth below
  }
  const nextAuthUser = await getVerifiedAdminUser();
  return Boolean(nextAuthUser);
}

function extractWikiTitle(wikipediaUrl?: string): string | null {
  if (!wikipediaUrl) return null;
  try {
    const u = new URL(wikipediaUrl);
    if (!u.hostname.endsWith('wikipedia.org')) return null;
    const match = u.pathname.match(/\/wiki\/(.+)$/);
    return match ? decodeURIComponent(match[1]) : null;
  } catch {
    return null;
  }
}

async function fetchWikiSummary(lang: 'en' | 'fa', title: string) {
  const url = `https://${lang}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title.replace(/\s+/g, '_'))}`;
  const res = await fetch(url, {
    signal: AbortSignal.timeout(15_000),
    headers: { 'User-Agent': 'BookziAdmin/1.0 (https://bookzi.local)' },
  });
  if (!res.ok) return null;
  const data = (await res.json()) as {
    title?: string;
    type?: string;
    thumbnail?: { source?: string };
    originalimage?: { source?: string };
  };
  const imgUrl = data.originalimage?.source || data.thumbnail?.source || null;
  return imgUrl ? { imgUrl, title: data.title || title, source: `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(title.replace(/\s+/g, '_'))}` } : null;
}

async function searchWikiTitle(lang: 'en' | 'fa', query: string): Promise<string | null> {
  const url = `https://${lang}.wikipedia.org/w/api.php?action=opensearch&search=${encodeURIComponent(query)}&limit=1&namespace=0&format=json`;
  const res = await fetch(url, {
    signal: AbortSignal.timeout(12_000),
    headers: { 'User-Agent': 'BookziAdmin/1.0 (https://bookzi.local)' },
  });
  if (!res.ok) return null;
  const data = (await res.json()) as unknown[];
  const titles = Array.isArray(data?.[1]) ? data[1] : [];
  return typeof titles[0] === 'string' && titles[0].trim() ? titles[0].trim() : null;
}

export async function POST(req: NextRequest) {
  if (!(await isAuthorizedAdmin(req))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  let body: { name?: string; nameFa?: string; wikipedia?: string } = {};
  try {
    body = (await req.json()) as { name?: string; nameFa?: string; wikipedia?: string };
  } catch {
    return NextResponse.json({ error: 'بدنه درخواست نامعتبر است.' }, { status: 400 });
  }

  const name = (body.name || '').trim();
  const nameFa = (body.nameFa || '').trim();
  const wikipedia = (body.wikipedia || '').trim();

  if (!name && !nameFa && !wikipedia) {
    return NextResponse.json({ error: 'نام نویسنده یا لینک ویکی‌پدیا لازم است.' }, { status: 400 });
  }

  try {
    let found: { imgUrl: string; title: string; source: string } | null = null;

    // 1. Direct Wikipedia URL if provided
    const urlTitle = extractWikiTitle(wikipedia);
    if (urlTitle) {
      const lang: 'en' | 'fa' = wikipedia.includes('fa.wikipedia.org') ? 'fa' : 'en';
      found = await fetchWikiSummary(lang, urlTitle);
    }

    // 2. Direct English Wikipedia lookup by author name
    if (!found && name) {
      found = await fetchWikiSummary('en', name);
      if (!found) {
        const searched = await searchWikiTitle('en', name);
        if (searched) found = await fetchWikiSummary('en', searched);
      }
    }

    // 3. Fallback to Persian Wikipedia lookup
    if (!found && nameFa) {
      found = await fetchWikiSummary('fa', nameFa);
      if (!found) {
        const searched = await searchWikiTitle('fa', nameFa);
        if (searched) found = await fetchWikiSummary('fa', searched);
      }
    }

    if (!found) {
      return NextResponse.json(
        { error: 'تصویر پرتره‌ای برای این نویسنده در ویکی‌پدیا پیدا نشد.' },
        { status: 404 },
      );
    }

    const imgRes = await fetch(found.imgUrl, {
      signal: AbortSignal.timeout(20_000),
      headers: { 'User-Agent': 'BookziAdmin/1.0 (https://bookzi.local)' },
    });
    if (!imgRes.ok) {
      return NextResponse.json(
        { error: `دانلود تصویر از ویکی‌پدیا ناموفق بود (${imgRes.status}).` },
        { status: 502 },
      );
    }

    const rawBuffer = Buffer.from(await imgRes.arrayBuffer());
    const optimized = await sharp(rawBuffer, { limitInputPixels: 40_000_000 })
      .rotate()
      .resize({ width: 800, height: 800, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 85 })
      .toBuffer();

    const filename = `author-${randomUUID()}.webp`;
    const uploadDir = join(/* turbopackIgnore: true */ process.cwd(), 'public', 'uploads');
    await mkdir(/* turbopackIgnore: true */ uploadDir, { recursive: true });
    await writeFile(/* turbopackIgnore: true */ join(uploadDir, filename), optimized);

    const publicUrl = `/uploads/${filename}`;
    return NextResponse.json({
      success: true,
      url: publicUrl,
      title: found.title,
      source: found.source,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json(
      { error: 'خطا در دریافت تصویر نویسنده.', details: message.slice(0, 500) },
      { status: 500 },
    );
  }
}
