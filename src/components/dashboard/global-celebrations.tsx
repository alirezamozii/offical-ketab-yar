'use client';

import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { Award, LayoutDashboard, Sparkles, Trophy, X, Zap } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useAchievements } from '@/hooks/reader/use-achievements';
import { toPersianNumber } from '@/lib/gamification';
import {
  acknowledgePendingCelebrations,
  enqueueLevelUp,
  isSuppressedCelebrationPathname,
  readPendingCelebrations,
  REWARD_NOTIFICATIONS_EVENT,
  summarizePendingCelebrations,
  type PendingCelebrationSummary,
} from '@/lib/reward-notifications';
import { STORAGE_KEYS } from '@/lib/storage-keys';
import { toPersianDigits } from '@/lib/typography';
import { onXPUpdate } from '@/lib/xp-events';

interface XPStatsResponse {
  level: number;
  levelTitle: string;
  totalXP: number;
}

const LAST_LEVEL_KEY = STORAGE_KEYS.lastLevel;

function getLastLevel(): number | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(LAST_LEVEL_KEY);
    if (!raw) return null;
    const n = Number(raw);
    return Number.isFinite(n) ? n : null;
  } catch {
    return null;
  }
}

function saveLastLevel(level: number): void {
  try {
    localStorage.setItem(LAST_LEVEL_KEY, String(level));
  } catch {
    /* ignore quota errors */
  }
}

function isBlockedByOtherDialog(): boolean {
  if (typeof document === 'undefined') return false;
  return (
    document.body.dataset.onboardingOpen === 'true' ||
    document.body.dataset.signupPromptOpen === 'true'
  );
}

/**
 * Unified app-wide celebration coordinator mounted in `ClientWidgets`.
 *
 * Design guarantees:
 *  1. Passive detection runs across ALL routes (Reader included): achievements
 *     and level-ups earned inside `/books/read/...` enqueue persistently into
 *     `localStorage` (`ky_pending_celebrations`).
 *  2. Zero-distraction Reader promise: NEVER pops up modals, confetti, or banners
 *     while the user is inside `/books/read/...` (or `/admin` / `/onboarding`).
 *  3. Cross-session & non-blocking replay: as soon as the user exits the Reader
 *     or reopens the app next time on any regular page, pending rewards collapse
 *     into a single cohesive Victory / Celebration card (zero modal collisions,
 *     zero multi-popup fatigue) and clear all badges cleanly on acknowledgment.
 */
export function GlobalCelebrations() {
  const reduceMotion = useReducedMotion();
  const pathname = usePathname();
  const suppressed = isSuppressedCelebrationPathname(pathname);

  // Keep achievement unlock detection live on every route.
  useAchievements();

  const [mounted, setMounted] = useState(false);
  const [summary, setSummary] = useState<PendingCelebrationSummary | null>(null);
  const [queueTick, setQueueTick] = useState(0);

  const bumpQueue = useCallback(() => {
    setQueueTick((t) => t + 1);
  }, []);

  useEffect(() => {
    setMounted(true);
    window.addEventListener('bookzi:onboarding-opened', bumpQueue);
    window.addEventListener('bookzi:onboarding-closed', bumpQueue);
    window.addEventListener('bookzi:signup-prompt-changed', bumpQueue);
    window.addEventListener('bookzi:achievement-unlocked', bumpQueue);
    window.addEventListener(REWARD_NOTIFICATIONS_EVENT, bumpQueue);
    return () => {
      window.removeEventListener('bookzi:onboarding-opened', bumpQueue);
      window.removeEventListener('bookzi:onboarding-closed', bumpQueue);
      window.removeEventListener('bookzi:signup-prompt-changed', bumpQueue);
      window.removeEventListener('bookzi:achievement-unlocked', bumpQueue);
      window.removeEventListener(REWARD_NOTIFICATIONS_EVENT, bumpQueue);
    };
  }, [bumpQueue]);

  const recordLevelUp = useCallback(
    (d: { level: number; title: string; totalXP: number }) => {
      saveLastLevel(d.level);
      enqueueLevelUp(d);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('bookzi:level-up'));
      }
      bumpQueue();
    },
    [bumpQueue],
  );

  // Immediately hide without losing queue if entering Reader / Admin / Onboarding.
  useEffect(() => {
    if (suppressed && summary) {
      setSummary(null);
    }
  }, [suppressed, summary]);

  const close = useCallback(() => {
    setSummary((prev) => {
      if (prev && prev.allKeys.length > 0) {
        const keys = prev.allKeys;
        queueMicrotask(() => acknowledgePendingCelebrations(keys));
      }
      return null;
    });
  }, []);

  // 1. Cross-page / cross-session initial level sync
  useEffect(() => {
    let alive = true;
    fetch('/api/xp', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: XPStatsResponse | null) => {
        if (!alive || !data || !Number.isFinite(data.level)) return;
        const last = getLastLevel();
        if (last !== null && data.level > last) {
          recordLevelUp({
            level: data.level,
            title: data.levelTitle,
            totalXP: data.totalXP,
          });
        } else {
          saveLastLevel(data.level);
        }
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [recordLevelUp]);

  // 2. Real-time XP / manual level-up listeners
  useEffect(() => {
    const onCustom = (e: Event) => {
      const ce = e as CustomEvent<{ level: number; title: string; totalXP: number }>;
      if (ce.detail) recordLevelUp(ce.detail);
    };
    window.addEventListener('ky:level-up', onCustom as EventListener);

    const unsubscribe = onXPUpdate(({ response }) => {
      if (!response.leveledUp) return;
      const lvl = response.newLevel ?? response.level ?? 0;
      if (lvl > 0) {
        recordLevelUp({
          level: lvl,
          title: response.levelTitle || '',
          totalXP: response.totalXP ?? 0,
        });
      }
    });

    return () => {
      window.removeEventListener('ky:level-up', onCustom as EventListener);
      unsubscribe();
    };
  }, [recordLevelUp]);

  // 3. Present collapsed celebration summary whenever outside suppressed routes & unblocked
  useEffect(() => {
    if (!mounted || suppressed || summary) return;
    if (isBlockedByOtherDialog()) return;

    const pending = readPendingCelebrations();
    if (pending.length === 0) return;

    const nextSummary = summarizePendingCelebrations(pending);
    if (nextSummary.mode === 'empty') return;

    const timer = setTimeout(() => {
      if (isBlockedByOtherDialog() || isSuppressedCelebrationPathname(pathname)) return;
      const fresh = summarizePendingCelebrations(readPendingCelebrations());
      if (fresh.mode !== 'empty') {
        setSummary(fresh);
      }
    }, 450);

    return () => clearTimeout(timer);
  }, [mounted, suppressed, summary, queueTick, pathname]);

  // 4. Mark viewed after 2s visible (so closing tab won't replay) & Escape to dismiss
  useEffect(() => {
    if (!summary || suppressed) return;
    const keys = summary.allKeys;
    const seenTimer = setTimeout(() => {
      acknowledgePendingCelebrations(keys);
    }, 2000);
    const autoCloseTimer = setTimeout(() => {
      close();
    }, 9500);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      clearTimeout(seenTimer);
      clearTimeout(autoCloseTimer);
      window.removeEventListener('keydown', onKey);
    };
  }, [summary, suppressed, close]);

  if (!mounted || suppressed) return null;

  const singleAch = summary?.mode === 'single-achievement' ? summary.achievements[0] : null;
  const singleLvl = summary?.mode === 'single-level' ? summary.highestLevelUp : null;
  const isBundle = summary?.mode === 'bundle';

  return createPortal(
    <AnimatePresence>
      {summary && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.22 }}
          className="fixed inset-0 z-(--z-celebration) flex h-[100dvh] w-screen items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={
            singleAch
              ? `اچیومنت جدید: ${singleAch.title}`
              : singleLvl
                ? `ارتقا به سطح ${singleLvl.level}`
                : 'اچیومنت‌ها و پیشرفت تازه'
          }
        >
          <div className="absolute inset-0 bg-[#0d0a07]/75 backdrop-blur-md" onClick={close} />

          {!reduceMotion && (
            <motion.div
              aria-hidden="true"
              initial={{ scale: 0.7, opacity: 0 }}
              animate={{ scale: [0.9, 1.15, 1], opacity: [0, 0.55, 0.28] }}
              transition={{ duration: 1.15, ease: [0.16, 1, 0.3, 1] }}
              className="pointer-events-none absolute left-1/2 top-1/2 h-[460px] w-[460px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[radial-gradient(circle,rgba(245,196,95,0.45)_0%,rgba(184,149,106,0.18)_45%,transparent_72%)] blur-2xl"
            />
          )}

          <motion.div
            initial={reduceMotion ? false : { scale: 0.88, y: 24, opacity: 0 }}
            animate={{ scale: 1, y: 0, opacity: 1 }}
            exit={reduceMotion ? { opacity: 0 } : { scale: 0.92, y: 16, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 300, damping: 24 }}
            className="relative z-10 w-full max-w-md overflow-hidden rounded-3xl border border-gold-400/50 bg-gradient-to-br from-[#fffaf0] via-[#fbf6ec] to-[#f4ead8] p-7 text-center shadow-[0_24px_70px_rgba(0,0,0,0.45)] dark:from-[#2b2218] dark:via-[#211a14] dark:to-[#19140f] dark:shadow-[0_24px_70px_rgba(0,0,0,0.65)] sm:p-8"
          >
            <button
              type="button"
              onClick={close}
              className="absolute end-4 top-4 flex h-8 w-8 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted/70 hover:text-foreground"
              aria-label="بستن"
            >
              <X className="h-4.5 w-4.5" />
            </button>

            {singleAch && (
              <>
                <motion.div
                  initial={reduceMotion ? false : { scale: 0.6, rotate: -14 }}
                  animate={{ scale: 1, rotate: 0 }}
                  transition={{ type: 'spring', stiffness: 260, damping: 18, delay: 0.08 }}
                  className={`relative mx-auto mb-4 flex h-20 w-20 items-center justify-center rounded-3xl bg-gradient-to-br ${singleAch.color} text-5xl shadow-xl ring-4 ring-gold-400/25`}
                >
                  <span>{singleAch.icon}</span>
                </motion.div>
                <p className="mb-1 flex items-center justify-center gap-1.5 text-xs font-bold tracking-wide text-gold-700 dark:text-gold-400">
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  اچیومنت آنلاک شد! 🔥
                </p>
                <h3 className="mb-1.5 text-2xl font-black text-foreground">{singleAch.title}</h3>
                <p className="text-sm leading-relaxed text-muted-foreground">
                  {singleAch.description}
                </p>
                <div className="mx-auto mt-5 inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-[#f0c66c] to-[#d0953b] px-4 py-1.5 text-sm font-extrabold text-[#2b1a07] shadow-lg shadow-gold-500/30 tabular-nums">
                  <Zap className="h-4 w-4" aria-hidden="true" />+{toPersianNumber(singleAch.xp)} XP
                </div>
              </>
            )}

            {singleLvl && (
              <>
                <div className="mb-3 inline-flex items-center gap-1.5 rounded-full bg-gold-500/15 px-3 py-1 text-xs font-bold tracking-wide text-gold-700 dark:bg-gold-500/20 dark:text-gold-300">
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  ارتقای سطح
                </div>
                <div className="relative mx-auto mb-4 flex h-28 w-28 items-center justify-center rounded-full bg-gradient-to-br from-[#f6d586] via-[#dda344] to-[#a97024] text-[#281706] shadow-2xl shadow-gold-500/35 ring-4 ring-gold-400/25">
                  {!reduceMotion && (
                    <motion.span
                      aria-hidden="true"
                      initial={{ scale: 0.95, opacity: 0.6 }}
                      animate={{ scale: 1.5, opacity: 0 }}
                      transition={{ duration: 1.6, repeat: Infinity, ease: 'easeOut' }}
                      className="pointer-events-none absolute inset-0 rounded-full border-2 border-gold-300/60"
                    />
                  )}
                  <div className="relative flex flex-col items-center leading-none">
                    <span className="text-[10px] font-black uppercase tracking-widest opacity-80">
                      LVL
                    </span>
                    <span className="text-4xl font-black tabular-nums">
                      {toPersianNumber(singleLvl.level)}
                    </span>
                  </div>
                </div>
                <h3 className="text-2xl font-black text-foreground">ایول رفیق! لول‌آپ شدی 🚀</h3>
                {singleLvl.title && (
                  <p className="mt-1 text-lg font-bold text-gold-700 dark:text-gold-300">
                    {singleLvl.title}
                  </p>
                )}
                <p className="mt-2 text-sm text-muted-foreground tabular-nums">
                  به سطح {toPersianNumber(singleLvl.level)} رسیدی —{' '}
                  {toPersianNumber(singleLvl.totalXP)} XP جمع‌آوری کرده‌ای. با همین فرمون برو جلو!
                </p>
              </>
            )}

            {isBundle && (
              <>
                <div className="mb-3 inline-flex items-center gap-1.5 rounded-full bg-gold-500/15 px-3 py-1 text-xs font-bold tracking-wide text-gold-700 dark:bg-gold-500/20 dark:text-gold-300">
                  <Trophy className="h-3.5 w-3.5" aria-hidden="true" />
                  اچیومنت‌ها و پیشرفت تازه ✨
                </div>

                {summary.highestLevelUp ? (
                  <div className="relative mx-auto mb-3 flex h-24 w-24 items-center justify-center rounded-full bg-gradient-to-br from-[#f6d586] via-[#dda344] to-[#a97024] text-[#281706] shadow-xl shadow-gold-500/30 ring-4 ring-gold-400/25">
                    <div className="flex flex-col items-center leading-none">
                      <span className="text-[10px] font-black uppercase tracking-widest opacity-80">
                        LVL
                      </span>
                      <span className="text-3xl font-black tabular-nums">
                        {toPersianNumber(summary.highestLevelUp.level)}
                      </span>
                    </div>
                  </div>
                ) : (
                  <div className="mx-auto mb-3 flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-[#f6d586] to-[#c98e32] text-[#281706] shadow-lg ring-4 ring-gold-400/25">
                    <Award className="h-8 w-8" aria-hidden="true" />
                  </div>
                )}

                <h3 className="text-xl font-black text-foreground">
                  {summary.highestLevelUp
                    ? `ایول! سطح ${toPersianNumber(summary.highestLevelUp.level)} آنلاک شد 🚀`
                    : `خفن بود! ${toPersianDigits(summary.achievements.length)} اچیومنت جدید 🔥`}
                </h3>
                {summary.highestLevelUp?.title && (
                  <p className="mt-0.5 text-sm font-bold text-gold-700 dark:text-gold-300">
                    {summary.highestLevelUp.title}
                  </p>
                )}

                {summary.achievements.length > 0 && (
                  <div className="mt-4 max-h-48 space-y-2 overflow-y-auto text-start">
                    {summary.achievements.slice(0, 4).map((ach) => (
                      <div
                        key={ach.achievementId}
                        className="flex items-center gap-3 rounded-xl border border-gold-500/25 bg-background/70 px-3 py-2"
                      >
                        <span
                          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br ${ach.color} text-lg shadow-sm`}
                        >
                          {ach.icon}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs font-bold text-foreground">{ach.title}</p>
                          <p className="truncate text-[11px] text-muted-foreground">
                            {ach.description}
                          </p>
                        </div>
                        <span className="shrink-0 text-[11px] font-bold text-gold-700 dark:text-gold-300 tabular-nums">
                          +{toPersianNumber(ach.xp)} XP
                        </span>
                      </div>
                    ))}
                    {summary.achievements.length > 4 && (
                      <p className="text-center text-xs font-medium text-muted-foreground tabular-nums">
                        و {toPersianDigits(summary.achievements.length - 4)} اچیومنت دیگر
                      </p>
                    )}
                  </div>
                )}

                {summary.totalAchievementXP > 0 && (
                  <div className="mx-auto mt-4 inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-[#f0c66c] to-[#d0953b] px-3.5 py-1 text-xs font-extrabold text-[#2b1a07] shadow-md shadow-gold-500/25 tabular-nums">
                    <Zap className="h-3.5 w-3.5" aria-hidden="true" />+
                    {toPersianNumber(summary.totalAchievementXP)} XP اچیومنت‌ها
                  </div>
                )}
              </>
            )}

            <div className="mt-6 flex flex-col gap-2 sm:flex-row">
              <button
                type="button"
                onClick={close}
                className="flex-1 rounded-xl bg-gradient-to-r from-[#f0c66c] to-[#d0953b] px-5 py-2.5 text-sm font-extrabold text-[#2b1a07] shadow-lg shadow-gold-500/30 transition-transform hover:scale-[1.02]"
              >
                ادامه
              </button>
              <Link
                href={singleAch ? '/achievements' : '/dashboard'}
                onClick={close}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-gold-500/35 bg-gold-500/10 px-4 py-2.5 text-xs font-bold text-gold-800 transition-colors hover:bg-gold-500/20 dark:border-gold-400/30 dark:text-gold-200"
              >
                <LayoutDashboard className="h-4 w-4" aria-hidden="true" />
                <span>{singleAch ? 'مشاهده دستاوردها' : 'داشبورد'}</span>
              </Link>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
