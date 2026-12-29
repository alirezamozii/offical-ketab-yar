'use client'

import React from 'react'
import { cn } from '@/lib/utils'

export interface FieldPromptCheckProps {
  /** Whether this field is included in the copied AI prompt */
  checked: boolean
  /** Whether the field currently has a value (used for tooltip clarity) */
  filled: boolean
  /** Toggle inclusion manually */
  onChange: (checked: boolean) => void
  /** Accessible label */
  label: string
}

/**
 * Subtle per-field checkbox placed next to form labels.
 * - Unchecked by default when the field is already filled.
 * - Checked by default when empty.
 * - Users can check a filled field to ask AI to rewrite/replace it.
 */
export const FieldPromptCheck: React.FC<FieldPromptCheckProps> = ({
  checked,
  filled,
  onChange,
  label,
}) => {
  const title = checked
    ? filled
      ? `در پرامپت گنجانده می‌شود (بازنویسی «${label}»)`
      : `در پرامپت گنجانده می‌شود (تکمیل «${label}»)`
    : `از پرامپت حذف شده (برای بازنویسی تیک بزنید)`

  return (
    <input
      type="checkbox"
      checked={checked}
      onChange={(e) => onChange(e.target.checked)}
      title={title}
      aria-label={`گنجاندن ${label} در پرامپت هوشمند`}
      className={cn(
        'h-3.5 w-3.5 shrink-0 cursor-pointer rounded-[4px] border border-border/80 accent-primary transition-opacity',
        checked ? 'opacity-100' : 'opacity-40 hover:opacity-80',
      )}
    />
  )
}
