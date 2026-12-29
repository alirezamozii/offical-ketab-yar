import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { consumeDailyAiQuota } from '@/lib/ai/quota';
import { aiRateLimit } from '@/lib/rate-limit';
import { parseBody } from '@/lib/api-validate';
import { apiError } from '@/lib/api-error';
import { autoTranslateAndAlignParagraph } from '@/lib/reader/pipeline/auto-align';

const TranslateAlignSchema = z.object({
  en: z.string().trim().min(1, 'متن انگلیسی الزامی است.').max(12_000),
  prevEn: z.string().max(4_000).optional(),
  prevFa: z.string().max(4_000).optional(),
  bookTitle: z.string().max(240).optional(),
});

export async function POST(req: NextRequest) {
  const blocked = await aiRateLimit(req, { anonLimit: 20, authLimit: 60, name: 'ai-translate-align' });
  if (blocked) return blocked;

  const parsed = await parseBody(req, TranslateAlignSchema);
  if (!parsed.ok) return parsed.response;

  const quota = await consumeDailyAiQuota(req, 'translate', {
    anonLimit: 30,
    authLimit: 150,
    proLimit: 500,
  });
  if (!quota.allowed) {
    return NextResponse.json(
      { error: 'سهمیه روزانه ترجمه هوش مصنوعی شما تمام شده است.', quota },
      { status: 429 },
    );
  }

  const { en, prevEn, prevFa, bookTitle } = parsed.data;
  try {
    const result = await autoTranslateAndAlignParagraph(en, { prevEn, prevFa, bookTitle });
    if (!result.fa) {
      return apiError('متن انگلیسی برای بخش‌بندی معتبر نیست.', 400);
    }
    return NextResponse.json(result);
  } catch (err) {
    console.error('[/api/ai/translate-align] POST failed:', err);
    return apiError('ترجمه و هم‌ترازی هوشمند ناموفق بود.', 500);
  }
}
