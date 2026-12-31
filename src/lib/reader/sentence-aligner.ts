/**
 * Intelligent bilingual sentence splitter and aligner.
 *
 * Designed for Keyab Yar reader UI to break down long paragraphs into small,
 * easily digestible sentence units ("کوچیک موچیک") and match English and Persian
 * sentences one-to-one based on punctuation (periods, question marks, etc.).
 *
 * Features:
 * - Robust abbreviation protection for English (Mr., Dr., etc.)
 * - Number protection (e.g. 3.14)
 * - Support for Persian full stops (.), Arabic full stop (۔), Persian question mark (؟), etc.
 * - Dynamic programming alignment when sentence counts differ slightly (e.g. 1-to-2 or 2-to-1)
 * - Safe fallbacks so no text is ever dropped or lost.
 */

import {
  alignUnitsDP,
  splitDialogueAwareSentences,
  type AlignLang,
} from './alignment-segmentation';

export interface MatchedSentencePair {
  id: string
  primary: string
  secondary: string
  paragraphIndex?: number
  isFirstInParagraph?: boolean
}

/**
 * Splits a text into clean sentences using the shared dialogue- & ellipsis-aware
 * splitter (`alignment-segmentation.ts`), preserving punctuation and quotes.
 */
export function splitSentences(text: string, lang: 'english' | 'farsi'): string[] {
  if (!text || !text.trim()) return []
  const raw = text.trim()
  const alignLang: AlignLang = lang === 'english' ? 'en' : 'fa'
  const units = splitDialogueAwareSentences(raw, 0, raw.length, alignLang)
  const out = units.map((u) => u.text.trim()).filter((s) => s.length > 0)
  return out.length > 0 ? out : [raw]
}

/**
 * Align primary and secondary sentences into matched bilingual pairs.
 * Uses Dynamic Programming to handle slight differences in sentence counts (e.g. 1-to-2 or 2-to-1).
 */
export function alignBilingualSentences(
  primaryText: string,
  secondaryText: string,
  primaryLang: 'english' | 'farsi',
): MatchedSentencePair[] {
  const secondaryLang = primaryLang === 'english' ? 'farsi' : 'english'

  // If one of the texts is empty, return simple single pair or fallback
  if (!primaryText.trim()) {
    if (!secondaryText.trim()) return []
    return [
      {
        id: 'p-0',
        primary: '',
        secondary: secondaryText.trim(),
      },
    ]
  }

  if (!secondaryText.trim()) {
    const primarySentences = splitSentences(primaryText, primaryLang)
    return primarySentences.map((s, i) => ({
      id: `p-${i}`,
      primary: s,
      secondary: '',
    }))
  }

  // Check if both texts have matching paragraphs separated by double newlines (\n\n)
  const primaryParas = primaryText.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean)
  const secondaryParas = secondaryText.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean)

  if (primaryParas.length > 1 && primaryParas.length === secondaryParas.length) {
    const pairs: MatchedSentencePair[] = []
    let globalIndex = 0
    for (let pIdx = 0; pIdx < primaryParas.length; pIdx++) {
      const pPairs = alignSingleBlock(
        primaryParas[pIdx],
        secondaryParas[pIdx],
        primaryLang,
        secondaryLang,
        globalIndex,
      )
      pPairs.forEach((pair, sIdx) => {
        pair.paragraphIndex = pIdx
        pair.isFirstInParagraph = sIdx === 0
      })
      pairs.push(...pPairs)
      globalIndex += pPairs.length
    }
    return pairs
  }

  const singlePairs = alignSingleBlock(
    primaryText,
    secondaryText,
    primaryLang,
    secondaryLang,
    0,
  )
  singlePairs.forEach((pair, sIdx) => {
    pair.paragraphIndex = 0
    pair.isFirstInParagraph = sIdx === 0
  })
  return singlePairs
}

function alignSingleBlock(
  primaryText: string,
  secondaryText: string,
  primaryLang: 'english' | 'farsi',
  secondaryLang: 'english' | 'farsi',
  startIndex: number,
): MatchedSentencePair[] {
  const priTrim = primaryText.trim()
  const secTrim = secondaryText.trim()
  const priLang: AlignLang = primaryLang === 'english' ? 'en' : 'fa'
  const secLang: AlignLang = secondaryLang === 'english' ? 'en' : 'fa'

  const primaryUnits = splitDialogueAwareSentences(priTrim, 0, priTrim.length, priLang)
  const secondaryUnits = splitDialogueAwareSentences(secTrim, 0, secTrim.length, secLang)

  const n = primaryUnits.length
  const m = secondaryUnits.length

  if (n === 0 && m === 0) return []
  if (n === 0) return [{ id: `pair-${startIndex}`, primary: '', secondary: secTrim }]
  if (m === 0) {
    return primaryUnits.map((u, i) => ({
      id: `pair-${startIndex + i}`,
      primary: u.text.trim(),
      secondary: '',
    }))
  }

  // Case 1: Exact sentence count match
  if (n === m) {
    return primaryUnits.map((p, i) => ({
      id: `pair-${startIndex + i}`,
      primary: p.text.trim(),
      secondary: secondaryUnits[i].text.trim(),
    }))
  }

  // Case 2: One side is a single sentence — keep ALL text paired so nothing is left blank
  if (n === 1) {
    return [
      {
        id: `pair-${startIndex}`,
        primary: primaryUnits[0].text.trim(),
        secondary: secondaryUnits.map((u) => u.text.trim()).filter(Boolean).join(' '),
      },
    ]
  }

  if (m === 1) {
    return [
      {
        id: `pair-${startIndex}`,
        primary: primaryUnits.map((u) => u.text.trim()).filter(Boolean).join(' '),
        secondary: secondaryUnits[0].text.trim(),
      },
    ]
  }

  // Case 3: Anchor-pinned Gale-Church DP from alignment-segmentation.ts
  const enUnits = priLang === 'en' ? primaryUnits : secondaryUnits
  const faUnits = priLang === 'en' ? secondaryUnits : primaryUnits
  const alignments = alignUnitsDP(enUnits, faUnits)

  return alignments.map((a, idx) => {
    const priIdxs = priLang === 'en' ? a.enIndices : a.faIndices
    const secIdxs = priLang === 'en' ? a.faIndices : a.enIndices
    return {
      id: `pair-${startIndex + idx}`,
      primary: priIdxs.map((i) => primaryUnits[i].text.trim()).filter(Boolean).join(' '),
      secondary: secIdxs.map((i) => secondaryUnits[i].text.trim()).filter(Boolean).join(' '),
    }
  })
}
