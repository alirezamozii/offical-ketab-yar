'use client';

import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { Sparkles, X } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { toPersianNumber } from '@/lib/gamification';
import { onXPUpdate } from '@/lib/xp-events';
import { STORAGE_KEYS } from '@/lib/storage-keys';
import { markDashboardAlert } from '@/lib/dashboard-badge';

interface LevelUpDetail {
  level: number;
  title: string;
  totalXP: number;
}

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
 * Full-screen portal celebration when leveling up.
 * - Uses `createPortal(..., document.body)` so backdrop ALWAYS fills 100dvh.
 * - Replaces laggy 80-piece rainbow confetti with a calm golden halo ring.
 * - Queues politely behind Onboarding and Achievement modals (zero collision!).
 */
export function LevelUpCelebration() {
  const reduceMotion = useReducedMotion();
  const [mounted, setMounted] = useState(false);
  const [show, setShow] = useState(false);
  const [pending, setPending] = useState<LevelUpDetail | null>(null);
  const [detail, setDetail] = useState<LevelUpDetail | null>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  const tryShow = useCallback((d: LevelUpDetail) => {
    saveLastLevel(d.level);
    markDashboardAlert('level-up');
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('bookzi:level-up'));
    }
    if (isAnotherModalOpen()) {
      setPending(d);
      return;
    }
    setDetail(d);
    setShow(true);
  }, []);

  // Release pending level-up modal once other modals close
  useEffect(() => {
    if (!pending) return;
    const check = () => {
      if (!isAnotherModalOpen()) {
        const d = pending;
        setPending(null);
        setDetail(d);
        setShow(true);
      }
    };
    window.addEventListener('bookzi:onboarding-closed', check);
    window.addEventListener('bookzi:achievement-closed', check);
    return () => {
      window.removeEventListener('bookzi:onboarding-closed', check);
      window.removeEventListener('bookzi:achievement-closed', check);
    };
  }, [pending]);

  // 1. On mount, check cross-page level changes
  useEffect(() => {
    let alive = true;
    fetch('/api/xp', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: XPStatsResponse | null) => {
        if (!alive || !data) return;
        const last = getLastLevel();
        if (last !== null && data.level > last) {
          tryShow({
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
  }, [tryShow]);

  // 2. Listen to XP updates & manual trigger
  useEffect(() => {
    const onCustom = (e: Event) => {
      const ce = e as CustomEvent<LevelUpDetail>;
      if (ce.detail) tryShow(ce.detail);
    };
    window.addEventListener('ky:level-up', onCustom as EventListener);

    const unsubscribe = onXPUpdate(({ response }) => {
      if (!response.leveledUp) return;
      const lvl = response.newLevel ?? response.level ?? 0;
      if (lvl > 0) {
        tryShow({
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
  }, [tryShow]);

  useEffect(() => {
    if (!show) return;
    const t = setTimeout(() => setShow(false), 6500);
    return () => clearTimeout(t);
  }, [show]);

  if (!mounted) return null;

  return createPortal(
    <AnimatePresence>
      {show && detail && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.22 }}
          className="fixed inset-0 z-[225] flex h-[100dvh] w-screen items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="ارتقای سطح"
        >
          {/* Full-screen frosted backdrop */}
          <div
            className="absolute inset-0 bg-[#0d0a07]/75 backdrop-blur-md"
            onClick={() => setShow(false)}
          />

          {/* Calm warm golden glow */}
          {!reduceMotion && (
            <motion.div
              aria-hidden="true"
              initial={{ scale: 0.7, opacity: 0 }}
              animate={{ scale: [0.9, 1.18, 1], opacity: [0, 0.55, 0.3] }}
              transition={{ duration: 1.2, ease: [0.16, 1, 0.3, 1] }}
              className="pointer-events-none absolute left-1/2 top-1/2 h-[460px] w-[460px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[radial-gradient(circle,rgba(245,196,95,0.45)_0%,rgba(184,149,106,0.18)_45%,transparent_72%)] blur-2xl"
            />
          )}

          {/* Card */}
          <motion.div
            initial={reduceMotion ? false : { scale: 0.88, y: 24, opacity: 0 }}
            animate={{ scale: 1, y: 0, opacity: 1 }}
            exit={reduceMotion ? { opacity: 0 } : { scale: 0.92, y: 16, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 300, damping: 24 }}
            className="relative z-10 w-full max-w-md overflow-hidden rounded-3xl border border-gold-400/50 bg-gradient-to-br from-[#fffaf0] via-[#fbf6ec] to-[#f4ead8] p-8 text-center shadow-[0_24px_70px_rgba(0,0,0,0.45)] dark:from-[#2b2218] dark:via-[#211a14] dark:to-[#19140f] dark:shadow-[0_24px_70px_rgba(0,0,0,0.65)]"
          >
            <button
              type="button"
              onClick={() => setShow(false)}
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
            <p className="mt-1 text-lg font-bold text-gold-700 dark:text-gold-300">
              {detail.title}
            </p>
            <p className="mt-2 text-sm text-muted-foreground">
              به سطح {toPersianNumber(detail.level)} رسیدی — {toPersianNumber(detail.totalXP)} XP
              جمع‌آوری کرده‌ای. به مطالعه ادامه بده!
            </p>

            <button
              type="button"
              onClick={() => setShow(false)}
              className="mt-6 w-full rounded-xl bg-gradient-to-r from-[#f0c66c] to-[#d0953b] px-5 py-2.5 text-sm font-extrabold text-[#2b1a07] shadow-lg shadow-gold-500/30 transition-transform hover:scale-[1.02]"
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
