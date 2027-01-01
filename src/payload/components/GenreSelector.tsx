'use client'

import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Check, ChevronDown, Plus, Search, X } from 'lucide-react'
import { formatFaNumber } from '@/lib/admin-helpers'
import {
  buildDynamicGenreCatalog,
  getGenreLabelEn,
  getGenreLabelFa,
  saveCustomGenreFa,
} from '@/lib/genres'
import { cn } from '@/lib/utils'

export interface GenreSelectorProps {
  value: string[]
  onChange: (nextGenres: string[]) => void
  books?: ReadonlyArray<{ genres: unknown; viewCount?: number | null }>
  ariaLabel?: string
  placeholder?: string
  className?: string
}

interface FloatingPos {
  portalHost: HTMLElement | null
  position: 'fixed' | 'absolute'
  top: number
  left: number
  width: number
  maxHeight: number
}

function normalizeSearch(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .replaceAll('ي', 'ی')
    .replaceAll('ك', 'ک')
    .replace(/\u200c/g, ' ')
    .replace(/\s+/g, ' ')
}

export const GenreSelector: React.FC<GenreSelectorProps> = ({
  value,
  onChange,
  books = [],
  ariaLabel = 'انتخاب ژانرهای کتاب',
  placeholder = 'انتخاب یا افزودن ژانر دوزبانه...',
  className,
}) => {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [customEn, setCustomEn] = useState('')
  const [customFa, setCustomFa] = useState('')
  const [showAddForm, setShowAddForm] = useState(false)
  const [catalogVersion, setCatalogVersion] = useState(0)
  const [floatingPos, setFloatingPos] = useState<FloatingPos | null>(null)

  const triggerRef = useRef<HTMLButtonElement | null>(null)
  const menuRef = useRef<HTMLDivElement | null>(null)
  const searchInputRef = useRef<HTMLInputElement | null>(null)

  const catalog = useMemo(() => {
    void catalogVersion
    return buildDynamicGenreCatalog(books, value)
  }, [books, value, catalogVersion])

  const filtered = useMemo(() => {
    const q = normalizeSearch(query)
    if (!q) return catalog
    return catalog.filter((item) => {
      const hay = normalizeSearch(`${item.name} ${item.labelFa}`)
      return hay.includes(q)
    })
  }, [catalog, query])

  const selectedSet = useMemo(
    () => new Set(value.map((g) => g.trim().toLowerCase())),
    [value],
  )

  const toggleGenre = (genreName: string) => {
    const lower = genreName.trim().toLowerCase()
    if (!lower) return
    if (selectedSet.has(lower)) {
      onChange(value.filter((g) => g.trim().toLowerCase() !== lower))
    } else {
      onChange([...value, genreName.trim()])
    }
  }

  const handleAddCustomBilingual = () => {
    const en = customEn.trim()
    const fa = customFa.trim()
    if (!en && !fa) return

    let canonical = en || fa
    if (en && fa) {
      saveCustomGenreFa(en, fa)
      // Also preserve pipe bilingual label only if user enters unknown EN so site displays FA seamlessly everywhere
      const knownFa = getGenreLabelFa(en)
      canonical = knownFa === fa ? en : `${en} | ${fa}`
      saveCustomGenreFa(canonical, fa)
    }

    if (!selectedSet.has(canonical.toLowerCase())) {
      onChange([...value, canonical])
    }
    setCustomEn('')
    setCustomFa('')
    setShowAddForm(false)
    setQuery('')
    setCatalogVersion((v) => v + 1)
  }

  const computePosition = useCallback(() => {
    const trigger = triggerRef.current
    if (!trigger || typeof window === 'undefined') return

    const rect = trigger.getBoundingClientRect()
    const dialogHost = trigger.closest('[role="dialog"]') as HTMLElement | null
    const width = Math.min(Math.max(rect.width, 300), Math.min(440, window.innerWidth - 16))
    const estimatedMenuHeight = 360

    if (dialogHost) {
      const hostRect = dialogHost.getBoundingClientRect()
      const spaceBelow = Math.min(hostRect.bottom, window.innerHeight) - rect.bottom - 12
      const spaceAbove = rect.top - Math.max(hostRect.top, 0) - 12
      const openAbove = spaceBelow < 240 && spaceAbove > spaceBelow
      const maxHeight = Math.max(220, Math.min(370, openAbove ? spaceAbove : spaceBelow))
      const relTop = rect.top - hostRect.top + dialogHost.scrollTop
      const relBottom = rect.bottom - hostRect.top + dialogHost.scrollTop
      const top = openAbove
        ? Math.max(8, relTop - Math.min(estimatedMenuHeight, maxHeight) - 4)
        : relBottom + 4
      const rawLeft = rect.right - hostRect.left + dialogHost.scrollLeft - width
      const maxLeft = Math.max(8, dialogHost.scrollWidth - width - 8)
      const left = Math.max(8, Math.min(rawLeft, maxLeft))
      setFloatingPos({
        portalHost: dialogHost,
        position: 'absolute',
        top,
        left,
        width,
        maxHeight,
      })
      return
    }

    const spaceBelow = window.innerHeight - rect.bottom - 12
    const spaceAbove = rect.top - 12
    const openAbove = spaceBelow < 240 && spaceAbove > spaceBelow
    const maxHeight = Math.max(220, Math.min(370, openAbove ? spaceAbove : spaceBelow))
    const top = openAbove
      ? Math.max(8, rect.top - Math.min(estimatedMenuHeight, maxHeight) - 4)
      : Math.min(window.innerHeight - 140, rect.bottom + 4)
    const rawLeft = rect.right - width
    const left = Math.max(8, Math.min(rawLeft, window.innerWidth - width - 8))

    setFloatingPos({
      portalHost: document.body,
      position: 'fixed',
      top,
      left,
      width,
      maxHeight,
    })
  }, [])

  useLayoutEffect(() => {
    if (!open) return
    computePosition()
  }, [open, computePosition])

  useEffect(() => {
    if (!open) return
    const timer = requestAnimationFrame(() => {
      try {
        searchInputRef.current?.focus({ preventScroll: true })
      } catch {
        // ignore focus errors
      }
    })
    const onUpdate = () => computePosition()
    window.addEventListener('resize', onUpdate)
    window.addEventListener('scroll', onUpdate, true)

    const onPointerDown = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node | null
      if (!target) return
      if (triggerRef.current?.contains(target) || menuRef.current?.contains(target)) return
      setOpen(false)
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }

    document.addEventListener('mousedown', onPointerDown, true)
    document.addEventListener('touchstart', onPointerDown, true)
    document.addEventListener('keydown', onKeyDown, true)
    return () => {
      cancelAnimationFrame(timer)
      window.removeEventListener('resize', onUpdate)
      window.removeEventListener('scroll', onUpdate, true)
      document.removeEventListener('mousedown', onPointerDown, true)
      document.removeEventListener('touchstart', onPointerDown, true)
      document.removeEventListener('keydown', onKeyDown, true)
    }
  }, [open, computePosition])

  const dropdown =
    open && floatingPos && typeof document !== 'undefined'
      ? createPortal(
          <div
            ref={menuRef}
            dir="rtl"
            onClick={(e) => e.stopPropagation()}
            style={{
              position: floatingPos.position,
              top: floatingPos.top,
              left: floatingPos.left,
              width: floatingPos.width,
              zIndex: 'var(--z-admin-popover, 100120)',
            }}
            className="overflow-hidden rounded-xl border border-border/80 bg-popover text-popover-foreground shadow-xl ring-1 ring-black/5 dark:ring-white/10"
          >
            <div className="flex items-center gap-2 border-b border-border/60 px-2.5 py-2">
              <Search className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
              <input
                ref={searchInputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="جستجوی ژانر (فارسی یا انگلیسی)..."
                className="h-6 w-full min-w-0 bg-transparent text-xs text-foreground placeholder:text-muted-foreground outline-none"
              />
              {query && (
                <button
                  type="button"
                  aria-label="پاک کردن جستجو"
                  onClick={() => setQuery('')}
                  className="rounded p-0.5 text-muted-foreground hover:text-foreground"
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </div>

            <div
              onWheel={(e) => e.stopPropagation()}
              style={{ maxHeight: Math.max(130, floatingPos.maxHeight - 110) }}
              className="overflow-y-auto overscroll-contain p-1"
            >
              {filtered.map((item) => {
                const checked = selectedSet.has(item.name.toLowerCase())
                const enLabel = getGenreLabelEn(item.name)
                const showEn = enLabel.toLowerCase() !== item.labelFa.toLowerCase()
                return (
                  <button
                    key={item.name}
                    type="button"
                    onClick={() => toggleGenre(item.name)}
                    className={cn(
                      'flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-start text-xs transition-colors',
                      checked ? 'bg-primary/10 font-semibold text-primary' : 'text-foreground hover:bg-muted/60',
                    )}
                  >
                    <span className="flex min-w-0 flex-1 items-center gap-2">
                      <span
                        className={cn(
                          'flex h-4 w-4 shrink-0 items-center justify-center rounded border transition-colors',
                          checked
                            ? 'border-primary bg-primary text-primary-foreground'
                            : 'border-input bg-background',
                        )}
                      >
                        {checked && <Check className="h-3 w-3" />}
                      </span>
                      <span className="truncate">{item.labelFa}</span>
                      {showEn && (
                        <span
                          dir="ltr"
                          className="truncate text-[11px] font-normal text-muted-foreground"
                        >
                          {enLabel}
                        </span>
                      )}
                    </span>
                    {item.count > 0 && (
                      <span className="shrink-0 rounded bg-muted px-1.5 py-0.5 text-[10px] font-normal text-muted-foreground bz-tabular">
                        {formatFaNumber(item.count)} کتاب
                      </span>
                    )}
                  </button>
                )
              })}

              {filtered.length === 0 && (
                <p className="px-3 py-4 text-center text-xs text-muted-foreground">
                  ژانری یافت نشد — می‌توانید پایین آن را دوزبانه اضافه کنید.
                </p>
              )}
            </div>

            <div className="border-t border-border/60 bg-muted/25 p-2.5">
              {!showAddForm ? (
                <button
                  type="button"
                  onClick={() => {
                    const q = query.trim()
                    if (q) {
                      if (/[\u0600-\u06FF]/.test(q)) setCustomFa(q)
                      else setCustomEn(q)
                    }
                    setShowAddForm(true)
                  }}
                  className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-primary/40 py-1.5 text-xs font-medium text-primary transition-colors hover:bg-primary/10"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>افزودن ژانر جدید (فارسی + انگلیسی)</span>
                </button>
              ) : (
                <div className="space-y-2">
                  <div className="grid grid-cols-2 gap-1.5">
                    <input
                      type="text"
                      value={customFa}
                      onChange={(e) => setCustomFa(e.target.value)}
                      placeholder="نام فارسی (مثلاً روانشناسی مثبت)"
                      className="h-8 rounded-lg border border-input bg-background px-2 text-xs text-foreground outline-none focus:border-ring"
                    />
                    <input
                      type="text"
                      dir="ltr"
                      value={customEn}
                      onChange={(e) => setCustomEn(e.target.value)}
                      placeholder="English (e.g. Positive Psychology)"
                      className="h-8 rounded-lg border border-input bg-background px-2 text-left text-xs text-foreground outline-none focus:border-ring"
                    />
                  </div>
                  <div className="flex items-center justify-end gap-1.5">
                    <button
                      type="button"
                      onClick={() => setShowAddForm(false)}
                      className="rounded-lg px-2.5 py-1 text-[11px] text-muted-foreground hover:text-foreground"
                    >
                      بستن
                    </button>
                    <button
                      type="button"
                      disabled={!customFa.trim() && !customEn.trim()}
                      onClick={handleAddCustomBilingual}
                      className="rounded-lg bg-primary px-3 py-1 text-[11px] font-semibold text-primary-foreground disabled:opacity-50"
                    >
                      ثبت و افزودن
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>,
          floatingPos.portalHost || document.body,
        )
      : null

  return (
    <div className={cn('space-y-2', className)}>
      <button
        ref={triggerRef}
        type="button"
        aria-label={ariaLabel}
        aria-expanded={open}
        onClick={(e) => {
          e.stopPropagation()
          if (open) setOpen(false)
          else {
            computePosition()
            setOpen(true)
          }
        }}
        className={cn(
          'flex h-9 w-full items-center justify-between gap-2 rounded-lg border border-input bg-background px-3 text-start text-xs text-foreground shadow-xs transition-colors outline-none',
          'hover:bg-muted/35 focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50',
          open && 'border-ring ring-2 ring-ring/30',
        )}
      >
        <span className={cn('truncate', value.length === 0 && 'text-muted-foreground')}>
          {value.length > 0
            ? `${formatFaNumber(value.length)} ژانر انتخاب شده`
            : placeholder}
        </span>
        <ChevronDown
          className={cn(
            'h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform duration-150',
            open && 'rotate-180',
          )}
        />
      </button>

      {value.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {value.map((genre) => {
            const labelFa = getGenreLabelFa(genre)
            const labelEn = getGenreLabelEn(genre)
            const showEn = labelEn && labelEn.toLowerCase() !== labelFa.toLowerCase()
            return (
              <span
                key={genre}
                className="inline-flex items-center gap-1 rounded-md border border-primary/30 bg-primary/8 px-2 py-0.5 text-[11px] font-medium text-foreground"
              >
                <span>{labelFa}</span>
                {showEn && (
                  <span dir="ltr" className="text-[10px] text-muted-foreground">
                    · {labelEn}
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => toggleGenre(genre)}
                  aria-label={`حذف ژانر ${labelFa}`}
                  className="rounded p-0.5 text-muted-foreground transition-colors hover:text-destructive"
                >
                  <X className="h-3 w-3" />
                </button>
              </span>
            )
          })}
        </div>
      )}

      {dropdown}
    </div>
  )
}
