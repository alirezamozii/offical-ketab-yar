/**
 * src/lib/reader/digit-anchor.ts
 * -----------------------------------------------------------------------------
 * Tier 1.5 bidirectional digit & numeral anchor (EN <-> FA / Arabic digits,
 * decimal separators, thousands commas, and spelled-out/ordinal equivalents
 * like `1` <-> `یک`/`اول`).
 * -----------------------------------------------------------------------------
 */

import type { RangeTuple } from '@/types/alignment';

const DIGIT_MAP: Record<string, string> = {
  '۰': '0', '۱': '1', '۲': '2', '۳': '3', '۴': '4',
  '۵': '5', '۶': '6', '۷': '7', '۸': '8', '۹': '9',
  '٠': '0', '١': '1', '٢': '2', '٣': '3', '٤': '4',
  '٥': '5', '٦': '6', '٧': '7', '٨': '8', '٩': '9',
};

const NUMERAL_WORDS: Record<string, { en: string[]; fa: string[] }> = {
  '0': { en: ['zero'], fa: ['صفر'] },
  '1': { en: ['one', 'first'], fa: ['یک', 'یکی', 'اول', 'نخست'] },
  '2': { en: ['two', 'second'], fa: ['دو', 'دوم'] },
  '3': { en: ['three', 'third'], fa: ['سه', 'سوم'] },
  '4': { en: ['four', 'fourth'], fa: ['چهار', 'چهارم'] },
  '5': { en: ['five', 'fifth'], fa: ['پنج', 'پنجم'] },
  '6': { en: ['six', 'sixth'], fa: ['شش', 'ششم'] },
  '7': { en: ['seven', 'seventh'], fa: ['هفت', 'هفتم'] },
  '8': { en: ['eight', 'eighth'], fa: ['هشت', 'هشتم'] },
  '9': { en: ['nine', 'ninth'], fa: ['نه', 'نهم'] },
  '10': { en: ['ten', 'tenth'], fa: ['ده', 'دهم'] },
  '11': { en: ['eleven', 'eleventh'], fa: ['یازده', 'یازدهم'] },
  '12': { en: ['twelve', 'twelfth'], fa: ['دوازده', 'دوازدهم'] },
  '20': { en: ['twenty', 'twentieth'], fa: ['بیست', 'بیستم'] },
  '30': { en: ['thirty'], fa: ['سی'] },
  '40': { en: ['forty'], fa: ['چهل'] },
  '50': { en: ['fifty'], fa: ['پنجاه'] },
  '100': { en: ['hundred'], fa: ['صد', 'یکصد'] },
};

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function normalizeDigits(str: string): string {
  return str
    .replace(/[۰-۹٠-٩]/g, (d) => DIGIT_MAP[d] ?? d)
    .replace(/([0-9])[٫/]([0-9])/g, '$1.$2')
    .replace(/([0-9])[،,]([0-9]{3})/g, '$1$2');
}

export function extractNormalizedDigits(text: string): string[] {
  return normalizeDigits(text).match(/\d+(?:\.\d+)?/g) ?? [];
}

/**
 * Matches a numeric selection (e.g. `2003`, `۳.۱۴`, `4`, `1`) to its exact
 * counterpart in `dstText`, preferring the occurrence closest to `srcRelPos`.
 */
export function matchDigitAnchor(
  srcSelected: string,
  srcRelPos: number,
  dstText: string,
  dstLang: 'en' | 'fa',
  bounds: RangeTuple = [0, dstText.length],
): RangeTuple | null {
  const cleanSrc = normalizeDigits(srcSelected.trim());
  const numMatch = cleanSrc.match(/^\d+(?:\.\d+)?$/);
  if (!numMatch) return null;

  const targetNum = numMatch[0];
  const [minB, maxB] = [Math.max(0, bounds[0]), Math.min(dstText.length, bounds[1])];
  const slice = dstText.slice(minB, maxB);
  const spanLen = Math.max(1, maxB - minB);
  const candidates: Array<{ range: RangeTuple; score: number }> = [];

  // 1. Direct numeric match (Latin, Persian, or Arabic digits)
  const tokenRe = /[0-9۰-۹٠-٩]+(?:[.,٫/][0-9۰-۹٠-٩]+)*/g;
  for (const m of slice.matchAll(tokenRe)) {
    const start = minB + (m.index ?? 0);
    const end = start + m[0].length;
    if (normalizeDigits(m[0]) === targetNum) {
      const dstRel = ((start + end) / 2 - minB) / spanLen;
      candidates.push({
        range: [start, end],
        score: 10.0 - Math.abs(dstRel - srcRelPos) * 3.0,
      });
    }
  }

  // 2. Fallback to spelled-out / ordinal word (`1` <-> `اول` / `first` / `یک`)
  if (candidates.length === 0 && NUMERAL_WORDS[targetNum]) {
    const words = dstLang === 'fa' ? NUMERAL_WORDS[targetNum].fa : NUMERAL_WORDS[targetNum].en;
    for (const w of words) {
      const re = new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegExp(w)}(?![\\p{L}\\p{N}])`, 'giu');
      for (const m of slice.matchAll(re)) {
        const start = minB + (m.index ?? 0);
        const end = start + m[0].length;
        const dstRel = ((start + end) / 2 - minB) / spanLen;
        candidates.push({
          range: [start, end],
          score: 6.0 - Math.abs(dstRel - srcRelPos) * 3.0,
        });
      }
    }
  }

  if (candidates.length === 0) return null;
  candidates.sort((a, b) => b.score - a.score);
  return candidates[0].range;
}
