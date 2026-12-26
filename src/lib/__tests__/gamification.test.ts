/**
 * Gamification system tests — Balanced WoW-style XP curve, diminishing returns,
 * reading XP formula, daily challenges, ranks, and helpers.
 */
import { describe, expect, it } from 'vitest';
import {
  BASE_XP_PER_PAGE,
  FIRST_READ_DAILY_BONUS,
  MAX_LEVEL,
  MAX_LEVEL_XP,
  READING_DR_BANDS,
  READING_TIME_XP_PER_MINUTE,
  VOCAB_GAME_DR_BANDS,
  applyDiminishingReturns,
  calculateBookCompletionXP,
  calculateLevel,
  calculateReadingXP,
  cefrToDifficulty,
  dateKey,
  getGameModeRepeatMultiplier,
  getLevelTitle,
  getRankColor,
  getRankEmoji,
  pickDailyChallenges,
  rankChangeDelta,
  xpDeltaForLevel,
  xpForLevel,
  xpProgressToNextLevel,
} from '@/lib/gamification';

describe('WoW-style level curve (1..99)', () => {
  it('returns level 1 for 0, negative, or NaN XP', () => {
    expect(calculateLevel(0)).toBe(1);
    expect(calculateLevel(-50)).toBe(1);
    expect(calculateLevel(Number.NaN)).toBe(1);
  });

  it('caps at level 99 at MAX_LEVEL_XP and beyond', () => {
    expect(calculateLevel(MAX_LEVEL_XP)).toBe(MAX_LEVEL);
    expect(calculateLevel(MAX_LEVEL_XP * 100)).toBe(MAX_LEVEL);
  });

  it('requires strictly more XP for every single next level (no cliffs)', () => {
    for (let lvl = 1; lvl < MAX_LEVEL - 1; lvl++) {
      expect(xpDeltaForLevel(lvl + 1)).toBeGreaterThan(xpDeltaForLevel(lvl));
    }
    // No 100x cliff at level 98 -> 99
    expect(xpDeltaForLevel(98) / xpDeltaForLevel(97)).toBeLessThan(1.05);
  });

  it('xpForLevel and calculateLevel are exact inverses across all 99 levels', () => {
    for (let lvl = 1; lvl <= MAX_LEVEL; lvl++) {
      const threshold = xpForLevel(lvl);
      expect(calculateLevel(threshold)).toBe(lvl);
      if (lvl > 1) {
        expect(calculateLevel(threshold - 1)).toBe(lvl - 1);
      }
    }
  });

  it('prevents instant high-level spikes on Day 1 while rewarding a year of dedication', () => {
    // Old bug gave level 35 at 1,225 XP! Now 1,225 XP is level 6.
    expect(calculateLevel(1225)).toBeLessThanOrEqual(7);
    // A heavy honest Day-1 binge (~800 XP) lands around level 4-5.
    expect(calculateLevel(800)).toBeGreaterThanOrEqual(4);
    expect(calculateLevel(800)).toBeLessThanOrEqual(6);
    // Dedicated daily user (~950 XP/day) reaches level 99 in ~1 year.
    const daysTo99 = Math.ceil(MAX_LEVEL_XP / 950);
    expect(daysTo99).toBeGreaterThanOrEqual(330);
    expect(daysTo99).toBeLessThanOrEqual(400);
  });
});

describe('applyDiminishingReturns', () => {
  it('awards 100% inside the fresh band', () => {
    const r = applyDiminishingReturns(0, 100, READING_DR_BANDS);
    expect(r.grantedXP).toBe(100);
    expect(r.status).toBe('fresh');
    expect(r.effectiveMultiplier).toBe(1);
  });

  it('smoothly integrates across tier boundaries (no cliff exploits)', () => {
    const oneShot = applyDiminishingReturns(400, 100, READING_DR_BANDS);
    const splitA = applyDiminishingReturns(400, 50, READING_DR_BANDS);
    const splitB = applyDiminishingReturns(splitA.nextUsedRaw, 50, READING_DR_BANDS);
    // 50 at 100% + 50 at 60% = 80
    expect(oneShot.grantedXP).toBe(80);
    expect(splitA.grantedXP + splitB.grantedXP).toBe(80);
    expect(oneShot.status).toBe('warm');
  });

  it('caps daily game XP hard above the exhausted band', () => {
    const r = applyDiminishingReturns(
      VOCAB_GAME_DR_BANDS[VOCAB_GAME_DR_BANDS.length - 1].upTo,
      50,
      VOCAB_GAME_DR_BANDS,
    );
    expect(r.grantedXP).toBe(0);
    expect(r.status).toBe('capped');
  });

  it('decays repeat multiplier for playing the same game mode repeatedly', () => {
    expect(getGameModeRepeatMultiplier(1)).toBe(1.0);
    expect(getGameModeRepeatMultiplier(3)).toBe(1.0);
    expect(getGameModeRepeatMultiplier(4)).toBe(0.6);
    expect(getGameModeRepeatMultiplier(6)).toBe(0.3);
    expect(getGameModeRepeatMultiplier(10)).toBe(0.1);
  });
});

describe('getLevelTitle', () => {
  it('returns "🌱 مبتدی" for the lowest band (1–9)', () => {
    expect(getLevelTitle(1)).toBe('🌱 مبتدی');
    expect(getLevelTitle(9)).toBe('🌱 مبتدی');
  });

  it('returns "🎯 پیشرفته" for level 10–19', () => {
    expect(getLevelTitle(10)).toBe('🎯 پیشرفته');
    expect(getLevelTitle(19)).toBe('🎯 پیشرفته');
  });

  it('returns "🏆 افسانه‌ای" for level 90+', () => {
    expect(getLevelTitle(90)).toBe('🏆 افسانه‌ای');
    expect(getLevelTitle(99)).toBe('🏆 افسانه‌ای');
  });
});

describe('xpProgressToNextLevel', () => {
  it('returns isMaxLevel=true at the cap', () => {
    const p = xpProgressToNextLevel(MAX_LEVEL_XP);
    expect(p.isMaxLevel).toBe(true);
    expect(p.progressPercentage).toBe(100);
  });

  it('returns progress=0 at every level boundary', () => {
    for (const lvl of [1, 5, 10, 35, 70]) {
      const p = xpProgressToNextLevel(xpForLevel(lvl));
      expect(p.currentLevel).toBe(lvl);
      expect(p.xpProgress).toBe(0);
    }
  });

  it('progressPercentage stays in [0, 100]', () => {
    for (const xp of [0, 50, 150, 500, 5000, 50_000, 250_000]) {
      const p = xpProgressToNextLevel(xp);
      expect(p.progressPercentage).toBeGreaterThanOrEqual(0);
      expect(p.progressPercentage).toBeLessThanOrEqual(100);
    }
  });
});

describe('calculateReadingXP', () => {
  it('combines verified page XP and active reading minutes', () => {
    const r = calculateReadingXP({ pagesRead: 10, activeMinutes: 15 });
    expect(r.baseXP).toBe(10 * BASE_XP_PER_PAGE);
    expect(r.timeXP).toBe(15 * READING_TIME_XP_PER_MINUTE);
    expect(r.totalXP).toBe(10 * BASE_XP_PER_PAGE + 15 * READING_TIME_XP_PER_MINUTE);
  });

  it('scales book completion bonus by book pageCount within bounds', () => {
    expect(calculateBookCompletionXP(10)).toBe(60);
    expect(calculateBookCompletionXP(100)).toBe(150);
    expect(calculateBookCompletionXP(400)).toBe(250);
    const r = calculateReadingXP({ pagesRead: 5, completedBook: true, bookPageCount: 100 });
    expect(r.completionBonus).toBe(150);
  });

  it('adds balanced first-read-of-day bonus', () => {
    const r = calculateReadingXP({ pagesRead: 3, isFirstReadToday: true });
    expect(r.firstReadBonus).toBe(FIRST_READ_DAILY_BONUS);
  });

  it('applies gentle difficulty and streak bonuses (capped at +35%)', () => {
    const adv = calculateReadingXP({ pagesRead: 10, bookLevel: 'advanced' });
    expect(adv.difficultyBonus).toBe(Math.floor(10 * BASE_XP_PER_PAGE * 0.3));
    const inter = calculateReadingXP({ pagesRead: 10, bookLevel: 'intermediate' });
    expect(inter.difficultyBonus).toBe(Math.floor(10 * BASE_XP_PER_PAGE * 0.15));
    const streak = calculateReadingXP({ pagesRead: 10, hasStreak: true, streakDays: 200 });
    expect(streak.streakBonus).toBe(Math.floor(10 * BASE_XP_PER_PAGE * 0.35));
  });

  it('applies diminishing returns when alreadyReadRawToday is high', () => {
    const fresh = calculateReadingXP({ pagesRead: 10, alreadyReadRawToday: 0 });
    const tired = calculateReadingXP({ pagesRead: 10, alreadyReadRawToday: 800 });
    expect(tired.totalXP).toBeLessThan(fresh.totalXP);
    expect(tired.fatigueStatus).toBe('tired');
  });

  it('handles 0 pages gracefully', () => {
    const r = calculateReadingXP({ pagesRead: 0 });
    expect(r.totalXP).toBe(0);
    expect(Number.isFinite(r.bonusMultiplier)).toBe(true);
  });
});

describe('getRankEmoji / getRankColor / helpers', () => {
  it('returns medal emojis for top 3 and #N otherwise', () => {
    expect(getRankEmoji(1)).toBe('🥇');
    expect(getRankEmoji(2)).toBe('🥈');
    expect(getRankEmoji(3)).toBe('🥉');
    expect(getRankEmoji(12)).toBe('#12');
  });

  it('returns Tailwind classes for rank colors', () => {
    expect(getRankColor(1)).toBe('text-yellow-500');
    expect(getRankColor(10)).toBe('text-muted-foreground');
  });

  it('picks 3 distinct deterministic daily challenges including reading time', () => {
    const d = new Date('2024-06-04T00:00:00Z');
    const a = pickDailyChallenges(d);
    const b = pickDailyChallenges(d);
    expect(a).toHaveLength(3);
    expect(a.map((c) => c.id)).toEqual(b.map((c) => c.id));
    expect(new Set(a.map((c) => c.id)).size).toBe(3);
    expect(a.some((c) => c.unit === 'min')).toBe(true);
  });

  it('rankChangeDelta is deterministic in [-3, +3]', () => {
    const a = rankChangeDelta('guest-1', 'weekly', '2024-06-04');
    expect(a).toBeGreaterThanOrEqual(-3);
    expect(a).toBeLessThanOrEqual(3);
    expect(rankChangeDelta('guest-1', 'weekly', '2024-06-04')).toBe(a);
  });

  it('cefrToDifficulty maps levels accurately', () => {
    expect(cefrToDifficulty('A1')).toBe('beginner');
    expect(cefrToDifficulty('b2')).toBe('intermediate');
    expect(cefrToDifficulty('C1')).toBe('advanced');
    expect(cefrToDifficulty('')).toBe('beginner');
  });

  it('re-exported dateKey matches canonical format', () => {
    expect(dateKey(new Date(2024, 5, 4))).toBe('2024-06-04');
  });
});
