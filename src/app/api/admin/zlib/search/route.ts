import { NextRequest, NextResponse } from 'next/server';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { getVerifiedAdminUser } from '@/lib/auth-session';

const execFileAsync = promisify(execFile);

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

const ALLOWED_ORDERS = new Set([
  'popular',
  'bestmatch',
  'date',
  'titleA',
  'title',
  'year',
  'filesize',
  'filesizeA',
]);

const ALLOWED_EXTS = new Set(['epub', 'pdf', 'mobi', 'azw3', 'fb2', 'txt']);

export async function GET(req: NextRequest) {
  if (!(await isAuthorizedAdmin(req))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const query = (searchParams.get('q') || '').trim();
  if (!query) {
    return NextResponse.json({ error: 'عبارت جستجو را وارد کنید.' }, { status: 400 });
  }

  const source = (searchParams.get('source') || 'zlib').trim().toLowerCase();
  const ext = (searchParams.get('ext') || 'epub').trim().toLowerCase();
  const order = (searchParams.get('order') || 'bestmatch').trim();
  const language = (searchParams.get('language') || '').trim();
  const fromYear = Number(searchParams.get('fromYear') || '');
  const toYear = Number(searchParams.get('toYear') || '');
  const exact = searchParams.get('exact') === 'true';
  const rawCount = Number(searchParams.get('count') || '20');
  const count = Number.isFinite(rawCount) ? Math.min(Math.max(Math.trunc(rawCount), 1), 50) : 20;
  const rawPage = Number(searchParams.get('page') || '1');
  const page = Number.isFinite(rawPage) ? Math.max(Math.trunc(rawPage), 1) : 1;

  if (source === 'aa') {
    try {
      const aaParams = new URLSearchParams({ q: query, page: String(page) });
      if (ext && ext !== 'all' && ALLOWED_EXTS.has(ext)) {
        aaParams.set('ext', ext);
      }
      if (language) {
        aaParams.set('lang', language.slice(0, 2).toLowerCase());
      }
      const res = await fetch(`https://annas-archive.org/search?${aaParams.toString()}`, {
        signal: AbortSignal.timeout(20_000),
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        },
      });
      if (res.status === 403 || res.status === 429 || res.status === 503) {
        return NextResponse.json(
          {
            error: `Anna's Archive دسترسی مستقیم را محدود کرده است (${res.status}).`,
            details: 'برای جستجو/دانلود بدون محدودیت از Z-Library، Internet Archive یا کلید API رسمی Anna\'s Archive استفاده کنید.',
          },
          { status: 502 },
        );
      }
      if (!res.ok) {
        throw new Error(`Anna's Archive returned ${res.status}`);
      }
      const html = await res.text();
      if (/cf-browser-verification|captcha|ddos-guard/i.test(html) && !/\/md5\/[a-f0-9]{32}/i.test(html)) {
        return NextResponse.json(
          {
            error: 'Anna\'s Archive با چالش امنیتی/کپچا پاسخ داد.',
            details: 'لطفاً جستجو را مستقیم در مرورگر باز کنید یا از Z-Library / Internet Archive استفاده کنید.',
          },
          { status: 502 },
        );
      }

      const stripTags = (s: string) =>
        s
          .replace(/<[^>]+>/g, ' ')
          .replace(/&nbsp;/g, ' ')
          .replace(/&amp;/g, '&')
          .replace(/&quot;/g, '"')
          .replace(/&#39;/g, "'")
          .replace(/\s+/g, ' ')
          .trim();

      const seen = new Set<string>();
      const books: Array<Record<string, unknown>> = [];
      const linkRe = /<a[^>]+href="\/md5\/([a-fA-F0-9]{32})"[^>]*>([\s\S]*?)<\/a>/gi;
      let match: RegExpExecArray | null;
      while ((match = linkRe.exec(html)) !== null) {
        const md5 = match[1].toLowerCase();
        if (seen.has(md5)) continue;
        const inner = stripTags(match[2]);
        if (!inner) continue;
        seen.add(md5);
        books.push({
          id: md5,
          name: inner,
          authors: [],
          publisher: '',
          year: '',
          language,
          extension: ext !== 'all' ? ext : '',
          size: '',
          pages: '',
          rating: '',
          quality: '',
          url: `https://annas-archive.org/md5/${md5}`,
        });
      }

      return NextResponse.json({
        books,
        page,
        total_pages: books.length >= 20 ? page + 1 : page,
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      return NextResponse.json(
        { error: 'خطا در جستجوی Anna\'s Archive.', details: message.slice(0, 500) },
        { status: 500 },
      );
    }
  }

  if (source === 'libgen') {
    const stripTags = (s: string) =>
      s
        .replace(/<[^>]+>/g, ' ')
        .replace(/&nbsp;/g, ' ')
        .replace(/&amp;/g, '&')
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'")
        .replace(/\s+/g, ' ')
        .trim();

    const fetchLibgenMirror = async (baseUrl: string): Promise<Array<Record<string, unknown>>> => {
      const libgenParams = new URLSearchParams({
        req: query,
        res: '100',
        page: String(page),
      });
      const res = await fetch(`${baseUrl}/index.php?${libgenParams.toString()}`, {
        signal: AbortSignal.timeout(45_000),
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        },
      });
      if (!res.ok) {
        throw new Error(`${baseUrl} returned ${res.status}`);
      }
      const html = await res.text();
      const rowMatches = html.match(/<tr[^>]*>[\s\S]*?<\/tr>/gi) || [];
      const out: Array<Record<string, unknown>> = [];
      for (const row of rowMatches) {
        const md5Match = row.match(/md5=([a-fA-F0-9]{32})/);
        if (!md5Match) continue;
        const md5 = md5Match[1].toLowerCase();
        const cells = row.match(/<td[^>]*>[\s\S]*?<\/td>/gi) || [];
        if (cells.length < 8) continue;

        const title = stripTags(cells[0] || '');
        const author = stripTags(cells[1] || '');
        const publisher = stripTags(cells[2] || '');
        const year = stripTags(cells[3] || '');
        const lang = stripTags(cells[4] || '');
        const pages = stripTags(cells[5] || '');
        const size = stripTags(cells[6] || '');
        const extension = stripTags(cells[7] || '').toLowerCase();

        if (ext && ext !== 'all' && extension && extension !== ext) continue;
        if (language && lang && !lang.toLowerCase().includes(language.toLowerCase())) continue;

        out.push({
          id: md5,
          name: title || md5,
          authors: author ? [author] : [],
          publisher,
          year,
          language: lang,
          extension,
          size,
          pages,
          rating: '',
          quality: '',
          url: `${baseUrl}/ads.php?md5=${md5}`,
        });
      }
      return out;
    };

    const settled = await Promise.allSettled([
      fetchLibgenMirror('https://libgen.li'),
      fetchLibgenMirror('https://libgen.rs'),
    ]);

    const seen = new Set<string>();
    const books: Array<Record<string, unknown>> = [];
    for (const r of settled) {
      if (r.status !== 'fulfilled') continue;
      for (const b of r.value) {
        const id = String(b.id || '').toLowerCase();
        if (!id || seen.has(id)) continue;
        seen.add(id);
        books.push(b);
      }
    }

    if (books.length === 0 && settled.every((r) => r.status === 'rejected')) {
      const firstErr = settled.find((r): r is PromiseRejectedResult => r.status === 'rejected');
      return NextResponse.json(
        {
          error: 'خطا در جستجوی Libgen (هر دو دامنه .li و .rs ناموفق بودند).',
          details: firstErr ? String(firstErr.reason).slice(0, 500) : '',
        },
        { status: 500 },
      );
    }

    return NextResponse.json({
      books,
      page,
      total_pages: books.length >= 20 ? page + 1 : page,
    });
  }

  if (source === 'ia') {
    try {
      const qParts = [
        `(${exact ? `"${query.replace(/"/g, '')}"` : query})`,
        'mediatype:texts',
      ];
      if (ext && ext !== 'all' && ALLOWED_EXTS.has(ext)) {
        qParts.push(`format:${ext}`);
      }
      if (language) {
        qParts.push(`language:${language}`);
      }
      if (Number.isInteger(fromYear) && fromYear > 0 && fromYear < 3000) {
        qParts.push(`year:[${fromYear} TO ${Number.isInteger(toYear) && toYear > 0 ? toYear : '*'}]`);
      } else if (Number.isInteger(toYear) && toYear > 0 && toYear < 3000) {
        qParts.push(`year:[* TO ${toYear}]`);
      }

      const iaParams = new URLSearchParams({
        q: qParts.join(' AND '),
        output: 'json',
        rows: String(count),
        page: String(page),
      });
      for (const fl of ['identifier', 'title', 'creator', 'publisher', 'year', 'language', 'format', 'item_size', 'downloads']) {
        iaParams.append('fl[]', fl);
      }
      if (order === 'popular') iaParams.append('sort[]', 'downloads desc');
      else if (order === 'year') iaParams.append('sort[]', 'year desc');
      else if (order === 'titleA') iaParams.append('sort[]', 'titleSorter asc');
      else if (order === 'title') iaParams.append('sort[]', 'titleSorter desc');

      const res = await fetch(`https://archive.org/advancedsearch.php?${iaParams.toString()}`, {
        signal: AbortSignal.timeout(20_000),
      });
      if (!res.ok) {
        throw new Error(`Internet Archive returned ${res.status}`);
      }
      const data = await res.json();
      const docs = Array.isArray(data?.response?.docs) ? data.response.docs : [];
      const numFound = Number(data?.response?.numFound || 0);
      const totalPages = Math.ceil(numFound / count);

      const books = docs.map((d: Record<string, unknown>) => {
        const id = String(d.identifier || '');
        const creator = d.creator;
        const authors = Array.isArray(creator)
          ? creator.map(String)
          : creator
            ? [String(creator)]
            : [];
        const formats = Array.isArray(d.format) ? d.format.map(String) : [];
        const hasEpub = formats.some((f) => f.toLowerCase().includes('epub'));
        const hasPdf = formats.some((f) => f.toLowerCase().includes('pdf'));
        const sizeBytes = Number(d.item_size || 0);
        const size =
          sizeBytes > 0
            ? sizeBytes >= 1024 * 1024
              ? `${(sizeBytes / (1024 * 1024)).toFixed(2)} MB`
              : `${Math.round(sizeBytes / 1024)} KB`
            : '';

        return {
          id,
          name: String(d.title || id),
          authors,
          publisher: Array.isArray(d.publisher) ? d.publisher.join(', ') : String(d.publisher || ''),
          year: d.year ? String(d.year) : '',
          language: Array.isArray(d.language) ? d.language.join(', ') : String(d.language || ''),
          extension: hasEpub ? 'epub' : hasPdf ? 'pdf' : ext !== 'all' ? ext : '',
          size,
          pages: '',
          rating: d.downloads ? String(d.downloads) : '',
          quality: '',
          url: `https://archive.org/details/${encodeURIComponent(id)}`,
        };
      });

      return NextResponse.json({ books, page, total_pages: totalPages });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      return NextResponse.json(
        { error: 'خطا در جستجوی Internet Archive.', details: message.slice(0, 500) },
        { status: 500 },
      );
    }
  }

  const args = ['search', query, '--json', '-n', String(count), '-p', String(page)];
  if (ext && ext !== 'all' && ALLOWED_EXTS.has(ext)) {
    args.push('--ext', ext);
  }
  if (order && ALLOWED_ORDERS.has(order)) {
    args.push('--order', order);
  }
  if (language) {
    args.push('--language', language);
  }
  if (Number.isInteger(fromYear) && fromYear > 0 && fromYear < 3000) {
    args.push('--from-year', String(fromYear));
  }
  if (Number.isInteger(toYear) && toYear > 0 && toYear < 3000) {
    args.push('--to-year', String(toYear));
  }
  if (exact) {
    args.push('--exact');
  }

  try {
    const { stdout } = await execFileAsync('zlib', args, {
      timeout: 30_000,
      maxBuffer: 10 * 1024 * 1024,
      windowsHide: true,
    });

    const parsed = JSON.parse(stdout || '{}');
    return NextResponse.json({
      books: Array.isArray(parsed.books) ? parsed.books : [],
      page: parsed.page ?? page,
      total_pages: parsed.total_pages ?? 0,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    const stderr =
      typeof err === 'object' && err !== null && 'stderr' in err
        ? String((err as { stderr?: unknown }).stderr || '')
        : '';
    return NextResponse.json(
      {
        error: 'خطا در جستجوی Z-Library با CLI.',
        details: (stderr || message).trim().slice(0, 500),
      },
      { status: 500 },
    );
  }
}
