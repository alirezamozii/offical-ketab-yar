'use client';

import { useState } from 'react';
import { BookOpen, Eye, EyeOff, Sparkles, Volume2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { toPersianDigits } from '@/lib/typography';

type DemoWord = {
  key: string;
  word: string;
  phonetic: string;
  pos: string;
  meaning: string;
  example: string;
};

const DEMO_WORDS: Record<string, DemoWord> = {
  curious: {
    key: 'curious',
    word: 'curious',
    phonetic: '/ˈkjʊə.ri.əs/',
    pos: 'صفت',
    meaning: 'کنجکاو؛ مشتاق دانستن و کشف‌کردن',
    example: 'She was too curious to leave the mystery unread.',
  },
  whispered: {
    key: 'whispered',
    word: 'whispered',
    phonetic: '/ˈwɪs.pərd/',
    pos: 'فعل (گذشته)',
    meaning: 'زمزمه کرد؛ به آرامی و درگوشی گفت',
    example: 'The wind whispered through the pages.',
  },
  horizon: {
    key: 'horizon',
    word: 'horizon',
    phonetic: '/həˈraɪ.zən/',
    pos: 'اسم',
    meaning: 'افق؛ مرزِ دید و چشم‌انداز تازه',
    example: 'A new language opens a wider horizon.',
  },
};

const DEFAULT_WORD = 'curious';

export function BilingualPreviewDemo() {
  const [selectedKey, setSelectedKey] = useState<string>(DEFAULT_WORD);
  const [showPersian, setShowPersian] = useState(true);
  const [speakingWord, setSpeakingWord] = useState<string | null>(null);

  const activeWord = DEMO_WORDS[selectedKey] ?? DEMO_WORDS[DEFAULT_WORD];

  function handleSpeak(word: string) {
    setSpeakingWord(word);
    try {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
        const utterance = new SpeechSynthesisUtterance(word);
        utterance.lang = 'en-US';
        utterance.rate = 0.92;
        utterance.onend = () => setSpeakingWord(null);
        utterance.onerror = () => setSpeakingWord(null);
        window.speechSynthesis.speak(utterance);
        window.setTimeout(() => setSpeakingWord((prev) => (prev === word ? null : prev)), 1800);
        return;
      }
    } catch {
      // Fall back to visual feedback only when speechSynthesis is unavailable
    }
    window.setTimeout(() => setSpeakingWord(null), 900);
  }

  function renderWordButton(key: keyof typeof DEMO_WORDS, label: string) {
    const isActive = selectedKey === key;
    return (
      <button
        type="button"
        onClick={() => setSelectedKey(key)}
        className={cn(
          'inline rounded-md px-1 py-0.5 font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
          isActive
            ? 'bg-gold-500/25 text-gold-900 ring-1 ring-gold-500/50 dark:bg-gold-400/20 dark:text-gold-200 dark:ring-gold-400/40'
            : 'bg-gold-500/10 text-gold-800 underline decoration-gold-500/50 decoration-dotted underline-offset-4 hover:bg-gold-500/20 dark:text-gold-300',
        )}
      >
        {label}
      </button>
    );
  }

  return (
    <div className="relative w-full min-w-0">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -inset-3 rounded-[2rem] bg-gradient-to-br from-gold-500/20 via-transparent to-gold-700/15 blur-2xl"
      />

      <div className="relative overflow-hidden rounded-3xl border border-gold-400/35 bg-card/95 shadow-xl backdrop-blur-sm">
        {/* Reader window chrome */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 bg-muted/40 px-4 py-3 sm:px-5">
          <div className="flex min-w-0 items-center gap-2">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-gold-500/15 text-gold-700 dark:text-gold-300">
              <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="truncate text-xs font-bold text-foreground">پیشنمایش تعاملی کتاب‌خوان</p>
              <p className="truncate text-[11px] text-muted-foreground">
                فصل {toPersianDigits(1)} · روی واژه‌های طلایی بزنید
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowPersian((v) => !v)}
            aria-pressed={showPersian}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-border/70 bg-background/80 px-2.5 py-1 text-[11px] font-semibold text-foreground transition-colors hover:border-gold-500/50 hover:bg-gold-500/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {showPersian ? (
              <>
                <EyeOff className="h-3 w-3 text-gold-600 dark:text-gold-400" aria-hidden="true" />
                <span>مخفی‌کردن ترجمه</span>
              </>
            ) : (
              <>
                <Eye className="h-3 w-3 text-gold-600 dark:text-gold-400" aria-hidden="true" />
                <span>نمایش ترجمه</span>
              </>
            )}
          </button>
        </div>

        {/* Parallel book page */}
        <div className="space-y-4 p-4 sm:p-5">
          <div
            dir="ltr"
            lang="en"
            className="rounded-2xl border border-border/50 bg-background/60 p-3.5 text-left text-sm leading-7 text-foreground sm:p-4 sm:text-[15px]"
          >
            <p className="break-words">
              Every great story begins with a {renderWordButton('curious', 'curious')} mind. Beneath
              the amber lamp, the old pages {renderWordButton('whispered', 'whispered')} secrets of
              another world, opening a quiet {renderWordButton('horizon', 'horizon')} where every
              new word felt like a key.
            </p>
          </div>

          {showPersian && (
            <div className="rounded-2xl border border-gold-400/25 bg-gold-500/[0.06] p-3.5 text-start text-xs leading-7 text-foreground/90 sm:p-4 sm:text-sm">
              <div className="mb-1 flex items-center gap-1.5 text-[11px] font-bold text-gold-700 dark:text-gold-300">
                <Sparkles className="h-3 w-3" aria-hidden="true" />
                <span>ترجمه موازی روان</span>
              </div>
              <p>
                هر داستان بزرگ با ذهنی کنجکاو آغاز می‌شود. زیر نور کهرباییِ چراغ، صفحه‌های کهنه رازهای
                دنیایی دیگر را زمزمه می‌کردند و افقی آرام می‌گشودند؛ جایی که هر واژه تازه همچون کلیدی
                در دست بود.
              </p>
            </div>
          )}

          {/* Inline interactive dictionary card */}
          <div
            aria-live="polite"
            className="rounded-2xl border border-gold-500/35 bg-gradient-to-br from-gold-500/10 via-card to-card p-3.5 shadow-sm sm:p-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex min-w-0 flex-wrap items-center gap-2" dir="ltr">
                <span className="text-base font-extrabold text-foreground">{activeWord.word}</span>
                <span className="text-xs text-muted-foreground">{activeWord.phonetic}</span>
              </div>

              <div className="flex items-center gap-1.5">
                <span className="rounded-full bg-gold-500/15 px-2 py-0.5 text-[11px] font-semibold text-gold-800 dark:text-gold-300">
                  {activeWord.pos}
                </span>
                <button
                  type="button"
                  onClick={() => handleSpeak(activeWord.word)}
                  aria-label={`پخش تلفظ کلمه ${activeWord.word}`}
                  className={cn(
                    'inline-flex h-8 w-8 items-center justify-center rounded-full border border-gold-500/30 bg-background/80 text-gold-700 transition-colors hover:bg-gold-500/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:text-gold-300',
                    speakingWord === activeWord.word && 'animate-pulse bg-gold-500/20',
                  )}
                >
                  <Volume2 className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>

            <p className="mt-2 text-xs font-semibold leading-relaxed text-foreground sm:text-sm">
              {activeWord.meaning}
            </p>
            <p
              dir="ltr"
              lang="en"
              className="mt-1 truncate text-left text-[11px] text-muted-foreground"
            >
              “{activeWord.example}”
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
