import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { db, isDbOffline } from '@/lib/db';
import { getEffectiveOwner } from '@/lib/session';
import { rateLimit, rateLimitKey, getClientIpHash } from '@/lib/rate-limit';
import {
  GAME_XP_MAX_PER_ROUND,
  calculateLevel,
  cefrToDifficulty,
  xpProgressToNextLevel,
  type BookDifficulty,
  type ReadingXPResult,
} from '@/lib/gamification';
import {
  claimDailyChallengeXP,
  claimOnboardingXP,
  claimReadingXP,
  claimVocabGameXP,
  claimVocabSaveXP,
  creditActiveReadingTime,
  getDailyXPSnapshot,
  type DailyFatigueSnapshot,
  type VocabGameMode,
} from '@/lib/xp-ledger';
import { parseBody } from '@/lib/api-validate';

interface XPStatsResponse {
  totalXP: number;
  level: number;
  levelTitle: string;
  progressPercentage: number;
  xpForCurrentLevel: number;
  xpForNextLevel: number;
  pagesRead: number;
  booksCompleted: number;
  streakDays: number;
  fatigue: DailyFatigueSnapshot;
}

interface XPGainResponse extends XPStatsResponse {
  gained: ReadingXPResult;
  newLevel: number;
  leveledUp: boolean;
  verifiedPages?: number;
  cooldownBlocked?: boolean;
}

// ─────────────────────────────────────────────────────────────────────────────
// Hardened WoW-style XP Endpoint
// ─────────────────────────────────────────────────────────────────────────────
// Every XP award goes through `src/lib/xp-ledger.ts`:
//   • Explicit `source` channel ('reading' | 'reading_time' | 'vocab_game' |
//     'vocab_save' | 'daily_challenge' | 'onboarding'). Legacy requests without
//     `source` are inferred safely so older cached clients still work within
//     the strict caps.
//   • Reading XP requires BOTH progress (new pages) AND server-clamped active
//     reading time (`MIN_SECONDS_PER_PAGE = 20s`). Skipping chapters grants 0
//     page XP.
//   • Book completion bonus is scaled by pageCount, verified against
//     ReadingProgress (fixed 0-indexed check: currentPage >= pageCount - 1),
//     checked against active reading time/verified pages ratio, and granted
//     strictly ONCE per book per identity.
//   • Vocab games have per-round cap (60 XP), 10s cooldown, per-mode repeat
//     decay, and global daily diminishing returns.
//   • Daily challenges are verified against today's deterministic pool and
//     capped to 1 claim each per day (+1 all-done bonus).
//   • Onboarding bonus (+25 XP) is strictly once ever per identity.
//   • Vocab save XP (+5 XP) is deduplicated per word and DR-capped daily.
// ─────────────────────────────────────────────────────────────────────────────

function isSameLocalDay(lastReadAt: Date | null, now = new Date()): boolean {
  if (!lastReadAt) return false;
  const last = new Date(lastReadAt);
  return (
    now.getFullYear() === last.getFullYear() &&
    now.getMonth() === last.getMonth() &&
    now.getDate() === last.getDate()
  );
}

function nextStreakDays(currentStreak: number, lastReadAt: Date | null, now: Date): number {
  if (!lastReadAt) return 1;
  const last = new Date(lastReadAt);
  const startOfLast = new Date(last.getFullYear(), last.getMonth(), last.getDate()).getTime();
  const startOfNow = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const dayMs = 86_400_000;
  const dayDiff = Math.round((startOfNow - startOfLast) / dayMs);
  if (dayDiff <= 0) return Math.max(1, currentStreak);
  if (dayDiff === 1) return currentStreak + 1;
  return 1;
}

const XPSchema = z.object({
  source: z
    .enum(['reading', 'reading_time', 'vocab_game', 'vocab_save', 'daily_challenge', 'onboarding'])
    .optional(),
  pagesRead: z.number().int().min(0).max(100).default(0),
  activeSeconds: z.number().int().min(0).max(120).optional(),
  completedBook: z.boolean().default(false),
  bookSlug: z.string().trim().max(200).optional(),
  vocabGameXP: z.number().int().min(0).max(GAME_XP_MAX_PER_ROUND).default(0),
  gameMode: z.enum(['quiz', 'listen', 'spell', 'match', 'sentence', 'general']).optional(),
  word: z.string().trim().max(120).optional(),
  challengeId: z.string().trim().max(64).optional(),
});

function statsWhere(owner: { userId: string | null; guestId: string | null }) {
  return owner.userId ? { userId: owner.userId } : { guestId: owner.guestId! };
}

function ownerIdentityKey(owner: { userId: string | null; guestId: string | null }): string {
  return owner.userId ? `u:${owner.userId}` : `g:${owner.guestId}`;
}

function zeroGained(overrides: Partial<ReadingXPResult> = {}): ReadingXPResult {
  return {
    baseXP: 0,
    timeXP: 0,
    streakBonus: 0,
    completionBonus: 0,
    difficultyBonus: 0,
    firstReadBonus: 0,
    totalXP: 0,
    bonusMultiplier: 0,
    ...overrides,
  };
}

async function applyXPIncrement(
  owner: { userId: string | null; guestId: string | null },
  dbOffline: boolean,
  existing: {
    totalXP: number;
    level: number;
    pagesRead: number;
    booksCompleted: number;
    streakDays: number;
    lastReadAt: Date | null;
  },
  delta: {
    xp: number;
    pages?: number;
    booksCompleted?: number;
    streakDays?: number;
    lastReadAt?: Date;
  },
) {
  const pages = delta.pages ?? 0;
  const booksCompleted = delta.booksCompleted ?? 0;
  const fallbackTotalXP = existing.totalXP + delta.xp;
  const fallbackLevel = calculateLevel(fallbackTotalXP);
  const fallback = {
    ...existing,
    totalXP: fallbackTotalXP,
    level: fallbackLevel,
    pagesRead: existing.pagesRead + pages,
    booksCompleted: existing.booksCompleted + booksCompleted,
    streakDays: delta.streakDays ?? existing.streakDays,
    lastReadAt: delta.lastReadAt ?? existing.lastReadAt,
  };

  if (dbOffline || (delta.xp <= 0 && pages <= 0 && booksCompleted <= 0 && !delta.lastReadAt)) {
    return fallback;
  }

  try {
    return await db.$transaction(async (tx) => {
      const current = await tx.userStats.update({
        where: statsWhere(owner),
        data: {
          ...(delta.xp > 0 ? { totalXP: { increment: delta.xp } } : {}),
          ...(pages > 0 ? { pagesRead: { increment: pages } } : {}),
          ...(booksCompleted > 0 ? { booksCompleted: { increment: booksCompleted } } : {}),
          ...(delta.streakDays !== undefined ? { streakDays: delta.streakDays } : {}),
          ...(delta.lastReadAt ? { lastReadAt: delta.lastReadAt } : {}),
        },
      });
      const computedLevel = calculateLevel(current.totalXP);
      if (computedLevel !== current.level) {
        return tx.userStats.update({
          where: statsWhere(owner),
          data: { level: computedLevel },
        });
      }
      return current;
    });
  } catch (err) {
    console.error('[/api/xp POST] userStats.update failed:', err);
    return fallback;
  }
}

export async function GET(req: NextRequest) {
  const owner = await getEffectiveOwner();
  const ipHash = await getClientIpHash(req);
  const rlKey = rateLimitKey('xp-get', ownerIdentityKey(owner), `ip:${ipHash}`);
  const rl = rateLimit({ key: rlKey, limit: 30, windowMs: 60_000 });
  if (!rl.ok) {
    return NextResponse.json(
      { error: 'تعداد درخواست‌های شما بیش از حد مجاز است. کمی صبر کنید و دوباره تلاش کنید.' },
      { status: 429, headers: { 'Retry-After': String(rl.retryAfter) } },
    );
  }

  let row: {
    totalXP: number;
    level: number;
    pagesRead: number;
    booksCompleted: number;
    streakDays: number;
    lastReadAt: Date | null;
  };
  if (isDbOffline()) {
    row = {
      totalXP: 0,
      level: 1,
      pagesRead: 0,
      booksCompleted: 0,
      streakDays: 0,
      lastReadAt: null,
    };
  } else {
    try {
      row = await db.userStats.upsert({
        where: statsWhere(owner),
        update: {},
        create: owner.userId
          ? { userId: owner.userId, guestId: null }
          : { guestId: owner.guestId!, userId: null },
      });
      // Keep persisted level in sync with the canonical formula if outdated
      const expectedLevel = calculateLevel(row.totalXP);
      if (expectedLevel !== row.level) {
        row = await db.userStats.update({
          where: statsWhere(owner),
          data: { level: expectedLevel },
        });
      }
    } catch (err) {
      console.error('[/api/xp GET] userStats.upsert failed:', err);
      row = {
        totalXP: 0,
        level: 1,
        pagesRead: 0,
        booksCompleted: 0,
        streakDays: 0,
        lastReadAt: null,
      };
    }
  }

  const progress = xpProgressToNextLevel(row.totalXP);
  const payload: XPStatsResponse = {
    totalXP: row.totalXP,
    level: progress.currentLevel,
    levelTitle: progress.levelTitle,
    progressPercentage: progress.progressPercentage,
    xpForCurrentLevel: progress.xpForCurrentLevel,
    xpForNextLevel: progress.xpForNextLevel,
    pagesRead: row.pagesRead,
    booksCompleted: row.booksCompleted,
    streakDays: row.streakDays,
    fatigue: getDailyXPSnapshot(ownerIdentityKey(owner)),
  };
  return NextResponse.json(payload, { headers: { 'Cache-Control': 'private, no-store' } });
}

export async function POST(req: NextRequest) {
  const owner = await getEffectiveOwner();
  const ownerKey = ownerIdentityKey(owner);

  const ipHash = await getClientIpHash(req);
  const rlKey = rateLimitKey('xp-post', ownerKey, `ip:${ipHash}`);
  const rl = rateLimit({ key: rlKey, limit: 30, windowMs: 60_000 });
  if (!rl.ok) {
    return NextResponse.json(
      { error: 'تعداد درخواست‌های شما بیش از حد مجاز است. کمی صبر کنید و دوباره تلاش کنید.' },
      { status: 429, headers: { 'Retry-After': String(rl.retryAfter) } },
    );
  }

  const parsed = await parseBody(req, XPSchema, 'ورودی نامعتبر است.');
  if (!parsed.ok) return parsed.response;

  const {
    source: rawSource,
    pagesRead,
    activeSeconds,
    completedBook: completedBookClaimed,
    bookSlug,
    vocabGameXP,
    gameMode,
    word,
    challengeId,
  } = parsed.data;

  // Infer source safely for any legacy client calls missing `source`.
  const source =
    rawSource ??
    (vocabGameXP > 0 && pagesRead <= 0 && !completedBookClaimed
      ? 'vocab_game'
      : pagesRead > 0 || completedBookClaimed
        ? 'reading'
        : activeSeconds && activeSeconds > 0
          ? 'reading_time'
          : null);

  if (!source) {
    return NextResponse.json(
      { error: 'source, pagesRead, activeSeconds, completedBook, or vocabGameXP required' },
      { status: 400 },
    );
  }

  const dbOffline = isDbOffline();
  let existing: {
    totalXP: number;
    level: number;
    pagesRead: number;
    booksCompleted: number;
    streakDays: number;
    lastReadAt: Date | null;
  };
  if (dbOffline) {
    existing = {
      totalXP: 0,
      level: 1,
      pagesRead: 0,
      booksCompleted: 0,
      streakDays: 0,
      lastReadAt: null,
    };
  } else {
    try {
      existing = await db.userStats.upsert({
        where: statsWhere(owner),
        update: {},
        create: owner.userId
          ? { userId: owner.userId, guestId: null }
          : { guestId: owner.guestId!, userId: null },
      });
    } catch (err) {
      console.error('[/api/xp POST] userStats.upsert(existing) failed:', err);
      existing = {
        totalXP: 0,
        level: 1,
        pagesRead: 0,
        booksCompleted: 0,
        streakDays: 0,
        lastReadAt: null,
      };
    }
  }

  // Baseline level calculated under the current canonical formula so users
  // migrating from the old broken curve don't get bogus "leveledUp" flags.
  const prevCanonicalLevel = calculateLevel(existing.totalXP);
  const now = new Date();

  const buildResponse = (
    updated: typeof existing,
    gained: ReadingXPResult,
    extras: { verifiedPages?: number; cooldownBlocked?: boolean } = {},
  ): NextResponse => {
    const progress = xpProgressToNextLevel(updated.totalXP);
    const payload: XPGainResponse = {
      totalXP: updated.totalXP,
      level: progress.currentLevel,
      levelTitle: progress.levelTitle,
      progressPercentage: progress.progressPercentage,
      xpForCurrentLevel: progress.xpForCurrentLevel,
      xpForNextLevel: progress.xpForNextLevel,
      pagesRead: updated.pagesRead,
      booksCompleted: updated.booksCompleted,
      streakDays: updated.streakDays,
      fatigue: getDailyXPSnapshot(ownerKey, now),
      gained,
      newLevel: progress.currentLevel,
      leveledUp: progress.currentLevel > prevCanonicalLevel,
      ...extras,
    };
    return NextResponse.json(payload, { headers: { 'Cache-Control': 'private, no-store' } });
  };

  // ── 1. Onboarding one-time welcome bonus ─────────────────────────────────
  if (source === 'onboarding') {
    const { grantedXP } = claimOnboardingXP(ownerKey);
    const updated = await applyXPIncrement(owner, dbOffline, existing, { xp: grantedXP });
    return buildResponse(updated, zeroGained({ totalXP: grantedXP }));
  }

  // ── 2. Daily challenge claim (server-validated against today's pool) ─────
  if (source === 'daily_challenge') {
    if (!challengeId) {
      return NextResponse.json({ error: 'challengeId required' }, { status: 400 });
    }
    const { grantedXP, invalid } = claimDailyChallengeXP(ownerKey, challengeId, now);
    if (invalid) {
      return NextResponse.json({ error: 'چالش نامعتبر است.' }, { status: 400 });
    }
    const updated = await applyXPIncrement(owner, dbOffline, existing, { xp: grantedXP });
    return buildResponse(updated, zeroGained({ totalXP: grantedXP }));
  }

  // ── 3. Vocabulary word save (deduplicated + DR-capped) ───────────────────
  if (source === 'vocab_save') {
    if (!word) {
      return NextResponse.json({ error: 'word required' }, { status: 400 });
    }
    const { grantedXP, fatigueStatus } = claimVocabSaveXP(ownerKey, word, now);
    const updated = await applyXPIncrement(owner, dbOffline, existing, { xp: grantedXP });
    return buildResponse(updated, zeroGained({ totalXP: grantedXP, fatigueStatus }));
  }

  // ── 4. Vocabulary mini-games (cooldown + repeat decay + global DR) ───────
  if (source === 'vocab_game') {
    const mode: VocabGameMode = gameMode ?? 'general';
    const result = claimVocabGameXP(ownerKey, mode, vocabGameXP, now);
    const updated = await applyXPIncrement(owner, dbOffline, existing, { xp: result.grantedXP });
    return buildResponse(
      updated,
      zeroGained({
        totalXP: result.grantedXP,
        fatigueMultiplier: result.fatigueMultiplier,
        fatigueStatus: result.fatigueStatus,
      }),
      { cooldownBlocked: result.cooldownBlocked },
    );
  }

  // ── 5. Reading & active reading time (Time × Progress anti-skip synergy) ─
  let bookLevel: BookDifficulty | undefined;
  let bookPageCount: number | undefined;
  let completedBookVerified = false;
  if (bookSlug && !dbOffline) {
    const book = await db.book.findUnique({
      where: { slug: bookSlug },
      select: { pageCount: true, level: true },
    });
    if (book) {
      bookLevel = cefrToDifficulty(book.level || 'B1');
      bookPageCount = book.pageCount;
      if (completedBookClaimed && book.pageCount > 0) {
        const progressRow = await db.readingProgress.findUnique({
          where: owner.userId
            ? { userId_bookSlug: { userId: owner.userId, bookSlug } }
            : { guestId_bookSlug: { guestId: owner.guestId!, bookSlug } },
          select: { currentPage: true },
        });
        // Fix 0-indexed off-by-one: last page index is `pageCount - 1`.
        if (progressRow && progressRow.currentPage >= Math.max(0, book.pageCount - 1)) {
          completedBookVerified = true;
        }
      }
    }
  }

  // Credit active reading seconds with strict wall-clock clamping.
  const credited =
    activeSeconds && activeSeconds > 0
      ? creditActiveReadingTime(ownerKey, bookSlug, activeSeconds, now)
      : { verifiedSeconds: 0, creditedMinutes: 0 };

  const alreadyToday = isSameLocalDay(existing.lastReadAt, now);
  const isFirstReadToday = !alreadyToday;
  const nextStreak = nextStreakDays(existing.streakDays, existing.lastReadAt, now);

  const { gained, verifiedPages, completedGranted } = claimReadingXP({
    identityKey: ownerKey,
    bookSlug,
    bookPageCount,
    bookLevel,
    requestedPages: source === 'reading' ? pagesRead : 0,
    activeMinutes: credited.creditedMinutes,
    streakDays: Math.max(existing.streakDays, nextStreak),
    hasStreak: existing.streakDays > 0 || nextStreak > 0,
    isFirstReadToday,
    completedBookVerified,
    now,
  });

  const didRead = verifiedPages > 0 || credited.creditedMinutes > 0 || completedGranted;
  const updated = await applyXPIncrement(owner, dbOffline, existing, {
    xp: gained.totalXP,
    pages: verifiedPages,
    booksCompleted: completedGranted ? 1 : 0,
    streakDays: didRead ? nextStreak : existing.streakDays,
    lastReadAt: didRead ? now : undefined,
  });

  return buildResponse(updated, gained, { verifiedPages });
}
