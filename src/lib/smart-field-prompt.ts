export type SmartPromptFieldDef = {
  /** Exact key expected in the AI JSON output */
  key: string
  /** Concise Persian label */
  label: string
  /** Current value as string (empty string if not filled) */
  value: string
  /** Brief format/instruction hint for the AI */
  hint: string
  /** Output JSON example type hint */
  example: unknown
  /** Group name for context clarity (e.g. 'book' | 'author') */
  group?: 'book' | 'author' | 'item'
}

export type FieldCheckOverrides = Record<string, boolean>

export function isFieldFilled(value: string | number | null | undefined): boolean {
  if (value === null || value === undefined) return false
  return String(value).trim().length > 0
}

/**
 * Default rule:
 * - Empty field -> checked (ON) so AI fills it.
 * - Filled field -> unchecked (OFF) so AI leaves it alone (unless fact-check finds errors).
 * User's manual toggle overrides the default until cleared.
 */
export function isFieldChecked(
  key: string,
  value: string,
  overrides: FieldCheckOverrides,
): boolean {
  if (Object.prototype.hasOwnProperty.call(overrides, key)) {
    return Boolean(overrides[key])
  }
  return !isFieldFilled(value)
}

export function getActivePromptFields(
  fields: SmartPromptFieldDef[],
  overrides: FieldCheckOverrides,
): SmartPromptFieldDef[] {
  return fields.filter((f) => isFieldChecked(f.key, f.value, overrides))
}

function getScopedKey(f: SmartPromptFieldDef, nestedBookAuthor?: boolean): string {
  if (nestedBookAuthor && f.group === 'author') return `author.${f.key}`
  if (nestedBookAuthor && f.group === 'book') return `book.${f.key}`
  return f.key
}

/**
 * Builds a surgical collaborative AI prompt:
 * - Checked fields: ask AI to fill (if empty) or rewrite/replace (if already filled).
 * - Unchecked filled fields: pass with explicit JSON keys for FACT-CHECKING.
 *   AI verifies historical/literary/language accuracy, completeness, and bilingual parity;
 *   accurate fields should be omitted from JSON, while inaccurate/incomplete/typoed fields
 *   should be returned with corrected values using the exact same JSON schema.
 * - When all fields are filled and unchecked (activeCount === 0 && factCheckCount > 0),
 *   still generates a pure Fact-Check Prompt (returning `{}` if everything is accurate).
 */
export function buildSmartFieldPrompt(params: {
  entityLabel: string
  fields: SmartPromptFieldDef[]
  overrides: FieldCheckOverrides
  extraContext?: string
  nestedBookAuthor?: boolean
  factCheckOnly?: boolean
}): { prompt: string; activeCount: number; replaceCount: number; factCheckCount: number } {
  const { entityLabel, fields, overrides, extraContext, nestedBookAuthor, factCheckOnly } = params
  const active = factCheckOnly ? [] : getActivePromptFields(fields, overrides)
  const factCheckFields = factCheckOnly
    ? fields.filter((f) => isFieldFilled(f.value))
    : fields.filter((f) => !isFieldChecked(f.key, f.value, overrides) && isFieldFilled(f.value))

  const replaceCount = active.filter((f) => isFieldFilled(f.value)).length
  const factCheckCount = factCheckFields.length

  if (active.length === 0 && factCheckCount === 0) {
    return { prompt: '', activeCount: 0, replaceCount: 0, factCheckCount: 0 }
  }

  const lines: string[] = [
    `شما یک ویراستار، پژوهشگر ادبی و کارشناس ارشد محتوای فارسی و انگلیسی برای پلتفرم کتاب‌خوانی «بوکزی» هستید.`,
    active.length > 0
      ? `برای ${entityLabel} دو مأموریت داری:\n۱) تمام فیلدهای خواسته‌شده در بخش «تکمیل / بازنویسی» را حتماً در JSON خروجی تولید کن.\n۲) فیلدهای ثبت‌شده فعلی را فکت‌چک (راستی‌آزمایی) کن؛ اگر فیلدی اشتباه علمی/تاریخی، غلط املایی، ترجمه ناقص یا ناهماهنگی دوزبانه دارد، نسخه اصلاح‌شده‌اش را هم با همان کلید در JSON برگردان (فیلدهای کاملاً درست را در خروجی تکرار نکن).`
      : `مأموریت تو فکت‌چک (راستی‌آزمایی و کنترل کیفیت دقیق) تمام فیلدهای ثبت‌شده ${entityLabel} است: تاریخ‌ها، نام‌ها، املا، اطلاعات کتاب‌شناختی، صحت ادبی، لحن و هماهنگی فارسی/انگلیسی را با منابع معتبر بررسی کن. هر فیلدی که کاملاً درست و دقیق است در خروجی نیاور؛ فقط کلید فیلدهایی که اشتباه، ناقص یا نیازمند اصلاح هستند را با مقدار اصلاح‌شده در JSON برگردان. اگر همه چیز ۱۰۰٪ دقیق است، فقط {} برگردان.`,
  ]

  if (extraContext?.trim()) {
    lines.push('', 'اطلاعات پایه:', extraContext.trim())
  }

  if (factCheckFields.length > 0) {
    lines.push(
      '',
      'فیلدهای ثبت‌شده فعلی (حتماً فکت‌چک و بررسی کن — اگر دقیق است حذف کن، اگر اشتباه یا ناقص است اصلاح‌شده‌اش را با همان کلید برگردان):',
    )
    for (const f of factCheckFields) {
      const scope = getScopedKey(f, nestedBookAuthor)
      const compact = f.value.length > 260 ? `${f.value.slice(0, 260)}…` : f.value
      lines.push(`- ${scope} (${f.label}) [فکت‌چک]: «${compact}» (راهنما: ${f.hint})`)
    }
  }

  if (active.length > 0) {
    lines.push('', 'فیلدهایی که حتماً باید در JSON خروجی تولید کنی:')
    for (const f of active) {
      const scope = getScopedKey(f, nestedBookAuthor)
      if (isFieldFilled(f.value)) {
        const compact = f.value.length > 220 ? `${f.value.slice(0, 220)}…` : f.value
        lines.push(
          `- ${scope} (${f.label}) [بازنویسی اجباری]: مقدار فعلی مناسب نیست؛ لطفاً نسخه بهتر و جایگزین بساز. مقدار فعلی: «${compact}». راهنما: ${f.hint}`,
        )
      } else {
        lines.push(`- ${scope} (${f.label}) [تکمیل اجباری]: ${f.hint}`)
      }
    }
  }

  const schemaFields = active.length > 0 ? active : factCheckFields
  const schemaObj: Record<string, unknown> = {}
  if (nestedBookAuthor) {
    const bookObj: Record<string, unknown> = {}
    const authorObj: Record<string, unknown> = {}
    for (const f of schemaFields) {
      if (f.group === 'author') authorObj[f.key] = f.example
      else bookObj[f.key] = f.example
    }
    if (Object.keys(bookObj).length > 0) schemaObj.book = bookObj
    if (Object.keys(authorObj).length > 0) schemaObj.author = authorObj
  } else {
    for (const f of schemaFields) {
      schemaObj[f.key] = f.example
    }
  }

  lines.push(
    '',
    active.length > 0
      ? 'الگوی ساختار کلیدهای مجاز JSON (کلیدهای فکت‌چک را فقط در صورت نیاز به اصلاح اضافه کن):'
      : 'الگوی کلیدهای JSON (فقط فیلدهای نیازمند اصلاح را برگردان، یا {} اگر همه دقیق هستند):',
    JSON.stringify(schemaObj, null, 2),
  )
  lines.push('فقط JSON خام بدون توضیح اضافه برگردان.')

  return {
    prompt: lines.join('\n'),
    activeCount: active.length,
    replaceCount,
    factCheckCount,
  }
}

export function clearOverridesForKeys(
  prev: FieldCheckOverrides,
  keys: string[],
): FieldCheckOverrides {
  if (keys.length === 0) return prev
  const next = { ...prev }
  for (const k of keys) {
    delete next[k]
  }
  return next
}
