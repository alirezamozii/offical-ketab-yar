export interface BilingualParts {
  fa: string
  en: string
}

const FA_MARKER = '[[FA]]'
const EN_MARKER = '[[EN]]'
const PERSIAN_CHAR_RE = /[\u0600-\u06FF]/

/**
 * Parse a possibly-bilingual text field (e.g. Book.description).
 * - If serialized with [[FA]] / [[EN]] markers, splits into { fa, en }.
 * - If plain legacy text, auto-routes it to fa or en based on script detection.
 */
export function parseBilingualText(raw: string | null | undefined): BilingualParts {
  const input = (raw || '').trim()
  if (!input) return { fa: '', en: '' }

  const faIdx = input.indexOf(FA_MARKER)
  const enIdx = input.indexOf(EN_MARKER)

  if (faIdx === -1 && enIdx === -1) {
    return PERSIAN_CHAR_RE.test(input)
      ? { fa: input, en: '' }
      : { fa: '', en: input }
  }

  let fa = ''
  let en = ''

  if (faIdx !== -1 && enIdx !== -1) {
    if (faIdx < enIdx) {
      fa = input.slice(faIdx + FA_MARKER.length, enIdx).trim()
      en = input.slice(enIdx + EN_MARKER.length).trim()
    } else {
      en = input.slice(enIdx + EN_MARKER.length, faIdx).trim()
      fa = input.slice(faIdx + FA_MARKER.length).trim()
    }
  } else if (faIdx !== -1) {
    fa = input.slice(faIdx + FA_MARKER.length).trim()
  } else {
    en = input.slice(enIdx + EN_MARKER.length).trim()
  }

  return { fa, en }
}

/**
 * Serialize { fa, en } back into a single backward-compatible string.
 * - If only one language is filled, stores plain text cleanly with no markers.
 * - If both languages are filled, stores [[FA]]\n...\n\n[[EN]]\n...
 */
export function serializeBilingualText(parts: BilingualParts): string {
  const fa = (parts.fa || '').trim()
  const en = (parts.en || '').trim()
  if (fa && en) {
    return `${FA_MARKER}\n${fa}\n\n${EN_MARKER}\n${en}`
  }
  return fa || en
}

/**
 * Return the preferred language text cleanly (strips markers always).
 */
export function getPreferredBilingualText(
  raw: string | null | undefined,
  preferred: 'fa' | 'en' = 'fa',
): string {
  const parts = parseBilingualText(raw)
  if (preferred === 'fa') return parts.fa || parts.en
  return parts.en || parts.fa
}
