/**
 * Background job runner for the Gemini Web automation feature.
 *
 * Running the Chrome automation synchronously inside the HTTP request used to
 * keep a single fetch open for minutes. Any dev-server reload / proxy timeout /
 * browser hiccup then surfaced as `Failed to fetch` and lost the whole
 * translation round. Instead we start a job, return its id immediately, and
 * let the client poll until the job completes (and transparently restart the
 * job if the server was restarted mid-way).
 */
import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export interface GeminiJobInput {
  prompt: string;
  model?: string;
  timeoutSec?: number;
  imageUrls?: string[];
  tabId?: string;
  preferAdjacentTab?: boolean;
  adminUrl?: string;
}

export interface GeminiJobResult {
  success: true;
  validJson: boolean;
  data: unknown;
  raw: string;
  tabId: string | null;
}

export type GeminiJobStatus = 'running' | 'done' | 'error';

export interface GeminiJob {
  id: string;
  status: GeminiJobStatus;
  createdAt: number;
  finishedAt?: number;
  result?: GeminiJobResult;
  error?: string;
  details?: string;
  tabId?: string | null;
}

const JOB_TTL_MS = 30 * 60 * 1000;
// Guard against a job hanging forever (stuck Gemini tab / logged-out browser).
const DEFAULT_HARD_TIMEOUT_MS = 30 * 60 * 1000;

const globalForJobs = globalThis as unknown as {
  __bookziGeminiJobs?: Map<string, GeminiJob>;
};

function getJobs(): Map<string, GeminiJob> {
  if (!globalForJobs.__bookziGeminiJobs) {
    globalForJobs.__bookziGeminiJobs = new Map();
  }
  return globalForJobs.__bookziGeminiJobs;
}

function pruneJobs() {
  const jobs = getJobs();
  const now = Date.now();
  for (const [id, job] of jobs) {
    if (job.finishedAt && now - job.finishedAt > JOB_TTL_MS) {
      jobs.delete(id);
    }
  }
}

export function getGeminiJob(id: string): GeminiJob | null {
  pruneJobs();
  return getJobs().get(id) || null;
}

export function createGeminiJob(input: GeminiJobInput, origin: string): GeminiJob {
  pruneJobs();
  const job: GeminiJob = {
    id: crypto.randomUUID(),
    status: 'running',
    createdAt: Date.now(),
  };
  getJobs().set(job.id, job);
  void runJob(job, input, origin);
  return job;
}

async function runJob(job: GeminiJob, input: GeminiJobInput, origin: string) {
  const model = (input.model || 'Helium').trim();
  const timeoutSec = input.timeoutSec === undefined ? 0 : Math.max(0, Number(input.timeoutSec || 0));

  let tempDir: string | null = null;
  try {
    tempDir = await mkdtemp(join(tmpdir(), 'bookzi-gemini-'));
    const promptPath = join(tempDir, 'prompt.txt');
    const outPath = join(tempDir, 'out.json');
    await writeFile(promptPath, input.prompt, 'utf8');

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
    const requestedTabId = (input.tabId || '').trim();
    if (requestedTabId) {
      cliArgs.push('--tab-id', requestedTabId);
    }
    if (input.preferAdjacentTab) {
      cliArgs.push('--prefer-adjacent-tab');
      const adminUrl = (input.adminUrl || '').trim();
      if (adminUrl) {
        cliArgs.push('--admin-url', adminUrl);
      }
    }

    const rawUrls = Array.isArray(input.imageUrls) ? input.imageUrls : [];
    const localImagePaths: string[] = [];
    const imagesDir = join(tempDir, 'images');
    if (rawUrls.length > 0) {
      await mkdir(imagesDir, { recursive: true });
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
          const resolvedUrl = u.startsWith('/') ? `${origin}${u}` : u;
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

    const hardTimeoutMs =
      timeoutSec > 0 ? (timeoutSec + 30) * 1000 : DEFAULT_HARD_TIMEOUT_MS;
    const { stdout } = await execFileAsync(process.execPath, cliArgs, {
      timeout: hardTimeoutMs,
      maxBuffer: 10 * 1024 * 1024,
      windowsHide: true,
    });
    const tabMatch = stdout.match(/TAB_ID:([^\s]+)/);
    const activeTabId = tabMatch?.[1] || requestedTabId || null;
    job.tabId = activeTabId;

    const output = await readFile(outPath, 'utf8');
    let parsed: unknown = null;
    try {
      parsed = JSON.parse(output);
    } catch {
      parsed = null;
    }

    job.result = {
      success: true,
      validJson: parsed !== null,
      data: parsed,
      raw: output,
      tabId: activeTabId,
    };
    job.status = 'done';
    job.finishedAt = Date.now();
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    const stderr =
      typeof err === 'object' && err !== null && 'stderr' in err
        ? String((err as { stderr?: unknown }).stderr || '')
        : '';
    job.status = 'error';
    job.finishedAt = Date.now();
    job.error = 'خطا در اجرای اتوماسیون Gemini Web.';
    job.details = (stderr || message).trim().slice(0, 800);
  } finally {
    if (tempDir) {
      await rm(tempDir, { recursive: true, force: true }).catch(() => {});
    }
  }
}
