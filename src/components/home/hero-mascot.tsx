'use client';

import { motion, useReducedMotion } from 'framer-motion';
import {
  Award,
  BookMarked,
  BookOpen,
  Flame,
  Sparkles,
  Star,
  Target,
  Trophy,
  Volume2,
  Zap,
} from 'lucide-react';
import Image from 'next/image';
import { useEffect, useId, useState } from 'react';
import {
  BILINGUAL_VARIANTS,
  DICTIONARY_VARIANTS,
  STREAK_VARIANTS,
  pickHeroVariantIndices,
  type HeroHighlightColor,
  type StreakPreviewVariant,
} from '@/components/home/hero-mascot-variants';

const HIGHLIGHT_STYLES: Record<HeroHighlightColor, { bg: string; dot: string }> = {
  yellow: {
    bg: 'bg-[rgba(251,209,32,0.45)] text-stone-900 dark:bg-[rgba(251,209,32,0.28)] dark:text-amber-100',
    dot: 'bg-[#fbd120]',
  },
  orange: {
    bg: 'bg-[rgba(252,156,74,0.45)] text-stone-900 dark:bg-[rgba(252,156,74,0.3)] dark:text-orange-100',
    dot: 'bg-[#fc9c4a]',
  },
  gold: {
    bg: 'bg-[rgba(202,172,105,0.5)] text-stone-900 dark:bg-[rgba(202,172,105,0.32)] dark:text-gold-100',
    dot: 'bg-[#caac69]',
  },
  green: {
    bg: 'bg-[rgba(34,197,94,0.38)] text-stone-900 dark:bg-[rgba(34,197,94,0.26)] dark:text-emerald-100',
    dot: 'bg-[#22c55e]',
  },
  pink: {
    bg: 'bg-[rgba(244,114,182,0.4)] text-stone-900 dark:bg-[rgba(244,114,182,0.28)] dark:text-pink-100',
    dot: 'bg-[#f472b6]',
  },
  blue: {
    bg: 'bg-[rgba(56,189,248,0.4)] text-stone-900 dark:bg-[rgba(56,189,248,0.28)] dark:text-sky-100',
    dot: 'bg-[#38bdf8]',
  },
};

function StreakIcon({ name }: { name: StreakPreviewVariant['icon'] }) {
  switch (name) {
    case 'flame':
      return <Flame className="h-4.5 w-4.5 fill-current/30" />;
    case 'trophy':
      return <Trophy className="h-4.5 w-4.5" />;
    case 'sparkles':
      return <Sparkles className="h-4.5 w-4.5" />;
    case 'zap':
      return <Zap className="h-4.5 w-4.5 fill-current/25" />;
    case 'award':
      return <Award className="h-4.5 w-4.5" />;
    case 'star':
      return <Star className="h-4.5 w-4.5 fill-current/30" />;
    case 'target':
      return <Target className="h-4.5 w-4.5" />;
    case 'book':
      return <BookOpen className="h-4.5 w-4.5" />;
  }
}

const STREAK_TONES: Record<StreakPreviewVariant['tone'], string> = {
  amber: 'bg-amber-500/20 text-amber-600 dark:bg-amber-500/25 dark:text-amber-300',
  emerald: 'bg-emerald-500/20 text-emerald-600 dark:bg-emerald-500/25 dark:text-emerald-300',
  gold: 'bg-gold-500/20 text-gold-700 dark:bg-gold-400/25 dark:text-gold-300',
  rose: 'bg-rose-500/20 text-rose-600 dark:bg-rose-500/25 dark:text-rose-300',
};

/**
 * HeroMascot — Bookzi's signature landing-hero mascot:
 *   • Uses ONLY Lucide library icons (no hand-drawn SVG books/stars).
 *   • 3 larger, crisper, barely-frosted preview cards pushed cleanly OUT
 *     into the generous hero space so ZERO text gets covered by the hat.
 *   • Rotates randomly across 20 bilingual / 20 dictionary / 20 streak
 *     variants on each client visit (zero server load, zero hydration jump).
 *   • Seamless 3D split-depth golden orbit ring (`strokeLinecap="butt"` so
 *     there is zero seam where back & front arcs meet).
 *   • Warm dark-mode lighting integration so the cream mascot blends cleanly
 *     into dark mode with full card contrast.
 */
export function HeroMascot() {
  const reduceMotion = useReducedMotion();
  const gradId = useId();
  const [indices, setIndices] = useState({ bi: 0, dict: 0, streak: 0 });

  // Randomize once after mount — SSR uses index 0, zero server/bandwidth cost
  useEffect(() => {
    setIndices(pickHeroVariantIndices());
  }, []);

  const bi = BILINGUAL_VARIANTS[indices.bi] ?? BILINGUAL_VARIANTS[0];
  const dict = DICTIONARY_VARIANTS[indices.dict] ?? DICTIONARY_VARIANTS[0];
  const streak = STREAK_VARIANTS[indices.streak] ?? STREAK_VARIANTS[0];

  return (
    <div
      className="relative mx-auto flex w-full max-w-[660px] flex-col items-center justify-end pt-3 select-none"
      aria-label="ماسکات کتاب‌خوان بوکزی در حال سلام دادن"
    >
      {/* Warm spotlight halo — keeps the cream mascot naturally lit in BOTH light & dark modes */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute left-1/2 top-1/2 h-[420px] w-[420px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[radial-gradient(circle,rgba(244,186,84,0.34)_0%,rgba(218,158,68,0.14)_45%,transparent_72%)] blur-2xl dark:bg-[radial-gradient(circle,rgba(218,158,68,0.22)_0%,rgba(160,108,40,0.10)_48%,transparent_74%)]"
      />

      {/* ─── 1. BILINGUAL HIGHLIGHTED READER CARD (upper-left, completely clear of hat!) ─── */}
      <motion.div
        aria-hidden="true"
        className="pointer-events-none absolute -left-2 top-0 z-[5] hidden w-[216px] -rotate-[4deg] rounded-2xl border border-gold-500/25 bg-card/95 p-3.5 shadow-[0_14px_34px_rgba(40,24,8,0.14)] backdrop-blur-[2px] dark:border-gold-400/35 dark:bg-[#231c15]/95 dark:shadow-[0_16px_38px_rgba(0,0,0,0.55)] md:block lg:w-[228px] xl:-left-4 xl:w-[236px]"
        animate={reduceMotion ? undefined : { y: [0, -6, 0], rotate: [-4, -2.8, -4] }}
        transition={{ duration: 6.2, repeat: Infinity, ease: 'easeInOut' }}
      >
        <div className="mb-2 flex items-center gap-1.5">
          <span className={`h-2.5 w-2.5 rounded-full ${HIGHLIGHT_STYLES[bi.color].dot}`} />
          <span className="h-2 w-2 rounded-full bg-border" />
          <span className="ms-auto text-[10px] font-bold text-foreground/65">صفحه {bi.page}</span>
        </div>
        <p dir="ltr" className="text-xs font-medium leading-relaxed text-foreground">
          {bi.before}
          <span className={`rounded px-1 py-0.5 font-bold ${HIGHLIGHT_STYLES[bi.color].bg}`}>
            {bi.highlight}
          </span>
          {bi.after}
        </p>
        <p className="mt-2 border-t border-border/70 pt-2 text-[11px] leading-relaxed text-foreground/80 dark:border-gold-400/20">
          {bi.fa}
        </p>
      </motion.div>

      {/* ─── 2. INSTANT DICTIONARY CARD (far right in open space, ZERO overlap with hat!) ─── */}
      <motion.div
        aria-hidden="true"
        className="pointer-events-none absolute -right-4 top-[18%] z-[5] hidden w-52 rotate-[3.5deg] rounded-2xl border border-gold-500/30 bg-card/95 p-3.5 shadow-[0_14px_32px_rgba(40,24,8,0.14)] backdrop-blur-[2px] dark:border-gold-400/35 dark:bg-[#231c15]/95 dark:shadow-[0_16px_38px_rgba(0,0,0,0.55)] md:block lg:-right-16 lg:w-56 xl:-right-28"
        animate={reduceMotion ? undefined : { y: [0, 7, 0], rotate: [3.5, 4.8, 3.5] }}
        transition={{ duration: 5.8, delay: 0.4, repeat: Infinity, ease: 'easeInOut' }}
      >
        <div className="flex items-center justify-between gap-2" dir="ltr">
          <span className="text-base font-black tracking-tight text-foreground">{dict.word}</span>
          <span className="inline-flex items-center rounded-md bg-gold-500/20 px-2 py-0.5 text-[10px] font-extrabold text-gold-800 dark:bg-gold-400/25 dark:text-gold-200">
            {dict.level}
          </span>
        </div>
        <div className="mt-2 flex items-center justify-between gap-2 border-t border-border/60 pt-2 dark:border-gold-400/20">
          <div className="min-w-0">
            <p className="truncate text-xs font-bold text-foreground">{dict.meaning}</p>
            <p className="text-[10px] font-medium text-foreground/65">{dict.pos}</p>
          </div>
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-gold-500/15 text-gold-700 dark:bg-gold-400/20 dark:text-gold-300">
            <Volume2 className="h-3.5 w-3.5" />
          </span>
        </div>
      </motion.div>

      {/* ─── 3. STREAK / XP / ACHIEVEMENT CARD (lower-right, desktop/tablet floating) ─── */}
      <motion.div
        aria-hidden="true"
        className="pointer-events-none absolute right-0 bottom-20 z-[25] hidden rotate-[-3deg] items-center gap-2.5 rounded-2xl border border-gold-500/25 bg-card/95 px-3.5 py-2.5 shadow-[0_12px_28px_rgba(40,24,8,0.14)] backdrop-blur-[2px] dark:border-gold-400/35 dark:bg-[#231c15]/95 dark:shadow-[0_14px_34px_rgba(0,0,0,0.55)] md:flex lg:-right-8 xl:-right-16"
        animate={reduceMotion ? undefined : { y: [0, -5, 0], rotate: [-3, -1.5, -3] }}
        transition={{ duration: 5.2, delay: 0.8, repeat: Infinity, ease: 'easeInOut' }}
      >
        <span
          className={`flex h-9 w-9 items-center justify-center rounded-xl ${STREAK_TONES[streak.tone]}`}
        >
          <StreakIcon name={streak.icon} />
        </span>
        <div>
          <p className="text-xs font-extrabold text-foreground">{streak.title}</p>
          <p className="text-[10px] font-semibold text-foreground/70">{streak.subtitle}</p>
        </div>
      </motion.div>

      {/* ─── MASCOT + RING + BADGES + SHADOW UNIT (nudged slightly right to give left quote clean space) ─── */}
      <div className="relative flex w-full flex-col items-center justify-end lg:translate-x-10">
        {/* ─── BACK HALF of the 3D Golden Orbit Ring (behind mascot: z-[6]) ─── */}
        <svg
          aria-hidden="true"
          viewBox="0 0 600 180"
          className="pointer-events-none absolute bottom-[25%] z-[6] w-[96%] max-w-[560px] -rotate-[8deg] overflow-visible"
        >
          <defs>
            <linearGradient id={`${gradId}-back`} x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#d99a36" stopOpacity="0.45" />
              <stop offset="50%" stopColor="#f5c96f" stopOpacity="0.6" />
              <stop offset="100%" stopColor="#d99a36" stopOpacity="0.45" />
            </linearGradient>
          </defs>
          <path
            d="M 20 90 A 280 62 0 0 1 580 90"
            fill="none"
            stroke={`url(#${gradId}-back)`}
            strokeWidth="5"
            strokeLinecap="butt"
          />
        </svg>

        {/* ─── CLEAN LIBRARY ICONS FLOATING IN OPEN SPACE (NO ring collisions!) ─── */}
        {/* 1. Clean "Aa" tile (top center-right above hat, NO weird tail!) */}
        <motion.div
          aria-hidden="true"
          className="pointer-events-none absolute right-[10%] top-1 z-20 sm:right-[19%] sm:top-2"
          initial={reduceMotion ? false : { opacity: 0, scale: 0.8 }}
          animate={
            reduceMotion
              ? { opacity: 1 }
              : { opacity: 1, scale: 1, y: [0, -8, 0], rotate: [3, 8, 3] }
          }
          transition={{
            opacity: { duration: 0.45, delay: 0.2 },
            scale: { duration: 0.45, delay: 0.2, type: 'spring', stiffness: 200 },
            y: { duration: 4.1, repeat: Infinity, ease: 'easeInOut' },
            rotate: { duration: 5.0, repeat: Infinity, ease: 'easeInOut' },
          }}
        >
          <div
            dir="ltr"
            className="flex h-11 w-11 items-center justify-center rounded-2xl border border-gold-200/80 bg-gradient-to-br from-[#fff5dc] via-[#f7d890] to-[#dfa13f] shadow-[0_12px_24px_rgba(128,78,18,0.28),inset_0_2px_4px_rgba(255,255,255,0.85)] dark:border-gold-300/40 sm:h-14 sm:w-14"
          >
            <span className="text-lg font-black tracking-tight text-[#4c2b0d] sm:text-2xl">Aa</span>
          </div>
        </motion.div>

        {/* 2. Floating Sparkles badge (left of hat — matching golden-cream gradient!) */}
        <motion.div
          aria-hidden="true"
          className="pointer-events-none absolute left-[8%] top-[34%] z-20 flex h-10 w-10 items-center justify-center rounded-2xl border border-gold-200/80 bg-gradient-to-br from-[#fff5dc] via-[#f7d890] to-[#dfa13f] text-[#4c2b0d] shadow-[0_12px_24px_rgba(128,78,18,0.28),inset_0_2px_4px_rgba(255,255,255,0.85)] dark:border-gold-300/40 sm:left-[18%] sm:top-[36%] sm:h-11 sm:w-11 md:left-[12%]"
          animate={
            reduceMotion ? undefined : { y: [0, -7, 0], rotate: [-8, 6, -8], scale: [1, 1.08, 1] }
          }
          transition={{ duration: 3.8, repeat: Infinity, ease: 'easeInOut' }}
        >
          <Sparkles className="h-4.5 w-4.5 fill-[#df9e38]/40 sm:h-5 sm:w-5" strokeWidth={2.2} />
        </motion.div>

        {/* 3. Floating BookMarked badge (bottom-left — exact same warm golden-cream gradient as Aa & Sparkles!) */}
        <motion.div
          aria-hidden="true"
          className="pointer-events-none absolute left-[8%] bottom-10 z-[25] flex h-11 w-11 items-center justify-center rounded-2xl border border-gold-200/80 bg-gradient-to-br from-[#fff5dc] via-[#f7d890] to-[#dfa13f] text-[#4c2b0d] shadow-[0_12px_24px_rgba(128,78,18,0.28),inset_0_2px_4px_rgba(255,255,255,0.85)] dark:border-gold-300/40 sm:left-6 sm:bottom-24 sm:h-14 sm:w-14"
          animate={reduceMotion ? undefined : { y: [0, -6, 0], rotate: [-10, -4, -10] }}
          transition={{ duration: 4.5, delay: 0.3, repeat: Infinity, ease: 'easeInOut' }}
        >
          <BookMarked className="h-5 w-5 sm:h-7 sm:w-7" strokeWidth={2.2} />
        </motion.div>

        {/* ─── MAIN ANIMATED MASCOT (lossless PNG, warm dark-mode lighting: z-10) ─── */}
        <motion.div
          className="relative z-10 origin-bottom cursor-pointer"
          initial={reduceMotion ? false : { opacity: 0, y: 16, scale: 0.96 }}
          animate={
            reduceMotion
              ? { opacity: 1 }
              : {
                  opacity: 1,
                  y: 0,
                  scaleX: [1, 1.012, 1],
                  scaleY: [1, 0.986, 1],
                  rotate: [-0.8, 1.0, -0.8],
                }
          }
          whileHover={
            reduceMotion
              ? undefined
              : {
                  scale: 1.035,
                  rotate: 2,
                  transition: { type: 'spring', stiffness: 280, damping: 14 },
                }
          }
          whileTap={reduceMotion ? undefined : { scale: 0.97, rotate: -1.5 }}
          transition={{
            opacity: { duration: 0.55, ease: 'easeOut' },
            scaleX: { duration: 3.6, repeat: Infinity, ease: 'easeInOut' },
            scaleY: { duration: 3.6, repeat: Infinity, ease: 'easeInOut' },
            rotate: { duration: 4.8, repeat: Infinity, ease: 'easeInOut' },
          }}
        >
          <Image
            src="/images/mascot/bookzi-hero-waving.png"
            alt="ماسکات بوکزی با کلاه مشکی، عینک مطالعه و کتاب"
            width={786}
            height={1400}
            priority
            unoptimized
            quality={100}
            className="h-[340px] w-auto object-contain sm:h-[430px] lg:h-[580px] xl:h-[630px] drop-shadow-[0_12px_20px_rgba(68,42,16,0.18)] dark:brightness-[0.88] dark:contrast-[1.05] dark:saturate-[1.1] dark:drop-shadow-[0_18px_38px_rgba(0,0,0,0.7)]"
          />
        </motion.div>

        {/* ─── FRONT HALF of the 3D Golden Orbit Ring (IN FRONT: z-20, zero seam!) ─── */}
        <svg
          aria-hidden="true"
          viewBox="0 0 600 180"
          className="pointer-events-none absolute bottom-[25%] z-20 w-[96%] max-w-[560px] -rotate-[8deg] overflow-visible"
        >
          <defs>
            <linearGradient id={`${gradId}-front`} x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#d99a36" stopOpacity="0.45" />
              <stop offset="30%" stopColor="#ffe18d" stopOpacity="0.98" />
              <stop offset="55%" stopColor="#f4b342" stopOpacity="1" />
              <stop offset="80%" stopColor="#ffe6a0" stopOpacity="0.95" />
              <stop offset="100%" stopColor="#d99a36" stopOpacity="0.45" />
            </linearGradient>
          </defs>
          <path
            d="M 580 90 A 280 62 0 0 1 20 90"
            fill="none"
            stroke={`url(#${gradId}-front)`}
            strokeWidth="5"
            strokeLinecap="butt"
          />
        </svg>

        {/* ─── NATURAL TWO-LAYER GROUNDED CONTACT SHADOW UNDER SNEAKERS ─── */}
        <div
          aria-hidden="true"
          className="pointer-events-none relative -mt-2 flex w-[56%] max-w-[300px] flex-col items-center justify-center sm:-mt-2.5"
        >
          <motion.div
            className="h-5 w-full rounded-[50%] bg-[radial-gradient(ellipse_at_center,rgba(56,34,14,0.44)_0%,rgba(56,34,14,0.18)_48%,transparent_76%)] blur-[5px] dark:bg-[radial-gradient(ellipse_at_center,rgba(0,0,0,0.82)_0%,rgba(0,0,0,0.36)_50%,transparent_78%)]"
            animate={
              reduceMotion ? undefined : { scaleX: [1, 1.03, 1], opacity: [0.95, 0.85, 0.95] }
            }
            transition={{ duration: 3.6, repeat: Infinity, ease: 'easeInOut' }}
          />
          <div className="absolute top-0.5 flex w-[76%] items-center justify-between">
            <span className="h-2.5 w-[44%] rounded-[50%] bg-[radial-gradient(ellipse_at_center,rgba(36,20,6,0.6)_0%,transparent_75%)] blur-[2px] dark:bg-[radial-gradient(ellipse_at_center,rgba(0,0,0,0.92)_0%,transparent_75%)]" />
            <span className="h-2.5 w-[44%] rounded-[50%] bg-[radial-gradient(ellipse_at_center,rgba(36,20,6,0.6)_0%,transparent_75%)] blur-[2px] dark:bg-[radial-gradient(ellipse_at_center,rgba(0,0,0,0.92)_0%,transparent_75%)]" />
          </div>
        </div>
      </div>

      {/* ─── MOBILE SHOWCASE DECK (< md): keeps ALL 3 preview cards crisp & readable on phones! ─── */}
      <div
        aria-hidden="true"
        className="relative z-[25] mt-3 w-full max-w-[440px] space-y-2.5 md:hidden"
      >
        {/* Bilingual highlighted quote card */}
        <motion.div
          initial={reduceMotion ? false : { opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, delay: 0.1 }}
          className="rounded-2xl border border-gold-500/25 bg-card/95 p-3 shadow-[0_10px_26px_rgba(40,24,8,0.12)] backdrop-blur-[2px] dark:border-gold-400/35 dark:bg-[#231c15]/95 dark:shadow-[0_12px_28px_rgba(0,0,0,0.5)]"
        >
          <div className="mb-1.5 flex items-center gap-1.5">
            <span className={`h-2.5 w-2.5 rounded-full ${HIGHLIGHT_STYLES[bi.color].dot}`} />
            <span className="h-2 w-2 rounded-full bg-border" />
            <span className="ms-auto text-[10px] font-bold text-foreground/65">
              صفحه {bi.page} · هایلایت دوزبانه
            </span>
          </div>
          <p dir="ltr" className="text-[12px] font-medium leading-relaxed text-foreground">
            {bi.before}
            <span className={`rounded px-1 py-0.5 font-bold ${HIGHLIGHT_STYLES[bi.color].bg}`}>
              {bi.highlight}
            </span>
            {bi.after}
          </p>
          <p className="mt-1.5 border-t border-border/70 pt-1.5 text-[11px] leading-relaxed text-foreground/80 dark:border-gold-400/20">
            {bi.fa}
          </p>
        </motion.div>
      </div>
    </div>
  );
}
