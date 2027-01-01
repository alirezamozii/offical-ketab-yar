'use client';

import { SrsDots } from '@/components/vocabulary/srs-dots';
import type { VocabWord } from '@/components/vocabulary/word-detail-dialog';
import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';

const WordDetailDialog = lazy(() =>
  import('@/components/vocabulary/word-detail-dialog').then((m) => ({
    default: m.WordDetailDialog,
  })),
);
const VocabularyConfirmDialog = lazy(() =>
  import('@/components/vocabulary/vocabulary-confirm-dialog').then((m) => ({
    default: m.VocabularyConfirmDialog,
  })),
);
import { DailyWordsSection } from '@/components/vocabulary/daily-words-section';
import { useVocabMeta, categoryColorClass } from '@/components/vocabulary/use-vocab-meta';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { masteryFor, masteryLabel, useSrs } from '@/hooks/reader/use-srs';
import { usePersianLocale } from '@/hooks/use-persian-locale';
import { useTTS } from '@/hooks/use-tts';
import { AudioWaveBars } from '@/components/reader/audio-wave-bars';
import {
  AlignLeft,
  ArrowDownAZ,
  ArrowUpAZ,
  BookOpen,
  CheckSquare,
  ChevronDown,
  Download,
  Ear,
  FolderPlus,
  Gamepad2,
  GraduationCap,
  Layers,
  Loader2,
  Plus,
  RotateCw,
  Search,
  Sparkles,
  Square,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { fetchVocabulary } from '@/lib/api/queries';
import {
  VOCAB_CHANGED_EVENT,
  addOfflineVocab,
  addPendingVocabDelete,
  getOfflineVocab,
  mergeVocabLists,
  removeOfflineVocab,
  removeOfflineVocabMany,
  seedSampleOfflineVocab,
} from '@/lib/offline-vocab';
import { cn } from '@/lib/utils';

type Tab = 'all' | 'due' | 'learning' | 'familiar' | 'mastered' | 'new';

function notify(kind: 'success' | 'error', message: string) {
  void import('sonner').then(({ toast }) => toast[kind](message));
}

const TABS: { id: Tab; label: string }[] = [
  { id: 'all', label: 'همه' },
  { id: 'due', label: 'مرور امروز' },
  { id: 'new', label: 'جدید' },
  { id: 'learning', label: 'در حال یادگیری' },
  { id: 'familiar', label: 'آشنا' },
  { id: 'mastered', label: 'تسلط یافته' },
];

type SortKey = 'newest' | 'oldest' | 'alpha-asc' | 'alpha-desc' | 'mastery-asc' | 'mastery-desc';

const SORT_OPTIONS: { id: SortKey; label: string; icon: React.ReactNode }[] = [
  { id: 'newest', label: 'جدیدترین', icon: <RotateCw className="h-3.5 w-3.5" /> },
  { id: 'oldest', label: 'قدیمی‌ترین', icon: <RotateCw className="h-3.5 w-3.5" /> },
  { id: 'alpha-asc', label: 'الفبایی (A→Z)', icon: <ArrowDownAZ className="h-3.5 w-3.5" /> },
  { id: 'alpha-desc', label: 'الفبایی (Z→A)', icon: <ArrowUpAZ className="h-3.5 w-3.5" /> },
  { id: 'mastery-desc', label: 'بیشترین تسلط', icon: <GraduationCap className="h-3.5 w-3.5" /> },
  { id: 'mastery-asc', label: 'کمترین تسلط', icon: <GraduationCap className="h-3.5 w-3.5" /> },
];

export function VocabularyClient() {
  const srs = useSrs();
  const { toPersianDigits } = usePersianLocale();
  const tts = useTTS();
  const [words, setWords] = useState<VocabWord[]>([]);
  const meta = useVocabMeta(words);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState('');
  const [newWord, setNewWord] = useState('');
  const [adding, setAdding] = useState(false);
  const [tab, setTab] = useState<Tab>('all');
  const [activeCategoryId, setActiveCategoryId] = useState<string | null>(null);
  const [sort, setSort] = useState<SortKey>('newest');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [detailWord, setDetailWord] = useState<VocabWord | null>(null);
  const [detailOpen, setDetailOpen] = useState(false);
  // Delete-confirmation state.
  const [pendingDelete, setPendingDelete] = useState<VocabWord | null>(null);
  const [pendingDeleteMany, setPendingDeleteMany] = useState<VocabWord[] | null>(null);
  // New-category dialog state (inline).
  const [newCategoryLabel, setNewCategoryLabel] = useState('');
  const [bookTitles, setBookTitles] = useState<Record<string, string>>({});

  const reloadVocabulary = useCallback(async () => {
    setLoading(true);
    const localWords = getOfflineVocab() as unknown as VocabWord[];
    try {
      const apiWords = (await fetchVocabulary()) as VocabWord[];
      setWords(mergeVocabLists(Array.isArray(apiWords) ? apiWords : [], localWords));
    } catch {
      setWords(localWords);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void reloadVocabulary();
  }, [reloadVocabulary]);

  // Refresh silently when vocab changes elsewhere (reader add, offline sync)
  // or when connectivity returns and reconciliation finishes.
  useEffect(() => {
    const onChanged = () => {
      void reloadVocabulary();
    };
    window.addEventListener(VOCAB_CHANGED_EVENT, onChanged);
    window.addEventListener('bookzi:reconnected', onChanged);
    return () => {
      window.removeEventListener(VOCAB_CHANGED_EVENT, onChanged);
      window.removeEventListener('bookzi:reconnected', onChanged);
    };
  }, [reloadVocabulary]);

  // Resolve clean book titles once for any bookSlugs present in saved words.
  useEffect(() => {
    const missing = Array.from(
      new Set(
        words
          .map((w) => w.bookSlug?.trim())
          .filter((slug): slug is string => Boolean(slug) && !(slug in bookTitles)),
      ),
    );
    if (missing.length === 0) return;

    let cancelled = false;
    import('@/lib/offline-books')
      .then(({ fetchBooksBySlugsResilient }) => fetchBooksBySlugsResilient(missing))
      .then((books) => {
        if (cancelled || !Array.isArray(books)) return;
        setBookTitles((prev) => {
          const next = { ...prev };
          for (const slug of missing) {
            if (!(slug in next)) next[slug] = '';
          }
          for (const b of books) {
            if (b.slug && b.title) {
              next[b.slug] = b.title;
              meta.ensureBookCategory(b.slug, b.title);
            }
          }
          return next;
        });
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only fetch newly seen slugs; meta.ensureBookCategory is stable
  }, [words]);

  async function addManual() {
    const w = newWord.trim();
    if (!w || adding) return;
    setAdding(true);
    try {
      let definition = '';
      let translation = '';
      try {
        const dictRes = await fetch('/api/dictionary', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ word: w, context: '' }),
        });
        if (dictRes.ok) {
          const dict = await dictRes.json();
          definition = dict.definition || '';
          translation = dict.translation || '';
        }
      } catch {
        // dictionary fetch failed — save word without definition
      }
      let savedRemotely = false;
      try {
        const res = await fetch('/api/vocabulary', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ word: w, definition, translation }),
        });
        if (res.ok) savedRemotely = true;
      } catch {
        savedRemotely = false;
      }
      if (!savedRemotely) {
        addOfflineVocab({
          word: w,
          definition,
          translation: translation || w,
          context: '',
          bookSlug: '',
        });
      }
      setNewWord('');
      notify(
        'success',
        translation
          ? `«${w}» با معنی «${translation}» اضافه شد`
          : `«${w}» اضافه شد${savedRemotely ? '' : ' (ذخیره محلی)'}`,
      );
      await reloadVocabulary();
    } catch (err) {
      notify(
        'error',
        err instanceof Error && err.message && !/^Failed to fetch/i.test(err.message)
          ? err.message
          : 'خطا در افزودن واژه',
      );
    } finally {
      setAdding(false);
    }
  }

  function removeConfirmed(id: string) {
    if (id.startsWith('local-')) {
      removeOfflineVocab(id);
      setWords((prev) => prev.filter((w) => w.id !== id));
      srs.resetWord(id);
      setSelected((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
      notify('success', 'واژه حذف شد');
      return;
    }
    // Optimistic removal: hide immediately, then sync. Offline/5xx deletes are
    // queued as tombstones and replayed on reconnect — never an error toast.
    setWords((prev) => prev.filter((w) => w.id !== id));
    srs.resetWord(id);
    setSelected((prev) => {
      const next = new Set(prev);
      next.delete(id);
      return next;
    });
    void fetch(`/api/vocabulary?id=${encodeURIComponent(id)}`, { method: 'DELETE' })
      .then(async (res) => {
        if (res.ok) {
          notify('success', 'حذف شد');
          return;
        }
        if (res.status >= 500 || res.status === 429) {
          addPendingVocabDelete(id);
          notify('success', 'حذف شد و در اولین اتصال همگام می‌شود');
          return;
        }
        const errBody = await res.json().catch(() => ({}));
        notify(
          'error',
          typeof errBody?.error === 'string' && errBody.error.trim()
            ? errBody.error
            : 'خطا در حذف واژه',
        );
        void reloadVocabulary();
      })
      .catch(() => {
        addPendingVocabDelete(id);
        notify('success', 'حذف شد و در اولین اتصال همگام می‌شود');
      });
  }

  function removeManyConfirmed(ids: string[]) {
    if (ids.length === 0) return;
    const localIds = ids.filter((id) => id.startsWith('local-'));
    const remoteIds = ids.filter((id) => !id.startsWith('local-'));
    if (localIds.length > 0) removeOfflineVocabMany(localIds);
    const removeAll = new Set(ids);
    setWords((prev) => prev.filter((w) => !removeAll.has(w.id)));
    for (const id of ids) srs.resetWord(id);
    setSelected(new Set());
    if (remoteIds.length === 0) {
      notify('success', `${toPersianDigits(localIds.length)} واژه حذف شد`);
      return;
    }
    Promise.all(
      remoteIds.map(async (id) => {
        try {
          const res = await fetch(`/api/vocabulary?id=${encodeURIComponent(id)}`, {
            method: 'DELETE',
          });
          if (res.ok) return { id, ok: true };
          if (res.status >= 500 || res.status === 429) {
            addPendingVocabDelete(id);
            return { id, ok: true };
          }
          return { id, ok: false };
        } catch {
          addPendingVocabDelete(id);
          return { id, ok: true };
        }
      }),
    ).then((results) => {
      const failedIds = results.filter((r) => !r.ok).map((r) => r.id);
      if (failedIds.length > 0) {
        notify('error', 'برخی واژگان حذف نشدند');
        void reloadVocabulary();
        return;
      }
      notify('success', `${toPersianDigits(ids.length)} واژه حذف شد`);
    });
  }

  // High-quality TTS pronunciation via /api/tts (z-ai-web-dev-sdk).
  // The previous implementation used SpeechSynthesisUtterance directly;
  // we keep that as an internal fallback if the TTS service is unreachable.
  async function speak(w: string) {
    if (!w) return;
    // If the same word is currently playing, stop instead of replaying.
    if (tts.currentText === w && (tts.isPlaying || tts.isPaused)) {
      tts.stop();
      return;
    }
    try {
      window.speechSynthesis?.cancel();
    } catch {}
    await tts.speak(w, 'en');
  }

  function openDetail(w: VocabWord) {
    setDetailWord(w);
    setDetailOpen(true);
  }

  function toggleSelect(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleSelectAll(list: VocabWord[]) {
    setSelected((prev) => {
      const allSelected = list.every((w) => prev.has(w.id));
      const next = new Set(prev);
      if (allSelected) {
        list.forEach((w) => next.delete(w.id));
      } else {
        list.forEach((w) => next.add(w.id));
      }
      return next;
    });
  }

  function exportWords(list: VocabWord[]) {
    if (list.length === 0) {
      notify('error', 'واژه‌ای برای خروجی نیست');
      return;
    }
    const rows = list.map((w) => {
      const m = meta.getMeta(w.id);
      const status = srs.getStatus(w.id);
      return {
        word: w.word,
        translation: w.translation,
        definition: w.definition,
        context: w.context,
        bookSlug: w.bookSlug,
        createdAt: w.createdAt,
        mastery: masteryLabel(masteryFor(status.box)),
        box: status.box,
        difficulty: m.difficulty ?? '',
        synonyms: (m.synonyms ?? []).join(', '),
        antonyms: (m.antonyms ?? []).join(', '),
        categories: meta
          .categoriesFor(w.id)
          .map((c) => c.label)
          .join(', '),
      };
    });
    // CSV — prepend BOM so Excel reads the Persian/UTF-8 correctly.
    const headers = Object.keys(rows[0]);
    const csv = [
      headers.join(','),
      ...rows.map((r) =>
        headers
          .map((h) => {
            const v = String((r as Record<string, unknown>)[h] ?? '');
            return `"${v.replace(/"/g, '""')}"`;
          })
          .join(','),
      ),
    ].join('\n');
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ketab-yar-vocabulary-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    notify('success', `${toPersianDigits(list.length)} واژه خروجی گرفته شد`);
  }

  /** Apply search + tab filter + category filter. */
  const baseFiltered = useMemo(() => {
    const search = q.trim().toLowerCase();
    return words.filter((w) => {
      if (
        search &&
        !w.word.toLowerCase().includes(search) &&
        !(w.translation || '').toLowerCase().includes(search)
      ) {
        return false;
      }
      if (activeCategoryId) {
        const m = meta.getMeta(w.id);
        if (!(m.categoryIds ?? []).includes(activeCategoryId)) return false;
      }
      if (tab === 'all') return true;
      const status = srs.getStatus(w.id);
      const due = srs.isDue(w.id);
      const mastery = masteryFor(status.box);
      if (tab === 'due') return due;
      if (tab === 'new') return srs.isNew(w.id) || mastery === 'new';
      if (tab === 'learning') return mastery === 'learning' && !due;
      if (tab === 'familiar') return mastery === 'familiar' && !due;
      if (tab === 'mastered') return mastery === 'mastered';
      return true;
    });
  }, [words, q, tab, activeCategoryId, srs, meta]);

  /** Then sort. */
  const filtered = useMemo(() => {
    const arr = [...baseFiltered];
    switch (sort) {
      case 'newest':
        arr.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
        break;
      case 'oldest':
        arr.sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
        break;
      case 'alpha-asc':
        arr.sort((a, b) => a.word.localeCompare(b.word, 'en'));
        break;
      case 'alpha-desc':
        arr.sort((a, b) => b.word.localeCompare(a.word, 'en'));
        break;
      case 'mastery-desc':
        arr.sort((a, b) => srs.getStatus(b.id).box - srs.getStatus(a.id).box);
        break;
      case 'mastery-asc':
        arr.sort((a, b) => srs.getStatus(a.id).box - srs.getStatus(b.id).box);
        break;
    }
    return arr;
  }, [baseFiltered, sort, srs]);

  const dueCount = useMemo(() => srs.getDueWordIds(words.map((w) => w.id)).length, [words, srs]);

  /** Daily review queue — used by "مرور همه" bulk action. */
  const dailyQueue = useMemo(
    () => new Set(srs.getDailyReviewQueue(words.map((w) => w.id))),
    [words, srs],
  );

  const allFilteredSelected = filtered.length > 0 && filtered.every((w) => selected.has(w.id));

  const selectedWords = filtered.filter((w) => selected.has(w.id));

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* 6-Game Interactive Arcade Hub (always 1 tap away, matches Bookzi deck!) */}
      <section
        aria-label="۶ بازی تعاملی واژگان"
        className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6"
      >
        {[
          {
            href: '/vocabulary/practice',
            title: 'مرور هوشمند',
            sub: 'لایتنر ۷ جعبه',
            icon: BookOpen,
            accent:
              'bg-gold-500/10 border-gold-500/35 text-gold-700 dark:text-gold-300',
          },
          {
            href: '/vocabulary/game',
            title: 'کوئیز سریع',
            sub: '۴ گزینه‌ای',
            icon: Gamepad2,
            accent:
              'from-amber-500/20 to-orange-500/10 border-amber-500/35 text-amber-700 dark:text-amber-300',
          },
          {
            href: '/vocabulary/listen',
            title: 'شنیداری',
            sub: 'صوت طبیعی',
            icon: Ear,
            accent:
              'from-emerald-500/20 to-teal-500/10 border-emerald-500/35 text-emerald-700 dark:text-emerald-300',
          },
          {
            href: '/vocabulary/match',
            title: 'تطبیق سریع',
            sub: 'جفت‌سازی',
            icon: Layers,
            accent:
              'from-orange-500/20 to-amber-500/10 border-orange-500/35 text-orange-700 dark:text-orange-300',
          },
          {
            href: '/vocabulary/sentence',
            title: 'جمله‌سازی',
            sub: 'چینش در متن',
            icon: AlignLeft,
            accent:
              'from-rose-500/20 to-amber-500/10 border-rose-500/35 text-rose-700 dark:text-rose-300',
          },
          {
            href: '/vocabulary/spell',
            title: 'بازی املا',
            sub: 'حرف‌به‌حرف',
            icon: Sparkles,
            accent:
              'from-teal-500/20 to-emerald-500/10 border-teal-500/35 text-teal-700 dark:text-teal-300',
          },
        ].map((g) => {
          const Icon = g.icon;
          return (
            <Link
              key={g.href}
              href={g.href}
              className={cn(
                'group flex items-center gap-2.5 rounded-2xl border bg-gradient-to-br p-3 shadow-xs transition-all hover:-translate-y-0.5 hover:shadow-md lg:flex-col lg:items-start lg:gap-1.5',
                g.accent,
              )}
            >
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-background/80 shadow-xs transition-transform group-hover:scale-105">
                <Icon className="h-4.5 w-4.5" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="truncate text-xs font-extrabold text-foreground sm:text-[13px]">
                  {g.title}
                </p>
                <p className="truncate text-[10px] font-medium text-muted-foreground">{g.sub}</p>
              </div>
            </Link>
          );
        })}
      </section>

      {/* Combined Search (right/start) + Add Word (left/end) row */}
      <div className="grid gap-2.5 sm:grid-cols-12">
        <div className="relative sm:col-span-6">
          <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="جستجو در واژگان..."
            dir={/^[a-zA-Z]/.test(q.trim()) ? 'ltr' : 'rtl'}
            className="h-10 ps-9 pe-9"
            aria-label="جستجو در واژگان"
          />
          {q && (
            <button
              type="button"
              onClick={() => setQ('')}
              aria-label="پاک کردن جستجو"
              className="absolute end-2.5 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
        <div className="flex gap-2 sm:col-span-6">
          <Input
            value={newWord}
            onChange={(e) => setNewWord(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && addManual()}
            placeholder="افزودن کلمه انگلیسی (معنی خودکار)..."
            dir={/^[a-zA-Z]/.test(newWord.trim()) ? 'ltr' : 'rtl'}
            disabled={adding}
            className="h-10 min-w-0 flex-1"
            aria-label="افزودن کلمه جدید"
          />
          <Button
            onClick={addManual}
            disabled={adding || !newWord.trim()}
            aria-label="افزودن"
            className="h-10 shrink-0 gap-1.5 px-3.5"
          >
            {adding ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
            <span>افزودن</span>
          </Button>
        </div>
      </div>

      {/* Unified daily words + daily review hub (single flat card, no nested boxes) */}
      <DailyWordsSection
        savedWords={words}
        dailyReviewCount={dailyQueue.size}
        bookTitles={bookTitles}
        loading={loading}
        onSelectWord={(dw) => {
          const found = words.find((item) => item.id === dw.id);
          if (found) openDetail(found);
        }}
      />

      {/* Status filter tabs + toolbar */}
      {words.length > 0 && (
        <div className="space-y-3">
          {/* Flat status filter tabs — no outer box wrapper */}
          <div
            role="group"
            aria-label="فیلتر وضعیت واژگان"
            className="flex flex-wrap items-center gap-1.5 border-b border-border/60 pb-2.5"
          >
            {TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                aria-pressed={tab === t.id}
                className={cn(
                  'tap-feedback inline-flex min-h-8 items-center gap-1.5 whitespace-nowrap rounded-xl px-3 py-1.5 text-xs font-medium transition-colors sm:text-sm',
                  tab === t.id
                    ? 'bg-primary text-primary-foreground shadow-xs'
                    : 'text-muted-foreground hover:bg-muted/60 hover:text-foreground',
                )}
              >
                <span>{t.label}</span>
                {t.id === 'due' && dueCount > 0 && (
                  <span
                    className={cn(
                      'inline-flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[10px] font-bold',
                      tab === t.id
                        ? 'bg-primary-foreground/20 text-primary-foreground'
                        : 'bg-gold-700 text-white dark:bg-gold-400 dark:text-stone-950',
                    )}
                  >
                    {toPersianDigits(dueCount)}
                  </span>
                )}
              </button>
            ))}
          </div>

          {/* Row 1 (Toolbar): Sort, Categories, Export — wraps cleanly, zero horizontal clipping */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              {/* Sort dropdown */}
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="outline" size="sm" className="h-9 gap-1.5">
                    <Layers className="h-3.5 w-3.5" />
                    <span>مرتب‌سازی</span>
                    <ChevronDown className="h-3 w-3 opacity-70" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-52">
                  <DropdownMenuLabel>مرتب‌سازی بر اساس</DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  <DropdownMenuRadioGroup value={sort} onValueChange={(v) => setSort(v as SortKey)}>
                    {SORT_OPTIONS.map((o) => (
                      <DropdownMenuRadioItem key={o.id} value={o.id}>
                        <span className="flex items-center gap-2">
                          {o.icon}
                          {o.label}
                        </span>
                      </DropdownMenuRadioItem>
                    ))}
                  </DropdownMenuRadioGroup>
                </DropdownMenuContent>
              </DropdownMenu>

              {/* Category filter dropdown */}
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant={activeCategoryId ? 'default' : 'outline'}
                    size="sm"
                    className="h-9 max-w-48 gap-1.5"
                    aria-label="فیلتر بر اساس دسته"
                  >
                    <FolderPlus className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">
                      {activeCategoryId
                        ? (meta.allCategories.find((c) => c.id === activeCategoryId)?.label ??
                          'دسته')
                        : 'دسته‌ها'}
                    </span>
                    <ChevronDown className="h-3 w-3 shrink-0 opacity-70" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-60">
                  <DropdownMenuLabel>فیلتر بر اساس دسته</DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onClick={() => setActiveCategoryId(null)}>
                    <span className="flex items-center gap-2 text-muted-foreground">
                      همه دسته‌ها
                    </span>
                  </DropdownMenuItem>
                  {meta.allCategories.length === 0 && (
                    <div className="px-2 py-1.5 text-xs text-muted-foreground">
                      هنوز دسته‌ای نساخته‌اید.
                    </div>
                  )}
                  {meta.allCategories.map((c) => (
                    <DropdownMenuItem key={c.id} onClick={() => setActiveCategoryId(c.id)}>
                      <span className="flex items-center gap-2">
                        <span
                          className={cn(
                            'h-2 w-2 rounded-full',
                            c.color === 'rose' && 'bg-rose-500',
                            c.color === 'amber' && 'bg-amber-500',
                            c.color === 'gold' && 'bg-gold-500',
                            c.color === 'emerald' && 'bg-emerald-500',
                            c.color === 'sky' && 'bg-teal-500',
                            !c.color && 'bg-muted-foreground/40',
                          )}
                        />
                        {c.label}
                        {c.system && (
                          <span className="text-[10px] text-muted-foreground">(سیستمی)</span>
                        )}
                      </span>
                    </DropdownMenuItem>
                  ))}
                  <DropdownMenuSeparator />
                  <div className="flex items-center gap-1 px-1 py-1">
                    <Input
                      value={newCategoryLabel}
                      onChange={(e) => setNewCategoryLabel(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && newCategoryLabel.trim()) {
                          e.preventDefault();
                          const id = meta.createCategory(newCategoryLabel.trim());
                          setNewCategoryLabel('');
                          setActiveCategoryId(id);
                          notify('success', 'دسته ساخته شد');
                        }
                      }}
                      placeholder="دسته جدید..."
                      className="h-8 text-xs"
                    />
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-8 shrink-0 px-2"
                      onClick={() => {
                        if (!newCategoryLabel.trim()) return;
                        const id = meta.createCategory(newCategoryLabel.trim());
                        setNewCategoryLabel('');
                        setActiveCategoryId(id);
                        notify('success', 'دسته ساخته شد');
                      }}
                      disabled={!newCategoryLabel.trim()}
                      aria-label="ساخت دسته جدید"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </DropdownMenuContent>
              </DropdownMenu>

              {activeCategoryId && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-9 gap-1 px-2.5 text-xs text-muted-foreground"
                  onClick={() => setActiveCategoryId(null)}
                  aria-label="حذف فیلتر دسته"
                >
                  <X className="h-3.5 w-3.5" />
                  <span>پاک‌کردن فیلتر</span>
                </Button>
              )}

              <Button
                variant="outline"
                size="sm"
                className="h-9 gap-1.5"
                onClick={() => exportWords(filtered)}
                disabled={filtered.length === 0}
                aria-label="خروجی گرفتن از همه"
              >
                <Download className="h-3.5 w-3.5" />
                <span>خروجی</span>
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* List */}
      {loading ? (
        <div className="grid gap-3 sm:grid-cols-2">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-32 w-full rounded-2xl" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState
          wordsCount={words.length}
          tab={tab}
          hasSearch={q.trim().length > 0}
          hasCategoryFilter={!!activeCategoryId}
          onSeedSamples={() => {
            seedSampleOfflineVocab();
            notify('success', '۶ واژه نمونه برای تست بازی‌ها اضافه شد');
            void reloadVocabulary();
          }}
        />
      ) : (
        <>
          {/* Bulk-select + contextual selection actions bar (fixed height to prevent layout jump) */}
          <div
            className={cn(
              'flex min-h-12 flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2 text-sm transition-colors',
              selected.size > 0
                ? 'border-primary/25 bg-primary/5'
                : 'border-transparent bg-transparent',
            )}
          >
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => toggleSelectAll(filtered)}
                className="flex items-center gap-2 text-xs font-medium text-muted-foreground hover:text-foreground sm:text-sm"
              >
                {allFilteredSelected ? (
                  <CheckSquare className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                ) : (
                  <Square className="h-4 w-4" />
                )}
                {allFilteredSelected ? 'لغو انتخاب همه' : 'انتخاب همه'}
              </button>
              <span className="text-xs text-muted-foreground tabular-nums">
                {selected.size > 0
                  ? `${toPersianDigits(selected.size)} از ${toPersianDigits(filtered.length)} انتخاب‌شده`
                  : `${toPersianDigits(filtered.length)} واژه`}
              </span>
            </div>

            <div
              className={cn(
                'flex flex-wrap items-center gap-2 transition-opacity',
                selected.size > 0 ? 'opacity-100' : 'pointer-events-none opacity-0',
              )}
              aria-hidden={selected.size === 0}
            >
              <Button
                variant="outline"
                size="sm"
                tabIndex={selected.size > 0 ? 0 : -1}
                className="h-8 gap-1.5 text-xs"
                onClick={() => exportWords(selectedWords)}
                aria-label="خروجی گرفتن از انتخاب‌شده‌ها"
              >
                <Download className="h-3.5 w-3.5" />
                خروجی ({toPersianDigits(selected.size)})
              </Button>
              <Button
                variant="destructive"
                size="sm"
                tabIndex={selected.size > 0 ? 0 : -1}
                className="h-8 gap-1.5 text-xs"
                onClick={() => setPendingDeleteMany(selectedWords)}
              >
                <Trash2 className="h-3.5 w-3.5" />
                حذف {toPersianDigits(selected.size)} واژه
              </Button>
            </div>
          </div>

          <div className="stagger-in grid gap-3 sm:grid-cols-2">
            {filtered.map((w) => {
              const status = srs.getStatus(w.id);
              const isSelected = selected.has(w.id);
              const due = srs.isDue(w.id);
              const mastery = masteryFor(status.box);
              const m = meta.getMeta(w.id);
              const cats = meta.categoriesFor(w.id);
              const bookTitle = w.bookSlug ? bookTitles[w.bookSlug] : '';
              return (
                <div
                  key={w.id}
                  className={cn(
                    'group flex cursor-pointer flex-col rounded-2xl border bg-card p-3.5 shadow-sm transition-[transform,box-shadow,border-color,background-color] hover:shadow-md sm:p-4',
                    isSelected ? 'border-primary ring-1 ring-primary/30' : 'border-border/60',
                    due && !isSelected && 'border-gold-400/50',
                  )}
                  onClick={() => openDetail(w)}
                >
                  {/* Card header: checkbox + speak + word on start, SRS dots on end */}
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 flex-1 items-center gap-2">
                      <div
                        className="-m-1 shrink-0 p-1"
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleSelect(w.id);
                        }}
                      >
                        <Checkbox
                          checked={isSelected}
                          aria-label="انتخاب"
                          className="border-foreground/45 bg-background data-[state=checked]:border-emerald-600 data-[state=checked]:bg-emerald-600 data-[state=checked]:text-white"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          void speak(w.word);
                        }}
                        className={cn(
                          'tap-feedback relative flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gold-500/15 text-gold-700 transition-transform hover:scale-105 dark:text-gold-400',
                          tts.currentText === w.word &&
                            (tts.isPlaying || tts.isLoading) &&
                            'ring-2 ring-gold-400/50',
                        )}
                        aria-label={
                          tts.currentText === w.word && tts.isPlaying ? 'توقف تلفظ' : 'تلفظ کلمه'
                        }
                        aria-pressed={tts.currentText === w.word && tts.isPlaying}
                      >
                        {tts.currentText === w.word && tts.isLoading ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : tts.currentText === w.word && tts.isPlaying ? (
                          <>
                            <Square className="h-3 w-3" />
                            <span className="pointer-events-none absolute -bottom-0.5 left-1/2 -translate-x-1/2">
                              <AudioWaveBars count={3} className="h-2.5" />
                            </span>
                          </>
                        ) : (
                          <Volume2 className="h-3.5 w-3.5" />
                        )}
                      </button>
                      <h3
                        className="min-w-0 truncate text-base font-bold leading-tight sm:text-lg"
                        dir="ltr"
                      >
                        {w.word}
                      </h3>
                    </div>

                    <div className="shrink-0">
                      <SrsDots box={status.box} />
                    </div>
                  </div>

                  {/* Status & difficulty badges */}
                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    <Badge
                      variant="secondary"
                      className={cn(
                        'h-5 px-2 text-[10px] font-bold',
                        mastery === 'mastered' &&
                          'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
                        mastery === 'familiar' && 'bg-gold-500/15 text-gold-700 dark:text-gold-300',
                        mastery === 'learning' &&
                          'bg-amber-500/15 text-amber-700 dark:text-amber-300',
                        mastery === 'new' && 'bg-muted text-muted-foreground',
                      )}
                    >
                      {masteryLabel(mastery)}
                    </Badge>
                    {due && (
                      <Badge
                        variant="secondary"
                        className="h-5 bg-gold-500/20 px-2 text-[10px] font-semibold text-gold-700 dark:text-gold-300"
                      >
                        مرور امروز
                      </Badge>
                    )}
                    {m.difficulty && (
                      <Badge
                        variant="secondary"
                        className="h-5 bg-muted px-2 text-[10px] text-muted-foreground"
                      >
                        {m.difficulty}
                      </Badge>
                    )}
                  </div>

                  {/* Meaning & clean 1-line preview (click card for full definition & notes) */}
                  <div className="mt-2.5 flex-1 space-y-1">
                    {w.translation && (
                      <p className="text-sm font-semibold leading-relaxed text-foreground sm:text-[15px]">
                        {w.translation}
                      </p>
                    )}
                    {w.definition && !w.translation && (
                      <p
                        className="line-clamp-1 text-xs leading-relaxed text-muted-foreground"
                        dir="ltr"
                      >
                        {w.definition}
                      </p>
                    )}
                    {w.context && (
                      <p
                        className="mt-1 border-s-2 border-gold-400/45 ps-2 text-[11px] italic text-muted-foreground line-clamp-1"
                        dir="ltr"
                      >
                        {w.context}
                      </p>
                    )}
                  </div>

                  {/* Footer: category chips / book title + delete button (never overlaps text) */}
                  <div className="mt-3 flex items-center justify-between gap-2 border-t border-border/40 pt-2">
                    <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1">
                      {cats.length > 0 ? (
                        <>
                          {cats.slice(0, 3).map((c) => (
                            <span
                              key={c.id}
                              className={cn(
                                'truncate rounded px-1.5 py-0.5 text-[10px] font-medium',
                                categoryColorClass(c.color),
                              )}
                            >
                              {c.label}
                            </span>
                          ))}
                          {cats.length > 3 && (
                            <span className="px-1 text-[10px] text-muted-foreground">
                              +{toPersianDigits(cats.length - 3)}
                            </span>
                          )}
                        </>
                      ) : bookTitle ? (
                        <span className="inline-flex max-w-full items-center gap-1 truncate text-[11px] text-muted-foreground">
                          <BookOpen className="h-3 w-3 shrink-0" />
                          <span className="truncate">{bookTitle}</span>
                        </span>
                      ) : null}
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setPendingDelete(w);
                      }}
                      className="tap-feedback flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-red-500/80 transition-colors hover:bg-red-500/10 hover:text-red-600"
                      aria-label={`حذف ${w.word}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}

      {detailOpen && (
        <Suspense fallback={null}>
          <WordDetailDialog
            word={detailWord}
            open={detailOpen}
            onOpenChange={setDetailOpen}
            onReset={(id) => {
              srs.resetWord(id);
              setDetailOpen(false);
              notify('success', 'سطح یادگیری بازنشانی شد');
            }}
            onSaved={(updated) => {
              setWords((prev) => prev.map((w) => (w.id === updated.id ? { ...w, ...updated } : w)));
              setDetailWord((prev) =>
                prev && prev.id === updated.id ? { ...prev, ...updated } : prev,
              );
            }}
          />
        </Suspense>
      )}

      {pendingDelete && (
        <Suspense fallback={null}>
          <VocabularyConfirmDialog
            open
            title="حذف واژه؟"
            description={`آیا از حذف «${pendingDelete.word}» مطمئن هستید؟ این عمل قابل بازگشت نیست. وضعیت یادگیری آن هم پاک می‌شود.`}
            confirmLabel="حذف کن"
            onOpenChange={(open) => !open && setPendingDelete(null)}
            onConfirm={() => {
              removeConfirmed(pendingDelete.id);
              setPendingDelete(null);
            }}
          />
        </Suspense>
      )}

      {pendingDeleteMany && (
        <Suspense fallback={null}>
          <VocabularyConfirmDialog
            open
            title={`حذف ${toPersianDigits(pendingDeleteMany.length)} واژه؟`}
            description="آیا از حذف این واژگان مطمئن هستید؟ این عمل قابل بازگشت نیست."
            confirmLabel="حذف همه"
            onOpenChange={(open) => !open && setPendingDeleteMany(null)}
            onConfirm={() => {
              removeManyConfirmed(pendingDeleteMany.map((word) => word.id));
              setPendingDeleteMany(null);
            }}
          />
        </Suspense>
      )}
    </div>
  );
}

function EmptyState({
  wordsCount,
  tab,
  hasSearch,
  hasCategoryFilter,
  onSeedSamples,
}: {
  wordsCount: number;
  tab: Tab;
  hasSearch: boolean;
  hasCategoryFilter: boolean;
  onSeedSamples: () => void;
}) {
  const isTrulyEmpty = wordsCount === 0;
  let title = 'نتیجه‌ای یافت نشد';
  let body = 'فیلتر یا جستجو را تغییر دهید.';

  if (isTrulyEmpty) {
    title = 'هنوز واژه‌ای ذخیره نکرده‌اید';
    body = 'واژه‌ای اضافه کنید یا با یک کلیک ۶ واژه نمونه بسازید و بازی‌ها را امتحان کنید.';
  } else if (tab === 'due') {
    title = 'هیچ واژه‌ای برای مرور امروز نیست 🎉';
    body = 'عالیه! بعداً کلمات بیشتری برای مرور اضافه می‌شوند.';
  } else if (tab === 'mastered') {
    title = 'هنوز واژه‌ای به سطح «تسلط» نرسیده';
    body = 'با تمرین منظم و پاسخ‌های درست، واژگان به مرور به تسلط می‌رسند.';
  } else if (tab === 'familiar') {
    title = 'هنوز واژه‌ای به سطح «آشنا» نرسیده';
    body = 'با پاسخ درست به مرورهای بعدی، واژگان به این سطح می‌رسند.';
  } else if (hasSearch) {
    title = 'نتیجه‌ای یافت نشد';
    body = 'عبارت جستجو یا فیلتر را تغییر دهید.';
  } else if (hasCategoryFilter) {
    title = 'این دسته خالی است';
    body = 'واژگان بیشتری را به این دسته اضافه کنید.';
  }

  return (
    <div className="relative flex flex-col items-center gap-3 overflow-hidden rounded-2xl border border-dashed border-border py-14 text-center px-4">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-10 left-1/2 -z-10 h-36 w-36 -translate-x-1/2 rounded-full bg-gold-500/10 blur-3xl"
      />
      <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-primary/15 to-primary/5 text-primary ring-1 ring-primary/20">
        <BookOpen className="h-7 w-7" />
      </div>
      <p className="font-semibold">{title}</p>
      <p className="max-w-md text-sm text-muted-foreground">{body}</p>

      {isTrulyEmpty && (
        <div className="mt-2 flex flex-wrap justify-center gap-2">
          <Button variant="glow" onClick={onSeedSamples}>
            <Sparkles className="h-4 w-4" />
            افزودن ۶ واژه نمونه برای تست بازی‌ها
          </Button>
          <Button asChild variant="outline">
            <Link href="/library">رفتن به کتابخانه</Link>
          </Button>
        </div>
      )}
    </div>
  );
}
