'use client';

import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { Sparkles, X } from 'lucide-react';
import { usePathname } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { toPersianNumber } from '@/lib/gamification';
import { onXPUpdate } from '@/lib/xp-events';
import { STORAGE_KEYS } from '@/lib/storage-keys';
import {
  acknowledgePendingCelebration,
  enqueueLevelUp,
  isReaderPathname,
  readPendingCelebrations,
  REWARD_NOTIFICATIONS_EVENT,
  type PendingCelebration,
} from '@/lib/reward-notifications';

type LevelUpPendingItem = Extract<PendingCelebration, { kind: 'level-up' }>;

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

function saveLastLevel(level: number) {
  try {
    localStorage.setItem(LAST_LEVEL_KEY, String(level));
  } catch {}
}

function isAnotherModalOpen(): boolean {
  if (typeof document === 'undefined') return false;
  return (
    document.body.dataset.onboardingOpen === 'true' ||
    document.body.dataset.achievementOpen === 'true'
  );
}

/**
 * Global full-screen portal celebration when leveling up.
 * - Detects level-ups on any route (including inside Reader).
 * - Suppresses rendering inside the Reader (`/books/read/...`) and queues cleanly
 *   into persistent storage so the user sees it right after exiting or on next launch.
 */
export function LevelUpCelebration() {
  const reduceMotion = useReducedMotion();
  const pathname = usePathname();
  const inReader = isReaderPathname(pathname);

  const [mounted, setMounted] = useState(false);
  const [detail, setDetail] = useState<LevelUpPendingItem | null>(null);
  const [queueTick, setQueueTick] = useState(0);

  useEffect(() => {
    setMounted(true);
    const bump = () => setQueueTick((t) => t + 1);
    window.addEventListener('bookzi:onboarding-closed', bump);
    window.addEventListener('bookzi:achievement-closed', bump);
    window.addEventListener(REWARD_NOTIFICATIONS_EVENT, bump);
    return () => {
      window.removeEventListener('bookzi:onboarding-closed', bump);
      window.removeEventListener('bookzi:achievement-closed', bump);
      window.removeEventListener(REWARD_NOTIFICATIONS_EVENT, bump);
    };
  }, []);

  const recordLevelUp = useCallback(
    (d: { level: number; title: string; totalXP: number }) => {
      saveLastLevel(d.level);
      enqueueLevelUp(d);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('bookzi:level-up'));
      }
      setQueueTick((t) => t + 1);
    },
    [],
  );

  // Immediately close without losing queue if navigating into Reader
  useEffect(() => {
    if (inReader && detail) {
      setDetail(null);
    }
  }, [inReader, detail]);

  const close = useCallback(() => {
    setDetail((prev) => {
      if (prev) {
        acknowledgePendingCelebration(prev.key);
      }
      return null;
    });
  }, []);

  // 1. On mount, check cross-page / cross-session level changes
  useEffect(() => {
    let alive = true;
    fetch('/api/xp', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: XPStatsResponse | null) => {
        if (!alive || !data) return;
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

  // 2. Listen to XP updates & manual trigger across all routes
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

  // 3. Drain pending level-up queue whenever outside Reader and no other modal blocks
  useEffect(() => {
    if (!mounted || inReader || detail) return;
    if (isAnotherModalOpen()) return;

    const pending = readPendingCelebrations().filter(
      (item): item is LevelUpPendingItem => item.kind === 'level-up',
    );
    if (pending.length === 0) return;

    const next = pending[0];
    const t = setTimeout(() => {
      if (isAnotherModalOpen()) return;
      setDetail(next);
    }, 350);
    return () => clearTimeout(t);
  }, [mounted, inReader, detail, queueTick]);

  // 4. Acknowledge after being viewed for 1.5s, and auto-close at 6.5s
  useEffect(() => {
    if (!detail || inReader) return;
    const key = detail.key;
    const seenTimer = setTimeout(() => {
      acknowledgePendingCelebration(key);
    }, 1500);
    const autoCloseTimer = setTimeout(() => {
      close();
    }, 6500);
    return () => {
      clearTimeout(seenTimer);
      clearTimeout(autoCloseTimer);
    };
  }, [detail, inReader, close]);

  if (!mounted || inReader) return null;

  return createPortal(
    <AnimatePresence>
      {detail && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.22 }}
          className="fixed inset-0 z-(--z-celebration) flex h-[100dvh] w-screen items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="ارتقای سطح"
        >
          <div className="absolute inset-0 bg-[#0d0a07]/75 backdrop-blur-md" onClick={close} />

          {!reduceMotion && (
            <motion.div
              aria-hidden="true"
              initial={{ scale: 0.7, opacity: 0 }}
              animate={{ scale: [0.9, 1.18, 1], opacity: [0, 0.55, 0.3] }}
              transition={{ duration: 1.2, ease: [0.16, 1, 0.3, 1] }}
              className="pointer-events-none absolute left-1/2 top-1/2 h-[460px] w-[460px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[radial-gradient(circle,rgba(245,196,95,0.45)_0%,rgba(184,149,106,0.18)_45%,transparent_72%)] blur-2xl"
            />
          )}

          <motion.div
            initial={reduceMotion ? false : { scale: 0.88, y: 24, opacity: 0 }}
            animate={{ scale: 1, y: 0, opacity: 1 }}
            exit={reduceMotion ? { opacity: 0 } : { scale: 0.92, y: 16, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 300, damping: 24 }}
            className="relative z-10 w-full max-w-md overflow-hidden rounded-3xl border border-gold-400/50 bg-gradient-to-br from-[#fffaf0] via-[#fbf6ec] to-[#f4ead8] p-8 text-center shadow-[0_24px_70px_rgba(0,0,0,0.45)] dark:from-[#2b2218] dark:via-[#211a14] dark:to-[#19140f] dark:shadow-[0_24px_70px_rgba(0,0,0,0.65)]"
          >
            <button
              type="button"
              onClick={close}
              className="absolute end-4 top-4 flex h-8 w-8 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted/70 hover:text-foreground"
              aria-label="بستن"
            >
              <X className="h-4.5 w-4.5" />
            </button>

            <div className="mb-3 inline-flex items-center gap-1.5 rounded-full bg-gold-500/15 px-3 py-1 text-xs font-bold tracking-wide text-gold-700 dark:bg-gold-500/20 dark:text-gold-300">
              <Sparkles className="h-3.5 w-3.5" />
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
                  {toPersianNumber(detail.level)}
                </span>
              </div>
            </div>

            <h3 className="text-2xl font-black text-foreground">تبریک!</h3>
            {detail.title && (
              <p className="mt-1 text-lg font-bold text-gold-700 dark:text-gold-300">
                {detail.title}
              </p>
            )}
            <p className="mt-2 text-sm text-muted-foreground">
              به سطح {toPersianNumber(detail.level)} رسیدی — {toPersianNumber(detail.totalXP)} XP
              جمع‌آوری کرده‌ای. به مطالعه ادامه بده!
            </p>

            <button
              type="button"
              onClick={close}
              className="mt-6 w-full rounded-xl bg-gradient-to-r from-[#f0c66c] to-[#d0953b] px-5 py-2.5 text-sm font-extrabold text-[#2b1a07] shadow-lg shadow-gold-500/30 transition-transform hover:scale-[1.02]"
            >
              ادامه
            </button>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
