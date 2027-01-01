import type { InlineRun } from '@/lib/reader/types';

export interface NoteFootnoteInfo {
  farsi?: string;
  english?: string;
}

export interface FarsiNoteSpan {
  start: number;
  end: number;
  refId: string;
}

const WORD_CHAR_RE = /[\u0600-\u06FFA-Za-z0-9\u064B-\u065F\u0670\u200c]/;

function stripFaMarks(value: string): string {
  return (value || '')
    .replace(/[\u064B-\u065F\u0670\u200c\u200d]/g, '')
    .replace(/[يى]/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/[ؤ]/g, 'و')
    .replace(/[ئ]/g, 'ی');
}

/** Persian letters/digits only — punctuation, spaces, ZWNJ and diacritics removed. */
function compactFa(value: string): string {
  return stripFaMarks(value).replace(/[^\u0600-\u06FFA-Za-z0-9]/g, '');
}

function normalizeEn(value: string): string {
  return (value || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function buildCompactMap(text: string): { compact: string; map: number[] } {
  let compact = '';
  const map: number[] = [];
  for (let i = 0; i < text.length; i++) {
    const c = compactFa(text[i]);
    if (!c) continue;
    for (let k = 0; k < c.length; k++) {
      compact += c[k];
      map.push(i);
    }
  }
  return { compact, map };
}

function tokenizeFaWithOffsets(text: string): Array<{ norm: string; start: number; end: number }> {
  const out: Array<{ norm: string; start: number; end: number }> = [];
  const re = /[\u0600-\u06FFA-Za-z0-9\u200c]+/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    const norm = compactFa(m[0]);
    if (!norm) continue;
    out.push({ norm, start: m.index, end: m.index + m[0].length });
  }
  return out;
}

function tokenSimilarity(a: string, b: string): number {
  if (a === b) return 1;
  if (a.length >= 3 && b.length >= 3 && (a.startsWith(b) || b.startsWith(a))) return 0.85;
  let cp = 0;
  while (cp < a.length && cp < b.length && a[cp] === b[cp]) cp++;
  if (cp >= 3 && cp >= Math.min(a.length, b.length) - 2) return 0.8;
  let lcs = 0;
  for (let i = 0; i < a.length; i++) {
    for (let j = 0; j < b.length; j++) {
      let k = 0;
      while (a[i + k] && b[j + k] && a[i + k] === b[j + k]) k++;
      if (k > lcs) lcs = k;
    }
  }
  const maxLen = Math.max(a.length, b.length);
  if (lcs >= 3 && lcs / maxLen >= 0.45) return 0.6;
  if (lcs >= 2 && maxLen >= 4 && lcs / maxLen >= 0.3) return 0.45;
  return 0;
}

/**
 * Locate the Persian phrase corresponding to `head` inside `text`.
 * Returns character offsets in the original Persian string and a confidence quality.
 */
export function matchFaHead(
  head: string,
  text: string,
): { start: number; end: number; quality: number } | null {
  if (!head || !text) return null;
  const { compact, map } = buildCompactMap(text);
  const headCompact = compactFa(head);
  if (!headCompact || !compact) return null;

  // 1) Exact compact match, preferring word-boundary matches.
  let from = 0;
  while (from <= compact.length - headCompact.length) {
    const idx = compact.indexOf(headCompact, from);
    if (idx === -1) break;
    const start = map[idx];
    const end = map[idx + headCompact.length - 1] + 1;
    const before = start > 0 ? text[start - 1] : '';
    const after = end < text.length ? text[end] : '';
    const boundaryBefore = !before || !WORD_CHAR_RE.test(before);
    const boundaryAfter = !after || !WORD_CHAR_RE.test(after);
    if (boundaryBefore && boundaryAfter) return { start, end, quality: 3 };
    from = idx + 1;
  }

  // 2) Token-level fuzzy match (translation may slightly inflect words).
  const headTokens = tokenizeFaWithOffsets(head).map((t) => t.norm);
  const textTokens = tokenizeFaWithOffsets(text);
  if (headTokens.length === 0 || textTokens.length === 0) return null;

  let best: { start: number; end: number; quality: number } | null = null;
  const evalFrom = (startIdx: number, tokens: string[], minRatio = 0.5) => {
    let j = 0;
    let total = 0;
    while (j < tokens.length && startIdx + j < textTokens.length) {
      const sim = tokenSimilarity(tokens[j], textTokens[startIdx + j].norm);
      if (sim < 0.4) break;
      total += sim;
      j++;
    }
    const ratio = j / tokens.length;
    if (j > 0 && ratio >= minRatio) {
      const quality = total / tokens.length;
      if (!best || quality > best.quality) {
        best = {
          start: textTokens[startIdx].start,
          end: textTokens[startIdx + j - 1].end,
          quality,
        };
      }
    }
  };
  for (let i = 0; i < textTokens.length; i++) {
    evalFrom(i, headTokens, Math.max(0.5, 1 / headTokens.length));
  }
  if (!best && headTokens.length > 1) {
    const stripped = headTokens.filter(
      (t, i) => !(i === 0 && ['و', 'که', 'از', 'به', 'در', 'این', 'آن'].includes(t)),
    );
    if (stripped.length > 0 && stripped.length !== headTokens.length) {
      for (let i = 0; i < textTokens.length; i++) evalFrom(i, stripped, 0.5);
    }
  }
  return best;
}

function extractFootnoteHeadPairs(farsi: string): Array<{ head: string; inside: string }> {
  if (!farsi) return [];
  const pairs: Array<{ head: string; inside: string }> = [];
  const re = /\(([^()]*[A-Za-z][^()]*)\)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(farsi))) {
    const before = farsi.slice(0, m.index);
    let cut = -1;
    for (let i = 0; i < before.length; i++) {
      const ch = before[i];
      if ('؛;:：،'.includes(ch)) cut = i;
      else if (ch === '.' && before[i - 1] !== '.' && before[i + 1] !== '.') cut = i;
    }
    let head = before.slice(cut + 1).trim();
    head = head.replace(/\s*(?:\.\.\.|…)+\s*$/g, '').trim();
    if (!head) continue;
    pairs.push({ head, inside: m[1] });
  }
  return pairs;
}

function englishAffinity(insideRaw: string, term: string): number {
  const ins = insideRaw
    .toLowerCase()
    .replace(/[.]+/g, ' ')
    .replace(/[^a-z0-9 ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const t = normalizeEn(term);
  if (!ins || !t) return 0;
  if (ins === t) return 3;
  const iWords = ins.split(' ').filter(Boolean);
  const tWords = t.split(' ').filter(Boolean);
  if (
    iWords.length > 0 &&
    tWords.length > 0 &&
    iWords[0] === tWords[0] &&
    iWords[iWords.length - 1] === tWords[tWords.length - 1]
  ) {
    return 2.5;
  }
  const overlap = iWords.filter((w) => tWords.includes(w)).length;
  if (overlap > 0) return (overlap / Math.max(iWords.length, tWords.length)) * 2;
  if (
    iWords[0] &&
    tWords[0] &&
    (tWords[0].startsWith(iWords[0]) || iWords[0].startsWith(tWords[0]))
  ) {
    return 1;
  }
  return 0;
}

function farsiBodyStart(farsi: string): number {
  // Skip a leading speaker label like "فرانسیسکو: " / "ملکه گرترود: " (up to 2 words).
  // Avoid treating an ordinary sentence that ends with ":" as a speaker prefix.
  const m = /^[\u0600-\u06FF\u200c/]+(?:\s+[\u0600-\u06FF\u200c/]+)?\s*[:：]\s*/.exec(farsi);
  if (m && m[0].length <= 32) return m[0].length;
  return 0;
}

function splitSliceByWeights(
  text: string,
  start: number,
  end: number,
  weights: number[],
): Array<{ start: number; end: number } | null> {
  if (weights.length === 0) return [];
  const slice = text.slice(start, end);
  const tokens: Array<{ start: number; end: number }> = [];
  const re = /[\u0600-\u06FFA-Za-z0-9\u200c]+/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(slice))) {
    tokens.push({ start: start + m.index, end: start + m.index + m[0].length });
  }
  if (tokens.length === 0) return weights.map(() => null);
  const totalWeight = weights.reduce((a, b) => a + Math.max(1, b), 0);
  const result: Array<{ start: number; end: number } | null> = [];
  let consumedWeight = 0;
  let tokenIdx = 0;
  for (let i = 0; i < weights.length; i++) {
    consumedWeight += Math.max(1, weights[i]);
    const targetTokenCount =
      i === weights.length - 1
        ? tokens.length - tokenIdx
        : Math.max(1, Math.round((consumedWeight / totalWeight) * tokens.length));
    const remainingGroups = weights.length - i - 1;
    const take = Math.min(targetTokenCount, Math.max(0, tokens.length - tokenIdx - remainingGroups));
    if (take <= 0 || tokenIdx >= tokens.length) {
      result.push(null);
      continue;
    }
    const first = tokens[tokenIdx];
    const last = tokens[Math.min(tokens.length - 1, tokenIdx + take - 1)];
    result.push({ start: first.start, end: last.end });
    tokenIdx += take;
  }
  return result;
}

/**
 * Build Farsi-side note anchors from the English `noteRef` runs.
 *
 * The Persian translation has no `runsFa`, so we match each footnote's
 * Persian gloss (the phrase before its `(English lemma)` parenthesis) against
 * the Farsi block text. If no gloss can be matched we fall back to the whole
 * Farsi line (or split the line between multiple notes on the same line) so
 * the note is still reachable from the Farsi text.
 */
export function computeFarsiNoteSpans(
  farsi: string,
  runsEn: InlineRun[] | undefined,
  footnotes: Map<string, NoteFootnoteInfo> | Record<string, NoteFootnoteInfo> | undefined,
): FarsiNoteSpan[] {
  if (!farsi || !runsEn || runsEn.length === 0 || !footnotes) return [];
  const footnoteOf = (refId: string): NoteFootnoteInfo | undefined => {
    if (footnotes instanceof Map) return footnotes.get(refId) || (footnotes as Map<string, NoteFootnoteInfo>).get(refId);
    return (footnotes as Record<string, NoteFootnoteInfo>)[refId];
  };

  // Collect noteRef runs with English offsets.
  const runs: Array<{ refId: string; text: string; s: number; e: number }> = [];
  let cursor = 0;
  for (const r of runsEn) {
    const s = cursor;
    cursor += r.text?.length ?? 0;
    const e = cursor;
    if (r.type === 'noteRef' && r.refId) {
      runs.push({ refId: r.refId, text: r.text || '', s, e });
    }
  }
  if (runs.length === 0) return [];

  // Group repeated references to the same footnote within one block.
  const groups: Array<{ refId: string; order: number; runs: typeof runs }> = [];
  const groupIdx = new Map<string, number>();
  for (const run of runs) {
    const at = groupIdx.get(run.refId);
    if (at === undefined) {
      groupIdx.set(run.refId, groups.length);
      groups.push({ refId: run.refId, order: groups.length, runs: [run] });
    } else {
      groups[at].runs.push(run);
    }
  }

  const bodyStart = farsiBodyStart(farsi);
  const bodyEnd = farsi.trimEnd().length;
  if (bodyEnd <= bodyStart) return [];

  type Anchor = { start: number; end: number; quality: number; matched: boolean };
  const anchors = new Map<string, Anchor>();

  for (const group of groups) {
    const foot = footnoteOf(group.refId);
    const pairs = extractFootnoteHeadPairs(foot?.farsi || '');
    let best: Anchor | null = null;
    for (const run of group.runs) {
      for (const pair of pairs) {
        const m = matchFaHead(pair.head, farsi);
        if (!m) continue;
        if (m.end <= bodyStart || m.start >= bodyEnd) continue;
        const start = Math.max(bodyStart, m.start);
        const end = Math.min(bodyEnd, m.end);
        if (end <= start) continue;
        const score = m.quality * 2 + englishAffinity(pair.inside, run.text);
        if (!best || score > best.quality) {
          best = { start, end, quality: score, matched: true };
        }
      }
    }
    if (best) anchors.set(group.refId, best);
  }

  // Resolve overlaps between matched anchors.
  const matchedSorted = [...anchors.entries()].sort((a, b) => a[1].start - b[1].start);
  let prevEnd = bodyStart;
  for (const [refId, anchor] of matchedSorted) {
    let start = anchor.start;
    if (start < prevEnd) start = prevEnd;
    if (anchor.end <= start) {
      anchors.delete(refId);
      continue;
    }
    anchor.start = start;
    prevEnd = anchor.end;
  }

  // Assign fallbacks to any group that did not get a confident match.
  const ordered = [...groups].sort((a, b) => a.order - b.order);
  const weightOf = (g: (typeof groups)[number]) =>
    g.runs.reduce((sum, r) => sum + Math.max(1, r.text.length), 0);

  let i = 0;
  let cursorEnd = bodyStart;
  while (i < ordered.length) {
    const g = ordered[i];
    const anchor = anchors.get(g.refId);
    if (anchor) {
      cursorEnd = Math.max(cursorEnd, anchor.end);
      i++;
      continue;
    }
    // Collect consecutive unmatched groups up to the next matched anchor.
    const pending = [g];
    let j = i + 1;
    while (j < ordered.length && !anchors.get(ordered[j].refId)) {
      pending.push(ordered[j]);
      j++;
    }
    const nextAnchor =
      j < ordered.length
        ? ordered
            .slice(j)
            .map((x) => anchors.get(x.refId))
            .filter((a): a is Anchor => Boolean(a))
            .sort((a, b) => a.start - b.start)[0]
        : undefined;
    const gapStart = Math.min(cursorEnd, bodyEnd);
    const gapEnd = nextAnchor ? Math.max(gapStart, Math.min(nextAnchor.start, bodyEnd)) : bodyEnd;
    const slices = splitSliceByWeights(
      farsi,
      gapStart,
      gapEnd,
      pending.map(weightOf),
    );
    pending.forEach((pg, idx) => {
      const slice = slices[idx];
      if (slice) anchors.set(pg.refId, { ...slice, quality: 0, matched: false });
    });
    cursorEnd = gapEnd;
    i = j;
  }

  // If there is only one note in the block and it still has no anchor, anchor the whole Farsi body.
  if (ordered.length === 1 && !anchors.get(ordered[0].refId)) {
    if (bodyEnd > bodyStart) {
      anchors.set(ordered[0].refId, {
        start: bodyStart,
        end: bodyEnd,
        quality: 0,
        matched: false,
      });
    }
  }

  const result: FarsiNoteSpan[] = [];
  for (const g of ordered) {
    const anchor = anchors.get(g.refId);
    if (!anchor) continue;
    result.push({ start: anchor.start, end: anchor.end, refId: g.refId });
  }
  result.sort((a, b) => a.start - b.start);
  return result;
}
