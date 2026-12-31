'use client'

import { useState } from 'react'
import { Sparkles } from 'lucide-react'
import { cn } from '@/lib/utils'

interface AuthorBioSectionProps {
  bioFa?: string | null
  bioEn?: string | null
  biographyFa?: string | null
  biographyEn?: string | null
}

function splitParagraphs(text: string): string[] {
  return text
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean)
}

/**
 * Unified author biography section:
 *  - Single Persian / English toggle controlling BOTH the short intro and
 *    the detailed biography together.
 *  - Clean hairline divider between intro and full biography (no box-inside-box).
 */
export function AuthorBioSection({
  bioFa,
  bioEn,
  biographyFa,
  biographyEn,
}: AuthorBioSectionProps) {
  const sFa = (bioFa || '').trim()
  const sEn = (bioEn || '').trim()
  const lFa = (biographyFa || '').trim()
  const lEn = (biographyEn || '').trim()

  const hasFa = Boolean(sFa || lFa)
  const hasEn = Boolean((sEn && sEn !== sFa) || (lEn && lEn !== lFa))
  const hasBoth = hasFa && hasEn

  const [lang, setLang] = useState<'fa' | 'en'>(hasFa ? 'fa' : 'en')

  if (!hasFa && !hasEn) return null

  const activeIntro = lang === 'fa' ? sFa || sEn : sEn || sFa
  const activeLong = lang === 'fa' ? lFa || lEn : lEn || lFa
  const isRtl = lang === 'fa' && hasFa

  return (
    <div className="relative mt-6 space-y-5">
      {/* Header row with single shared language switch */}
      {hasBoth && (
        <div className="flex items-center justify-between gap-3">
          <span className="text-xs font-semibold text-muted-foreground">درباره نویسنده</span>
          <div
            role="tablist"
            aria-label="تغییر زبان بیوگرافی"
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
        </div>
      )}

      {/* Short Intro Bio */}
      {activeIntro && (
        <p
          dir={isRtl ? 'rtl' : 'ltr'}
          className="max-w-3xl text-start text-base leading-relaxed text-foreground/95"
        >
          {activeIntro}
        </p>
      )}

      {/* Detailed Biography — hairline divider only, zero nested box */}
      {activeLong && (
        <div className={cn('space-y-3', activeIntro && 'border-t border-border/50 pt-5')}>
          <h3 className="flex items-center gap-2 text-sm font-bold text-gold-600 dark:text-gold-400">
            <Sparkles className="h-4 w-4" aria-hidden="true" />
            <span>{isRtl ? 'زندگی‌نامه' : 'Biography'}</span>
          </h3>
          <div
            dir={isRtl ? 'rtl' : 'ltr'}
            className="space-y-3 text-start text-sm leading-relaxed text-foreground/85 sm:text-[15px]"
          >
            {splitParagraphs(activeLong).map((p, idx) => (
              <p key={idx}>{p}</p>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
