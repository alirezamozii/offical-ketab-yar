import type { PersianMeaningGroup } from '@/lib/dictionary/free-lookup';

const FA_COMPOUND_LIGHT_VERB_RE =
  /[\s\u200c]+(?:کردن|شدن|زدن|دادن|گرفتن|داشتن|رفتن|آمدن|انداختن|کشیدن|آوردن|بردن|خوردن|ساختن|یافتن|نمودن|گذاشتن|خواندن|دیدن|بستن|نشستن|خواستن|بودن|دانستن|ماندن)$/u;

export interface ContextualSenseMatch {
  persian: string;
  partOfSpeech?: string;
}

/**
 * Normalizes Persian text for resilient matching across Arabic/Persian letters,
 * diacritics, ZWNJ, and punctuation.
 */
export function normFaForMatch(t: string): string {
  return t
    .replace(/[\u064B-\u065F\u0670]/g, '')
    .replace(/ي/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/ة/g, 'ه')
    .replace(/أ|إ|آ/g, 'ا')
    .replace(/\u200c/g, ' ')
    .replace(/[.,!?;:()[\]{}"'«»،؛؟…—–-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Picks the best dictionary meaning that actually matches Google's sentence
 * translation (`contextTranslation`), supporting:
 *   1. Exact whole-phrase match in the translated sentence
 *   2. Exact substring match (attached Persian suffixes)
 *   3. Compound light-verb stem match (e.g. "تحمل کردن" ↔ "تحمل کند")
 *   4. Simple verb infinitive past stem match (e.g. "آوردن" ↔ "آورد")
 */
export function pickContextualSense(
  contextTranslation: string,
  groups?: PersianMeaningGroup[],
  currentPrimary?: string,
): ContextualSenseMatch | null {
  if (!contextTranslation) return null;
  const normCtx = ` ${normFaForMatch(contextTranslation)} `;
  if (normCtx.trim().length < 2) return null;

  const candidates: Array<{ persian: string; partOfSpeech?: string }> = [];
  const seen = new Set<string>();
  const push = (p?: string, pos?: string) => {
    const clean = p?.trim();
    if (!clean || clean.length < 2) return;
    if (seen.has(clean)) return;
    seen.add(clean);
    candidates.push({ persian: clean, partOfSpeech: pos });
  };

  for (const grp of groups || []) {
    for (const tr of grp.translations || []) {
      push(tr.persian, grp.partOfSpeech);
    }
  }
  push(currentPrimary);

  let best: ContextualSenseMatch | null = null;
  let bestScore = 0;

  for (const cand of candidates) {
    const n = normFaForMatch(cand.persian);
    if (n.length < 2) continue;

    if (normCtx.includes(` ${n} `)) {
      const score = 100 + n.length;
      if (score > bestScore) {
        bestScore = score;
        best = cand;
      }
      continue;
    }

    if (n.length >= 3 && normCtx.includes(n)) {
      const score = 70 + n.length;
      if (score > bestScore) {
        bestScore = score;
        best = cand;
      }
      continue;
    }

    const stem = n.replace(FA_COMPOUND_LIGHT_VERB_RE, '').trim();
    if (stem !== n && stem.length >= 3) {
      if (normCtx.includes(` ${stem} `)) {
        const score = 60 + stem.length;
        if (score > bestScore) {
          bestScore = score;
          best = cand;
        }
        continue;
      }
      if (stem.length >= 4 && normCtx.includes(stem)) {
        const score = 45 + stem.length;
        if (score > bestScore) {
          bestScore = score;
          best = cand;
        }
        continue;
      }
    }

    if (!n.includes(' ') && n.length >= 5 && /(?:دن|تن)$/.test(n)) {
      const pastStem = n.slice(0, -1);
      if (pastStem.length >= 3 && normCtx.includes(` ${pastStem}`)) {
        const score = 35 + pastStem.length;
        if (score > bestScore) {
          bestScore = score;
          best = cand;
        }
      }
    }
  }

  return best;
}

/**
 * Moves the contextual meaning's POS group and translation pill to the very
 * front while keeping all other dictionary meanings visible right after it.
 */
export function orderPersianGroupsByContext(
  groups: PersianMeaningGroup[],
  contextualMatch: ContextualSenseMatch | null,
): PersianMeaningGroup[] {
  if (!contextualMatch || groups.length === 0) return groups;
  const targetNorm = normFaForMatch(contextualMatch.persian);
  const reordered = groups.map((g) => {
    const matchIdx = g.translations.findIndex((t) => normFaForMatch(t.persian) === targetNorm);
    if (matchIdx <= 0) return g;
    const matched = g.translations[matchIdx];
    return {
      ...g,
      translations: [
        matched,
        ...g.translations.slice(0, matchIdx),
        ...g.translations.slice(matchIdx + 1),
      ],
    };
  });
  const groupIdx = reordered.findIndex((g) =>
    g.translations.some((t) => normFaForMatch(t.persian) === targetNorm),
  );
  if (groupIdx <= 0) return reordered;
  return [reordered[groupIdx], ...reordered.slice(0, groupIdx), ...reordered.slice(groupIdx + 1)];
}
