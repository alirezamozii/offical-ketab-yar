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
 * - Filled field -> unchecked (OFF) so AI leaves it alone.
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

/**
 * Builds a surgical AI prompt that requests ONLY the checked fields.
 * - Empty checked fields: ask AI to generate them.
 * - Filled checked fields: tell AI the current value isn't satisfactory and ask to rewrite/replace it.
 * Unchecked filled fields are passed purely as read-only context.
 */
export function buildSmartFieldPrompt(params: {
  entityLabel: string
  fields: SmartPromptFieldDef[]
  overrides: FieldCheckOverrides
  extraContext?: string
  nestedBookAuthor?: boolean
}): { prompt: string; activeCount: number; replaceCount: number } {
  const { entityLabel, fields, overrides, extraContext, nestedBookAuthor } = params
  const active = getActivePromptFields(fields, overrides)
  const contextFields = fields.filter(
    (f) => !isFieldChecked(f.key, f.value, overrides) && isFieldFilled(f.value),
  )

  const replaceCount = active.filter((f) => isFieldFilled(f.value)).length

  if (active.length === 0) {
    return { prompt: '', activeCount: 0, replaceCount: 0 }
  }

  const lines: string[] = [
    `شما یک ویراستار و کارشناس محتوای فارسی و انگلیسی برای پلتفرم کتاب‌خوانی «بوکزی» هستید.`,
    `برای ${entityLabel}، فقط فیلدهای مشخص‌شده در فهرست زیر را تولید کن و فقط یک شیء JSON معتبر بدون توضیح اضافه برگردان.`,
  ]

  if (extraContext?.trim()) {
    lines.push('', 'اطلاعات پایه:', extraContext.trim())
  }

  if (contextFields.length > 0) {
    lines.push('', 'اطلاعات موجود (فقط برای زمینه — تغییر نده و در خروجی تکرار نکن):')
    for (const f of contextFields) {
      const compact = f.value.length > 220 ? `${f.value.slice(0, 220)}…` : f.value
      lines.push(`- ${f.label} (${f.key}): ${compact}`)
    }
  }

  lines.push('', 'فیلدهایی که باید در JSON خروجی تولید کنی:')
  for (const f of active) {
    const scope =
      nestedBookAuthor && f.group === 'author'
        ? `author.${f.key}`
        : nestedBookAuthor && f.group === 'book'
          ? `book.${f.key}`
          : f.key
    if (isFieldFilled(f.value)) {
      const compact = f.value.length > 200 ? `${f.value.slice(0, 200)}…` : f.value
      lines.push(
        `- ${scope} (${f.label}) [بازنویسی]: مقدار فعلی مناسب نیست؛ لطفاً نسخه بهتر و جایگزین بساز. مقدار فعلی: «${compact}». راهنما: ${f.hint}`,
      )
    } else {
      lines.push(`- ${scope} (${f.label}) [تکمیل]: ${f.hint}`)
    }
  }

  const schemaObj: Record<string, unknown> = {}
  if (nestedBookAuthor) {
    const bookObj: Record<string, unknown> = {}
    const authorObj: Record<string, unknown> = {}
    for (const f of active) {
      if (f.group === 'author') authorObj[f.key] = f.example
      else bookObj[f.key] = f.example
    }
    if (Object.keys(bookObj).length > 0) schemaObj.book = bookObj
    if (Object.keys(authorObj).length > 0) schemaObj.author = authorObj
  } else {
    for (const f of active) {
      schemaObj[f.key] = f.example
    }
  }

  lines.push('', 'ساختار دقیق خروجی JSON:', JSON.stringify(schemaObj, null, 2))
  lines.push('فقط JSON خام برگردان.')

  return {
    prompt: lines.join('\n'),
    activeCount: active.length,
    replaceCount,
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
