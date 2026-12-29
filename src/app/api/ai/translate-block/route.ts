import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { aiChat } from '@/lib/ai';
import { consumeDailyAiQuota, getAiCache, makeAiCacheKey, setAiCache } from '@/lib/ai/quota';
import { aiRateLimit } from '@/lib/rate-limit';
import { parseBody } from '@/lib/api-validate';
import { apiError } from '@/lib/api-error';
import { db } from '@/lib/db';
import {
  applyBlockPatches,
  parsePageMeta,
  type BlockTranslationPatch,
} from '@/lib/reader/page-meta';
import { autoTranslateAndAlignParagraph } from '@/lib/reader/pipeline/auto-align';
import { buildSingleBlockTranslatePrompt } from '@/payload/prompts/ai-prompts';

const TranslateBlockSchema = z.object({
  bookSlug: z.string().trim().min(1, 'شناسه کتاب الزامی است.').max(120),
  pageNumber: z.number().int().min(1, 'شماره صفحه نامعتبر است.').max(20_000),
  blockId: z.string().trim().min(1, 'شناسه بلوک الزامی است.').max(120),
});

function extractJsonObject(raw: string): Record<string, unknown> | null {
  if (!raw) return null;
  const cleaned = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  const first = cleaned.indexOf('{');
  const last = cleaned.lastIndexOf('}');
  if (first === -1 || last === -1 || last <= first) return null;
  try {
    const parsed = JSON.parse(cleaned.slice(first, last + 1));
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

export async function POST(req: NextRequest) {
  const blocked = await aiRateLimit(req, { anonLimit: 25, authLimit: 80, name: 'ai-translate-block' });
  if (blocked) return blocked;

  const parsed = await parseBody(req, TranslateBlockSchema);
  if (!parsed.ok) return parsed.response;

  const { bookSlug, pageNumber, blockId } = parsed.data;

  const cacheKey = makeAiCacheKey('translate-block', `${bookSlug}:${pageNumber}:${blockId}`);
  const cached = getAiCache<{
    blockId: string;
    patch: BlockTranslationPatch;
    warnings: string[];
  }>(cacheKey);
  if (cached) {
    return NextResponse.json({ ...cached, cached: true }, { headers: { 'X-AI-Cache': 'HIT' } });
  }

  // Always read the authoritative block server-side (never trust raw client block payloads)
  const book = await db.book.findUnique({
    where: { slug: bookSlug },
    select: {
      id: true,
      title: true,
      level: true,
      isPublished: true,
      pages: {
        where: { pageNumber },
        take: 1,
        select: { pageNumber: true, meta: true },
      },
    },
  });

  if (!book || !book.pages.length) {
    return apiError('صفحه موردنظر یافت نشد.', 404);
  }

  const pageMeta = parsePageMeta(book.pages[0].meta);
  const block = pageMeta?.blocks?.find((b) => b.id === blockId);
  if (!block) {
    return apiError('بلوک موردنظر در این صفحه یافت نشد.', 404);
  }
  if (block.type === 'divider' || block.type === 'code') {
    return apiError('این نوع بلوک قابل ترجمه نیست.', 400);
  }

  const quota = await consumeDailyAiQuota(req, 'translate', {
    anonLimit: 30,
    authLimit: 150,
    proLimit: 500,
  });
  if (!quota.allowed) {
    return NextResponse.json(
      {
        error: 'سهمیه روزانه ترجمه هوش مصنوعی شما تمام شده است. فردا دوباره تلاش کنید.',
        quota,
      },
      { status: 429 },
    );
  }

  try {
    // Automatically run single-stage EN→FA translation + phrase-level alignment for prose paragraphs
    if (block.type === 'paragraph' && block.english.trim()) {
      const aligned = await autoTranslateAndAlignParagraph(block.english, {
        bookTitle: book.title,
      });
      if (!aligned.fa) {
        return apiError('پاسخ ترجمه هوشمند در قالب معتبر دریافت نشد. دوباره تلاش کنید.', 502);
      }

      const candidate: BlockTranslationPatch = {
        farsi: aligned.fa,
        ...(aligned.a.length > 0 ? { a: aligned.a } : {}),
      };
      const merged = applyBlockPatches([block], { [blockId]: candidate });
      const responsePayload = {
        blockId,
        patch: candidate,
        block: merged.blocks[0],
        warnings: merged.warnings,
        alignmentMethod: aligned.method,
        alignmentCoverage: aligned.coverage,
      };

      setAiCache(cacheKey, {
        blockId,
        patch: candidate,
        warnings: merged.warnings,
      });

      return NextResponse.json(responsePayload, {
        headers: {
          'X-AI-Cache': 'MISS',
          'X-AI-Quota-Remaining': String(quota.remaining),
        },
      });
    }

    const { system, user } = buildSingleBlockTranslatePrompt(block, {
      bookTitle: book.title,
      level: book.level,
    });
    const output = await aiChat(
      [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
      { temperature: 0.2 },
    );

    const rawPatch = extractJsonObject(output);
    if (!rawPatch) {
      return apiError('پاسخ ترجمه هوشمند در قالب معتبر دریافت نشد. دوباره تلاش کنید.', 502);
    }

    // Handle responses where the model wrapped the patch under { [blockId]: ... } or { blocks: { [blockId]: ... } }
    const maybeBlocks = rawPatch.blocks as Record<string, unknown> | undefined;
    const candidate =
      maybeBlocks && typeof maybeBlocks === 'object' && maybeBlocks[blockId]
        ? (maybeBlocks[blockId] as BlockTranslationPatch)
        : rawPatch[blockId] && typeof rawPatch[blockId] === 'object'
          ? (rawPatch[blockId] as BlockTranslationPatch)
          : (rawPatch as BlockTranslationPatch);

    const merged = applyBlockPatches([block], { [blockId]: candidate });
    const responsePayload = {
      blockId,
      patch: candidate,
      block: merged.blocks[0],
      warnings: merged.warnings,
    };

    setAiCache(cacheKey, {
      blockId,
      patch: candidate,
      warnings: merged.warnings,
    });

    return NextResponse.json(responsePayload, {
      headers: {
        'X-AI-Cache': 'MISS',
        'X-AI-Quota-Remaining': String(quota.remaining),
      },
    });
  } catch (err) {
    console.error('[/api/ai/translate-block] POST failed:', err);
    return apiError('ترجمه هوشمند این بخش ناموفق بود. لطفاً دوباره تلاش کنید.', 500);
  }
}
