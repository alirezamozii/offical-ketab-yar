import crypto from 'node:crypto';
import type { NextRequest } from 'next/server';
import { getCurrentUser } from '@/lib/auth-session';
import { getGuestId } from '@/lib/session';

/**
 * Daily fair-use quota & response cache for AI endpoints.
 *
 * NOTE: Currently backed by in-process Maps for single-node / MVP deployments.
 * For multi-instance horizontal scaling, swap the backing store in this single
 * module with Redis (e.g. Upstash / ioredis) or a Postgres `AiUsageDaily` table.
 */

interface QuotaBucket {
  count: number;
  dayKey: string;
}

const DEFAULT_ANON_DAILY = Number(process.env.AI_DAILY_LIMIT_ANON || 25);
const DEFAULT_AUTH_DAILY = Number(process.env.AI_DAILY_LIMIT_AUTH || 120);
const DEFAULT_PRO_DAILY = Number(process.env.AI_DAILY_LIMIT_PRO || 400);

const dailyBuckets = new Map<string, QuotaBucket>();
const MAX_QUOTA_BUCKETS = 10_000;

function todayKeyUtc(): string {
  return new Date().toISOString().slice(0, 10);
}

export interface DailyQuotaStatus {
  allowed: boolean;
  limit: number;
  used: number;
  remaining: number;
  resetAt: string;
  identity: string;
}

function nextUtcMidnightIso(): string {
  const now = new Date();
  const next = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1));
  return next.toISOString();
}

function resolveLimit(isAuthed: boolean, isPro: boolean, override?: number): number {
  if (typeof override === 'number' && Number.isFinite(override) && override > 0) {
    return Math.floor(override);
  }
  if (isPro) return DEFAULT_PRO_DAILY;
  if (isAuthed) return DEFAULT_AUTH_DAILY;
  return DEFAULT_ANON_DAILY;
}

function pruneOldBuckets(dayKey: string): void {
  if (dailyBuckets.size < MAX_QUOTA_BUCKETS) return;
  for (const [k, v] of dailyBuckets) {
    if (v.dayKey !== dayKey) dailyBuckets.delete(k);
  }
  while (dailyBuckets.size >= MAX_QUOTA_BUCKETS) {
    const oldest = dailyBuckets.keys().next().value;
    if (oldest === undefined) break;
    dailyBuckets.delete(oldest);
  }
}

export async function consumeDailyAiQuota(
  req: NextRequest,
  feature: 'chat' | 'summarize' | 'translate',
  opts: { anonLimit?: number; authLimit?: number; proLimit?: number } = {},
): Promise<DailyQuotaStatus> {
  const user = await getCurrentUser().catch(() => null);
  const guestId = user ? null : await getGuestId().catch(() => null);
  const ip =
    req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    req.headers.get('x-real-ip')?.trim() ||
    'unknown';
  const ipHash = crypto.createHash('sha256').update(ip).digest('hex').slice(0, 12);

  const isAuthed = Boolean(user?.id);
  const isPro = Boolean((user as { isPro?: boolean } | null)?.isPro);
  const identity = isAuthed ? `u:${user!.id}` : guestId ? `g:${guestId}` : `ip:${ipHash}`;

  const override = isPro ? opts.proLimit : isAuthed ? opts.authLimit : opts.anonLimit;
  const limit = resolveLimit(isAuthed, isPro, override);
  const dayKey = todayKeyUtc();
  const bucketKey = `${feature}:${dayKey}:${identity}`;

  pruneOldBuckets(dayKey);

  const existing = dailyBuckets.get(bucketKey);
  const used = existing && existing.dayKey === dayKey ? existing.count : 0;

  if (used >= limit) {
    return {
      allowed: false,
      limit,
      used,
      remaining: 0,
      resetAt: nextUtcMidnightIso(),
      identity,
    };
  }

  dailyBuckets.set(bucketKey, { count: used + 1, dayKey });
  return {
    allowed: true,
    limit,
    used: used + 1,
    remaining: Math.max(0, limit - (used + 1)),
    resetAt: nextUtcMidnightIso(),
    identity,
  };
}

// ── Lightweight TTL Response Cache ─────────────────────────────────────────

interface CacheEntry<T> {
  at: number;
  value: T;
}

const AI_CACHE_TTL_MS = 1000 * 60 * 60 * 24; // 24 hours
const MAX_AI_CACHE = 500;
const responseCache = new Map<string, CacheEntry<unknown>>();

export function makeAiCacheKey(prefix: string, input: string): string {
  const hash = crypto.createHash('sha256').update(input.trim()).digest('hex').slice(0, 24);
  return `${prefix}:${hash}`;
}

export function getAiCache<T>(key: string): T | null {
  const hit = responseCache.get(key);
  if (!hit) return null;
  if (Date.now() - hit.at > AI_CACHE_TTL_MS) {
    responseCache.delete(key);
    return null;
  }
  return hit.value as T;
}

export function setAiCache<T>(key: string, value: T): void {
  if (responseCache.size >= MAX_AI_CACHE) {
    const oldest = responseCache.keys().next().value;
    if (oldest !== undefined) responseCache.delete(oldest);
  }
  responseCache.set(key, { at: Date.now(), value });
}
