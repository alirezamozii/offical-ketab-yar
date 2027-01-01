import { NextRequest, NextResponse } from 'next/server';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { db, isDbOffline } from '@/lib/db';
import { getEffectiveOwner } from '@/lib/session';
import { parseBody } from '@/lib/api-validate';
import { apiError } from '@/lib/api-error';

/**
 * /api/highlights/sync - bidirectional, per-book last-write-wins sync for
 * reader highlights + bookmarks.
 *
 * Highlights and bookmarks live in localStorage (`ky_hl_<slug>` /
 * `ky_bm_<slug>`). This endpoint persists them in `UserSyncBlob`
 * (`kind = "highlights"`) keyed by the effective owner (signed-in user or
 * signed guest) so an offline device's additions/deletions converge with
 * other devices after reconnecting.
 *
 * Body:  `{ books: { [slug]: { highlights, bookmarks, updatedAt } } }`
 * Response: `{ ok: true, books: mergedBooks }`
 */

const KIND = 'highlights';
const MAX_PAYLOAD_CHARS = 900_000;

const BookEntrySchema = z.object({
  highlights: z.array(z.unknown()).max(1000).default([]),
  bookmarks: z.array(z.unknown()).max(1000).default([]),
  updatedAt: z.string().max(64).default('1970-01-01T00:00:00.000Z'),
});

const SyncSchema = z.object({
  books: z.record(z.string().min(1).max(200), BookEntrySchema).default({}),
});

interface SyncedBookAnnotations {
  highlights: unknown[];
  bookmarks: unknown[];
  updatedAt: string;
}

interface SyncPayload {
  books: Record<string, SyncedBookAnnotations>;
}

function sanitizeHighlight(raw: unknown): Record<string, unknown> | null {
  if (!raw || typeof raw !== 'object') return null;
  const h = raw as Record<string, unknown>;
  if (typeof h.id !== 'string' || !h.id.trim()) return null;
  if (typeof h.text !== 'string') return null;
  if (typeof h.page !== 'number' || !Number.isFinite(h.page) || h.page < 0) return null;
  return {
    ...h,
    id: h.id.slice(0, 200),
    text: h.text.slice(0, 20_000),
    page: Math.floor(h.page),
    color: typeof h.color === 'string' ? h.color.slice(0, 20) : 'yellow',
  };
}

function sanitizeBookmark(raw: unknown): Record<string, unknown> | null {
  if (!raw || typeof raw !== 'object') return null;
  const b = raw as Record<string, unknown>;
  if (typeof b.id !== 'string' || !b.id.trim()) return null;
  if (typeof b.page !== 'number' || !Number.isFinite(b.page) || b.page < 0) return null;
  return {
    ...b,
    id: b.id.slice(0, 200),
    page: Math.floor(b.page),
    label: typeof b.label === 'string' ? b.label.slice(0, 500) : '',
    timestamp: typeof b.timestamp === 'number' && Number.isFinite(b.timestamp) ? b.timestamp : 0,
  };
}

function normalizeEntry(raw: unknown): SyncedBookAnnotations | null {
  if (!raw || typeof raw !== 'object') return null;
  const rec = raw as Record<string, unknown>;
  const highlights = Array.isArray(rec.highlights)
    ? rec.highlights.map(sanitizeHighlight).filter((h): h is Record<string, unknown> => h !== null)
    : [];
  const bookmarks = Array.isArray(rec.bookmarks)
    ? rec.bookmarks.map(sanitizeBookmark).filter((b): b is Record<string, unknown> => b !== null)
    : [];
  const updatedAt =
    typeof rec.updatedAt === 'string' && Number.isFinite(Date.parse(rec.updatedAt))
      ? rec.updatedAt
      : '1970-01-01T00:00:00.000Z';
  return { highlights, bookmarks, updatedAt };
}

function normalizeStored(data: unknown): Record<string, SyncedBookAnnotations> {
  const out: Record<string, SyncedBookAnnotations> = {};
  if (!data || typeof data !== 'object') return out;
  const books = (data as { books?: unknown }).books;
  if (!books || typeof books !== 'object') return out;
  for (const [slug, raw] of Object.entries(books as Record<string, unknown>)) {
    if (!slug) continue;
    const entry = normalizeEntry(raw);
    if (entry) out[slug] = entry;
  }
  return out;
}

function parsePayload(data: unknown): SyncPayload {
  return { books: normalizeStored(data) };
}

async function readBlob(
  owner: { userId: string | null; guestId: string | null },
): Promise<SyncPayload> {
  if (isDbOffline()) return { books: {} };
  try {
    const blob = owner.userId
      ? await db.userSyncBlob.findUnique({
          where: { userId_kind: { userId: owner.userId, kind: KIND } },
          select: { data: true },
        })
      : await db.userSyncBlob.findUnique({
          where: { guestId_kind: { guestId: owner.guestId!, kind: KIND } },
          select: { data: true },
        });
    return parsePayload(blob?.data);
  } catch {
    return { books: {} };
  }
}

export async function GET() {
  try {
    const owner = await getEffectiveOwner();
    const payload = await readBlob(owner);
    return NextResponse.json(
      { ok: true, books: payload.books },
      { headers: { 'Cache-Control': 'private, no-store' } },
    );
  } catch (err) {
    console.error('[/api/highlights/sync] GET failed:', err);
    return apiError('بارگذاری هایلایت‌ها ناموفق بود.', 500);
  }
}

export async function POST(req: NextRequest) {
  try {
    const owner = await getEffectiveOwner();
    const parsed = await parseBody(req, SyncSchema, 'همگام‌سازی هایلایت‌ها ناموفق بود.');
    if (!parsed.ok) return parsed.response;

    const incoming: Record<string, SyncedBookAnnotations> = {};
    for (const [slug, entry] of Object.entries(parsed.data.books)) {
      const normalized = normalizeEntry(entry);
      if (normalized) incoming[slug] = normalized;
    }

    if (JSON.stringify(incoming).length > MAX_PAYLOAD_CHARS) {
      return NextResponse.json({ error: 'Payload too large' }, { status: 413 });
    }

    const existing = (await readBlob(owner)).books;
    const merged: Record<string, SyncedBookAnnotations> = { ...existing };

    for (const [slug, entry] of Object.entries(incoming)) {
      const prev = merged[slug];
      const incomingTs = Date.parse(entry.updatedAt) || 0;
      const prevTs = prev ? Date.parse(prev.updatedAt) || 0 : -1;
      if (!prev || incomingTs >= prevTs) {
        merged[slug] = entry;
      }
    }

    if (!isDbOffline()) {
      const data = { books: merged } as unknown as Prisma.InputJsonValue;
      if (owner.userId) {
        await db.userSyncBlob.upsert({
          where: { userId_kind: { userId: owner.userId, kind: KIND } },
          update: { data },
          create: { userId: owner.userId, guestId: null, kind: KIND, data },
        });
      } else {
        await db.userSyncBlob.upsert({
          where: { guestId_kind: { guestId: owner.guestId!, kind: KIND } },
          update: { data },
          create: { guestId: owner.guestId!, userId: null, kind: KIND, data },
        });
      }
    }

    return NextResponse.json(
      { ok: true, books: merged },
      { headers: { 'Cache-Control': 'private, no-store' } },
    );
  } catch (err) {
    console.error('[/api/highlights/sync] POST failed:', err);
    return apiError('همگام‌سازی هایلایت‌ها ناموفق بود.', 500);
  }
}
