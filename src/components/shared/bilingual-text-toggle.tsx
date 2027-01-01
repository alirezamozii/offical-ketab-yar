'use client'

import React, { useState } from 'react'
import { cn } from '@/lib/utils'

export interface BilingualTextToggleProps {
  /** Section heading shown opposite the language switch */
  heading?: React.ReactNode
  /** Persian content */
  faText?: string | null
  /** English content */
  enText?: string | null
  /** Default active language */
  defaultLang?: 'fa' | 'en'
  /** Optional controlled active language */
  lang?: 'fa' | 'en'
  /** Optional controlled language change handler */
  onLangChange?: (lang: 'fa' | 'en') => void
  /** Optional class for the text body */
  bodyClassName?: string
  /** Render paragraphs split on double newline */
  multiline?: boolean
}

/**
 * Clean inline Persian / English language toggle shown in the section header
 * whenever both languages exist. Falls back smoothly to whichever language is available.
 */
export const BilingualTextToggle: React.FC<BilingualTextToggleProps> = ({
  heading,
  faText,
  enText,
  defaultLang = 'fa',
  lang: controlledLang,
  onLangChange,
  bodyClassName,
  multiline = false,
}) => {
  const fa = (faText || '').trim()
  const en = (enText || '').trim()
  const hasBoth = Boolean(fa && en)
  const initialLang: 'fa' | 'en' =
    defaultLang === 'fa' ? (fa ? 'fa' : 'en') : en ? 'en' : 'fa'
  const [uncontrolledLang, setUncontrolledLang] = useState<'fa' | 'en'>(initialLang)
  const lang = controlledLang ?? uncontrolledLang
  const setLang = (next: 'fa' | 'en') => {
    setUncontrolledLang(next)
    onLangChange?.(next)
  }

  if (!fa && !en) return null

  const activeText = lang === 'fa' ? fa || en : en || fa
  const isRtl = lang === 'fa' && Boolean(fa)

  const renderContent = () => {
    if (!multiline) {
      return (
        <p
          dir={isRtl ? 'rtl' : 'ltr'}
          className={cn(
            'text-start leading-relaxed text-foreground/90',
            bodyClassName,
          )}
        >
          {activeText}
        </p>
      )
    }

    const paragraphs = activeText
      .split(/\n{2,}/)
      .map((p) => p.trim())
      .filter(Boolean)

    return (
      <div
        dir={isRtl ? 'rtl' : 'ltr'}
        className={cn('space-y-3 text-start leading-relaxed text-foreground/90', bodyClassName)}
      >
        {paragraphs.map((p, idx) => (
          <p key={idx}>{p}</p>
        ))}
      </div>
    )
  }

  return (
    <div className="space-y-2.5">
      {(heading || hasBoth) && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>{heading}</div>
          {hasBoth && (
            <div
              role="tablist"
              aria-label="تغییر زبان متن"
              className="inline-flex items-center rounded-lg border border-border/70 bg-muted/40 p-0.5 text-[11px]"
            >
              <button
                type="button"
                role="tab"
                aria-selected={lang === 'fa'}
                onClick={() => setLang('fa')}
                className={cn(
                  'rounded-md px-2.5 py-1 font-medium transition-colors',
                  lang === 'fa'
                    ? 'bg-card font-semibold text-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                فارسی
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={lang === 'en'}
                onClick={() => setLang('en')}
                className={cn(
                  'rounded-md px-2.5 py-1 font-medium transition-colors',
                  lang === 'en'
                    ? 'bg-card font-semibold text-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                English
              </button>
            </div>
          )}
        </div>
      )}

      {renderContent()}
    </div>
  )
}
