import { NextRequest, NextResponse } from 'next/server';
import { getVerifiedAdminUser } from '@/lib/auth-session';
import { createGeminiJob, getGeminiJob } from '@/lib/gemini-automation';

export const dynamic = 'force-dynamic';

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

/** Start a background Gemini Web automation job and return immediately. */
export async function POST(req: NextRequest) {
  if (!(await isAuthorizedAdmin(req))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  let body: {
    prompt?: string;
    model?: string;
    timeoutSec?: number;
    imageUrls?: string[];
    tabId?: string;
    preferAdjacentTab?: boolean;
    adminUrl?: string;
  } = {};
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: 'بدنه درخواست نامعتبر است.' }, { status: 400 });
  }

  const prompt = (body.prompt || '').trim();
  if (!prompt) {
    return NextResponse.json({ error: 'متن پرامپت خالی است.' }, { status: 400 });
  }

  const job = createGeminiJob(
    {
      prompt,
      model: body.model || 'Helium',
      timeoutSec: body.timeoutSec === undefined ? 0 : Math.max(0, Number(body.timeoutSec || 0)),
      imageUrls: Array.isArray(body.imageUrls) ? body.imageUrls : [],
      tabId: body.tabId,
      preferAdjacentTab: Boolean(body.preferAdjacentTab),
      adminUrl: typeof body.adminUrl === 'string' ? body.adminUrl : undefined,
    },
    req.nextUrl.origin,
  );

  return NextResponse.json({ jobId: job.id, status: job.status }, { status: 202 });
}

/** Poll a background job. Returns 404 when the job vanished (e.g. server restart). */
export async function GET(req: NextRequest) {
  if (!(await isAuthorizedAdmin(req))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const jobId = req.nextUrl.searchParams.get('jobId') || '';
  if (!jobId) {
    return NextResponse.json({ error: 'شناسه‌ی کار ارسال نشده است.' }, { status: 400 });
  }

  const job = getGeminiJob(jobId);
  if (!job) {
    return NextResponse.json(
      { error: 'کار ترجمه یافت نشد (احتمالاً سرور مجدداً راه‌اندازی شده است).', lost: true },
      { status: 404 },
    );
  }

  if (job.status === 'done' && job.result) {
    return NextResponse.json({ jobId: job.id, status: 'done', ...job.result });
  }

  if (job.status === 'error') {
    return NextResponse.json(
      {
        jobId: job.id,
        status: 'error',
        error: job.error || 'خطا در اجرای اتوماسیون Gemini Web.',
        details: job.details || '',
      },
      { status: 200 },
    );
  }

  return NextResponse.json({
    jobId: job.id,
    status: 'running',
    tabId: job.tabId || null,
  });
}
