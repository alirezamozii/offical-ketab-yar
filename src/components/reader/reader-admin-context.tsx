'use client'

import React, { createContext, useContext } from 'react'
import type { EditableChapter, EditablePage, InlineFormatKind } from '@/lib/admin-helpers'
import type { HighlightColor } from '@/lib/reader/rich-inline-format'

export type ReaderViewMode = 'read' | 'edit'

export interface ReaderAdminConfig {
  enabled: boolean
  initialMode?: ReaderViewMode
  embedded?: boolean
  backHref?: string
  backLabel?: string
  onClose?: () => void
  onSave?: (
    pages: EditablePage[],
    chapters: EditableChapter[],
    meta: { title: string; level: string },
  ) => Promise<{ success: boolean; message: string }>
  onPagesChange?: (pages: EditablePage[]) => void
  onChaptersChange?: (chapters: EditableChapter[]) => void
}

export interface ReaderAdminContextValue {
  mode: ReaderViewMode
  setMode: (mode: ReaderViewMode) => void
  embedded: boolean
  bookSlug: string
  backHref?: string
  backLabel: string
  onClose?: () => void
  pages: EditablePage[]
  chapters: EditableChapter[]
  title: string
  level: string
  setTitle: (title: string) => void
  setLevel: (level: string) => void
  updatePage: (index: number, patch: Partial<EditablePage>) => void
  addPageAfter: (index: number) => void
  duplicatePage: (index: number) => void
  deletePage: (index: number) => void
  movePage: (fromIndex: number, toIndex: number) => void
  splitPageAt: (index: number, lang: 'english' | 'farsi', cursorPos: number) => void
  addChapter: (startPage: number) => void
  updateChapter: (index: number, patch: Partial<EditableChapter>) => void
  deleteChapter: (index: number) => void
  isDirty: boolean
  isSaving: boolean
  saveMessage: { type: 'success' | 'error'; text: string } | null
  clearSaveMessage: () => void
  saveNow: () => Promise<void>
  applyFormat: (kind: InlineFormatKind, highlightColor?: HighlightColor) => void
  registerActiveField: (
    pageIndex: number,
    lang: 'english' | 'farsi',
    el: HTMLElement | null,
  ) => void
  syncVersion: number
  canUndo: boolean
  canRedo: boolean
  undo: () => void
  redo: () => void
  isFullscreen: boolean
  toggleFullscreen: () => void
}

const ReaderAdminContext = createContext<ReaderAdminContextValue | null>(null)

export function ReaderAdminProvider({
  value,
  children,
}: {
  value: ReaderAdminContextValue
  children: React.ReactNode
}) {
  return <ReaderAdminContext.Provider value={value}>{children}</ReaderAdminContext.Provider>
}

export function useReaderAdmin(): ReaderAdminContextValue | null {
  return useContext(ReaderAdminContext)
}
