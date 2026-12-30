'use client';

import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { cn } from '@/lib/utils';
import { getRankColor, getRankEmoji, toPersianNumber } from '@/lib/gamification';
import { ArrowDown, ArrowUp, BookOpen, Crown, Minus, TrendingUp, Trophy, Zap } from 'lucide-react';
import {
  AnimatePresence,
  LayoutGroup,
  MotionConfig,
  motion,
  useReducedMotion,
} from 'framer-motion';
import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, keepPreviousData } from '@tanstack/react-query';
import { queryKeys, fetchLeaderboard } from '@/lib/api/queries';

type Period = 'daily' | 'weekly' | 'monthly' | 'yearly' | 'alltime';

interface LeaderboardEntry {
  rank: number;
  ownerId: string;
  name: string;
  avatar: string;
  avatarImage?: string;
  image?: string;
  ringColor?: string;
  xpGained: number;
  pagesRead: number;
  totalXP: number;
  level: number;
  levelTitle: string;
  isCurrentUser: boolean;
  rankChange: number;
}

interface LeaderboardResponse {
  period: Period;
  entries: LeaderboardEntry[];
  currentUserRank: number | null;
  currentUserRankChange: number;
  totalUsers: number;
}

const PERIODS: Array<{ value: Period; label: string }> = [
  { value: 'daily', label: 'امروز' },
  { value: 'weekly', label: 'هفته' },
  { value: 'monthly', label: 'ماه' },
  { value: 'yearly', label: 'سال' },
  { value: 'alltime', label: 'همیشه' },
];

const TOP3_GRADIENTS: Record<number, string> = {
  1: 'from-yellow-500/15 via-amber-400/5 to-transparent',
  2: 'from-gray-400/15 via-slate-300/5 to-transparent',
  3: 'from-orange-600/15 via-orange-400/5 to-transparent',
};

const TOP3_RING: Record<number, string> = {
  1: 'ring-yellow-500',
  2: 'ring-gray-400',
  3: 'ring-orange-600',
};

const RANK_SPRING = {
  type: 'spring' as const,
  stiffness: 260,
  damping: 28,
  mass: 0.9,
};

/** Crisp, velocity-preserving spring for rank swap `layout="position"` animations. */
const RANK_SWAP_SPRING = {
  type: 'spring' as const,
  stiffness: 380,
  damping: 34,
  mass: 0.85,
};

/** Lightweight GPU/rAF eased counter that rolls smoothly from the previous value to the next. */
function AnimatedPersianNumber({ value, duration = 520 }: { value: number; duration?: number }) {
  const prefersReduced = useReducedMotion();
  const [display, setDisplay] = useState(value);
  const fromRef = useRef(value);

  useEffect(() => {
    if (prefersReduced || fromRef.current === value) {
      fromRef.current = value;
      setDisplay(value);
      return;
    }
    const startVal = fromRef.current;
    const diff = value - startVal;
    let rafId = 0;
    const startTime = performance.now();

    const tick = (now: number) => {
      const t = Math.min(1, (now - startTime) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      const next = startVal + diff * eased;
      fromRef.current = next;
      setDisplay(next);
      if (t < 1) {
        rafId = requestAnimationFrame(tick);
      } else {
        fromRef.current = value;
        setDisplay(value);
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [value, duration, prefersReduced]);

  return <>{toPersianNumber(Math.round(display))}</>;
}

interface LeaderboardClientProps {
  initialPeriod?: Period;
  initialData?: LeaderboardResponse | null;
}

export function LeaderboardClient({
  initialPeriod = 'weekly',
  initialData = null,
}: LeaderboardClientProps) {
  const [activeTab, setActiveTab] = useState<Period>(initialPeriod);

  // Phase 3 R-FE.2: TanStack Query with caching, keepPreviousData, instant tab switches,
  // and gentle background-aware polling so live rank swaps animate smoothly when tab is visible.
  const {
    data: queryData,
    isLoading: loading,
    refetch,
  } = useQuery({
    queryKey: queryKeys.leaderboard(activeTab),
    queryFn: () => fetchLeaderboard(activeTab) as Promise<LeaderboardResponse>,
    initialData: activeTab === initialPeriod ? (initialData ?? undefined) : undefined,
    placeholderData: keepPreviousData,
    staleTime: 60_000,
    refetchInterval: 60_000,
    refetchIntervalInBackground: false,
  });

  useEffect(() => {
    const onRefresh = () => {
      void refetch();
    };
    window.addEventListener('bookzi:lb-refresh', onRefresh);
    return () => window.removeEventListener('bookzi:lb-refresh', onRefresh);
  }, [refetch]);

  const data = queryData ?? null;

  // Track rank shifts between updates (tab switches or live refreshes) so climbing rows lift/pulse
  // and displaced rows settle smoothly.
  const prevRanksRef = useRef<Map<string, number>>(new Map());
  const [liveShifts, setLiveShifts] = useState<Record<string, { delta: number; seq: number }>>({});
  const shiftSeqRef = useRef(0);
  const clearTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const entries = data?.entries;
    if (!entries || entries.length === 0) return;

    const prev = prevRanksRef.current;
    const shifts: Record<string, { delta: number; seq: number }> = {};
    let hasShift = false;

    if (prev.size > 0) {
      const nextSeq = shiftSeqRef.current + 1;
      for (const entry of entries) {
        const oldRank = prev.get(entry.ownerId);
        if (oldRank !== undefined && oldRank !== entry.rank) {
          shifts[entry.ownerId] = { delta: oldRank - entry.rank, seq: nextSeq };
          hasShift = true;
        }
      }
      if (hasShift) shiftSeqRef.current = nextSeq;
    }

    const nextMap = new Map<string, number>();
    for (const entry of entries) {
      nextMap.set(entry.ownerId, entry.rank);
    }
    prevRanksRef.current = nextMap;

    if (hasShift) {
      setLiveShifts(shifts);
      if (clearTimerRef.current) clearTimeout(clearTimerRef.current);
      clearTimerRef.current = setTimeout(() => {
        setLiveShifts({});
      }, 950);
    }
  }, [data]);

  useEffect(() => {
    return () => {
      if (clearTimerRef.current) clearTimeout(clearTimerRef.current);
    };
  }, []);

  const currentUser = useMemo(() => data?.entries.find((e) => e.isCurrentUser) ?? null, [data]);

  return (
    <MotionConfig reducedMotion="user">
      <div className="space-y-6">
        {/* Current user's rank card */}
        {data?.currentUserRank != null && currentUser ? (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
          >
            <Card className="overflow-hidden border-2 border-gold-500/40 bg-gradient-to-br from-gold-500/10 via-transparent to-transparent">
              <CardContent className="pt-5 sm:pt-6">
                <div className="flex flex-wrap items-center justify-between gap-3 sm:gap-4">
                  <div className="flex items-center gap-3 sm:gap-4">
                    <motion.div
                      key={currentUser.rank}
                      initial={{ scale: 0.82, opacity: 0.6 }}
                      animate={{ scale: 1, opacity: 1 }}
                      transition={RANK_SPRING}
                      className={cn(
                        'text-3xl font-extrabold tabular-nums sm:text-4xl',
                        getRankColor(currentUser.rank),
                      )}
                      aria-label={`رتبه ${toPersianNumber(currentUser.rank)}`}
                    >
                      {getRankEmoji(currentUser.rank)}
                    </motion.div>
                    <div>
                      <p className="text-xs text-muted-foreground sm:text-sm">رتبه شما</p>
                      <p className="text-xl font-bold tabular-nums sm:text-2xl">
                        <AnimatedPersianNumber value={currentUser.rank} />{' '}
                        <span className="text-sm font-medium text-muted-foreground sm:text-base">
                          از <AnimatedPersianNumber value={data.totalUsers} />
                        </span>
                      </p>
                    </div>
                    <RankChangeChip delta={data.currentUserRankChange} />
                  </div>
                  <div className="space-y-1 text-start">
                    <div className="flex items-center justify-end gap-2">
                      <span className="font-bold tabular-nums text-gold-600 dark:text-gold-400">
                        <AnimatedPersianNumber value={currentUser.xpGained} /> XP
                      </span>
                      <Zap className="h-4 w-4 text-gold-600 dark:text-gold-400" />
                    </div>
                    <div className="flex items-center justify-end gap-2 text-xs tabular-nums text-muted-foreground sm:text-sm">
                      <span>
                        <AnimatedPersianNumber value={currentUser.pagesRead} /> صفحه
                      </span>
                      <TrendingUp className="h-3.5 w-3.5" />
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>
          </motion.div>
        ) : null}

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Trophy className="h-6 w-6 text-gold-600 dark:text-gold-400" />
              لیدربورد
            </CardTitle>
            <CardDescription>رتبه‌بندی برترین خوانندگان بوکزی</CardDescription>
          </CardHeader>
          <CardContent>
            <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as Period)}>
              <TabsList className="scroll-x-mobile flex h-auto w-full overflow-x-auto rounded-lg p-1 sm:grid sm:grid-cols-5 sm:overflow-visible">
                {PERIODS.map((p) => (
                  <TabsTrigger
                    key={p.value}
                    value={p.value}
                    className="min-w-[64px] flex-shrink-0 px-3 py-1.5 text-xs sm:min-w-0 sm:flex-initial sm:text-sm"
                  >
                    {p.label}
                  </TabsTrigger>
                ))}
              </TabsList>

              {PERIODS.map((p) => (
                <TabsContent key={p.value} value={p.value} className="mt-6 space-y-2">
                  {loading ? (
                    <div className="space-y-2">
                      {Array.from({ length: 8 }).map((_, i) => (
                        <Skeleton key={i} className="h-20 w-full rounded-xl" />
                      ))}
                    </div>
                  ) : !data ||
                    data.entries.length === 0 ||
                    // Also show empty state when the only entry is the current
                    // user with zero activity — the board is effectively empty.
                    (data.entries.length === 1 &&
                      data.entries[0].isCurrentUser &&
                      data.entries[0].pagesRead === 0 &&
                      data.entries[0].xpGained === 0) ? (
                    <div className="py-12 text-center">
                      <div className="relative mx-auto mb-4 flex h-16 w-16 items-center justify-center">
                        <div
                          aria-hidden="true"
                          className="absolute inset-0 rounded-full bg-gold-500/20 blur-xl"
                        />
                        <Trophy className="relative h-10 w-10 text-gold-500/70" />
                      </div>
                      <p className="text-sm font-semibold text-foreground">
                        هنوز کسی در این بازه فعالیتی نداشته
                      </p>
                      <p className="mt-1 text-xs text-muted-foreground">
                        اولین نفر باش و صدر جدول را از آن خود کن!
                      </p>
                      <Link
                        href="/library"
                        className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-gold-500 to-gold-700 px-4 py-2 text-xs font-bold text-white shadow-md shadow-gold-600/30 transition-[transform,opacity,colors,border-color,background-color] hover:shadow-lg hover:shadow-gold-600/40 active:scale-95"
                      >
                        <BookOpen className="h-3.5 w-3.5" />
                        شروع مطالعه
                      </Link>
                    </div>
                  ) : (
                    <PodiumLeaderboardLayout entries={data.entries} liveShifts={liveShifts} />
                  )}
                </TabsContent>
              ))}
            </Tabs>
          </CardContent>
        </Card>
      </div>
    </MotionConfig>
  );
}

/** Top-3 podium + compact rows for the rest. Always renders the vertical 2-1-3 podium even for 1–2 users. */
function PodiumLeaderboardLayout({
  entries,
  liveShifts,
}: {
  entries: LeaderboardEntry[];
  liveShifts: Record<string, { delta: number; seq: number }>;
}) {
  const top3 = entries.slice(0, 3);
  const rest = entries.slice(3);
  // Podium order is 2 - 1 - 3 (1st in the center, tallest)
  const podiumSlots: Array<{ rank: 1 | 2 | 3; entry?: LeaderboardEntry }> = [
    { rank: 2, entry: top3[1] },
    { rank: 1, entry: top3[0] },
    { rank: 3, entry: top3[2] },
  ];

  return (
    <LayoutGroup>
      <div className="space-y-6">
        <div className="grid grid-cols-3 items-end gap-1.5 sm:gap-4">
          {podiumSlots.map(({ rank, entry }) => {
            if (!entry) {
              const h = rank === 1 ? 'h-32 sm:h-40' : rank === 2 ? 'h-24 sm:h-32' : 'h-20 sm:h-28';
              return (
                <div key={`empty-${rank}`} className="flex flex-col items-center opacity-45">
                  <div className="mb-1 h-6" />
                  <div className="mb-2 flex h-12 w-12 items-center justify-center rounded-full border-2 border-dashed border-border text-xs font-bold text-muted-foreground sm:h-16 sm:w-16">
                    —
                  </div>
                  <p className="mb-2 text-[10px] font-medium text-muted-foreground sm:text-xs">
                    جایگاه {rank === 1 ? '۱' : rank === 2 ? '۲' : '۳'}
                  </p>
                  <div
                    className={cn(
                      'flex w-full items-start justify-center rounded-t-xl border border-dashed border-border/80 bg-muted/30 pt-3',
                      h,
                    )}
                  >
                    <span className="text-lg font-extrabold text-muted-foreground/60 sm:text-2xl">
                      {rank === 1 ? '۱' : rank === 2 ? '۲' : '۳'}
                    </span>
                  </div>
                </div>
              );
            }
            const shift = liveShifts[entry.ownerId];
            return (
              <PodiumColumn
                key={entry.ownerId}
                entry={entry}
                liveClimb={shift && shift.delta > 0 ? shift.delta : 0}
                shiftSeq={shift?.seq ?? 0}
              />
            );
          })}
        </div>
        {rest.length > 0 ? (
          <div className="scroll-brand max-h-[640px] space-y-2 overflow-y-auto pe-1">
            <AnimatePresence initial={false} mode="popLayout">
              {rest.map((entry, idx) => {
                const shift = liveShifts[entry.ownerId];
                return (
                  <LeaderboardRow
                    key={entry.ownerId || `r-${idx}`}
                    entry={entry}
                    index={idx}
                    liveDelta={shift?.delta ?? 0}
                    shiftSeq={shift?.seq ?? 0}
                  />
                );
              })}
            </AnimatePresence>
          </div>
        ) : null}
      </div>
    </LayoutGroup>
  );
}

function PodiumColumn({
  entry,
  liveClimb,
  shiftSeq,
}: {
  entry: LeaderboardEntry;
  liveClimb: number;
  shiftSeq: number;
}) {
  const isFirst = entry.rank === 1;
  const isSecond = entry.rank === 2;
  const isThird = entry.rank === 3;
  const enterDelay = isThird ? 0.04 : isSecond ? 0.1 : 0.18;

  return (
    <motion.div
      layout="position"
      transition={{ layout: RANK_SWAP_SPRING, ...RANK_SPRING }}
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      className="relative flex flex-col items-center"
    >
      {/* Crown for #1 */}
      <div className="mb-1 h-6">
        {isFirst && (
          <motion.span
            initial={{ y: -12, scale: 0.65, opacity: 0 }}
            animate={{ y: 0, scale: 1, opacity: 1 }}
            transition={{ ...RANK_SPRING, delay: 0.22 }}
            className="inline-block text-2xl animate-crown-float select-none"
          >
            👑
          </motion.span>
        )}
      </div>

      {/* Avatar + one-shot climb glow */}
      <div className="relative">
        {liveClimb > 0 ? (
          <motion.span
            key={`glow-${entry.rank}-${shiftSeq}`}
            aria-hidden="true"
            initial={{ opacity: 0.85, scale: 0.92 }}
            animate={{ opacity: 0, scale: 1.45 }}
            transition={{ duration: 0.9, ease: 'easeOut' }}
            className="pointer-events-none absolute -inset-1 rounded-full bg-emerald-400/45"
          />
        ) : null}
        <Avatar
          className={cn(
            'relative ring-2 ring-offset-1 ring-offset-background sm:ring-4 sm:ring-offset-2',
            'h-12 w-12 sm:h-16 sm:w-16',
            isFirst && 'ring-yellow-500',
            isSecond && 'ring-gray-400',
            isThird && 'ring-orange-600',
          )}
        >
          {entry.avatarImage || entry.image ? (
            <AvatarImage
              src={entry.avatarImage || entry.image}
              alt={entry.name}
              className="h-full w-full object-cover"
            />
          ) : null}
          <AvatarFallback
            className={cn(
              'bg-gradient-to-br font-bold text-white',
              isFirst && 'from-yellow-400 to-amber-600 text-sm sm:text-xl',
              isSecond && 'from-gray-300 to-slate-500 text-sm sm:text-xl',
              isThird && 'from-orange-500 to-orange-700 text-sm sm:text-xl',
            )}
          >
            {entry.avatar}
          </AvatarFallback>
        </Avatar>
        {liveClimb > 0 ? (
          <motion.span
            initial={{ opacity: 0, y: 6, scale: 0.8 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6 }}
            transition={RANK_SPRING}
            className="absolute -end-2 -top-2 inline-flex items-center gap-0.5 rounded-full bg-emerald-500 px-1.5 py-0.5 text-[10px] font-bold text-white shadow-sm"
          >
            <ArrowUp className="h-2.5 w-2.5" />
            {toPersianNumber(liveClimb)}
          </motion.span>
        ) : null}
      </div>

      {/* Name */}
      <p className="mt-2 max-w-[90px] truncate text-center text-xs font-bold sm:text-sm">
        {entry.name}
      </p>
      {entry.isCurrentUser ? (
        <Badge
          variant="outline"
          className="mt-0.5 border-gold-500 px-1.5 py-0 text-[9px] text-gold-600 dark:text-gold-400"
        >
          شما
        </Badge>
      ) : null}

      {/* XP badge */}
      <div className="mt-1 flex items-center gap-1">
        <Zap
          className={cn(
            'h-3 w-3',
            isFirst && 'text-yellow-500',
            isSecond && 'text-gray-400',
            isThird && 'text-orange-600',
          )}
        />
        <span className="text-[11px] font-bold tabular-nums">
          <AnimatedPersianNumber value={entry.xpGained} />
        </span>
      </div>

      {/* Podium pedestal — rises smoothly using GPU-only scaleY */}
      <motion.div
        initial={{ scaleY: 0.25, opacity: 0.55 }}
        animate={{ scaleY: 1, opacity: 1 }}
        transition={{ ...RANK_SPRING, delay: enterDelay }}
        className={cn(
          'mt-2 w-full max-w-[80px] origin-bottom rounded-t-lg bg-gradient-to-b text-center font-extrabold tabular-nums text-white shadow-lg sm:max-w-[100px]',
          isFirst && 'from-yellow-400 to-amber-600 h-14 sm:h-36',
          isSecond && 'from-gray-300 to-slate-500 h-12 sm:h-28',
          isThird && 'from-orange-500 to-orange-700 h-10 sm:h-20',
        )}
      >
        <div className="flex h-full items-center justify-center pt-1 text-lg sm:pt-2 sm:text-3xl">
          {getRankEmoji(entry.rank)}
        </div>
      </motion.div>
    </motion.div>
  );
}

function RankChangeChip({ delta }: { delta: number }) {
  if (!delta) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
        <Minus className="h-3 w-3" />
        بدون تغییر
      </span>
    );
  }
  if (delta > 0) {
    return (
      <motion.span
        key={`up-${delta}`}
        initial={{ scale: 0.85, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={RANK_SPRING}
        className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-400"
      >
        <ArrowUp className="h-3 w-3" />
        صعود {toPersianNumber(delta)} رتبه
      </motion.span>
    );
  }
  return (
    <motion.span
      key={`down-${delta}`}
      initial={{ scale: 0.85, opacity: 0 }}
      animate={{ scale: 1, opacity: 1 }}
      transition={RANK_SPRING}
      className="inline-flex items-center gap-1 rounded-full bg-rose-500/15 px-2 py-0.5 text-[11px] font-bold text-rose-700 dark:text-rose-400"
    >
      <ArrowDown className="h-3 w-3" />
      سقوط {toPersianNumber(Math.abs(delta))} رتبه
    </motion.span>
  );
}

function LeaderboardRow({
  entry,
  index,
  liveDelta,
}: {
  entry: LeaderboardEntry;
  index: number;
  liveDelta: number;
  shiftSeq: number;
}) {
  const isTopThree = entry.rank <= 3;
  const cappedDelay = Math.min(index * 0.035, 0.28);
  const isClimbing = liveDelta > 0;
  const isDropping = liveDelta < 0;
  const liveClimb = isClimbing ? liveDelta : 0;

  return (
    <motion.div
      layout="position"
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: -10, scale: 0.98 }}
      transition={{
        layout: RANK_SWAP_SPRING,
        opacity: { duration: 0.24, delay: cappedDelay },
        y: { duration: 0.28, delay: cappedDelay, ease: [0.22, 1, 0.36, 1] },
        scale: { duration: 0.2 },
      }}
      style={{
        zIndex: isClimbing ? 10 : isDropping ? 1 : 0,
      }}
      className={cn(
        'relative overflow-hidden rounded-xl border p-4 transition-[colors,border-color,background-color,box-shadow] hover:shadow-md',
        entry.isCurrentUser ? 'border-gold-500 bg-gold-500/5' : 'border-border',
        isTopThree && 'bg-gradient-to-l',
        isTopThree && TOP3_GRADIENTS[entry.rank],
      )}
    >
      {isTopThree ? (
        <div className="pointer-events-none absolute inset-0">
          <div
            className={cn(
              'h-full w-full bg-gradient-to-l to-transparent',
              entry.rank === 1 && 'from-yellow-500/30',
              entry.rank === 2 && 'from-gray-400/30',
              entry.rank === 3 && 'from-orange-600/30',
            )}
          />
        </div>
      ) : null}

      {isTopThree ? (
        <div className="absolute start-2 top-2">
          <Crown
            className={cn(
              'h-5 w-5',
              entry.rank === 1 && 'text-yellow-500',
              entry.rank === 2 && 'text-gray-400',
              entry.rank === 3 && 'text-orange-600',
            )}
          />
        </div>
      ) : null}

      <div className="relative flex items-center gap-2 sm:gap-4">
        <motion.div
          key={entry.rank}
          initial={{ scale: 0.85, opacity: 0.6 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={RANK_SPRING}
          className={cn(
            'min-w-[40px] text-center text-2xl font-extrabold tabular-nums sm:min-w-[56px] sm:text-3xl',
            getRankColor(entry.rank),
          )}
        >
          {getRankEmoji(entry.rank)}
        </motion.div>

        <Avatar
          className={cn(
            'h-10 w-10 sm:h-12 sm:w-12',
            isTopThree && 'ring-2 ring-offset-1 ring-offset-background sm:ring-2 sm:ring-offset-2',
            isTopThree && TOP3_RING[entry.rank],
          )}
        >
          {entry.avatarImage || entry.image ? (
            <AvatarImage
              src={entry.avatarImage || entry.image}
              alt={entry.name}
              className="h-full w-full object-cover"
            />
          ) : null}
          <AvatarFallback className="bg-gradient-to-br from-gold-500 to-gold-700 text-xs font-bold text-white sm:text-sm">
            {entry.avatar}
          </AvatarFallback>
        </Avatar>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <p className="truncate font-semibold">{entry.name}</p>
            {entry.isCurrentUser ? (
              <Badge variant="outline" className="border-gold-500 text-gold-600 dark:text-gold-400">
                شما
              </Badge>
            ) : null}
            {isClimbing ? (
              <motion.span
                initial={{ opacity: 0, y: 4, scale: 0.85 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                transition={RANK_SPRING}
                className="inline-flex items-center gap-0.5 rounded-full bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-400"
              >
                <ArrowUp className="h-2.5 w-2.5" />+{toPersianNumber(liveClimb)}
              </motion.span>
            ) : !entry.isCurrentUser && entry.rankChange !== 0 ? (
              <span
                className={cn(
                  'inline-flex items-center gap-0.5 text-[10px] font-bold',
                  entry.rankChange > 0 ? 'text-emerald-600' : 'text-rose-600',
                )}
              >
                {entry.rankChange > 0 ? (
                  <ArrowUp className="h-2.5 w-2.5" />
                ) : (
                  <ArrowDown className="h-2.5 w-2.5" />
                )}
                {toPersianNumber(Math.abs(entry.rankChange))}
              </span>
            ) : null}
          </div>
          <p className="text-sm text-muted-foreground">
            سطح {toPersianNumber(entry.level)} · {entry.levelTitle}
          </p>
        </div>

        <div className="space-y-1 text-start">
          <div className="flex items-center justify-end gap-1.5 sm:gap-2">
            <span className="text-sm font-bold tabular-nums text-gold-600 dark:text-gold-400 sm:text-base">
              <AnimatedPersianNumber value={entry.xpGained} />
            </span>
            <Zap className="h-3.5 w-3.5 text-gold-600 dark:text-gold-400 sm:h-4 sm:w-4" />
          </div>
          <div className="flex items-center justify-end gap-1.5 text-xs tabular-nums text-muted-foreground sm:gap-2 sm:text-sm">
            <span>
              <AnimatedPersianNumber value={entry.pagesRead} /> صفحه
            </span>
            <TrendingUp className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
          </div>
        </div>
      </div>
    </motion.div>
  );
}
