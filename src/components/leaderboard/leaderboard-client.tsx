'use client';

import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { resolveAvatarBackground } from '@/lib/avatar-palette';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { cn } from '@/lib/utils';
import { getRankColor, toPersianNumber } from '@/lib/gamification';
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
  initialPeriod = 'daily',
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
            <Card className="overflow-hidden border border-gold-500/40 bg-gradient-to-l from-gold-500/10 via-gold-500/[0.03] to-transparent shadow-sm">
              <CardContent className="p-4 sm:p-5">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex items-center gap-3.5">
                    <Avatar
                      className={cn(
                        'h-12 w-12 shrink-0 ring-2 ring-offset-2 ring-offset-background sm:h-14 sm:w-14',
                        currentUser.rank <= 3 ? TOP3_RING[currentUser.rank] : 'ring-gold-500/70',
                      )}
                    >
                      {currentUser.avatarImage || currentUser.image ? (
                        <AvatarImage
                          src={currentUser.avatarImage || currentUser.image}
                          alt={currentUser.name}
                          className="h-full w-full object-cover"
                        />
                      ) : null}
                      <AvatarFallback
                        style={{
                          background: resolveAvatarBackground(
                            (currentUser as { avatarColor?: string }).avatarColor,
                            currentUser.ownerId || currentUser.name,
                          ),
                        }}
                        className="text-base font-bold text-white sm:text-lg"
                      >
                        {currentUser.avatar}
                      </AvatarFallback>
                    </Avatar>

                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-medium text-muted-foreground sm:text-sm">
                          رتبه شما
                        </span>
                        <RankChangeChip delta={data.currentUserRankChange} />
                      </div>
                      <p
                        className="flex items-baseline gap-1.5 text-2xl font-extrabold leading-none tabular-nums sm:text-3xl"
                        aria-label={`رتبه ${toPersianNumber(currentUser.rank)} از ${toPersianNumber(data.totalUsers)}`}
                      >
                        <motion.span
                          key={currentUser.rank}
                          initial={{ scale: 0.85, opacity: 0.6 }}
                          animate={{ scale: 1, opacity: 1 }}
                          transition={RANK_SPRING}
                          className={cn(
                            currentUser.rank <= 3 ? getRankColor(currentUser.rank) : 'text-foreground',
                          )}
                        >
                          <AnimatedPersianNumber value={currentUser.rank} />
                        </motion.span>
                        <span className="text-sm font-medium text-muted-foreground sm:text-base">
                          از <AnimatedPersianNumber value={data.totalUsers} />
                        </span>
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5 sm:flex sm:items-center sm:gap-3">
                    <div className="flex items-center justify-center gap-2 rounded-xl border border-gold-500/25 bg-gold-500/10 px-3.5 py-2.5 sm:min-w-[116px]">
                      <Zap className="h-4 w-4 shrink-0 text-gold-600 dark:text-gold-400" />
                      <span className="whitespace-nowrap text-sm font-bold tabular-nums text-gold-700 dark:text-gold-400 sm:text-base">
                        <AnimatedPersianNumber value={currentUser.xpGained} />{' '}
                        <span className="text-xs font-semibold">XP</span>
                      </span>
                    </div>
                    <div className="flex items-center justify-center gap-2 rounded-xl border border-border/80 bg-background/70 px-3.5 py-2.5 sm:min-w-[116px]">
                      <BookOpen className="h-4 w-4 shrink-0 text-muted-foreground" />
                      <span className="whitespace-nowrap text-sm font-bold tabular-nums text-foreground sm:text-base">
                        <AnimatedPersianNumber value={currentUser.pagesRead} />{' '}
                        <span className="text-xs font-medium text-muted-foreground">صفحه</span>
                      </span>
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
          <div className="space-y-2">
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

/** Crisp gold/silver/bronze SVG medal for top-3 podium spots (replaces flat white Lucide Medal). */
function PodiumMedal({ rank, className }: { rank: 1 | 2 | 3; className?: string }) {
  const palette = {
    1: {
      discLight: '#fef08a',
      discMid: '#f59e0b',
      discDark: '#b45309',
      rim: '#fffbeb',
      ribbonLeft: '#dc2626',
      ribbonRight: '#b91c1c',
      text: '#78350f',
    },
    2: {
      discLight: '#f8fafc',
      discMid: '#cbd5e1',
      discDark: '#64748b',
      rim: '#ffffff',
      ribbonLeft: '#2563eb',
      ribbonRight: '#1d4ed8',
      text: '#1e293b',
    },
    3: {
      discLight: '#fed7aa',
      discMid: '#ea580c',
      discDark: '#9a3412',
      rim: '#ffedd5',
      ribbonLeft: '#7c2d12',
      ribbonRight: '#9a3412',
      text: '#fff7ed',
    },
  }[rank];

  const gradId = `podium-medal-grad-${rank}`;

  return (
    <svg
      viewBox="0 0 48 48"
      className={cn('drop-shadow-md', className)}
      aria-label={`مدال رتبه ${toPersianNumber(rank)}`}
      role="img"
    >
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor={palette.discLight} />
          <stop offset="55%" stopColor={palette.discMid} />
          <stop offset="100%" stopColor={palette.discDark} />
        </linearGradient>
      </defs>
      {/* Ribbons */}
      <path d="M15 4 L22 4 L25 19 L19 19 Z" fill={palette.ribbonLeft} />
      <path d="M33 4 L26 4 L23 19 L29 19 Z" fill={palette.ribbonRight} />
      {/* Medal outer disc */}
      <circle cx="24" cy="29" r="14" fill={`url(#${gradId})`} stroke={palette.rim} strokeWidth="2" />
      {/* Inner recessed ring */}
      <circle cx="24" cy="29" r="10.2" fill="none" stroke={palette.rim} strokeOpacity="0.45" strokeWidth="1" />
      {/* Rank digit */}
      <text
        x="24"
        y="34.5"
        textAnchor="middle"
        fontSize="15"
        fontWeight="900"
        fill={palette.text}
      >
        {toPersianNumber(rank)}
      </text>
    </svg>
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
      <div className="mb-1 flex h-6 items-center justify-center">
        {isFirst && (
          <motion.span
            initial={{ y: -12, scale: 0.65, opacity: 0 }}
            animate={{ y: 0, scale: 1, opacity: 1 }}
            transition={{ ...RANK_SPRING, delay: 0.22 }}
            className="inline-flex animate-crown-float select-none text-amber-400 drop-shadow"
          >
            <Crown className="h-6 w-6 fill-amber-400/80" />
          </motion.span>
        )}
      </div>

      {/* Avatar */}
      <div className="relative">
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
            style={{ background: resolveAvatarBackground((entry as { avatarColor?: string }).avatarColor, entry.ownerId || entry.name) }}
            className={cn(
              'font-bold text-white',
              (isFirst || isSecond || isThird) && 'text-sm sm:text-xl',
            )}
          >
            {entry.avatar}
          </AvatarFallback>
        </Avatar>
      </div>

      {/* Name — allow clean wrapping instead of tight 90px ellipsis truncation */}
      <p className="mt-2 max-w-[130px] text-center text-xs font-bold leading-snug sm:max-w-[170px] sm:text-sm">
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
          isFirst && 'from-yellow-400 to-amber-600 h-16 sm:h-36',
          isSecond && 'from-gray-300 to-slate-500 h-14 sm:h-28',
          isThird && 'from-orange-500 to-orange-700 h-12 sm:h-20',
        )}
      >
        <div className="flex h-full items-center justify-center pt-0.5 sm:pt-1">
          <PodiumMedal
            rank={entry.rank as 1 | 2 | 3}
            className={cn(
              isFirst && 'h-10 w-10 sm:h-14 sm:w-14',
              isSecond && 'h-9 w-9 sm:h-12 sm:w-12',
              isThird && 'h-8 w-8 sm:h-11 sm:w-11',
            )}
          />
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
            'flex min-w-[40px] items-center justify-center text-center text-lg font-extrabold tabular-nums sm:min-w-[56px] sm:text-xl',
            getRankColor(entry.rank),
          )}
        >
          <span dir="ltr">#{toPersianNumber(entry.rank)}</span>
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
          <AvatarFallback
            style={{ background: resolveAvatarBackground((entry as { avatarColor?: string }).avatarColor, entry.ownerId || entry.name) }}
            className="text-xs font-bold text-white shadow-[inset_0_1px_1px_rgba(255,255,255,0.28)] sm:text-sm"
          >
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
