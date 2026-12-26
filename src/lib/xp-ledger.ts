/**
 * Server-side XP anti-cheat, diminishing-returns (DR), and active-reading
 * budget ledger.
 *
 * Enforces:
 *   • Time × Progress synergy for reading XP (cannot skip to the middle/end
 *     of a chapter and harvest page XP without active reading time credit).
 *   • Wall-clock upper bound on reading-time heartbeats (cannot spoof 3600s).
 *   • Separate per-channel daily DR budgets (reading, vocab games, vocab saves).
 *   • Per-game-mode repeat decay + 10s cooldown between game submissions.
 *   • Strictly-once-ever guards for book completion and onboarding bonuses.
 *   • Strictly-once-per-day server validation for daily challenge claims.
 *   • Duplicate-word guard so deleting & re-adding words cannot farm XP.
 *
 * NOTE: Bounded in-memory maps (per-process), matching the existing rate-limit
 * and daily-cap pattern. Cross-checks against DB (`Book`, `ReadingProgress`,
 * `UserStats`) are performed by the route handlers.
 */

import {
  ALL_CHALLENGES_DONE_BONUS,
  BOOK_COMPLETION_MIN_PAGE_RATIO,
  BOOK_COMPLETION_MIN_TIME_RATIO,
  CHALLENGE_POOL,
  GAME_XP_COOLDOWN_MS,
  GAME_XP_MAX_PER_ROUND,
  MIN_SECONDS_PER_PAGE,
  ONBOARDING_BONUS_XP,
  READING_DR_BANDS,
  VOCAB_GAME_DR_BANDS,
  VOCAB_SAVE_DR_BANDS,
  VOCAB_SAVE_XP_PER_WORD,
  applyDiminishingReturns,
  calculateReadingXP,
  dateKey,
  getGameModeRepeatMultiplier,
  pickDailyChallenges,
  type BookDifficulty,
  type FatigueStatus,
  type ReadingXPResult,
} from '@/lib/gamification';

export type VocabGameMode = 'quiz' | 'listen' | 'spell' | 'match' | 'sentence' | 'general';

interface DailyLedger {
  day: string;
  readingRawUsed: number;
  vocabGameRawUsed: number;
  vocabGameModeCounts: Map<string, number>;
  vocabSaveRawUsed: number;
  claimedChallenges: Set<string>;
  lastGameClaimAt: number;
  lastHeartbeatAt: number;
  /** Accumulated active reading seconds waiting to back verified page XP. */
  readingTimeCreditSeconds: number;
  /** Fractional seconds carried across heartbeats for time-based XP. */
  uncreditedTimeSeconds: number;
  firstReadClaimed: boolean;
}

interface LifetimeLedger {
  completedBooks: Set<string>;
  onboardingClaimed: boolean;
  /** Highest page index we already awarded XP for, per bookSlug. */
  bookVerifiedPages: Map<string, number>;
  /** Total verified active reading seconds accumulated per bookSlug. */
  bookActiveSeconds: Map<string, number>;
  /** Normalized saved words already rewarded (prevents delete + re-add farm). */
  rewardedWords: Set<string>;
}

const MAX_DAILY_ENTRIES = 10_000;
const MAX_LIFETIME_ENTRIES = 10_000;
const MAX_HEARTBEAT_SECONDS = 120;
const INITIAL_HEARTBEAT_GRACE_MS = 75_000;

const dailyLedgers = new Map<string, DailyLedger>();
const lifetimeLedgers = new Map<string, LifetimeLedger>();

function pruneDaily(today: string) {
  if (dailyLedgers.size <= MAX_DAILY_ENTRIES) return;
  for (const [k, v] of dailyLedgers) {
    if (v.day !== today) dailyLedgers.delete(k);
  }
  if (dailyLedgers.size > MAX_DAILY_ENTRIES) {
    const excess = dailyLedgers.size - MAX_DAILY_ENTRIES;
    let removed = 0;
    for (const k of dailyLedgers.keys()) {
      dailyLedgers.delete(k);
      if (++removed >= excess) break;
    }
  }
}

function getDaily(identityKey: string, now = new Date()): DailyLedger {
  const today = dateKey(now);
  const key = `${identityKey}|${today}`;
  let entry = dailyLedgers.get(key);
  if (!entry || entry.day !== today) {
    pruneDaily(today);
    entry = {
      day: today,
      readingRawUsed: 0,
      vocabGameRawUsed: 0,
      vocabGameModeCounts: new Map(),
      vocabSaveRawUsed: 0,
      claimedChallenges: new Set(),
      lastGameClaimAt: 0,
      lastHeartbeatAt: 0,
      readingTimeCreditSeconds: 0,
      uncreditedTimeSeconds: 0,
      firstReadClaimed: false,
    };
    dailyLedgers.set(key, entry);
  }
  return entry;
}

function getLifetime(identityKey: string): LifetimeLedger {
  let entry = lifetimeLedgers.get(identityKey);
  if (!entry) {
    if (lifetimeLedgers.size >= MAX_LIFETIME_ENTRIES) {
      const firstKey = lifetimeLedgers.keys().next().value;
      if (firstKey !== undefined) lifetimeLedgers.delete(firstKey);
    }
    entry = {
      completedBooks: new Set(),
      onboardingClaimed: false,
      bookVerifiedPages: new Map(),
      bookActiveSeconds: new Map(),
      rewardedWords: new Set(),
    };
    lifetimeLedgers.set(identityKey, entry);
  }
  return entry;
}

/** Snapshot of today's fatigue / DR usage for UI display. */
export interface DailyFatigueSnapshot {
  reading: { usedRaw: number; softCap: number; hardCap: number; status: FatigueStatus };
  vocabGame: { usedRaw: number; softCap: number; hardCap: number; status: FatigueStatus };
  vocabSave: { usedRaw: number; softCap: number; hardCap: number; status: FatigueStatus };
  claimedChallenges: string[];
}

export function getDailyXPSnapshot(identityKey: string, now = new Date()): DailyFatigueSnapshot {
  const d = getDaily(identityKey, now);
  const readDR = applyDiminishingReturns(d.readingRawUsed, 0, READING_DR_BANDS);
  const gameDR = applyDiminishingReturns(d.vocabGameRawUsed, 0, VOCAB_GAME_DR_BANDS);
  const saveDR = applyDiminishingReturns(d.vocabSaveRawUsed, 0, VOCAB_SAVE_DR_BANDS);
  return {
    reading: {
      usedRaw: d.readingRawUsed,
      softCap: readDR.dailySoftCap,
      hardCap: readDR.dailyHardCap,
      status: readDR.status,
    },
    vocabGame: {
      usedRaw: d.vocabGameRawUsed,
      softCap: gameDR.dailySoftCap,
      hardCap: gameDR.dailyHardCap,
      status: gameDR.status,
    },
    vocabSave: {
      usedRaw: d.vocabSaveRawUsed,
      softCap: saveDR.dailySoftCap,
      hardCap: saveDR.dailyHardCap,
      status: saveDR.status,
    },
    claimedChallenges: Array.from(d.claimedChallenges),
  };
}

/**
 * Credit active reading time with strict wall-clock clamping so a client
 * cannot claim 3600s of reading in a single second.
 */
export function creditActiveReadingTime(
  identityKey: string,
  bookSlug: string | undefined,
  requestedSeconds: number,
  now = new Date(),
): { verifiedSeconds: number; creditedMinutes: number } {
  const d = getDaily(identityKey, now);
  const life = getLifetime(identityKey);
  const nowMs = now.getTime();
  const safeReq = Math.max(0, Math.min(MAX_HEARTBEAT_SECONDS, Math.floor(requestedSeconds || 0)));
  if (safeReq <= 0) return { verifiedSeconds: 0, creditedMinutes: 0 };

  // Allow up to INITIAL_HEARTBEAT_GRACE_MS on the very first heartbeat of the day.
  const wallElapsedMs =
    d.lastHeartbeatAt > 0 ? Math.max(0, nowMs - d.lastHeartbeatAt) : INITIAL_HEARTBEAT_GRACE_MS;
  const wallMaxSeconds = Math.floor((wallElapsedMs + 5_000) / 1000); // +5s network jitter tolerance
  const verifiedSeconds = Math.min(safeReq, MAX_HEARTBEAT_SECONDS, wallMaxSeconds);
  if (verifiedSeconds <= 0) return { verifiedSeconds: 0, creditedMinutes: 0 };

  d.lastHeartbeatAt = nowMs;
  // Cap unspent page-verification credit bank at 30 minutes to prevent hoarding across long idle gaps.
  d.readingTimeCreditSeconds = Math.min(1800, d.readingTimeCreditSeconds + verifiedSeconds);
  d.uncreditedTimeSeconds += verifiedSeconds;
  if (bookSlug) {
    life.bookActiveSeconds.set(
      bookSlug,
      (life.bookActiveSeconds.get(bookSlug) ?? 0) + verifiedSeconds,
    );
  }

  const wholeMinutes = Math.floor(d.uncreditedTimeSeconds / 60);
  if (wholeMinutes > 0) {
    d.uncreditedTimeSeconds -= wholeMinutes * 60;
  }
  return { verifiedSeconds, creditedMinutes: wholeMinutes };
}

/**
 * Verify whether a user actually earned the book completion bonus:
 *   • Strictly once per bookSlug per identity (lifetime).
 *   • Must have either >= 40% of minimum expected reading time on the book
 *     OR >= 60% verified pages on the book.
 *     (Short books with pageCount <= 2 require >= 10 seconds.)
 */
export function canClaimBookCompletion(
  identityKey: string,
  bookSlug: string,
  bookPageCount: number,
): boolean {
  const life = getLifetime(identityKey);
  if (life.completedBooks.has(bookSlug)) return false;

  const safePages = Math.max(1, bookPageCount || 1);
  const activeSecs = life.bookActiveSeconds.get(bookSlug) ?? 0;
  const verifiedPages = life.bookVerifiedPages.get(bookSlug) ?? 0;

  const minTimeRequired = Math.max(
    10,
    Math.floor(safePages * MIN_SECONDS_PER_PAGE * BOOK_COMPLETION_MIN_TIME_RATIO),
  );
  const minPagesRequired = Math.max(1, Math.floor(safePages * BOOK_COMPLETION_MIN_PAGE_RATIO));

  return activeSecs >= minTimeRequired || verifiedPages >= minPagesRequired;
}

/**
 * Compute and record reading XP (combining verified pages + active minutes +
 * optional book completion). Enforces anti-skip page budgets and daily DR.
 */
export function claimReadingXP(params: {
  identityKey: string;
  bookSlug?: string;
  bookPageCount?: number;
  bookLevel?: BookDifficulty;
  requestedPages: number;
  activeMinutes: number;
  streakDays: number;
  hasStreak: boolean;
  isFirstReadToday: boolean;
  completedBookVerified: boolean;
  now?: Date;
}): { gained: ReadingXPResult; verifiedPages: number; completedGranted: boolean } {
  const now = params.now ?? new Date();
  const d = getDaily(params.identityKey, now);
  const life = getLifetime(params.identityKey);

  // Anti-skip: only allow as many newly-read pages as active reading time supports.
  const safeReqPages = Math.max(0, Math.floor(params.requestedPages || 0));
  const maxPagesByTime = Math.floor(d.readingTimeCreditSeconds / MIN_SECONDS_PER_PAGE);
  const verifiedPages = Math.min(safeReqPages, maxPagesByTime);
  if (verifiedPages > 0) {
    d.readingTimeCreditSeconds = Math.max(
      0,
      d.readingTimeCreditSeconds - verifiedPages * MIN_SECONDS_PER_PAGE,
    );
    if (params.bookSlug) {
      life.bookVerifiedPages.set(
        params.bookSlug,
        (life.bookVerifiedPages.get(params.bookSlug) ?? 0) + verifiedPages,
      );
    }
  }

  let completedGranted = false;
  if (
    params.completedBookVerified &&
    params.bookSlug &&
    canClaimBookCompletion(params.identityKey, params.bookSlug, params.bookPageCount ?? 1)
  ) {
    life.completedBooks.add(params.bookSlug);
    completedGranted = true;
  }

  const firstRead =
    params.isFirstReadToday &&
    !d.firstReadClaimed &&
    (verifiedPages > 0 || params.activeMinutes > 0);
  if (firstRead) {
    d.firstReadClaimed = true;
  }

  const gained = calculateReadingXP({
    pagesRead: verifiedPages,
    activeMinutes: params.activeMinutes,
    hasStreak: params.hasStreak,
    streakDays: params.streakDays,
    completedBook: completedGranted,
    bookPageCount: params.bookPageCount,
    bookLevel: params.bookLevel,
    isFirstReadToday: firstRead,
    alreadyReadRawToday: d.readingRawUsed,
  });

  // Advance the daily raw reading XP meter (page + time raw contribution).
  d.readingRawUsed += (gained.baseXP || 0) + (gained.timeXP || 0);

  return { gained, verifiedPages, completedGranted };
}

/**
 * Claim XP for a completed vocabulary mini-game round.
 * Enforces cooldown (10s), per-round cap (60), per-mode repeat decay, and global DR.
 */
export function claimVocabGameXP(
  identityKey: string,
  mode: VocabGameMode,
  requestedXP: number,
  now = new Date(),
): {
  grantedXP: number;
  fatigueStatus: FatigueStatus;
  fatigueMultiplier: number;
  cooldownBlocked: boolean;
} {
  const d = getDaily(identityKey, now);
  const nowMs = now.getTime();

  // Enforce cooldown between game XP awards (anti-script spam).
  if (d.lastGameClaimAt > 0 && nowMs - d.lastGameClaimAt < GAME_XP_COOLDOWN_MS) {
    const cur = applyDiminishingReturns(d.vocabGameRawUsed, 0, VOCAB_GAME_DR_BANDS);
    return {
      grantedXP: 0,
      fatigueStatus: cur.status,
      fatigueMultiplier: cur.effectiveMultiplier,
      cooldownBlocked: true,
    };
  }

  const bounded = Math.max(0, Math.min(GAME_XP_MAX_PER_ROUND, Math.floor(requestedXP || 0)));
  if (bounded <= 0) {
    const cur = applyDiminishingReturns(d.vocabGameRawUsed, 0, VOCAB_GAME_DR_BANDS);
    return {
      grantedXP: 0,
      fatigueStatus: cur.status,
      fatigueMultiplier: cur.effectiveMultiplier,
      cooldownBlocked: false,
    };
  }

  const nextModeCount = (d.vocabGameModeCounts.get(mode) ?? 0) + 1;
  d.vocabGameModeCounts.set(mode, nextModeCount);
  d.lastGameClaimAt = nowMs;

  const modeMult = getGameModeRepeatMultiplier(nextModeCount);
  const afterModeDecay = Math.round(bounded * modeMult);

  const dr = applyDiminishingReturns(d.vocabGameRawUsed, afterModeDecay, VOCAB_GAME_DR_BANDS);
  d.vocabGameRawUsed = dr.nextUsedRaw;

  return {
    grantedXP: dr.grantedXP,
    fatigueStatus: dr.status,
    fatigueMultiplier: dr.effectiveMultiplier * modeMult,
    cooldownBlocked: false,
  };
}

/**
 * Claim XP for saving a new vocabulary word (deduplicated + DR-capped).
 */
export function claimVocabSaveXP(
  identityKey: string,
  word: string,
  now = new Date(),
): { grantedXP: number; fatigueStatus: FatigueStatus; duplicate: boolean } {
  const normalized = (word || '').trim().toLowerCase();
  if (!normalized) {
    const cur = applyDiminishingReturns(0, 0, VOCAB_SAVE_DR_BANDS);
    return { grantedXP: 0, fatigueStatus: cur.status, duplicate: false };
  }

  const life = getLifetime(identityKey);
  const d = getDaily(identityKey, now);

  if (life.rewardedWords.has(normalized)) {
    const cur = applyDiminishingReturns(d.vocabSaveRawUsed, 0, VOCAB_SAVE_DR_BANDS);
    return { grantedXP: 0, fatigueStatus: cur.status, duplicate: true };
  }

  life.rewardedWords.add(normalized);
  const dr = applyDiminishingReturns(
    d.vocabSaveRawUsed,
    VOCAB_SAVE_XP_PER_WORD,
    VOCAB_SAVE_DR_BANDS,
  );
  d.vocabSaveRawUsed = dr.nextUsedRaw;
  return { grantedXP: dr.grantedXP, fatigueStatus: dr.status, duplicate: false };
}

/**
 * Claim XP for completing one of today's 3 daily challenges (or the all-done bonus).
 * Server-validates that the challenge is actually active today and not yet claimed.
 */
export function claimDailyChallengeXP(
  identityKey: string,
  challengeId: string,
  now = new Date(),
): { grantedXP: number; alreadyClaimed: boolean; invalid: boolean } {
  const d = getDaily(identityKey, now);
  const todayPicks = pickDailyChallenges(now);

  if (challengeId === '__bonus__') {
    if (d.claimedChallenges.has('__bonus__')) {
      return { grantedXP: 0, alreadyClaimed: true, invalid: false };
    }
    const allClaimed = todayPicks.every((c) => d.claimedChallenges.has(c.id));
    if (!allClaimed) {
      return { grantedXP: 0, alreadyClaimed: false, invalid: true };
    }
    d.claimedChallenges.add('__bonus__');
    return { grantedXP: ALL_CHALLENGES_DONE_BONUS, alreadyClaimed: false, invalid: false };
  }

  const def =
    todayPicks.find((c) => c.id === challengeId) ??
    CHALLENGE_POOL.find((c) => c.id === challengeId && todayPicks.some((p) => p.id === c.id));
  if (!def) {
    return { grantedXP: 0, alreadyClaimed: false, invalid: true };
  }
  if (d.claimedChallenges.has(def.id)) {
    return { grantedXP: 0, alreadyClaimed: true, invalid: false };
  }
  d.claimedChallenges.add(def.id);
  return { grantedXP: def.reward, alreadyClaimed: false, invalid: false };
}

/**
 * Claim the one-time onboarding welcome bonus (strictly once per identity ever).
 */
export function claimOnboardingXP(identityKey: string): {
  grantedXP: number;
  alreadyClaimed: boolean;
} {
  const life = getLifetime(identityKey);
  if (life.onboardingClaimed) {
    return { grantedXP: 0, alreadyClaimed: true };
  }
  life.onboardingClaimed = true;
  return { grantedXP: ONBOARDING_BONUS_XP, alreadyClaimed: false };
}

/** Test-only helper to reset in-memory ledgers between test cases. */
export function __resetXPLedgerForTests(): void {
  dailyLedgers.clear();
  lifetimeLedgers.clear();
}
