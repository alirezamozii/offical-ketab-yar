import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { aiTranslate } from '@/lib/ai';
import { consumeDailyAiQuota, getAiCache, makeAiCacheKey, setAiCache } from '@/lib/ai/quota';
import { aiRateLimit } from '@/lib/rate-limit';
import { parseBody } from '@/lib/api-validate';
import { apiError } from '@/lib/api-error';

// ── Input validation ─────────────────────────────────────────────────────────
//
// Translation is called per-paragraph, so the per-request text size is
// naturally small. We still cap at 10 000 chars to prevent a malicious
// payload from blowing up the LLM token budget.
const MAX_TEXT_CHARS = 10_000;

const TranslateSchema = z.object({
  text: z
    .string({ error: 'متن برای ترجمه وارد نشده است.' })
    .trim()
    .min(1, 'متن برای ترجمه وارد نشده است.')
    .max(MAX_TEXT_CHARS, `متن نمی‌تواند بیشتر از ${MAX_TEXT_CHARS} کاراکتر باشد.`),
});

export async function POST(req: NextRequest) {
  // ⏱ Rate limit — anonymous 40/min, authenticated 120/min (used per-paragraph).
  const blocked = await aiRateLimit(req, { anonLimit: 40, authLimit: 120, name: 'ai-translate' });
  if (blocked) return blocked;

  const parsed = await parseBody(req, TranslateSchema);
  if (!parsed.ok) return parsed.response;

  const { text } = parsed.data;

  const cacheKey = makeAiCacheKey('translate', text);
  const cached = getAiCache<{ translation: string; notes: string }>(cacheKey);
  if (cached) {
    return NextResponse.json({ ...cached, cached: true }, { headers: { 'X-AI-Cache': 'HIT' } });
  }

  const quota = await consumeDailyAiQuota(req, 'translate', {
    anonLimit: 60,
    authLimit: 250,
    proLimit: 800,
  });
  if (!quota.allowed) {
    return NextResponse.json(
      {
        error: 'سهمیه روزانه ترجمه هوش مصنوعی شما تمام شده است. فردا دوباره تلاش کنید.',
        quota,
      },
      {
        status: 429,
        headers: {
          'X-AI-Quota-Limit': String(quota.limit),
          'X-AI-Quota-Remaining': '0',
          'X-AI-Quota-Reset': quota.resetAt,
        },
      },
    );
  }

  try {
    const { translation, notes } = await aiTranslate(text);

    if (!translation) {
      return NextResponse.json(
        {
          translation: 'الان نمی‌توانم ترجمه کنم. لطفاً چند ثانیه بعد دوباره امتحان کن.',
          notes: '',
        },
        { status: 200 },
      );
    }

    setAiCache(cacheKey, { translation, notes });
    return NextResponse.json(
      { translation, notes },
      {
        headers: {
          'X-AI-Cache': 'MISS',
          'X-AI-Quota-Limit': String(quota.limit),
          'X-AI-Quota-Remaining': String(quota.remaining),
        },
      },
    );
  } catch (err) {
    console.error('[/api/ai/translate] POST failed:', err);
    return apiError('ترجمه ناموفق بود. لطفاً دوباره تلاش کنید.', 500);
  }
}
