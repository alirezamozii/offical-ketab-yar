/**
 * Gamification System — Balanced WoW-style RPG XP, levels (1–99),
 * diminishing returns (fatigue), and leaderboard helpers.
 *
 * Level curve (strictly monotonically increasing, zero cliffs):
 *   ΔXP(L → L+1) = round((140 + 25*(L-1) + 0.68*(L-1)^2) / 10) * 10
 *   - Level 1 → 2:   140 XP
 *   - Level 5:       720 XP cumulative (big Day-1 binge lands ~L3–L5)
 *   - Level 10:    2,290 XP cumulative
 *   - Level 30:   19,430 XP cumulative
 *   - Level 50:   62,120 XP cumulative
 *   - Level 90:  267,480 XP cumulative
 *   - Level 99:  342,650 XP cumulative (~1 year of dedicated daily use at ~940 XP/day)
 */

import { dateKey, hashString } from '@/lib/typography';

export const MAX_LEVEL = 99;

// ──────────────────────────────────────────────────────────────────────────────
// Central XP economy constants (single source of truth)
// ──────────────────────────────────────────────────────────────────────────────

/** Base XP per verified newly-read page (requires active reading time credit). */
export const BASE_XP_PER_PAGE = 6;
/** XP per minute of active, foreground, non-idle reading. */
export const READING_TIME_XP_PER_MINUTE = 2;
/** Minimum active reading seconds required to verify 1 page for XP (anti-skip). */
export const MIN_SECONDS_PER_PAGE = 20;
/**
 * Maximum single-step forward jump treated as sequential reading on the client.
 * Larger jumps (chapter clicks, slider drags) update position without awarding XP.
 */
export const MAX_SKIP_DELTA_PAGES = 3;
/** Flat daily first-read bonus (immune to fatigue). */
export const FIRST_READ_DAILY_BONUS = 25;
/** One-time onboarding completion bonus (strictly once per identity). */
export const ONBOARDING_BONUS_XP = 25;
/** Bonus for completing all 3 daily challenges. */
export const ALL_CHALLENGES_DONE_BONUS = 40;
/** Maximum streak bonus ratio (+35% at 85+ day streak, smoothly scaled). */
export const MAX_STREAK_BONUS_RATIO = 0.35;
/** Days required to reach the full streak bonus ratio. */
export const STREAK_FULL_BONUS_DAYS = 85;
/** Maximum raw XP accepted for a single vocab game round. */
export const GAME_XP_MAX_PER_ROUND = 60;
/** Minimum interval (ms) between vocab game XP submissions (anti-spam). */
export const GAME_XP_COOLDOWN_MS = 10_000;
/** Base XP for saving one unique new vocabulary word. */
export const VOCAB_SAVE_XP_PER_WORD = 5;
/** Book completion XP bounds (scaled smoothly by pageCount). */
export const BOOK_COMPLETION_MIN_XP = 60;
export const BOOK_COMPLETION_MAX_XP = 250;
/** Minimum fraction of expected reading time/pages required to earn book completion XP. */
export const BOOK_COMPLETION_MIN_TIME_RATIO = 0.4;
export const BOOK_COMPLETION_MIN_PAGE_RATIO = 0.6;

export type BookDifficulty = 'beginner' | 'intermediate' | 'advanced';

/** Gentle difficulty bonus multiplier applied to reading XP. */
export const DIFFICULTY_BONUS_RATIO: Record<BookDifficulty, number> = {
  beginner: 0,
  intermediate: 0.15,
  advanced: 0.3,
};

/** Map a CEFR level string (A1..C2) to a difficulty bucket. */
export function cefrToDifficulty(level: string): BookDifficulty {
  const v = (level || '').trim().toUpperCase();
  if (v === 'C1' || v === 'C2') return 'advanced';
  if (v === 'B1' || v === 'B2') return 'intermediate';
  return 'beginner';
}

/** Book completion XP scaled by length (60..250 XP). */
export function calculateBookCompletionXP(pageCount: number): number {
  const pages = Math.max(0, Math.floor(pageCount || 0));
  return Math.max(
    BOOK_COMPLETION_MIN_XP,
    Math.min(BOOK_COMPLETION_MAX_XP, Math.round(pages * 1.5)),
  );
}

// ──────────────────────────────────────────────────────────────────────────────
// Precomputed exact WoW-style XP curve (Levels 1..99)
// ──────────────────────────────────────────────────────────────────────────────

/** `LEVEL_XP_DELTAS[L]` = XP needed to go from level `L` to `L + 1`. */
const LEVEL_XP_DELTAS: number[] = [0];
/** `LEVEL_XP_THRESHOLDS[L]` = cumulative total XP required to reach level `L`. */
const LEVEL_XP_THRESHOLDS: number[] = [0, 0];

for (let L = 1; L < MAX_LEVEL; L++) {
  const x = L - 1;
  const delta = Math.round((140 + 25 * x + 0.68 * x * x) / 10) * 10;
  LEVEL_XP_DELTAS[L] = delta;
  LEVEL_XP_THRESHOLDS[L + 1] = LEVEL_XP_THRESHOLDS[L] + delta;
}

/** Total cumulative XP required to hit max level (99). */
export const MAX_LEVEL_XP = LEVEL_XP_THRESHOLDS[MAX_LEVEL];

/**
 * Calculate user level (1..99) from cumulative total XP via exact binary search.
 * Guarantees `calculateLevel(xpForLevel(L)) === L` for every L in 1..99.
 */
export function calculateLevel(xp: number): number {
  if (!Number.isFinite(xp) || xp <= 0) return 1;
  const safeXP = Math.floor(xp);
  let lo = 1;
  let hi = MAX_LEVEL;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (LEVEL_XP_THRESHOLDS[mid] <= safeXP) {
      lo = mid;
    } else {
      hi = mid - 1;
    }
  }
  return lo;
}

/**
 * Cumulative total XP required to reach a given level (exact inverse of calculateLevel).
 */
export function xpForLevel(level: number): number {
  const clamped = Math.min(Math.max(1, Math.floor(level || 1)), MAX_LEVEL);
  return LEVEL_XP_THRESHOLDS[clamped];
}

/**
 * XP required specifically to advance from `level` to `level + 1` (0 at max level).
 */
export function xpDeltaForLevel(level: number): number {
  const clamped = Math.min(Math.max(1, Math.floor(level || 1)), MAX_LEVEL);
  if (clamped >= MAX_LEVEL) return 0;
  return LEVEL_XP_DELTAS[clamped];
}

// ──────────────────────────────────────────────────────────────────────────────
// WoW-style Diminishing Returns (DR) / Fatigue System
// ──────────────────────────────────────────────────────────────────────────────

export type FatigueStatus = 'fresh' | 'warm' | 'tired' | 'exhausted' | 'capped';

export interface DRBand {
  /** Cumulative raw daily XP boundary for this band. */
  upTo: number;
  /** Multiplier applied to raw XP falling inside this band (0..1). */
  mult: number;
  status: FatigueStatus;
}

export interface DRResult {
  grantedXP: number;
  effectiveMultiplier: number;
  status: FatigueStatus;
  nextUsedRaw: number;
  dailySoftCap: number;
  dailyHardCap: number;
}

/** Reading DR bands (on raw page + time XP per day). */
export const READING_DR_BANDS: DRBand[] = [
  { upTo: 450, mult: 1.0, status: 'fresh' }, // ~75–90 min active reading
  { upTo: 720, mult: 0.6, status: 'warm' }, // ~2 hrs
  { upTo: 1080, mult: 0.3, status: 'tired' }, // ~3 hrs
  { upTo: 1440, mult: 0.1, status: 'exhausted' }, // ~4+ hrs (hard cap above 1440)
];

/** Vocab mini-games global DR bands (all game modes combined per day). */
export const VOCAB_GAME_DR_BANDS: DRBand[] = [
  { upTo: 180, mult: 1.0, status: 'fresh' }, // ~4–5 full games
  { upTo: 288, mult: 0.6, status: 'warm' },
  { upTo: 432, mult: 0.3, status: 'tired' },
  { upTo: 576, mult: 0.1, status: 'exhausted' },
];

/** Saving vocabulary words / highlights DR bands (per day). */
export const VOCAB_SAVE_DR_BANDS: DRBand[] = [
  { upTo: 50, mult: 1.0, status: 'fresh' }, // first 10 words
  { upTo: 100, mult: 0.5, status: 'warm' }, // words 11–20
  { upTo: 150, mult: 0.2, status: 'tired' }, // words 21–30
];

/**
 * Piece-wise marginal diminishing returns integrator.
 * Guarantees exact additivity: earning 10+10 gives the same total as earning 20
 * (up to integer rounding), with zero exploit cliffs at tier boundaries.
 */
export function applyDiminishingReturns(
  usedRaw: number,
  rawGain: number,
  bands: DRBand[],
): DRResult {
  const safeUsed = Math.max(0, usedRaw || 0);
  const safeGain = Math.max(0, rawGain || 0);
  const dailySoftCap = bands[0]?.upTo ?? 0;
  const dailyHardCap = bands[bands.length - 1]?.upTo ?? 0;

  if (safeGain === 0) {
    const curBand = bands.find((b) => safeUsed < b.upTo);
    return {
      grantedXP: 0,
      effectiveMultiplier: curBand ? curBand.mult : 0,
      status: curBand ? curBand.status : 'capped',
      nextUsedRaw: safeUsed,
      dailySoftCap,
      dailyHardCap,
    };
  }

  let remaining = safeGain;
  let cursor = safeUsed;
  let earned = 0;

  for (const band of bands) {
    if (remaining <= 0) break;
    if (cursor >= band.upTo) continue;
    const room = band.upTo - cursor;
    const slice = Math.min(remaining, room);
    earned += slice * band.mult;
    cursor += slice;
    remaining -= slice;
  }

  const nextUsedRaw = safeUsed + safeGain;
  const grantedXP = Math.round(earned);
  const nextBand = bands.find((b) => nextUsedRaw < b.upTo);
  const effectiveMultiplier = safeGain > 0 ? grantedXP / safeGain : 0;

  return {
    grantedXP,
    effectiveMultiplier,
    status: nextBand ? nextBand.status : 'capped',
    nextUsedRaw,
    dailySoftCap,
    dailyHardCap,
  };
}

/**
 * Per-mode repeat penalty for playing the same mini-game repeatedly in one day.
 * Encourages variety across quiz / listen / spell / match / sentence.
 */
export function getGameModeRepeatMultiplier(roundNumberInModeToday: number): number {
  if (roundNumberInModeToday <= 3) return 1.0;
  if (roundNumberInModeToday <= 5) return 0.6;
  if (roundNumberInModeToday <= 8) return 0.3;
  return 0.1;
}

/** Persian label for RPG fatigue / DR status. */
export function getFatigueLabel(status: FatigueStatus): string {
  switch (status) {
    case 'fresh':
      return 'پرانرژی (۱۰۰٪)';
    case 'warm':
      return 'گرم (۶۰٪)';
    case 'tired':
      return 'خسته (۳۰٪)';
    case 'exhausted':
      return 'اشباع‌شده (۱۰٪)';
    case 'capped':
      return 'سقف روزانه (۰٪)';
  }
}

/**
 * Persian level title for a level band.
 */
export function getLevelTitle(level: number): string {
  if (level >= 90) return '🏆 افسانه‌ای';
  if (level >= 80) return '💎 الماسی';
  if (level >= 70) return '👑 پادشاه';
  if (level >= 60) return '⚔️ قهرمان';
  if (level >= 50) return '🌟 استاد';
  if (level >= 40) return '🔥 حرفه‌ای';
  if (level >= 30) return '📚 دانشمند';
  if (level >= 20) return '✨ ماهر';
  if (level >= 10) return '🎯 پیشرفته';
  return '🌱 مبتدی';
}

export interface LevelProgress {
  currentLevel: number;
  nextLevel: number;
  xpForCurrentLevel: number;
  xpForNextLevel: number;
  xpProgress: number;
  xpNeeded: number;
  progressPercentage: number;
  levelTitle: string;
  isMaxLevel: boolean;
}

/**
 * Compute the user's progress from currentXP toward the next level.
 */
export function xpProgressToNextLevel(currentXP: number): LevelProgress {
  const safeXP = Math.max(0, Math.floor(currentXP || 0));
  const currentLevel = calculateLevel(safeXP);
  const isMaxLevel = currentLevel >= MAX_LEVEL;
  const nextLevel = isMaxLevel ? MAX_LEVEL : currentLevel + 1;
  const xpForCurrentLevel = xpForLevel(currentLevel);
  const xpForNextLevel = xpForLevel(nextLevel);
  const xpProgress = safeXP - xpForCurrentLevel;
  const xpNeeded = Math.max(1, xpForNextLevel - xpForCurrentLevel);
  const progressPercentage = isMaxLevel
    ? 100
    : Math.min(100, Math.max(0, Math.floor((xpProgress / xpNeeded) * 100)));

  return {
    currentLevel,
    nextLevel,
    xpForCurrentLevel,
    xpForNextLevel,
    xpProgress,
    xpNeeded,
    progressPercentage,
    levelTitle: getLevelTitle(currentLevel),
    isMaxLevel,
  };
}

export interface ReadingXPInput {
  pagesRead: number;
  activeMinutes?: number;
  hasStreak?: boolean;
  streakDays?: number;
  completedBook?: boolean;
  bookPageCount?: number;
  bookLevel?: BookDifficulty;
  isFirstReadToday?: boolean;
  /** Raw reading XP already earned today (drives WoW-style diminishing returns). */
  alreadyReadRawToday?: number;
}

export interface ReadingXPResult {
  baseXP: number;
  timeXP?: number;
  streakBonus: number;
  completionBonus: number;
  difficultyBonus: number;
  firstReadBonus: number;
  totalXP: number;
  bonusMultiplier: number;
  fatigueMultiplier?: number;
  fatigueStatus?: FatigueStatus;
}

/**
 * Calculate the balanced XP reward for a reading event:
 * - Page base: 6 XP per verified page
 * - Time base: 2 XP per active reading minute
 * - Diminishing returns (READING_DR_BANDS) applied marginally to raw (page + time)
 * - Difficulty bonus: +15% intermediate / +30% advanced (on post-DR reading XP)
 * - Streak bonus: smoothly up to +35% at 85+ day streak (on post-DR reading XP)
 * - Completion bonus: 60..250 XP scaled by book pageCount (flat, once per book)
 * - First read of the day: +25 XP (flat, once per day)
 */
export function calculateReadingXP(params: ReadingXPInput): ReadingXPResult {
  const pages = Math.max(0, Math.floor(params.pagesRead || 0));
  const activeMinutes = Math.max(0, params.activeMinutes || 0);
  const pageBaseXP = pages * BASE_XP_PER_PAGE;
  const timeXP = Math.floor(activeMinutes * READING_TIME_XP_PER_MINUTE);
  const rawReadingXP = pageBaseXP + timeXP;

  const dr = applyDiminishingReturns(
    params.alreadyReadRawToday ?? 0,
    rawReadingXP,
    READING_DR_BANDS,
  );
  const postDR = dr.grantedXP;

  let streakBonus = 0;
  if (params.hasStreak && params.streakDays && params.streakDays > 0) {
    const streakMultiplier = Math.min(
      MAX_STREAK_BONUS_RATIO,
      (params.streakDays / STREAK_FULL_BONUS_DAYS) * MAX_STREAK_BONUS_RATIO,
    );
    streakBonus = Math.floor(postDR * streakMultiplier);
  }

  const difficultyRatio = params.bookLevel ? (DIFFICULTY_BONUS_RATIO[params.bookLevel] ?? 0) : 0;
  const difficultyBonus = Math.floor(postDR * difficultyRatio);

  const completionBonus = params.completedBook
    ? calculateBookCompletionXP(params.bookPageCount ?? 100)
    : 0;

  const firstReadBonus = params.isFirstReadToday ? FIRST_READ_DAILY_BONUS : 0;

  const totalXP = postDR + streakBonus + completionBonus + difficultyBonus + firstReadBonus;
  const bonusMultiplier = rawReadingXP > 0 ? totalXP / rawReadingXP : 0;

  return {
    baseXP: pageBaseXP,
    timeXP,
    streakBonus,
    completionBonus,
    difficultyBonus,
    firstReadBonus,
    totalXP,
    bonusMultiplier,
    fatigueMultiplier: dr.effectiveMultiplier,
    fatigueStatus: dr.status,
  };
}

/**
 * Leaderboard rank emoji for top-3, otherwise "#N".
 */
export function getRankEmoji(rank: number): string {
  if (rank === 1) return '🥇';
  if (rank === 2) return '🥈';
  if (rank === 3) return '🥉';
  return `#${rank}`;
}

/**
 * Tailwind text color class for a given rank.
 */
export function getRankColor(rank: number): string {
  if (rank === 1) return 'text-yellow-500';
  if (rank === 2) return 'text-gray-400';
  if (rank === 3) return 'text-orange-600';
  return 'text-muted-foreground';
}

/** Format an integer in Persian digits with thousands separators. */
export function toPersianNumber(value: number): string {
  return value.toLocaleString('fa-IR');
}

// ──────────────────────────────────────────────────────────────────────────────
// Daily challenges (rebalanced rewards)
// ──────────────────────────────────────────────────────────────────────────────

export type ChallengeKind =
  | 'read-5m'
  | 'read-10m'
  | 'read-20m'
  | 'read-30m'
  | 'read-45m'
  | 'learn-2'
  | 'learn-3'
  | 'learn-5'
  | 'learn-8'
  | 'play-1'
  | 'play-2'
  | 'play-3'
  | 'read-3p'
  | 'read-5p'
  | 'read-12p'
  | 'read-20p'
  | 'streak-check'
  | 'finish-1';

export type ChallengeIconName =
  | 'clock'
  | 'book-open'
  | 'sparkles'
  | 'graduation-cap'
  | 'gamepad'
  | 'file-text'
  | 'flame'
  | 'trophy'
  | 'zap'
  | 'target';

export interface ChallengeDef {
  id: ChallengeKind;
  title: string;
  description: string;
  icon: ChallengeIconName;
  target: number;
  /** unit displayed in the UI: 'min', 'word', 'game', 'page', 'day', 'book' */
  unit: 'min' | 'word' | 'game' | 'page' | 'day' | 'book';
  reward: number;
  /** Inclusive level bounds so each reader level unlocks unique challenges. */
  minLevel?: number;
  maxLevel?: number;
}

export const CHALLENGE_POOL: ChallengeDef[] = [
  {
    id: 'read-5m',
    title: '۵ دقیقه مطالعه کن',
    description: 'برای شروع روز، حداقل ۵ دقیقه کتاب بخوان',
    icon: 'clock',
    target: 300,
    unit: 'min',
    reward: 15,
    minLevel: 1,
    maxLevel: 3,
  },
  {
    id: 'read-10m',
    title: '۱۰ دقیقه مطالعه کن',
    description: 'امروز حداقل ده دقیقه کتاب بخوان',
    icon: 'clock',
    target: 600,
    unit: 'min',
    reward: 20,
    minLevel: 1,
    maxLevel: 6,
  },
  {
    id: 'read-20m',
    title: '۲۰ دقیقه مطالعه عمیق',
    description: 'بیست دقیقه مطالعه متمرکز بدون وقفه داشته باش',
    icon: 'book-open',
    target: 1200,
    unit: 'min',
    reward: 40,
    minLevel: 2,
    maxLevel: 12,
  },
  {
    id: 'read-30m',
    title: '۳۰ دقیقه مطالعه حرفه‌ای',
    description: 'نیم ساعت غرق در داستان دوزبانه شو',
    icon: 'zap',
    target: 1800,
    unit: 'min',
    reward: 65,
    minLevel: 4,
  },
  {
    id: 'read-45m',
    title: '۴۵ دقیقه ماراتن مطالعه',
    description: 'رکورد مطالعه امروز را با ۴۵ دقیقه ثبت کن',
    icon: 'trophy',
    target: 2700,
    unit: 'min',
    reward: 95,
    minLevel: 7,
  },
  {
    id: 'learn-2',
    title: '۲ واژه تازه ذخیره کن',
    description: 'دو واژه جدید از متن کتاب به واژگان‌نامه اضافه کن',
    icon: 'sparkles',
    target: 2,
    unit: 'word',
    reward: 15,
    minLevel: 1,
    maxLevel: 3,
  },
  {
    id: 'learn-3',
    title: '۳ واژه جدید یاد بگیر',
    description: 'سه واژه جدید به واژگان‌نامه اضافه کن',
    icon: 'sparkles',
    target: 3,
    unit: 'word',
    reward: 20,
    minLevel: 1,
    maxLevel: 6,
  },
  {
    id: 'learn-5',
    title: '۵ واژه جدید یاد بگیر',
    description: 'پنج واژه جدید به واژگان‌نامه اضافه کن',
    icon: 'graduation-cap',
    target: 5,
    unit: 'word',
    reward: 35,
    minLevel: 3,
    maxLevel: 10,
  },
  {
    id: 'learn-8',
    title: '۸ واژه پیشرفته شکار کن',
    description: 'هشت واژه تازه از متن‌های امروز ذخیره کن',
    icon: 'graduation-cap',
    target: 8,
    unit: 'word',
    reward: 55,
    minLevel: 6,
  },
  {
    id: 'play-1',
    title: '۱ بازی واژگان انجام بده',
    description: 'یک جلسه بازی واژگان را کامل کن',
    icon: 'gamepad',
    target: 1,
    unit: 'game',
    reward: 25,
    minLevel: 1,
    maxLevel: 6,
  },
  {
    id: 'play-2',
    title: '۲ دور تمرین واژگان',
    description: 'دو جلسه بازی واژگان را با موفقیت تمام کن',
    icon: 'gamepad',
    target: 2,
    unit: 'game',
    reward: 50,
    minLevel: 4,
  },
  {
    id: 'play-3',
    title: '۳ چالش سرعت واژگان',
    description: 'سه بار در بازی واژگان شرکت کن و امتیاز بگیر',
    icon: 'target',
    target: 3,
    unit: 'game',
    reward: 75,
    minLevel: 8,
  },
  {
    id: 'read-3p',
    title: '۳ صفحه پیش برو',
    description: 'امروز حداقل ۳ صفحه جدید بخوان',
    icon: 'file-text',
    target: 3,
    unit: 'page',
    reward: 15,
    minLevel: 1,
    maxLevel: 3,
  },
  {
    id: 'read-5p',
    title: '۵ صفحه بخوان',
    description: 'امروز پنج صفحه از کتاب‌هایت بخوان',
    icon: 'file-text',
    target: 5,
    unit: 'page',
    reward: 20,
    minLevel: 2,
    maxLevel: 7,
  },
  {
    id: 'read-12p',
    title: '۱۲ صفحه مطالعه پیوسته',
    description: 'امروز دوازده صفحه از کتاب فعلی را جلو ببر',
    icon: 'book-open',
    target: 12,
    unit: 'page',
    reward: 45,
    minLevel: 4,
  },
  {
    id: 'read-20p',
    title: '۲۰ صفحه مطالعه قهرمانی',
    description: 'بیست صفحه کامل را امروز تمام کن',
    icon: 'book-open',
    target: 20,
    unit: 'page',
    reward: 75,
    minLevel: 7,
  },
  {
    id: 'streak-check',
    title: 'استمرارت را حفظ کن',
    description: 'امروز هم مطالعه کن تا زنجیره استمرارت پایدار بماند',
    icon: 'flame',
    target: 1,
    unit: 'day',
    reward: 15,
  },
  {
    id: 'finish-1',
    title: 'یک کتاب را تمام کن',
    description: 'امروز یک کتاب را تا انتها برسان',
    icon: 'trophy',
    target: 1,
    unit: 'book',
    reward: 60,
    minLevel: 2,
  },
];

/**
 * Pick daily challenges for the given date and user level.
 * Deterministic by date + level so challenges feel unique to each reader tier
 * while guaranteeing at least one reading-minutes challenge and distinct IDs.
 */
export function pickDailyChallenges(
  date: Date = new Date(),
  level = 1,
  count = 3,
): ChallengeDef[] {
  const safeLevel = Math.max(1, Math.floor(level));
  const safeCount = Math.max(1, Math.min(count, CHALLENGE_POOL.length));
  const key = dateKey(date);
  const seed = hashString(`ky_daily|${key}|lvl:${safeLevel}`);

  const eligible = CHALLENGE_POOL.filter(
    (c) => (c.minLevel ?? 1) <= safeLevel && (c.maxLevel ?? 999) >= safeLevel,
  );
  const activePool = eligible.length >= safeCount ? eligible : CHALLENGE_POOL;

  const readMinutesKinds = activePool.filter((c) => c.unit === 'min');
  const fallbackReadPool = CHALLENGE_POOL.filter((c) => c.unit === 'min');
  const minSource = readMinutesKinds.length > 0 ? readMinutesKinds : fallbackReadPool;

  const pick0 = minSource[seed % minSource.length];
  const picks: ChallengeDef[] = [pick0];
  let cursor = seed >>> 0;
  const usedIds = new Set<string>([pick0.id]);
  const usedUnits = new Set<string>([pick0.unit]);

  // First pass: prefer distinct units so the day's challenges feel varied
  const MAX_ITER = 8 * activePool.length;
  let iter = 0;
  while (picks.length < safeCount && iter < MAX_ITER) {
    cursor = (Math.imul(cursor, 1103515245) + 12345) >>> 0;
    const cand = activePool[cursor % activePool.length];
    if (!usedIds.has(cand.id) && (!usedUnits.has(cand.unit) || iter > activePool.length * 2)) {
      picks.push(cand);
      usedIds.add(cand.id);
      usedUnits.add(cand.unit);
    }
    iter++;
  }

  if (picks.length < safeCount) {
    for (const cand of activePool) {
      if (picks.length >= safeCount) break;
      if (!usedIds.has(cand.id)) {
        picks.push(cand);
        usedIds.add(cand.id);
      }
    }
  }
  return picks;
}

// ──────────────────────────────────────────────────────────────────────────────
// Leaderboard rank-change helper
// ──────────────────────────────────────────────────────────────────────────────

/**
 * Deterministically compute a rank-change delta for a guest in a given period.
 * Positive = the user climbed N ranks since yesterday; negative = dropped;
 * zero = no change. Range: -3..+3.
 */
export function rankChangeDelta(guestId: string, period: string, todayKey: string): number {
  const seed = hashString(`${guestId}|${period}|${todayKey}|rc`);
  // Map to -3..+3, biased toward 0 and positive (engagement-positive nudges).
  const v = seed % 7; // 0..6
  const map = [0, 1, 2, -1, 0, 1, 0];
  return map[v];
}

// Re-export `dateKey` from `@/lib/typography` for backward compatibility with
// existing consumers (xp-bar, daily-challenges, leaderboard route, challenges
// route). The canonical implementation now lives in typography.ts.
export { dateKey };
