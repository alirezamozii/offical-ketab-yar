'use client'

import { useEffect, useMemo, useState } from 'react'
import { useReadingStreak } from '@/hooks/reader/use-reading-streak'
import { getLocalProgress } from '@/hooks/reader/use-local-progress'
import { onXPUpdate } from '@/lib/xp-events'
import { STORAGE_KEYS } from '@/lib/storage-keys'
import {
  ACHIEVEMENT_XP_MAP,
  enqueueAchievementUnlock,
  readAchievementsSeen,
  readPendingCelebrations,
  REWARD_NOTIFICATIONS_EVENT,
} from '@/lib/reward-notifications'

const GAMES_PLAYED_KEY = STORAGE_KEYS.vocabGamesPlayed

export interface Achievement {
  id: string
  title: string
  description: string
  icon: string // emoji or lucide name key
  color: string // gradient
  unlocked: boolean
  progress?: number // 0-100 for locked achievements
}

function loadGamesPlayed(): number {
  if (typeof window === 'undefined') return 0
  try {
    const raw = localStorage.getItem(GAMES_PLAYED_KEY)
    const n = Number(raw)
    return Number.isFinite(n) ? n : 0
  } catch {
    return 0
  }
}

export function useAchievements() {
  const { data: streak } = useReadingStreak()
  const [newlyUnlocked, setNewlyUnlocked] = useState<string[]>([])
  const [seen, setSeen] = useState<Set<string>>(() => new Set())
  const [gamesPlayed, setGamesPlayed] = useState(0)
  const [progressTick, setProgressTick] = useState(0)
  const [loaded, setLoaded] = useState(false)

  // Compute current progress data only after client mount (`loaded`) so
  // SSR HTML and initial client hydration produce identical output.
  // eslint-disable-next-line react-hooks/exhaustive-deps -- progressTick intentionally invalidates localStorage read
  const progressMap = useMemo(() => (loaded ? getLocalProgress() : {}), [loaded, progressTick])
  const booksStarted = Object.keys(progressMap).length
  const booksCompleted = Object.values(progressMap).filter(
    (p) => p.percent >= 100,
  ).length
  const currentStreak = streak.currentStreak
  const longestStreak = streak.longestStreak
  const totalReadingDays = streak.totalReadingDays

  const vocabCount = loaded
    ? (window as unknown as { __kyVocabCount?: number }).__kyVocabCount || 0
    : 0

  useEffect(() => {
    setSeen(readAchievementsSeen())
    setGamesPlayed(loadGamesPlayed())
    setLoaded(true)

    const refresh = () => {
      setSeen(readAchievementsSeen())
      setGamesPlayed(loadGamesPlayed())
      setProgressTick((t) => t + 1)
    }

    const onStorage = (e: StorageEvent) => {
      if (
        e.key === STORAGE_KEYS.achievementsSeen ||
        e.key === GAMES_PLAYED_KEY ||
        e.key === STORAGE_KEYS.progress ||
        e.key === STORAGE_KEYS.pendingCelebrations
      ) {
        refresh()
      }
    }

    const onLocalStorage = (e: Event) => {
      const ce = e as CustomEvent<{ key?: string }>
      if (
        !ce.detail?.key ||
        ce.detail.key === STORAGE_KEYS.progress ||
        ce.detail.key === STORAGE_KEYS.achievementsSeen ||
        ce.detail.key === GAMES_PLAYED_KEY
      ) {
        refresh()
      }
    }

    window.addEventListener('storage', onStorage)
    window.addEventListener('ky:storage', onLocalStorage)
    window.addEventListener('ky:progress-updated', refresh)
    window.addEventListener(REWARD_NOTIFICATIONS_EVENT, refresh)
    return () => {
      window.removeEventListener('storage', onStorage)
      window.removeEventListener('ky:storage', onLocalStorage)
      window.removeEventListener('ky:progress-updated', refresh)
      window.removeEventListener(REWARD_NOTIFICATIONS_EVENT, refresh)
    }
  }, [])

  // Detect game plays & XP updates (which may follow reading progress or vocab games)
  useEffect(() => {
    const unsubscribe = onXPUpdate(({ body }) => {
      if (Number(body.vocabGameXP) > 0) {
        const next = loadGamesPlayed() + 1
        try {
          localStorage.setItem(GAMES_PLAYED_KEY, String(next))
        } catch {}
        setGamesPlayed(next)
      }
      setProgressTick((t) => t + 1)
    })
    return unsubscribe
  }, [])

  const achievements: Achievement[] = useMemo<Achievement[]>(() => [
    {
      id: 'first-book',
      title: 'آغاز سفر',
      description: 'اولین کتاب را شروع کن',
      icon: '📖',
      color: 'from-amber-400 to-orange-500',
      unlocked: booksStarted >= 1,
      progress: Math.min(100, booksStarted * 100),
    },
    {
      id: 'first-finish',
      title: 'پایان اولین کتاب',
      description: 'یک کتاب را تا انتها بخوان',
      icon: '🏆',
      color: 'from-emerald-400 to-teal-500',
      unlocked: booksCompleted >= 1,
      progress: Math.min(100, booksCompleted * 100),
    },
    {
      id: 'streak-3',
      title: 'سه روز متوالی',
      description: '۳ روز پشت سر هم بخوان',
      icon: '🔥',
      color: 'from-rose-400 to-red-500',
      unlocked: longestStreak >= 3,
      progress: Math.min(100, (longestStreak / 3) * 100),
    },
    {
      id: 'streak-7',
      title: 'یک هفته پایدار',
      description: '۷ روز متوالی مطالعه',
      icon: '⚡',
      color: 'from-violet-400 to-purple-500',
      unlocked: longestStreak >= 7,
      progress: Math.min(100, (longestStreak / 7) * 100),
    },
    {
      id: 'streak-30',
      title: 'یک ماه پایدار',
      description: '۳۰ روز متوالی مطالعه',
      icon: '👑',
      color: 'from-yellow-400 to-amber-500',
      unlocked: longestStreak >= 30,
      progress: Math.min(100, (longestStreak / 30) * 100),
    },
    {
      id: 'reader-10',
      title: 'وفادار به کتاب',
      description: 'در ۱۰ روز مختلف مطالعه کن',
      icon: '📚',
      color: 'from-sky-400 to-blue-500',
      unlocked: totalReadingDays >= 10,
      progress: Math.min(100, (totalReadingDays / 10) * 100),
    },
    {
      id: 'books-5',
      title: 'کتاب‌خوان',
      description: '۵ کتاب را شروع کن',
      icon: '🌟',
      color: 'from-fuchsia-400 to-pink-500',
      unlocked: booksStarted >= 5,
      progress: Math.min(100, (booksStarted / 5) * 100),
    },
    {
      id: 'books-finish-3',
      title: 'پایان‌بنده',
      description: '۳ کتاب را تمام کن',
      icon: '🎓',
      color: 'from-cyan-400 to-sky-500',
      unlocked: booksCompleted >= 3,
      progress: Math.min(100, (booksCompleted / 3) * 100),
    },
    {
      id: 'vocab-50',
      title: 'واژه‌شناس',
      description: '۵۰ واژه ذخیره کن',
      icon: '📝',
      color: 'from-lime-400 to-emerald-500',
      unlocked: vocabCount >= 50,
      progress: Math.min(100, (vocabCount / 50) * 100),
    },
    {
      id: 'games-5',
      title: 'بازی‌باز',
      description: '۵ بازی واژگان انجام بده',
      icon: '🎮',
      color: 'from-indigo-400 to-violet-500',
      unlocked: gamesPlayed >= 5,
      progress: Math.min(100, (gamesPlayed / 5) * 100),
    },
    {
      id: 'streak-30-cur',
      title: 'یک ماهه',
      description: 'استمرار فعلی ۳۰ روزه',
      icon: '🌙',
      color: 'from-amber-300 to-orange-500',
      unlocked: currentStreak >= 30,
      progress: Math.min(100, (currentStreak / 30) * 100),
    },
    {
      id: 'books-10-start',
      title: 'فصل‌خوان',
      description: '۱۰ کتاب را شروع کن',
      icon: '🗂️',
      color: 'from-rose-400 to-red-500',
      unlocked: booksStarted >= 10,
      progress: Math.min(100, (booksStarted / 10) * 100),
    },
    {
      id: 'three-days-club',
      title: 'سه‌روزه اومدی، دمت گرم!',
      description: 'در مجموع ۳ روز مختلف مطالعه کن',
      icon: '☕',
      color: 'from-amber-400 to-yellow-500',
      unlocked: totalReadingDays >= 3,
      progress: Math.min(100, (totalReadingDays / 3) * 100),
    },
    {
      id: 'vocab-hunter-10',
      title: 'شکارچی واژه‌ها',
      description: '۱۰ واژه تازه از کتاب‌ها ذخیره کن',
      icon: '🎯',
      color: 'from-teal-400 to-emerald-500',
      unlocked: vocabCount >= 10,
      progress: Math.min(100, (vocabCount / 10) * 100),
    },
    {
      id: 'walking-dictionary',
      title: 'دیکشنری متحرک',
      description: '۱۵۰ واژه در گنجینه لغاتت جمع کن',
      icon: '🧠',
      color: 'from-sky-400 to-indigo-500',
      unlocked: vocabCount >= 150,
      progress: Math.min(100, (vocabCount / 150) * 100),
    },
    {
      id: 'first-game-round',
      title: 'اولین راند بازی',
      description: 'یک دور بازی واژگان را به پایان برسان',
      icon: '🕹️',
      color: 'from-emerald-400 to-cyan-500',
      unlocked: gamesPlayed >= 1,
      progress: Math.min(100, gamesPlayed * 100),
    },
    {
      id: 'book-gamer-20',
      title: 'گیمر کتاب‌خوان',
      description: '۲۰ بار بازی‌های لغت را بازی کن',
      icon: '🏅',
      color: 'from-amber-500 to-orange-600',
      unlocked: gamesPlayed >= 20,
      progress: Math.min(100, (gamesPlayed / 20) * 100),
    },
    {
      id: 'five-books-finished',
      title: 'قفسه‌فتح‌کن',
      description: '۵ کتاب را کامل به پایان برسان',
      icon: '💎',
      color: 'from-gold-400 to-amber-600',
      unlocked: booksCompleted >= 5,
      progress: Math.min(100, (booksCompleted / 5) * 100),
    },
  ], [booksStarted, booksCompleted, longestStreak, totalReadingDays, currentStreak, vocabCount, gamesPlayed])

  // Detect newly unlocked achievements and enqueue them persistently.
  // Crucially, we do NOT mark `achievementsSeen` here — that happens only
  // when AchievementCelebration presents/dismisses the modal outside Reader.
  useEffect(() => {
    if (!loaded) return
    const pendingKeys = new Set(readPendingCelebrations().map((p) => p.key))
    const newly: string[] = []

    for (const a of achievements) {
      if (a.unlocked && !seen.has(a.id)) {
        newly.push(a.id)
        if (!pendingKeys.has(`ach:${a.id}`)) {
          enqueueAchievementUnlock({
            id: a.id,
            title: a.title,
            description: a.description,
            icon: a.icon,
            color: a.color,
            xp: ACHIEVEMENT_XP_MAP[a.id] ?? 100,
          })
        }
      }
    }

    if (newly.length > 0) {
      setNewlyUnlocked(newly)
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('bookzi:achievement-unlocked'))
      }
    } else {
      setNewlyUnlocked([])
    }
  }, [loaded, achievements, seen, booksStarted, booksCompleted, longestStreak, totalReadingDays, currentStreak, vocabCount, gamesPlayed])

  const unlockedCount = achievements.filter((a) => a.unlocked).length

  return { achievements, unlockedCount, total: achievements.length, newlyUnlocked }
}

/** Allow vocabulary count to be set from outside for achievement tracking. */
export function setVocabCount(n: number) {
  if (typeof window !== 'undefined') {
    ;(window as unknown as { __kyVocabCount?: number }).__kyVocabCount = n
  }
}
