import { NextRequest, NextResponse } from 'next/server';
import { execFile } from 'node:child_process';
import { mkdtemp, readdir, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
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

const BOOK_ID_RE = /^[0-9]+:[a-zA-Z0-9_-]+$/;

export async function POST(req: NextRequest) {
  if (!(await isAuthorizedAdmin(req))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  let body: { id?: string; source?: string; ext?: string } = {};
  try {
    body = (await req.json()) as { id?: string; source?: string; ext?: string };
  } catch {
    return NextResponse.json({ error: 'بدنه درخواست نامعتبر است.' }, { status: 400 });
  }

  const source = (body.source || 'zlib').trim().toLowerCase();
  const bookId = (body.id || '').trim();

  if (source === 'aa') {
    if (!/^[a-fA-F0-9]{32}$/.test(bookId)) {
      return NextResponse.json({ error: 'شناسه MD5 برای Anna\'s Archive نامعتبر است.' }, { status: 400 });
    }
    const apiKey = (process.env.ANNAS_ARCHIVE_API_KEY || '').trim();
    if (!apiKey) {
      return NextResponse.json(
        {
          error: 'کلید ANNAS_ARCHIVE_API_KEY تنظیم نشده است.',
          details: `برای دانلود مستقیم باید کلید API عضویت را در .env بگذارید، یا صفحه را مستقیم باز کنید: https://annas-archive.org/md5/${bookId.toLowerCase()}`,
        },
        { status: 400 },
      );
    }
    try {
      const apiUrl = `https://annas-archive.org/dyn/api/fast_download.json?md5=${bookId.toLowerCase()}&key=${encodeURIComponent(apiKey)}`;
      const apiRes = await fetch(apiUrl, { signal: AbortSignal.timeout(20_000) });
      if (!apiRes.ok) {
        return NextResponse.json(
          { error: `Anna's Archive API returned ${apiRes.status}` },
          { status: 502 },
        );
      }
      const apiData = (await apiRes.json()) as { download_url?: string; error?: string };
      if (!apiData.download_url) {
        return NextResponse.json(
          { error: apiData.error || 'لینک دانلود از API دریافت نشد.' },
          { status: 502 },
        );
      }
      const dlRes = await fetch(apiData.download_url, { signal: AbortSignal.timeout(120_000) });
      if (!dlRes.ok) {
        return NextResponse.json({ error: `دانلود ناموفق بود (${dlRes.status}).` }, { status: 502 });
      }
      const data = Buffer.from(await dlRes.arrayBuffer());
      const ext = (body.ext || 'epub').toLowerCase();
      const filename = `${bookId.toLowerCase()}.${ext}`;
      return new NextResponse(new Uint8Array(data), {
        status: 200,
        headers: {
          'Content-Type': ext === 'epub' ? 'application/epub+zip' : 'application/octet-stream',
          'X-Filename': encodeURIComponent(filename),
          'Content-Length': String(data.length),
        },
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      return NextResponse.json(
        { error: 'خطا در دانلود از Anna\'s Archive.', details: message.slice(0, 500) },
        { status: 500 },
      );
    }
  }

  if (source === 'libgen') {
    if (!/^[a-fA-F0-9]{32}$/.test(bookId)) {
      return NextResponse.json({ error: 'شناسه MD5 برای Libgen نامعتبر است.' }, { status: 400 });
    }
    const mirrors = ['https://libgen.li', 'https://libgen.rs'];
    let lastError = 'دانلود از Libgen ناموفق بود.';
    for (const baseUrl of mirrors) {
      try {
        const adsUrl = `${baseUrl}/ads.php?md5=${bookId.toLowerCase()}`;
        const adsRes = await fetch(adsUrl, {
          signal: AbortSignal.timeout(20_000),
          headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
          },
        });
        if (!adsRes.ok) {
          lastError = `${baseUrl} ads page returned ${adsRes.status}`;
          continue;
        }
        const html = await adsRes.text();
        const getMatch = html.match(/href=["']([^"']*get\.php\?md5=[^"']+)["']/i);
        if (!getMatch) {
          lastError = `لینک دانلود مستقیم در ${baseUrl} پیدا نشد.`;
          continue;
        }
        const rawHref = getMatch[1].replace(/&amp;/g, '&');
        const dlUrl = rawHref.startsWith('http') ? rawHref : `${baseUrl}/${rawHref.replace(/^\/+/, '')}`;
        const dlRes = await fetch(dlUrl, {
          signal: AbortSignal.timeout(120_000),
          headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
            Referer: adsUrl,
          },
        });
        if (!dlRes.ok) {
          lastError = `دانلود از ${baseUrl} ناموفق بود (${dlRes.status}).`;
          continue;
        }
        const data = Buffer.from(await dlRes.arrayBuffer());
        const cd = dlRes.headers.get('content-disposition') || '';
        const fnMatch = cd.match(/filename\*?=(?:UTF-8'')?"?([^";]+)"?/i);
        const ext = (body.ext || 'epub').toLowerCase();
        const filename = fnMatch ? basename(decodeURIComponent(fnMatch[1])) : `${bookId}.${ext}`;
        return new NextResponse(new Uint8Array(data), {
          status: 200,
          headers: {
            'Content-Type': filename.toLowerCase().endsWith('.epub')
              ? 'application/epub+zip'
              : 'application/octet-stream',
            'X-Filename': encodeURIComponent(filename),
            'Content-Length': String(data.length),
          },
        });
      } catch (err: unknown) {
        const cause =
          typeof err === 'object' && err !== null && 'cause' in err
            ? String((err as { cause?: unknown }).cause || '')
            : '';
        lastError = `${err instanceof Error ? err.message : String(err)}${cause ? ` (${cause})` : ''}`;
      }
    }
    return NextResponse.json(
      { error: 'خطا در دانلود از Libgen.', details: lastError.slice(0, 500) },
      { status: 500 },
    );
  }

  if (source === 'ia') {
    if (!/^[a-zA-Z0-9._-]+$/.test(bookId)) {
      return NextResponse.json({ error: 'شناسه Internet Archive نامعتبر است.' }, { status: 400 });
    }
    try {
      const metaRes = await fetch(`https://archive.org/metadata/${encodeURIComponent(bookId)}`, {
        signal: AbortSignal.timeout(20_000),
      });
      if (!metaRes.ok) {
        return NextResponse.json({ error: 'متادیتای آیتم دریافت نشد.' }, { status: 500 });
      }
      const meta = (await metaRes.json()) as { files?: Array<{ name?: string }> };
      const files = Array.isArray(meta.files) ? meta.files : [];
      const wantedExt = (body.ext || 'epub').toLowerCase();
      const target =
        files.find((f) => f.name?.toLowerCase().endsWith(`.${wantedExt}`)) ||
        files.find((f) => f.name?.toLowerCase().endsWith('.epub')) ||
        files.find((f) => f.name?.toLowerCase().endsWith('.pdf'));

      if (!target?.name) {
        return NextResponse.json(
          { error: 'فایل EPUB/PDF قابل دانلود در این آیتم پیدا نشد.' },
          { status: 404 },
        );
      }

      const dlUrl = `https://archive.org/download/${encodeURIComponent(bookId)}/${target.name
        .split('/')
        .map(encodeURIComponent)
        .join('/')}`;
      const dlRes = await fetch(dlUrl, { signal: AbortSignal.timeout(120_000) });
      if (!dlRes.ok) {
        return NextResponse.json({ error: `دانلود ناموفق بود (${dlRes.status}).` }, { status: 500 });
      }
      const data = Buffer.from(await dlRes.arrayBuffer());
      const filename = basename(target.name);
      return new NextResponse(new Uint8Array(data), {
        status: 200,
        headers: {
          'Content-Type': filename.toLowerCase().endsWith('.epub')
            ? 'application/epub+zip'
            : 'application/octet-stream',
          'X-Filename': encodeURIComponent(filename),
          'Content-Length': String(data.length),
        },
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      return NextResponse.json(
        { error: 'خطا در دانلود از Internet Archive.', details: message.slice(0, 500) },
        { status: 500 },
      );
    }
  }

  if (!BOOK_ID_RE.test(bookId)) {
    return NextResponse.json(
      { error: 'شناسه کتاب نامعتبر است (فرمت مورد انتظار: id:hash).' },
      { status: 400 },
    );
  }

  let tempDir: string | null = null;
  try {
    tempDir = await mkdtemp(join(tmpdir(), 'bookzi-zlib-'));

    const { stdout } = await execFileAsync(
      'zlib',
      ['download', bookId, '-d', tempDir, '--json'],
      {
        timeout: 120_000,
        maxBuffer: 10 * 1024 * 1024,
        windowsHide: true,
      },
    );

    let filePath: string | null = null;
    try {
      const parsed = JSON.parse(stdout || '{}') as { path?: string; file?: string; filename?: string };
      filePath = parsed.path || parsed.file || null;
    } catch {
      filePath = null;
    }

    if (!filePath) {
      const entries = await readdir(tempDir);
      if (entries.length === 0) {
        return NextResponse.json({ error: 'فایلی از Z-Library دانلود نشد.' }, { status: 500 });
      }
      filePath = join(tempDir, entries[0]);
    }

    const fileStat = await stat(filePath);
    if (!fileStat.isFile()) {
      return NextResponse.json({ error: 'فایل دانلود شده معتبر نیست.' }, { status: 500 });
    }

    const data = await readFile(filePath);
    const filename = basename(filePath);

    return new NextResponse(new Uint8Array(data), {
      status: 200,
      headers: {
        'Content-Type': filename.toLowerCase().endsWith('.epub')
          ? 'application/epub+zip'
          : 'application/octet-stream',
        'X-Filename': encodeURIComponent(filename),
        'Content-Length': String(data.length),
      },
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    const stderr =
      typeof err === 'object' && err !== null && 'stderr' in err
        ? String((err as { stderr?: unknown }).stderr || '')
        : '';
    return NextResponse.json(
      {
        error: 'خطا در دانلود کتاب از Z-Library.',
        details: (stderr || message).trim().slice(0, 500),
      },
      { status: 500 },
    );
  } finally {
    if (tempDir) {
      await rm(tempDir, { recursive: true, force: true }).catch(() => {});
    }
  }
}
