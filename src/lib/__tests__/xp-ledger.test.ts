import { beforeEach, describe, expect, it } from 'vitest';
import {
  __resetXPLedgerForTests,
  claimDailyChallengeXP,
  claimOnboardingXP,
  claimReadingXP,
  claimVocabGameXP,
  claimVocabSaveXP,
  creditActiveReadingTime,
} from '@/lib/xp-ledger';
import {
  ALL_CHALLENGES_DONE_BONUS,
  GAME_XP_MAX_PER_ROUND,
  ONBOARDING_BONUS_XP,
  VOCAB_SAVE_XP_PER_WORD,
  pickDailyChallenges,
} from '@/lib/gamification';

describe('xp-ledger anti-cheat and diminishing returns', () => {
  beforeEach(() => {
    __resetXPLedgerForTests();
  });

  it('blocks chapter-skip page XP when user has no active reading time credit', () => {
    const res = claimReadingXP({
      identityKey: 'u:skipper',
      bookSlug: 'dune',
      bookPageCount: 200,
      requestedPages: 100,
      activeMinutes: 0,
      streakDays: 0,
      hasStreak: false,
      isFirstReadToday: true,
      completedBookVerified: false,
      now: new Date('2026-12-26T10:00:00Z'),
    });
    expect(res.verifiedPages).toBe(0);
    expect(res.gained.baseXP).toBe(0);
    expect(res.gained.totalXP).toBe(0);
  });

  it('allows verified pages proportional to active reading time credit', () => {
    const t0 = new Date('2026-12-26T10:00:00Z');
    const credit = creditActiveReadingTime('u:reader', 'dune', 60, t0);
    expect(credit.verifiedSeconds).toBe(60);
    expect(credit.creditedMinutes).toBe(1);

    // 60s credit supports at most 3 pages (20s/page)
    const res = claimReadingXP({
      identityKey: 'u:reader',
      bookSlug: 'dune',
      bookPageCount: 200,
      requestedPages: 25,
      activeMinutes: credit.creditedMinutes,
      streakDays: 1,
      hasStreak: true,
      isFirstReadToday: true,
      completedBookVerified: false,
      now: t0,
    });
    expect(res.verifiedPages).toBe(3);
    expect(res.gained.baseXP).toBe(18); // 3 * 6
    expect(res.gained.timeXP).toBe(2); // 1 * 2
  });

  it('clamps spoofed activeSeconds against actual wall-clock elapsed time', () => {
    const t0 = new Date('2026-12-26T10:00:00Z');
    creditActiveReadingTime('u:spoof', 'dune', 60, t0);
    // Only 5 seconds later, client claims another 120 seconds
    const t1 = new Date('2026-12-26T10:00:05Z');
    const c2 = creditActiveReadingTime('u:spoof', 'dune', 120, t1);
    expect(c2.verifiedSeconds).toBeLessThanOrEqual(10);
  });

  it('grants book completion bonus strictly once per book and rejects instant skips', () => {
    const t0 = new Date('2026-12-26T10:00:00Z');
    // Instant skip with 0 reading time on a 50-page book → blocked
    const skip = claimReadingXP({
      identityKey: 'u:book',
      bookSlug: 'short',
      bookPageCount: 50,
      requestedPages: 0,
      activeMinutes: 0,
      streakDays: 0,
      hasStreak: false,
      isFirstReadToday: false,
      completedBookVerified: true,
      now: t0,
    });
    expect(skip.completedGranted).toBe(false);

    // Accumulate enough verified active time (>= 40% of 50 * 20s = 400s)
    for (let i = 0; i < 8; i++) {
      creditActiveReadingTime('u:book', 'short', 60, new Date(t0.getTime() + i * 65_000));
    }
    const first = claimReadingXP({
      identityKey: 'u:book',
      bookSlug: 'short',
      bookPageCount: 50,
      requestedPages: 0,
      activeMinutes: 0,
      streakDays: 0,
      hasStreak: false,
      isFirstReadToday: false,
      completedBookVerified: true,
      now: new Date(t0.getTime() + 9 * 65_000),
    });
    expect(first.completedGranted).toBe(true);
    expect(first.gained.completionBonus).toBe(75); // 50 * 1.5

    // Second claim for the same book → blocked forever
    const second = claimReadingXP({
      identityKey: 'u:book',
      bookSlug: 'short',
      bookPageCount: 50,
      requestedPages: 0,
      activeMinutes: 0,
      streakDays: 0,
      hasStreak: false,
      isFirstReadToday: false,
      completedBookVerified: true,
      now: new Date(t0.getTime() + 10 * 65_000),
    });
    expect(second.completedGranted).toBe(false);
    expect(second.gained.completionBonus).toBe(0);
  });

  it('enforces game cooldown, per-round cap, and per-mode repeat decay', () => {
    const t0 = new Date('2026-12-26T10:00:00Z');
    const r1 = claimVocabGameXP('u:gamer', 'quiz', 999, t0);
    expect(r1.grantedXP).toBe(GAME_XP_MAX_PER_ROUND);
    expect(r1.cooldownBlocked).toBe(false);

    // 2 seconds later → blocked by cooldown
    const tooFast = claimVocabGameXP('u:gamer', 'quiz', 40, new Date(t0.getTime() + 2000));
    expect(tooFast.cooldownBlocked).toBe(true);
    expect(tooFast.grantedXP).toBe(0);

    // Play 3 more rounds of the SAME mode spaced > 10s apart → 4th hits 0.6x mode decay
    claimVocabGameXP('u:gamer', 'quiz', 40, new Date(t0.getTime() + 20_000));
    claimVocabGameXP('u:gamer', 'quiz', 40, new Date(t0.getTime() + 40_000));
    const r4 = claimVocabGameXP('u:gamer', 'quiz', 40, new Date(t0.getTime() + 60_000));
    expect(r4.grantedXP).toBeLessThan(40);
  });

  it('prevents farming vocab saves by deleting and re-adding the same word', () => {
    const first = claimVocabSaveXP('u:vocab', 'Serendipity');
    expect(first.grantedXP).toBe(VOCAB_SAVE_XP_PER_WORD);
    const dup = claimVocabSaveXP('u:vocab', '  serendipity ');
    expect(dup.grantedXP).toBe(0);
    expect(dup.duplicate).toBe(true);
  });

  it('validates daily challenges and only grants __bonus__ after all 3 are claimed', () => {
    const now = new Date('2026-12-26T10:00:00Z');
    const picks = pickDailyChallenges(now);
    expect(claimDailyChallengeXP('u:ch', '__bonus__', now).invalid).toBe(true);
    expect(claimDailyChallengeXP('u:ch', 'not-a-real-challenge', now).invalid).toBe(true);

    for (const c of picks) {
      const ok = claimDailyChallengeXP('u:ch', c.id, now);
      expect(ok.grantedXP).toBe(c.reward);
      const again = claimDailyChallengeXP('u:ch', c.id, now);
      expect(again.alreadyClaimed).toBe(true);
      expect(again.grantedXP).toBe(0);
    }

    const bonus = claimDailyChallengeXP('u:ch', '__bonus__', now);
    expect(bonus.grantedXP).toBe(ALL_CHALLENGES_DONE_BONUS);
    expect(claimDailyChallengeXP('u:ch', '__bonus__', now).alreadyClaimed).toBe(true);
  });

  it('grants onboarding welcome bonus strictly once per identity', () => {
    const first = claimOnboardingXP('u:new');
    expect(first.grantedXP).toBe(ONBOARDING_BONUS_XP);
    const second = claimOnboardingXP('u:new');
    expect(second.grantedXP).toBe(0);
    expect(second.alreadyClaimed).toBe(true);
  });
});
