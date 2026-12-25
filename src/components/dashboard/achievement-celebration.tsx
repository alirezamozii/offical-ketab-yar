'use client';

import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { Sparkles, X, Zap } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useAchievements } from '@/hooks/reader/use-achievements';
import { toPersianNumber } from '@/lib/gamification';

/** Estimated XP gained from unlocking an achievement. Tied to achievement id. */
const ACHIEVEMENT_XP: Record<string, number> = {
  'first-book': 50,
  'first-finish': 250,
  'streak-3': 100,
  'streak-7': 200,
  'streak-30': 600,
  'reader-10': 250,
  'books-5': 200,
  'books-finish-3': 400,
  'vocab-50': 350,
  'games-5': 200,
  'streak-30-cur': 600,
  'books-10-start': 300,
};

function isOnboardingOpen(): boolean {
  return typeof document !== 'undefined' && document.body.dataset.onboardingOpen === 'true';
}

export function AchievementCelebration() {
  const reduceMotion = useReducedMotion();
  const { achievements, newlyUnlocked } = useAchievements();
  const [mounted, setMounted] = useState(false);
  const [show, setShow] = useState(false);
  const [current, setCurrent] = useState<string | null>(null);
  const [queue, setQueue] = useState<string[]>([]);
  const [blockedByOnboarding, setBlockedByOnboarding] = useState(false);
  const achievementsRef = useRef(achievements);

  useEffect(() => {
    setMounted(true);
    setBlockedByOnboarding(isOnboardingOpen());
    const onOnboardingChange = () => setBlockedByOnboarding(isOnboardingOpen());
    window.addEventListener('bookzi:onboarding-opened', onOnboardingChange);
    window.addEventListener('bookzi:onboarding-closed', onOnboardingChange);
    return () => {
      window.removeEventListener('bookzi:onboarding-opened', onOnboardingChange);
      window.removeEventListener('bookzi:onboarding-closed', onOnboardingChange);
    };
  }, []);

  useEffect(() => {
    achievementsRef.current = achievements;
  }, [achievements]);

  const close = () => {
    setShow(false);
    setCurrent(null);
    setQueue((q) => q.slice(1));
  };

  useEffect(() => {
    if (newlyUnlocked.length === 0) return;
    setQueue((prev) => {
      const add = newlyUnlocked.filter((id) => !prev.includes(id));
      return add.length ? [...prev, ...add] : prev;
    });
  }, [newlyUnlocked]);

  // Track active celebration flag so LevelUpCelebration queues politely
  useEffect(() => {
    if (typeof document === 'undefined') return;
    if (show) {
      document.body.dataset.achievementOpen = 'true';
    } else {
      delete document.body.dataset.achievementOpen;
      window.dispatchEvent(new CustomEvent('bookzi:achievement-closed'));
    }
    return () => {
      delete document.body.dataset.achievementOpen;
    };
  }, [show]);

  // Wait until onboarding is closed before showing queued achievements
  useEffect(() => {
    if (show || blockedByOnboarding || queue.length === 0) return;
    const id = queue[0];
    const t = setTimeout(() => {
      if (isOnboardingOpen()) {
        setBlockedByOnboarding(true);
        return;
      }
      if (!achievementsRef.current.some((a) => a.id === id)) {
        setQueue((q) => q.slice(1));
        return;
      }
      setCurrent(id);
      setShow(true);
    }, 350);
    return () => clearTimeout(t);
  }, [show, blockedByOnboarding, queue]);

  // Auto-advance after 5.2s
  useEffect(() => {
    if (!show) return;
    const t = setTimeout(() => {
      setShow(false);
      setCurrent(null);
      setQueue((q) => q.slice(1));
    }, 5200);
    return () => clearTimeout(t);
  }, [show]);

  if (!mounted) return null;

  const ach = current ? achievements.find((a) => a.id === current) : null;
  const xpGained = current ? (ACHIEVEMENT_XP[current] ?? 100) : 0;

  // Rendered in document.body portal so fixed inset-0 ALWAYS covers 100dvh edge-to-edge
  // (never clipped by PageTransition / transformed parent containers).
  return createPortal(
    <AnimatePresence>
      {show && ach && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.22 }}
          className="fixed inset-0 z-[220] flex h-[100dvh] w-screen items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`دستاورد جدید: ${ach.title}`}
        >
          {/* Full-screen frosted backdrop */}
          <div className="absolute inset-0 bg-[#0d0a07]/75 backdrop-blur-md" onClick={close} />

          {/* Subtle single warm golden glow — replaces laggy 126-node rainbow confetti */}
          {!reduceMotion && (
            <motion.div
              aria-hidden="true"
              initial={{ scale: 0.65, opacity: 0 }}
              animate={{ scale: [0.85, 1.15, 1], opacity: [0, 0.55, 0.28] }}
              transition={{ duration: 1.1, ease: [0.16, 1, 0.3, 1] }}
              className="pointer-events-none absolute left-1/2 top-1/2 h-[420px] w-[420px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[radial-gradient(circle,rgba(245,196,95,0.45)_0%,rgba(184,149,106,0.18)_45%,transparent_72%)] blur-2xl"
            />
          )}

          {/* Card */}
          <motion.div
            initial={reduceMotion ? false : { scale: 0.88, y: 24, opacity: 0 }}
            animate={{ scale: 1, y: 0, opacity: 1 }}
            exit={reduceMotion ? { opacity: 0 } : { scale: 0.92, y: 16, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 300, damping: 24 }}
            className="relative z-10 w-full max-w-sm overflow-hidden rounded-3xl border border-gold-400/50 bg-gradient-to-br from-[#fffaf0] via-[#fbf6ec] to-[#f4ead8] p-7 text-center shadow-[0_24px_70px_rgba(0,0,0,0.45)] dark:from-[#2b2218] dark:via-[#211a14] dark:to-[#19140f] dark:shadow-[0_24px_70px_rgba(0,0,0,0.65)] sm:p-8"
          >
            {/* Expanding golden ring pulse */}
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
              className={`relative mx-auto mb-4 flex h-20 w-20 items-center justify-center rounded-3xl bg-gradient-to-br ${ach.color} text-5xl shadow-xl ring-4 ring-gold-400/25`}
            >
              <span>{ach.icon}</span>
            </motion.div>

            <p className="mb-1 flex items-center justify-center gap-1.5 text-xs font-bold tracking-wide text-gold-700 dark:text-gold-400">
              <Sparkles className="h-3.5 w-3.5" />
              دستاورد جدید!
            </p>
            <h3 className="mb-1.5 text-2xl font-black text-foreground">{ach.title}</h3>
            <p className="text-sm leading-relaxed text-muted-foreground">{ach.description}</p>

            <div className="mx-auto mt-5 inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-[#f0c66c] to-[#d0953b] px-4 py-1.5 text-sm font-extrabold text-[#2b1a07] shadow-lg shadow-gold-500/30">
              <Zap className="h-4 w-4" />+{toPersianNumber(xpGained)} XP
            </div>

            <button
              type="button"
              onClick={close}
              className="mt-5 block w-full rounded-xl border border-gold-500/35 bg-gold-500/15 py-2.5 text-xs font-bold text-gold-800 transition-colors hover:bg-gold-500/25 dark:border-gold-400/30 dark:text-gold-200"
            >
              ادامه مطالعه
            </button>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
