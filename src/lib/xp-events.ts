/**
 * src/lib/xp-events.ts
 * ---------------------------------------------------------------
 * Shared client-side XP event bus.
 *
 * Replaces the previous fragile pattern where four components
 * (use-achievements, xp-bar, daily-challenges, level-up-celebration)
 * each monkey-patched `window.fetch` to intercept POST /api/xp
 * responses. Sibling-unmount ordering could silently break the
 * patching chain and stop games-played / level-up detection.
 *
 * New pattern:
 *   1. Callers POST to /api/xp via `postXP(body)` instead of `fetch`.
 *   2. `postXP` parses the response and dispatches a single
 *      `ky-xp-update` CustomEvent on `window`.
 *   3. Consuming components subscribe via `onXPUpdate(callback)`.
 *
 * Client-only — uses `window`/`CustomEvent`, so callers must be
 * in Client Components or guard with `typeof window !== 'undefined'`.
 * ---------------------------------------------------------------
 */

/** Explicit XP source channels accepted by /api/xp (server-validated). */
export type XPRequestSource =
  | 'reading'
  | 'reading_time'
  | 'vocab_game'
  | 'vocab_save'
  | 'daily_challenge'
  | 'onboarding';

/** Shape of the POST body accepted by /api/xp. */
export interface XPPostBody {
  source?: XPRequestSource;
  pagesRead: number;
  /** Active, foreground, non-idle reading seconds for this heartbeat/flush. */
  activeSeconds?: number;
  completedBook?: boolean;
  bookSlug?: string;
  vocabGameXP?: number;
  /** Mini-game mode key (drives per-mode repeat diminishing returns). */
  gameMode?: 'quiz' | 'listen' | 'spell' | 'match' | 'sentence' | 'general';
  /** Word being saved (for source === 'vocab_save'). */
  word?: string;
  /** Daily challenge id or '__bonus__' (for source === 'daily_challenge'). */
  challengeId?: string;
}

/** Daily fatigue / diminishing-returns snapshot returned by /api/xp. */
export interface XPFatigueSnapshot {
  reading: { usedRaw: number; softCap: number; hardCap: number; status: string };
  vocabGame: { usedRaw: number; softCap: number; hardCap: number; status: string };
  vocabSave: { usedRaw: number; softCap: number; hardCap: number; status: string };
}

/**
 * Subset of the /api/xp POST response that subscribers may need.
 * Kept loose (everything optional) so the type stays compatible
 * with the API's defensive fallbacks (e.g. DB unavailable).
 */
export interface XPPostResponse {
  totalXP?: number;
  level?: number;
  newLevel?: number;
  levelTitle?: string;
  leveledUp?: boolean;
  progressPercentage?: number;
  xpForCurrentLevel?: number;
  xpForNextLevel?: number;
  pagesRead?: number;
  booksCompleted?: number;
  streakDays?: number;
  fatigue?: XPFatigueSnapshot;
  gained?: {
    baseXP?: number;
    timeXP?: number;
    streakBonus?: number;
    completionBonus?: number;
    difficultyBonus?: number;
    firstReadBonus?: number;
    totalXP?: number;
    bonusMultiplier?: number;
    fatigueMultiplier?: number;
    fatigueStatus?: string;
  };
}

/** Payload delivered to subscribers via the `ky-xp-update` event. */
export interface XPUpdateEvent {
  /** The request body that was POSTed to /api/xp. */
  body: XPPostBody;
  /** The parsed response body (empty object on parse failure). */
  response: XPPostResponse;
}

const EVENT_NAME = 'ky-xp-update';

/**
 * Dispatch a `ky-xp-update` CustomEvent on `window` carrying the
 * request body + parsed response. Safe to call from server code
 * (no-ops when `window` is undefined).
 */
export function notifyXPUpdate(data: XPUpdateEvent): void {
  if (typeof window === 'undefined') return;
  try {
    window.dispatchEvent(new CustomEvent(EVENT_NAME, { detail: data }));
  } catch {
    // Some test/sandbox environments lack CustomEvent. Fail silently —
    // observation must never break the calling code path.
  }
}

/**
 * Subscribe to XP-update events. Returns an unsubscribe function.
 * No-ops (and returns a no-op unsubscribe) when `window` is undefined,
 * so it is safe to call from a top-level React effect on first render.
 */
export function onXPUpdate(callback: (data: XPUpdateEvent) => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = (e: Event) => {
    const ce = e as CustomEvent<XPUpdateEvent>;
    if (ce && ce.detail) {
      try {
        callback(ce.detail);
      } catch {
        // Subscriber errors must never break other subscribers or
        // the dispatching code path.
      }
    }
  };
  window.addEventListener(EVENT_NAME, handler as EventListener);
  return () => window.removeEventListener(EVENT_NAME, handler as EventListener);
}

/**
 * POST to /api/xp and — on a 2xx response — dispatch a `ky-xp-update`
 * event carrying the request body + parsed response so subscribers
 * (XP bar, daily challenges, level-up celebration, achievements) can
 * react. Always returns the original Response so callers can read it
 * themselves if needed.
 *
 * Replaces the previous `fetch('/api/xp', { method: 'POST', ... })`
 * calls scattered across reader + vocab + dashboard code.
 */
export async function postXP(body: XPPostBody): Promise<Response> {
  let res: Response;
  try {
    res = await fetch('/api/xp', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
  } catch (err) {
    // Offline (or transient network failure): queue locally and replay on
    // reconnect so reading/vocab-game XP and stats stay in sync across devices.
    enqueueOfflineXP(body);
    throw err;
  }
  if (res.ok) {
    try {
      // Clone so the caller can still read the body if it wants to.
      const clone = res.clone();
      const response = (await clone.json().catch(() => ({}))) as XPPostResponse;
      notifyXPUpdate({ body, response });
    } catch {
      // never let observation break the caller
    }
  } else if (res.status >= 500) {
    enqueueOfflineXP(body);
  }
  return res;
}

// ── Offline XP queue (replayed on reconnect / sync) ─────────────────────────

const OFFLINE_XP_QUEUE_KEY = 'ky_xp_offline_queue';
const MAX_OFFLINE_XP_QUEUE = 500;

interface QueuedXP {
  body: XPPostBody;
  queuedAt: number;
}

function readOfflineXPQueue(): QueuedXP[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(OFFLINE_XP_QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is QueuedXP =>
        Boolean(item) && typeof item === 'object' && Boolean((item as QueuedXP).body),
    );
  } catch {
    return [];
  }
}

function writeOfflineXPQueue(queue: QueuedXP[]): void {
  if (typeof window === 'undefined') return;
  try {
    if (queue.length === 0) localStorage.removeItem(OFFLINE_XP_QUEUE_KEY);
    else localStorage.setItem(OFFLINE_XP_QUEUE_KEY, JSON.stringify(queue.slice(-MAX_OFFLINE_XP_QUEUE)));
  } catch {
    /* ignore quota / private mode */
  }
}

export function enqueueOfflineXP(body: XPPostBody): void {
  if (typeof window === 'undefined') return;
  const queue = readOfflineXPQueue();
  queue.push({ body, queuedAt: Date.now() });
  writeOfflineXPQueue(queue);
}

export function getOfflineXPQueueLength(): number {
  return readOfflineXPQueue().length;
}

/**
 * Replay queued offline XP events sequentially. Stops early on network
 * failure / rate-limit so remaining events stay queued for the next sync.
 */
export async function flushOfflineXP(): Promise<void> {
  if (typeof window === 'undefined' || typeof navigator === 'undefined' || !navigator.onLine) {
    return;
  }
  const queue = readOfflineXPQueue();
  if (queue.length === 0) return;

  const remaining: QueuedXP[] = [];
  for (let i = 0; i < queue.length; i++) {
    const item = queue[i];
    try {
      const res = await fetch('/api/xp', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(item.body),
      });
      if (res.ok) {
        try {
          const response = (await res.clone().json().catch(() => ({}))) as XPPostResponse;
          notifyXPUpdate({ body: item.body, response });
        } catch {
          /* ignore */
        }
        continue;
      }
      if (res.status === 429 || res.status >= 500) {
        remaining.push(...queue.slice(i));
        break;
      }
      // Other 4xx: invalid/expired event — drop it.
    } catch {
      remaining.push(...queue.slice(i));
      break;
    }
  }
  writeOfflineXPQueue(remaining);
}
