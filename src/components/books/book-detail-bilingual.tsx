'use client'

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react'
import Link from 'next/link'
import { Badge } from '@/components/ui/badge'
import { CefrLevelIndicator } from '@/components/books/cefr-level-indicator'
import {
  BilingualTextToggle,
  type BilingualTextToggleProps,
} from '@/components/shared/bilingual-text-toggle'
import { parseBilingualText } from '@/lib/bilingual-text'
import { getGenreLabelFa } from '@/lib/genres'
import { cn } from '@/lib/utils'

type BookLang = 'fa' | 'en'

const STORAGE_KEY = 'bz:book-detail-lang'

interface BookDetailLangContextValue {
  textLang: BookLang
  headerLang: BookLang
  selectLang: (next: BookLang) => void
}

const BookDetailLangContext = createContext<BookDetailLangContextValue | null>(null)

export function BookDetailLangProvider({ children }: { children: React.ReactNode }) {
  // Default: UI/description in Persian ('fa'), book title/author/tags in English ('en')
  // unless the user explicitly chose a language previously or clicks either switch.
  const [textLang, setTextLang] = useState<BookLang>('fa')
  const [headerLang, setHeaderLang] = useState<BookLang>('en')

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY)
      if (saved === 'fa' || saved === 'en') {
        setTextLang(saved)
        setHeaderLang(saved)
      }
    } catch {
      /* ignore storage access errors */
    }
  }, [])

  const selectLang = useCallback((next: BookLang) => {
    setTextLang(next)
    setHeaderLang(next)
    try {
      window.localStorage.setItem(STORAGE_KEY, next)
    } catch {
      /* ignore storage access errors */
    }
  }, [])

  return (
    <BookDetailLangContext.Provider value={{ textLang, headerLang, selectLang }}>
      {children}
    </BookDetailLangContext.Provider>
  )
}

export function SyncedBilingualTextToggle(props: BilingualTextToggleProps) {
  const ctx = useContext(BookDetailLangContext)
  return (
    <BilingualTextToggle
      {...props}
      lang={ctx ? ctx.textLang : props.lang}
      onLangChange={(next) => {
        ctx?.selectLang(next)
        props.onLangChange?.(next)
      }}
    />
  )
}

export interface BookDetailHeaderMetaProps {
  title: string
  author: string
  authorNameFa?: string | null
  authorSlug?: string | null
  authorPhotoUrl?: string | null
  genres: string[]
  level: string
  isPremium?: boolean
}

export function BookDetailHeaderMeta({
  title,
  author,
  authorNameFa,
  authorSlug,
  authorPhotoUrl,
  genres,
  level,
  isPremium,
}: BookDetailHeaderMetaProps) {
  const ctx = useContext(BookDetailLangContext)
  const lang: BookLang = ctx?.headerLang ?? 'en'
  const isFa = lang === 'fa'

  const titleParts = parseBilingualText(title)
  const displayTitle = isFa ? titleParts.fa || titleParts.en || title : titleParts.en || title
  const displayAuthor = isFa ? authorNameFa || author : author

  return (
    <div
      className={cn(
        'flex flex-col items-center space-y-2.5 text-center',
        isFa ? 'md:items-start md:text-right' : 'md:items-end md:text-left',
      )}
    >
      <div
        className={cn(
          'flex flex-wrap justify-center gap-2',
          isFa ? 'md:justify-start' : 'md:justify-end',
        )}
        dir={isFa ? 'rtl' : 'ltr'}
      >
        {genres.map((g) => (
          <Badge
            key={g}
            variant="secondary"
            className="bg-gold-500/15 text-gold-800 dark:text-gold-300"
          >
            {isFa ? getGenreLabelFa(g) : g}
          </Badge>
        ))}
        <CefrLevelIndicator level={level} compact />
        {isPremium && (
          <Badge className="bg-primary text-primary-foreground">
            {isFa ? 'پریمیوم' : 'Premium'}
          </Badge>
        )}
      </div>

      <h1
        className={cn(
          'w-full text-2xl font-extrabold leading-tight tracking-tight sm:text-4xl',
          isFa ? 'md:text-right' : 'md:text-left',
        )}
        dir={isFa ? 'rtl' : 'ltr'}
      >
        {displayTitle}
      </h1>

      {authorSlug ? (
        <Link
          href={`/authors/${authorSlug}`}
          dir={isFa ? 'rtl' : 'ltr'}
          className="inline-flex items-center gap-2.5 text-base text-muted-foreground transition-colors hover:text-gold-600 dark:hover:text-gold-400 sm:text-lg"
        >
          {authorPhotoUrl ? (
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={authorPhotoUrl}
              alt={displayAuthor}
              width={32}
              height={32}
              decoding="async"
              referrerPolicy="no-referrer"
              className="h-8 w-8 shrink-0 rounded-full border border-gold-500/30 object-cover shadow-sm"
            />
          ) : null}
          <span>{displayAuthor}</span>
        </Link>
      ) : (
        <p
          dir={isFa ? 'rtl' : 'ltr'}
          className="inline-flex items-center gap-2.5 text-base text-muted-foreground sm:text-lg"
        >
          {authorPhotoUrl ? (
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={authorPhotoUrl}
              alt={displayAuthor}
              width={32}
              height={32}
              decoding="async"
              referrerPolicy="no-referrer"
              className="h-8 w-8 shrink-0 rounded-full border border-gold-500/30 object-cover shadow-sm"
            />
          ) : null}
          <span>{displayAuthor}</span>
        </p>
      )}
    </div>
  )
}
