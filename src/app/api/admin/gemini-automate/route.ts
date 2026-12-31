import { NextRequest, NextResponse } from 'next/server';
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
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

export async function POST(req: NextRequest) {
  if (!(await isAuthorizedAdmin(req))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  let body: { prompt?: string; model?: string; timeoutSec?: number; imageUrls?: string[]; tabId?: string } = {};
  try {
    body = (await req.json()) as {
      prompt?: string;
      model?: string;
      timeoutSec?: number;
      imageUrls?: string[];
      tabId?: string;
    };
  } catch {
    return NextResponse.json({ error: 'بدنه درخواست نامعتبر است.' }, { status: 400 });
  }

  const prompt = (body.prompt || '').trim();
  if (!prompt) {
    return NextResponse.json({ error: 'متن پرامپت خالی است.' }, { status: 400 });
  }

  const model = (body.model || 'Helium').trim();
  const timeoutSec = body.timeoutSec === undefined ? 0 : Math.max(0, Number(body.timeoutSec || 0));

  let tempDir: string | null = null;
  try {
    tempDir = await mkdtemp(join(tmpdir(), 'bookzi-gemini-'));
    const promptPath = join(tempDir, 'prompt.txt');
    const outPath = join(tempDir, 'out.json');
    await writeFile(promptPath, prompt, 'utf8');

    const scriptPath = join(process.cwd(), 'scripts', 'gemini-web-translate.mjs');
    const cliArgs = [
      scriptPath,
      '--prompt',
      promptPath,
      '--out',
      outPath,
      '--model',
      model,
      '--timeout',
      String(timeoutSec),
      '--new-tab',
    ];
    const requestedTabId = (body.tabId || '').trim();
    if (requestedTabId) {
      cliArgs.push('--tab-id', requestedTabId);
    }

    const rawUrls = Array.isArray(body.imageUrls) ? body.imageUrls : [];
    const localImagePaths: string[] = [];
    const imagesDir = join(tempDir, 'images');
    if (rawUrls.length > 0) {
      const { mkdir: mkdirFs } = await import('node:fs/promises');
      await mkdirFs(imagesDir, { recursive: true });
    }
    for (let i = 0; i < rawUrls.length; i++) {
      const u = String(rawUrls[i] || '').trim();
      if (!u) continue;
      try {
        if (u.startsWith('data:image/')) {
          const match = u.match(/^data:image\/([a-zA-Z0-9+]+);base64,(.+)$/);
          if (!match) continue;
          const ext = match[1] === 'jpeg' ? 'jpg' : match[1].replace(/\+.*$/, '');
          const imgPath = join(imagesDir, `img-${String(i + 1).padStart(3, '0')}.${ext}`);
          await writeFile(imgPath, Buffer.from(match[2], 'base64'));
          localImagePaths.push(imgPath);
        } else {
          const resolvedUrl = u.startsWith('/') ? `${req.nextUrl.origin}${u}` : u;
          const imgRes = await fetch(resolvedUrl, { signal: AbortSignal.timeout(30_000) });
          if (!imgRes.ok) continue;
          const ct = imgRes.headers.get('content-type') || '';
          const ext = ct.includes('png') ? 'png' : ct.includes('webp') ? 'webp' : 'jpg';
          const imgPath = join(imagesDir, `img-${String(i + 1).padStart(3, '0')}.${ext}`);
          await writeFile(imgPath, Buffer.from(await imgRes.arrayBuffer()));
          localImagePaths.push(imgPath);
        }
      } catch {
        // skip unreachable image
      }
    }
    if (localImagePaths.length > 10) {
      const zipPath = join(tempDir, 'images.zip');
      try {
        await execFileAsync(
          'powershell.exe',
          [
            '-NoProfile',
            '-Command',
            `Compress-Archive -Path '${join(imagesDir, '*').replace(/'/g, "''")}' -DestinationPath '${zipPath.replace(/'/g, "''")}' -Force`,
          ],
          { windowsHide: true, timeout: 60_000 },
        );
        cliArgs.push('--images', zipPath);
      } catch {
        // Fallback: attach individual files if zipping fails
        cliArgs.push('--images', localImagePaths.join(','));
      }
    } else if (localImagePaths.length > 0) {
      cliArgs.push('--images', localImagePaths.join(','));
    }

    const { stdout } = await execFileAsync(process.execPath, cliArgs, {
      timeout: timeoutSec > 0 ? (timeoutSec + 30) * 1000 : 0,
      maxBuffer: 10 * 1024 * 1024,
      windowsHide: true,
    });
    const tabMatch = stdout.match(/TAB_ID:([^\s]+)/);
    const activeTabId = tabMatch?.[1] || requestedTabId || null;

    const output = await readFile(outPath, 'utf8');
    let parsed: unknown = null;
    try {
      parsed = JSON.parse(output);
    } catch {
      parsed = null;
    }

    return NextResponse.json({
      success: true,
      validJson: parsed !== null,
      data: parsed,
      raw: output,
      tabId: activeTabId,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    const stderr =
      typeof err === 'object' && err !== null && 'stderr' in err
        ? String((err as { stderr?: unknown }).stderr || '')
        : '';
    return NextResponse.json(
      {
        error: 'خطا در اجرای اتوماسیون Gemini Web.',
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
