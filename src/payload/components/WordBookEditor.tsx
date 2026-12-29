'use client'

import React, { useMemo } from 'react'
import { ProfessionalReader } from '@/components/reader/professional-reader'
import type { EditableChapter, EditablePage } from '@/lib/admin-helpers'
import type { BilingualItemType, ReaderBook, ReaderPage } from '@/lib/reader/types'

export interface WordBookEditorProps {
  bookTitle: string
  bookSlug?: string
  bookAuthor?: string
  bookLevel?: string
  pages: any[]
  chapters: any[]
  onPagesChange: (pages: any[]) => void
  onChaptersChange: (chapters: any[]) => void
  onMetaChange?: (meta: { title?: string; level?: string }) => void
  onSave?: () => Promise<void>
  isSaving?: boolean
  showReaderPreviewLink?: boolean
  initialMode?: 'read' | 'edit'
  onClose?: () => void
  embedded?: boolean
}

function normalizeMeta(meta: unknown): ReaderPage['meta'] {
  if (!meta) return undefined
  if (typeof meta === 'object') return meta as ReaderPage['meta']
  if (typeof meta === 'string') {
    try {
      const parsed = JSON.parse(meta)
      return parsed && typeof parsed === 'object' ? (parsed as ReaderPage['meta']) : undefined
    } catch {
      return undefined
    }
  }
  return undefined
}

/**
 * Unified Bookzi book editor powered by the EXACT real ProfessionalReader.
 * Eliminates the old fake preview simulator modal — admins read, format,
 * edit, check paragraph parity, and switch between Read Mode and Edit Mode
 * right inside the real Reader.
 */
export const WordBookEditor: React.FC<WordBookEditorProps> = ({
  bookTitle,
  bookSlug = '',
  bookAuthor = '',
  bookLevel = 'B1',
  pages,
  chapters,
  onPagesChange,
  onChaptersChange,
  onMetaChange,
  onSave,
  initialMode = 'edit',
  onClose,
  embedded = true,
}) => {
  const readerBook = useMemo<ReaderBook>(() => {
    const normalizedPages: ReaderPage[] = (pages || []).map((p, idx) => {
      const meta = normalizeMeta(p?.meta)
      return {
        pageNumber: Number(p?.pageNumber) || idx + 1,
        meta,
        items: [
          {
            english: String(p?.english ?? p?.en ?? ''),
            farsi: String(p?.farsi ?? p?.fa ?? ''),
            type: (p?.type || 'text') as BilingualItemType,
            meta,
          },
        ],
      }
    })

    const normalizedChapters = (chapters || []).map((c, idx) => ({
      id: String(c?.slug || `chapter-${idx + 1}`),
      title: String(c?.title || ''),
      titleFa: String(c?.titleFa || ''),
      slug: String(c?.slug || `chapter-${idx + 1}`),
      order: Number(c?.order) || idx + 1,
      startPage: Number(c?.startPage) || 1,
    }))

    return {
      slug: bookSlug || 'draft-book',
      title: bookTitle || 'کتاب بدون عنوان',
      author: bookAuthor || 'نویسنده',
      level: bookLevel || 'B1',
      pageCount: normalizedPages.length,
      pages: normalizedPages,
      chapters: normalizedChapters,
    }
  }, [bookAuthor, bookLevel, bookSlug, bookTitle, chapters, pages])

  const handleSave = async (
    nextPages: EditablePage[],
    nextChapters: EditableChapter[],
    meta: { title: string; level: string },
  ) => {
    onPagesChange(nextPages)
    onChaptersChange(nextChapters)
    onMetaChange?.({ title: meta.title, level: meta.level })

    if (bookSlug) {
      const { saveBookPagesAction } = await import('@/payload/components/content-actions')
      return saveBookPagesAction(bookSlug, nextChapters, nextPages, {
        title: meta.title,
        level: meta.level,
      })
    }

    if (onSave) {
      await onSave()
      return { success: true, message: 'تغییرات با موفقیت در فرم ثبت شد.' }
    }

    return {
      success: true,
      message: 'تغییرات در پیش‌نویس فرم اعمال شد. برای ثبت نهایی، دکمه ذخیره سند را بزنید.',
    }
  }

  return (
    <div dir="rtl" className="w-full">
      <ProfessionalReader
        book={readerBook}
        adminMode={{
          enabled: true,
          initialMode,
          embedded,
          onClose,
          onPagesChange: (nextPages) => onPagesChange(nextPages),
          onChaptersChange: (nextChapters) => onChaptersChange(nextChapters),
          onSave: handleSave,
        }}
      />
    </div>
  )
}
