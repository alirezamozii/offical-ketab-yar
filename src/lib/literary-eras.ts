import type { AdminAuthorRecord } from '@/payload/components/admin-types'
import type { SearchableOption } from '@/payload/components/SearchableSelect'

export type AuthorEraEnum = AdminAuthorRecord['era']

export interface StandardEraEntry {
  value: AuthorEraEnum
  labelFa: string
  labelEn: string
  keywords: string
}

export const STANDARD_ERA_OPTIONS: StandardEraEntry[] = [
  {
    value: 'Augustan',
    labelFa: 'دوران آگوستین',
    labelEn: 'Augustan',
    keywords: 'augustan آگوستین قرن هجدهم کلاسیک',
  },
  {
    value: 'Romantic',
    labelFa: 'دوران رمانتیک',
    labelEn: 'Romantic',
    keywords: 'romantic رمانتیک رمانتیسم',
  },
  {
    value: 'Victorian',
    labelFa: 'دوران ویکتوریایی',
    labelEn: 'Victorian',
    keywords: 'victorian ویکتوریا ویکتوریایی قرن نوزدهم',
  },
  {
    value: 'Edwardian',
    labelFa: 'دوران ادواردی',
    labelEn: 'Edwardian',
    keywords: 'edwardian ادوارد ادواردی اوایل قرن بیستم',
  },
  {
    value: 'Modern',
    labelFa: 'دوران مدرن',
    labelEn: 'Modern',
    keywords: 'modern مدرن مدرنیسم قرن بیستم معاصر',
  },
  {
    value: 'Postmodern',
    labelFa: 'دوران پسامدرن',
    labelEn: 'Postmodern',
    keywords: 'postmodern پسامدرن پست مدرن پست‌مدرن معاصر',
  },
]

export const COMMON_NATIONALITIES: Array<{ fa: string; en: string }> = [
  { fa: 'بریتانیایی', en: 'British' },
  { fa: 'انگلیسی', en: 'English' },
  { fa: 'آمریکایی', en: 'American' },
  { fa: 'فرانسوی', en: 'French' },
  { fa: 'روسی', en: 'Russian' },
  { fa: 'آلمانی', en: 'German' },
  { fa: 'ایرلندی', en: 'Irish' },
  { fa: 'اسکاتلندی', en: 'Scottish' },
  { fa: 'ایرانی', en: 'Iranian' },
  { fa: 'ایتالیایی', en: 'Italian' },
  { fa: 'اسپانیایی', en: 'Spanish' },
  { fa: 'ژاپنی', en: 'Japanese' },
  { fa: 'کانادایی', en: 'Canadian' },
  { fa: 'لهستانی', en: 'Polish' },
  { fa: 'اتریشی', en: 'Austrian' },
  { fa: 'چک', en: 'Czech' },
]

function normalizeKey(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .replaceAll('ي', 'ی')
    .replaceAll('ك', 'ک')
    .replace(/\u200c/g, ' ')
    .replace(/\s+/g, ' ')
}

export function getStandardEraEntry(era: AuthorEraEnum | string | undefined): StandardEraEntry {
  const found = STANDARD_ERA_OPTIONS.find((e) => e.value === era)
  return found || STANDARD_ERA_OPTIONS[4]
}

const KNOWN_CUSTOM_ERA_MAP: Array<{ fa: string; en: string; keywords: string[] }> = [
  { fa: 'دوران الیزابتی', en: 'Elizabethan', keywords: ['الیزابتی', 'elizabethan', 'شکسپیر'] },
  { fa: 'دوران رنسانس', en: 'Renaissance', keywords: ['رنسانس', 'renaissance'] },
  { fa: 'دوران باروک', en: 'Baroque', keywords: ['باروک', 'baroque'] },
  { fa: 'دوران روشنگری', en: 'Enlightenment', keywords: ['روشنگری', 'enlightenment'] },
  { fa: 'دوران قرون وسطی', en: 'Medieval', keywords: ['قرون وسطی', 'medieval'] },
  { fa: 'دوران کلاسیک', en: 'Classical', keywords: ['کلاسیک', 'classical'] },
  { fa: 'دوران معاصر', en: 'Contemporary', keywords: ['معاصر', 'contemporary'] },
]

export function inferEraEnglishLabel(eraFa: string): string | undefined {
  const norm = normalizeKey(eraFa)
  if (!norm) return undefined
  const std = STANDARD_ERA_OPTIONS.find(
    (e) =>
      normalizeKey(e.labelFa) === norm ||
      normalizeKey(e.labelEn) === norm ||
      normalizeKey(e.value) === norm,
  )
  if (std) return std.labelEn
  const custom = KNOWN_CUSTOM_ERA_MAP.find((c) =>
    c.keywords.some((kw) => norm.includes(normalizeKey(kw))),
  )
  return custom?.en
}

export function matchStandardEra(input: string): AuthorEraEnum | null {
  const norm = normalizeKey(input)
  if (!norm) return null
  for (const entry of STANDARD_ERA_OPTIONS) {
    if (
      normalizeKey(entry.value) === norm ||
      normalizeKey(entry.labelFa) === norm ||
      normalizeKey(entry.labelEn) === norm
    ) {
      return entry.value
    }
  }
  return null
}

/**
 * Unifies standard literary eras with any custom `eraFa` names already saved on authors.
 * Picking a standard option auto-fills both `era` and `eraFa`; picking or typing a custom
 * option preserves the exact text in `eraFa` while keeping `era` mapped safely.
 */
export function buildUnifiedEraOptions(authors: AdminAuthorRecord[] = []): SearchableOption[] {
  const seen = new Set<string>()
  const options: SearchableOption[] = []

  for (const entry of STANDARD_ERA_OPTIONS) {
    seen.add(normalizeKey(entry.labelFa))
    options.push({
      value: entry.labelFa,
      label: entry.labelFa,
      subtitle: entry.labelEn,
      keywords: entry.keywords,
      meta: entry.value,
    })
  }

  for (const author of authors) {
    const fa = (author.eraFa || '').trim()
    if (!fa) continue
    const key = normalizeKey(fa)
    if (seen.has(key)) continue
    seen.add(key)
    const fallback = getStandardEraEntry(author.era)
    const inferredEn = inferEraEnglishLabel(fa)
    options.push({
      value: fa,
      label: fa,
      subtitle: inferredEn || (author.era !== 'Modern' ? fallback.labelEn : undefined),
      keywords: `${fa} ${inferredEn || ''} ${fallback.value} ${fallback.labelFa}`,
      meta: inferredEn || fallback.value,
    })
  }

  return options
}

export function resolveEraSelection(
  selectedLabelOrCustom: string,
  currentEra: AuthorEraEnum,
  authors: AdminAuthorRecord[] = [],
): { era: AuthorEraEnum; eraFa: string } {
  const clean = selectedLabelOrCustom.trim()
  if (!clean) {
    return { era: currentEra, eraFa: '' }
  }
  const direct = matchStandardEra(clean)
  if (direct) {
    const entry = getStandardEraEntry(direct)
    return { era: direct, eraFa: entry.labelFa }
  }
  const norm = normalizeKey(clean)
  const existingAuthor = authors.find((a) => normalizeKey(a.eraFa || '') === norm)
  if (existingAuthor) {
    return { era: existingAuthor.era, eraFa: clean }
  }
  return { era: currentEra, eraFa: clean }
}

export function buildUnifiedNationalityOptions(
  authors: AdminAuthorRecord[] = [],
  lang: 'fa' | 'en' = 'fa',
): SearchableOption[] {
  const seen = new Set<string>()
  const options: SearchableOption[] = []

  for (const item of COMMON_NATIONALITIES) {
    const primary = lang === 'fa' ? item.fa : item.en
    const secondary = lang === 'fa' ? item.en : item.fa
    seen.add(normalizeKey(primary))
    options.push({
      value: primary,
      label: primary,
      subtitle: secondary,
      keywords: `${item.fa} ${item.en}`,
      meta: secondary,
    })
  }

  for (const author of authors) {
    const primary = (lang === 'fa' ? author.nationalityFa : author.nationality)?.trim() || ''
    const secondary = (lang === 'fa' ? author.nationality : author.nationalityFa)?.trim() || ''
    if (!primary) continue
    const key = normalizeKey(primary)
    if (seen.has(key)) continue
    seen.add(key)
    options.push({
      value: primary,
      label: primary,
      subtitle: secondary || undefined,
      keywords: `${primary} ${secondary}`,
      meta: secondary || undefined,
    })
  }

  return options
}
