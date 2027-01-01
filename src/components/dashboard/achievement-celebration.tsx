'use client';

import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { Sparkles, X, Zap } from 'lucide-react';
import { usePathname } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useAchievements } from '@/hooks/reader/use-achievements';
import { toPersianNumber } from '@/lib/gamification';
import {
  acknowledgePendingCelebration,
  isReaderPathname,
  readPendingCelebrations,
  REWARD_NOTIFICATIONS_EVENT,
  type PendingCelebration,
} from '@/lib/reward-notifications';

type AchievementPendingItem = Extract<PendingCelebration, { kind: 'achievement' }>;

function isOnboardingOpen(): boolean {
  return typeof document !== 'undefined' && document.body.dataset.onboardingOpen === 'true';
}

/**
 * Global achievement celebration portal.
 * - Strictly silent & non-intrusive while the user is inside the Reader (`/books/read/...`).
 * - Drains queued achievements on any non-reader route (or on next app launch),
 *   marking each achievement as seen only once displayed/dismissed.
 */
export function AchievementCelebration() {
  const reduceMotion = useReducedMotion();
  const pathname = usePathname();
  const inReader = isReaderPathname(pathname);

  // Keep hook active across all routes so unlocks earned anywhere enqueue immediately.
  useAchievements();

  const [mounted, setMounted] = useState(false);
  const [current, setCurrent] = useState<AchievementPendingItem | null>(null);
  const [blockedByOnboarding, setBlockedByOnboarding] = useState(false);
  const [queueTick, setQueueTick] = useState(0);

  useEffect(() => {
    setMounted(true);
    setBlockedByOnboarding(isOnboardingOpen());
    const onOnboardingChange = () => setBlockedByOnboarding(isOnboardingOpen());
    const onQueueChange = () => setQueueTick((t) => t + 1);

    window.addEventListener('bookzi:onboarding-opened', onOnboardingChange);
    window.addEventListener('bookzi:onboarding-closed', onOnboardingChange);
    window.addEventListener(REWARD_NOTIFICATIONS_EVENT, onQueueChange);
    window.addEventListener('bookzi:achievement-unlocked', onQueueChange);
    return () => {
      window.removeEventListener('bookzi:onboarding-opened', onOnboardingChange);
      window.removeEventListener('bookzi:onboarding-closed', onOnboardingChange);
      window.removeEventListener(REWARD_NOTIFICATIONS_EVENT, onQueueChange);
      window.removeEventListener('bookzi:achievement-unlocked', onQueueChange);
    };
  }, []);

  // Immediately hide without losing queue if navigating into the Reader
  useEffect(() => {
    if (inReader && current) {
      setCurrent(null);
    }
  }, [inReader, current]);

  const close = useCallback(() => {
    setCurrent((prev) => {
      if (prev) {
        acknowledgePendingCelebration(prev.key);
      }
      return null;
    });
  }, []);

  // Track active celebration flag so LevelUpCelebration queues politely
  useEffect(() => {
    if (typeof document === 'undefined') return;
    if (current && !inReader) {
      document.body.dataset.achievementOpen = 'true';
    } else {
      delete document.body.dataset.achievementOpen;
      window.dispatchEvent(new CustomEvent('bookzi:achievement-closed'));
    }
    return () => {
      delete document.body.dataset.achievementOpen;
    };
  }, [current, inReader]);

  // Pull next pending achievement whenever we're outside the Reader and unblocked
  useEffect(() => {
    if (!mounted || inReader || blockedByOnboarding || current) return;

    const pending = readPendingCelebrations().filter(
      (item): item is AchievementPendingItem => item.kind === 'achievement',
    );
    if (pending.length === 0) return;

    const next = pending[0];
    const t = setTimeout(() => {
      if (isOnboardingOpen()) {
        setBlockedByOnboarding(true);
        return;
      }
      setCurrent(next);
    }, 350);
    return () => clearTimeout(t);
  }, [mounted, inReader, blockedByOnboarding, current, queueTick]);

  // Mark seen after 1.5s visible so closing tab right after seeing it doesn't replay
  useEffect(() => {
    if (!current || inReader) return;
    const key = current.key;
    const seenTimer = setTimeout(() => {
      acknowledgePendingCelebration(key);
    }, 1500);
    const autoCloseTimer = setTimeout(() => {
      close();
    }, 5200);
    return () => {
      clearTimeout(seenTimer);
      clearTimeout(autoCloseTimer);
    };
  }, [current, inReader, close]);

  if (!mounted || inReader) return null;

  return createPortal(
    <AnimatePresence>
      {current && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.22 }}
          className="fixed inset-0 z-(--z-celebration) flex h-[100dvh] w-screen items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`دستاورد جدید: ${current.title}`}
        >
          <div className="absolute inset-0 bg-[#0d0a07]/75 backdrop-blur-md" onClick={close} />

          {!reduceMotion && (
            <motion.div
              aria-hidden="true"
              initial={{ scale: 0.65, opacity: 0 }}
              animate={{ scale: [0.85, 1.15, 1], opacity: [0, 0.55, 0.28] }}
              transition={{ duration: 1.1, ease: [0.16, 1, 0.3, 1] }}
              className="pointer-events-none absolute left-1/2 top-1/2 h-[420px] w-[420px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[radial-gradient(circle,rgba(245,196,95,0.45)_0%,rgba(184,149,106,0.18)_45%,transparent_72%)] blur-2xl"
            />
          )}

          <motion.div
            initial={reduceMotion ? false : { scale: 0.88, y: 24, opacity: 0 }}
            animate={{ scale: 1, y: 0, opacity: 1 }}
            exit={reduceMotion ? { opacity: 0 } : { scale: 0.92, y: 16, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 300, damping: 24 }}
            className="relative z-10 w-full max-w-sm overflow-hidden rounded-3xl border border-gold-400/50 bg-gradient-to-br from-[#fffaf0] via-[#fbf6ec] to-[#f4ead8] p-7 text-center shadow-[0_24px_70px_rgba(0,0,0,0.45)] dark:from-[#2b2218] dark:via-[#211a14] dark:to-[#19140f] dark:shadow-[0_24px_70px_rgba(0,0,0,0.65)] sm:p-8"
          >
            {!reduceMotion && (
              <motion.span
                aria-hidden="true"
                initial={{ scale: 0.8, opacity: 0.7 }}
                animate={{ scale: 1.9, opacity: 0 }}
                transition={{ duration: 1.4, ease: 'easeOut', repeat: Infinity, repeatDelay: 1.2 }}
                className="pointer-events-none absolute left-1/2 top-[72px] h-20 w-20 -translate-x-1/2 -translate-y-1/2 rounded-full border border-gold-400/60"
              />
            )}

            <button
              type="button"
              onClick={close}
              className="absolute end-4 top-4 flex h-8 w-8 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted/70 hover:text-foreground"
              aria-label="بستن"
            >
              <X className="h-4.5 w-4.5" />
            </button>

            <motion.div
              initial={reduceMotion ? false : { scale: 0.6, rotate: -14 }}
              animate={{ scale: 1, rotate: 0 }}
              transition={{ type: 'spring', stiffness: 260, damping: 18, delay: 0.08 }}
              className={`relative mx-auto mb-4 flex h-20 w-20 items-center justify-center rounded-3xl bg-gradient-to-br ${current.color} text-5xl shadow-xl ring-4 ring-gold-400/25`}
            >
              <span>{current.icon}</span>
            </motion.div>

            <p className="mb-1 flex items-center justify-center gap-1.5 text-xs font-bold tracking-wide text-gold-700 dark:text-gold-400">
              <Sparkles className="h-3.5 w-3.5" />
              دستاورد جدید!
            </p>
            <h3 className="mb-1.5 text-2xl font-black text-foreground">{current.title}</h3>
            <p className="text-sm leading-relaxed text-muted-foreground">{current.description}</p>

            <div className="mx-auto mt-5 inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-[#f0c66c] to-[#d0953b] px-4 py-1.5 text-sm font-extrabold text-[#2b1a07] shadow-lg shadow-gold-500/30">
              <Zap className="h-4 w-4" />+{toPersianNumber(current.xp)} XP
            </div>

            <button
              type="button"
              onClick={close}
              className="mt-5 block w-full rounded-xl border border-gold-500/35 bg-gold-500/15 py-2.5 text-xs font-bold text-gold-800 transition-colors hover:bg-gold-500/25 dark:border-gold-400/30 dark:text-gold-200"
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
