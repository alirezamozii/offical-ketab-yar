'use client';

/**
 * src/lib/offline-reconcile.ts
 * ---------------------------------------------------------------------------
 * Bidirectional reconciliation of all locally-stored user domain data when
 * the connection returns (or at idle/visibility/periodic sync points).
 *
 * Order per domain:
 *   1. Push local offline changes to the server (LWW / max / idempotent).
 *   2. Pull the server's merged state and write it back locally, dispatching
 *      `ky:storage` / progress / vocab events so open UI updates silently.
 *
 * Everything is best-effort: failures never throw, never toast, and leave
 * local data untouched for the next attempt. Works for both signed-in users
 * and anonymous guests (all endpoints resolve identity via `getEffectiveOwner`).
 */

import { getQueryClient } from '@/components/providers/query-provider';
import { queryKeys } from '@/lib/api/queries';
import {
  DEFAULT_COLLECTIONS,
  readCollections,
  writeCollections,
  type Collection,
} from '@/lib/collections';
import {
  readReadingHistory,
  writeReadingHistory,
  type GoalConfig,
  type GoalsConfig,
  type ReadingHistoryDay,
} from '@/lib/goals';
import { getLocalProgress, replaceLocalProgress } from '@/hooks/reader/use-local-progress';
import { mergeServerProgress, parseStoredArray, type ServerProgress } from '@/lib/sync-data';
import { STORAGE_KEYS } from '@/lib/storage-keys';
import {
  dispatchVocabChanged,
  getOfflineVocab,
  getPendingVocabDeleteIds,
  mergeVocabLists,
  removeOfflineVocabMany,
  removePendingVocabDelete,
} from '@/lib/offline-vocab';
import { syncHighlightsAnnotations } from '@/lib/highlights-sync';
import { flushOfflineXP, getOfflineXPQueueLength } from '@/lib/xp-events';

const GOALS_SYNC_SNAPSHOT_KEY = 'ky_sync_meta_goals';

export interface ReconcileResult {
  synced: boolean;
  changed: boolean;
  domains: string[];
}

interface JsonResult<T> {
  ok: boolean;
  status: number;
  data: T | null;
}

async function fetchJson<T>(url: string, init?: RequestInit): Promise<JsonResult<T>> {
  try {
    const res = await fetch(url, {
      credentials: 'same-origin',
      cache: 'no-store',
      ...init,
    });
    let data: T | null = null;
    try {
      data = (await res.json()) as T;
    } catch {
      data = null;
    }
    return { ok: res.ok, status: res.status, data };
  } catch {
    return { ok: false, status: 0, data: null };
  }
}

function persistValue(key: string, value: unknown): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(key, JSON.stringify(value));
    window.dispatchEvent(new CustomEvent('ky:storage', { detail: { key, value } }));
  } catch {
    // ignore quota / private mode
  }
}

async function runLimited<T>(
  items: T[],
  concurrency: number,
  worker: (item: T) => Promise<void>,
): Promise<void> {
  if (items.length === 0) return;
  let nextIndex = 0;
  const workers = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (nextIndex < items.length) {
      const current = nextIndex++;
      await worker(items[current]);
    }
  });
  await Promise.all(workers);
}

// ── Collections ─────────────────────────────────────────────────────────────

interface SyncCollectionRow {
  id?: string;
  name: string;
  description?: string;
  color?: string;
  icon?: string;
  bookSlugs?: string | string[];
  createdAt?: string;
  updatedAt?: string;
}

async function reconcileCollections(): Promise<boolean> {
  const local = readCollections();
  const before = JSON.stringify(local);
  const res = await fetchJson<{ ok?: boolean; collections?: SyncCollectionRow[] }>(
    '/api/collections/sync',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ collections: local }),
    },
  );
  if (!res.ok || !res.data || !Array.isArray(res.data.collections)) return false;

  const byName = new Map<string, Collection>(local.map((c) => [c.name, c]));
  for (const row of res.data.collections) {
    if (!row || typeof row.name !== 'string' || !row.name.trim()) continue;
    const existing = byName.get(row.name);
    const rowUpdated = Date.parse(String(row.updatedAt ?? ''));
    const existingUpdated = existing ? Date.parse(existing.updatedAt) : NaN;
    if (
      existing &&
      Number.isFinite(existingUpdated) &&
      Number.isFinite(rowUpdated) &&
      existingUpdated > rowUpdated
    ) {
      continue;
    }
    const def = DEFAULT_COLLECTIONS.find((c) => c.name === row.name);
    byName.set(row.name, {
      id: def?.id ?? row.id ?? existing?.id ?? `col-${row.name}`,
      name: row.name,
      description: row.description ?? existing?.description ?? '',
      bookSlugs: parseStoredArray<string>(row.bookSlugs ?? []),
      color: (row.color as Collection['color']) ?? existing?.color ?? 'gold',
      icon: (row.icon as Collection['icon']) ?? existing?.icon ?? 'BookOpen',
      createdAt: row.createdAt ?? existing?.createdAt ?? new Date().toISOString(),
      updatedAt: row.updatedAt ?? existing?.updatedAt ?? new Date().toISOString(),
      isDefault: Boolean(def) || Boolean(existing?.isDefault),
    });
  }
  const merged = [...byName.values()];
  if (JSON.stringify(merged) !== before) {
    writeCollections(merged);
    return true;
  }
  return false;
}

// ── Reading goals ───────────────────────────────────────────────────────────

function isGoalConfig(value: unknown): value is GoalConfig {
  if (!value || typeof value !== 'object') return false;
  const g = value as { target?: unknown; unit?: unknown };
  return (
    typeof g.target === 'number' &&
    Number.isFinite(g.target) &&
    g.target >= 1 &&
    g.target <= 10_000 &&
    (g.unit === 'pages' || g.unit === 'minutes')
  );
}

function isGoalsConfig(value: unknown): value is GoalsConfig {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const g = value as Record<string, unknown>;
  return isGoalConfig(g.daily) && isGoalConfig(g.weekly) && isGoalConfig(g.monthly);
}

function readLocalGoals(): GoalsConfig | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.goals);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return isGoalsConfig(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function readGoalsSnapshot(): GoalsConfig | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(GOALS_SYNC_SNAPSHOT_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return isGoalsConfig(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

/** Record the goals snapshot we just agreed on with the server. */
export function recordGoalsSyncSnapshot(goals: GoalsConfig): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(GOALS_SYNC_SNAPSHOT_KEY, JSON.stringify(goals));
  } catch {
    // ignore
  }
}

async function reconcileGoals(): Promise<boolean> {
  const local = readLocalGoals();
  const snapshot = readGoalsSnapshot();
  const dirty = Boolean(
    local && (!snapshot || JSON.stringify(snapshot) !== JSON.stringify(local)),
  );

  if (dirty && local) {
    const res = await fetchJson<{ ok?: boolean; goals?: GoalsConfig }>('/api/goals/sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ goals: local }),
    });
    if (!res.ok || !isGoalsConfig(res.data?.goals)) return false;
    const next = res.data!.goals!;
    const changed = JSON.stringify(next) !== JSON.stringify(local);
    if (changed) persistValue(STORAGE_KEYS.goals, next);
    recordGoalsSyncSnapshot(next);
    return changed;
  }

  const res = await fetchJson<{ ok?: boolean; goals?: GoalsConfig }>('/api/goals/sync');
  if (!res.ok || !isGoalsConfig(res.data?.goals)) return false;
  const serverGoals = res.data!.goals!;
  const changed = JSON.stringify(serverGoals) !== JSON.stringify(local ?? null);
  if (changed) persistValue(STORAGE_KEYS.goals, serverGoals);
  recordGoalsSyncSnapshot(serverGoals);
  return changed;
}

// ── Reading history ─────────────────────────────────────────────────────────

function normalizeHistoryDay(day: unknown): ReadingHistoryDay | null {
  if (!day || typeof day !== 'object') return null;
  const d = day as Partial<ReadingHistoryDay>;
  if (typeof d.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(d.date)) return null;
  const pages = Number(d.pages);
  const seconds = Number(d.seconds);
  if (!Number.isFinite(pages) || !Number.isFinite(seconds)) return null;
  const rawByHour = Array.isArray(d.byHour) ? d.byHour : [];
  const byHour = Array.from({ length: 24 }, (_, hour) =>
    Math.max(0, Number(rawByHour[hour]) || 0),
  );
  return {
    date: d.date,
    pages: Math.max(0, Math.round(pages)),
    seconds: Math.max(0, Math.round(seconds)),
    byHour,
  };
}

async function reconcileHistory(): Promise<boolean> {
  const local = readReadingHistory();
  const res = await fetchJson<{ ok?: boolean; days?: unknown[] }>('/api/reading/history/sync', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ days: local.slice(-400) }),
  });
  if (!res.ok || !res.data || !Array.isArray(res.data.days)) return false;

  const byDate = new Map<string, ReadingHistoryDay>();
  const mergeDay = (raw: unknown) => {
    const day = normalizeHistoryDay(raw);
    if (!day) return;
    const existing = byDate.get(day.date);
    if (!existing) {
      byDate.set(day.date, day);
      return;
    }
    byDate.set(day.date, {
      date: day.date,
      pages: Math.max(existing.pages, day.pages),
      seconds: Math.max(existing.seconds, day.seconds),
      byHour: Array.from({ length: 24 }, (_, hour) =>
        Math.max(existing.byHour[hour] ?? 0, day.byHour[hour] ?? 0),
      ),
    });
  };
  for (const day of local) mergeDay(day);
  for (const day of res.data.days) mergeDay(day);

  const merged = [...byDate.values()]
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(-365);
  if (JSON.stringify(merged) !== JSON.stringify(local)) {
    writeReadingHistory(merged);
    try {
      window.dispatchEvent(
        new CustomEvent('ky:storage', {
          detail: { key: STORAGE_KEYS.readingHistory, value: merged },
        }),
      );
    } catch {
      // ignore
    }
    return true;
  }
  return false;
}

// ── Reading progress ────────────────────────────────────────────────────────

async function reconcileProgress(): Promise<boolean> {
  const local = getLocalProgress();
  const before = JSON.stringify(local);
  const getRes = await fetchJson<ServerProgress[]>('/api/reading/progress');
  if (!getRes.ok || !Array.isArray(getRes.data)) return false;
  const rows = getRes.data;

  const serverBySlug = new Map<string, ServerProgress>();
  for (const row of rows) {
    if (row && typeof row.bookSlug === 'string') serverBySlug.set(row.bookSlug, row);
  }

  const toPush = Object.entries(local).filter(([slug, entry]) => {
    const localTs = entry.lastReadAt ?? entry.ts ?? 0;
    if (!Number.isFinite(localTs) || localTs <= 0) return false;
    const server = serverBySlug.get(slug);
    const serverTs = server ? Date.parse(server.lastReadAt) : 0;
    return localTs > (Number.isFinite(serverTs) ? serverTs : 0);
  });

  let pushed = 0;
  await runLimited(toPush, 3, async ([slug, entry]) => {
    const totalPages = Math.max(1, Math.round(entry.totalPages || entry.currentPage + 1));
    const res = await fetchJson('/api/reading/progress', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        bookSlug: slug,
        // API is 1-based; local progress entries are 0-based paragraph indexes.
        currentPage: Math.max(1, Math.round(entry.currentPage + 1)),
        totalPages,
        percent: entry.percent,
      }),
    });
    if (res.ok) pushed++;
  });

  const merged = mergeServerProgress(getLocalProgress(), rows);
  replaceLocalProgress(merged);
  return pushed > 0 || JSON.stringify(merged) !== before;
}

// ── Vocabulary ──────────────────────────────────────────────────────────────

interface ApiVocabWord {
  id?: string;
  word: string;
  definition?: string;
  translation?: string;
  context?: string;
  bookSlug?: string;
  createdAt?: string;
}

async function reconcileVocabulary(): Promise<boolean> {
  let changed = false;

  // 1) Replay offline deletions of server-owned words.
  const pendingDeletes = getPendingVocabDeleteIds();
  for (const id of pendingDeletes) {
    const res = await fetchJson<{ ok?: boolean }>(
      `/api/vocabulary?id=${encodeURIComponent(id)}`,
      { method: 'DELETE' },
    );
    if (res.ok || (res.status >= 400 && res.status < 500)) {
      // 4xx means the word is already gone / invalid — drop the tombstone.
      removePendingVocabDelete(id);
      changed = true;
    } else {
      // Network or 5xx failure — keep the tombstone for the next attempt.
      break;
    }
  }

  // 2) Push words added locally while offline.
  const localWords = getOfflineVocab();
  const pushedIds: string[] = [];
  for (const entry of localWords) {
    const res = await fetchJson<ApiVocabWord>('/api/vocabulary', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        word: entry.word,
        definition: entry.definition || '',
        translation: entry.translation || '',
        context: entry.context || '',
        bookSlug: entry.bookSlug || '',
      }),
    });
    if (res.ok) {
      pushedIds.push(entry.id);
      changed = true;
    } else if (res.status >= 400 && res.status < 500) {
      // Invalid payload — drop the local copy so it never loops forever.
      pushedIds.push(entry.id);
      changed = true;
    } else {
      break;
    }
  }
  if (pushedIds.length > 0) removeOfflineVocabMany(pushedIds);

  // 3) Pull the merged server list and refresh the query cache + UI events.
  const getRes = await fetchJson<ApiVocabWord[]>('/api/vocabulary');
  if (getRes.ok && Array.isArray(getRes.data)) {
    const remainingLocal = getOfflineVocab() as unknown as ApiVocabWord[];
    const merged = mergeVocabLists(getRes.data, remainingLocal);
    try {
      const qc = getQueryClient();
      const prev = qc.getQueryData(queryKeys.vocabulary);
      if (JSON.stringify(prev) !== JSON.stringify(merged)) {
        if (prev !== undefined || changed) changed = true;
        qc.setQueryData(queryKeys.vocabulary, merged);
      }
    } catch {
      // QueryClient not ready — UI still refreshes via the vocab event.
    }
    dispatchVocabChanged();
  } else if (changed) {
    dispatchVocabChanged();
  }

  return changed;
}

// ── Entry point ─────────────────────────────────────────────────────────────

let inFlight: Promise<ReconcileResult> | null = null;
let lastReconcileAt = 0;

/**
 * Push local offline changes and merge the server state for every domain.
 * Safe to call anywhere/anytime: no-ops offline, dedupes concurrent calls,
 * never throws, and never shows user-facing errors.
 */
export function reconcileOfflineData(options: {
  force?: boolean;
  minIntervalMs?: number;
} = {}): Promise<ReconcileResult> {
  if (
    typeof window === 'undefined' ||
    typeof navigator === 'undefined' ||
    !navigator.onLine
  ) {
    return Promise.resolve({ synced: false, changed: false, domains: [] });
  }
  if (inFlight) return inFlight;

  const { force = false, minIntervalMs = 10_000 } = options;
  if (!force && Date.now() - lastReconcileAt < minIntervalMs) {
    return Promise.resolve({ synced: false, changed: false, domains: [] });
  }
  lastReconcileAt = Date.now();

  inFlight = (async (): Promise<ReconcileResult> => {
    const domains: string[] = [];
    let changed = false;

    const runStep = async (name: string, step: () => Promise<boolean>) => {
      try {
        const stepChanged = await step();
        if (stepChanged) {
          changed = true;
          domains.push(name);
        }
      } catch {
        // One failed domain must never block the others.
      }
    };

    // Replay queued XP first so stats reflect reading/game activity promptly.
    try {
      const queuedBefore = getOfflineXPQueueLength();
      if (queuedBefore > 0) {
        await flushOfflineXP();
        if (getOfflineXPQueueLength() < queuedBefore) {
          changed = true;
          domains.push('xp');
        }
      }
    } catch {
      // ignore
    }

    await runStep('collections', reconcileCollections);
    await runStep('goals', reconcileGoals);
    await runStep('history', reconcileHistory);
    await runStep('progress', reconcileProgress);
    await runStep('vocabulary', reconcileVocabulary);
    await runStep('highlights', async () => {
      const result = await syncHighlightsAnnotations();
      return result.changed;
    });

    const result: ReconcileResult = {
      synced: domains.length > 0 || lastReconcileAt > 0,
      changed,
      domains,
    };
    try {
      window.dispatchEvent(new CustomEvent('bookzi:reconciled', { detail: result }));
    } catch {
      // ignore
    }
    return result;
  })().finally(() => {
    inFlight = null;
  });

  return inFlight;
}
