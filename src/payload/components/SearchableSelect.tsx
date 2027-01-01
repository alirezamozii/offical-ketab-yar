'use client'

import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Check, ChevronDown, Plus, Search, X } from 'lucide-react'
import { cn } from '@/lib/utils'

export interface SearchableOption {
  value: string
  label: string
  subtitle?: string
  keywords?: string
  badge?: string
  /** Optional metadata returned in onSelectOption (e.g. matched enum or English counterpart). */
  meta?: string
}

export interface SearchableSelectProps {
  value: string
  onValueChange: (value: string) => void
  onSelectOption?: (option: SearchableOption | null, customValue?: string) => void
  options: SearchableOption[]
  placeholder?: string
  searchPlaceholder?: string
  emptyText?: string
  allowCustom?: boolean
  customLabel?: (query: string) => string
  clearable?: boolean
  disabled?: boolean
  className?: string
  popoverClassName?: string
  ariaLabel?: string
  dir?: 'rtl' | 'ltr'
}

interface FloatingPos {
  portalHost: HTMLElement | null
  position: 'fixed' | 'absolute'
  top: number
  left: number
  width: number
  maxHeight: number
  openAbove: boolean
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

export const SearchableSelect: React.FC<SearchableSelectProps> = ({
  value,
  onValueChange,
  onSelectOption,
  options,
  placeholder = 'انتخاب کنید...',
  searchPlaceholder = 'جستجو...',
  emptyText = 'موردی پیدا نشد.',
  allowCustom = false,
  customLabel,
  clearable = false,
  disabled = false,
  className,
  popoverClassName,
  ariaLabel,
  dir = 'rtl',
}) => {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [highlightIdx, setHighlightIdx] = useState(0)
  const [floatingPos, setFloatingPos] = useState<FloatingPos | null>(null)
  const triggerRef = useRef<HTMLButtonElement | null>(null)
  const menuRef = useRef<HTMLDivElement | null>(null)
  const inputRef = useRef<HTMLInputElement | null>(null)

  const selectedOption = useMemo(
    () => options.find((opt) => opt.value === value) || null,
    [options, value],
  )

  const displayLabel = useMemo(() => {
    if (selectedOption) return selectedOption.label
    if (allowCustom && value.trim()) return value
    return ''
  }, [allowCustom, selectedOption, value])

  const filtered = useMemo(() => {
    const q = normalizeSearch(query)
    if (!q) return options
    return options.filter((opt) => {
      const hay = normalizeSearch(
        `${opt.label} ${opt.subtitle || ''} ${opt.value} ${opt.keywords || ''} ${opt.badge || ''}`,
      )
      return hay.includes(q)
    })
  }, [options, query])

  const trimmedQuery = query.trim()
  const canCreateCustom = useMemo(() => {
    if (!allowCustom || !trimmedQuery) return false
    const norm = normalizeSearch(trimmedQuery)
    return !options.some(
      (opt) => normalizeSearch(opt.label) === norm || normalizeSearch(opt.value) === norm,
    )
  }, [allowCustom, options, trimmedQuery])

  const closeAndReset = useCallback(() => {
    setOpen(false)
    setQuery('')
    setHighlightIdx(0)
  }, [])

  const computePosition = useCallback(() => {
    const trigger = triggerRef.current
    if (!trigger || typeof window === 'undefined') return

    const rect = trigger.getBoundingClientRect()
    const dialogHost = trigger.closest('[role="dialog"]') as HTMLElement | null
    const minMenuWidth = Math.max(rect.width, 224)
    const maxViewportWidth = Math.min(416, window.innerWidth - 16)
    const width = Math.min(Math.max(rect.width, minMenuWidth), maxViewportWidth)
    const estimatedMenuHeight = 300

    if (dialogHost) {
      const hostRect = dialogHost.getBoundingClientRect()
      const spaceBelow = Math.min(hostRect.bottom, window.innerHeight) - rect.bottom - 12
      const spaceAbove = rect.top - Math.max(hostRect.top, 0) - 12
      const openAbove = spaceBelow < 210 && spaceAbove > spaceBelow
      const availHeight = openAbove ? spaceAbove : spaceBelow
      const maxHeight = Math.max(180, Math.min(310, availHeight))

      const relTop = rect.top - hostRect.top + dialogHost.scrollTop
      const relBottom = rect.bottom - hostRect.top + dialogHost.scrollTop
      const top = openAbove
        ? Math.max(8, relTop - Math.min(estimatedMenuHeight, maxHeight) - 4)
        : relBottom + 4

      const rawLeft =
        dir === 'rtl'
          ? rect.right - hostRect.left + dialogHost.scrollLeft - width
          : rect.left - hostRect.left + dialogHost.scrollLeft
      const maxLeft = Math.max(8, dialogHost.scrollWidth - width - 8)
      const left = Math.max(8, Math.min(rawLeft, maxLeft))

      setFloatingPos({
        portalHost: dialogHost,
        position: 'absolute',
        top,
        left,
        width,
        maxHeight,
        openAbove,
      })
      return
    }

    const spaceBelow = window.innerHeight - rect.bottom - 12
    const spaceAbove = rect.top - 12
    const openAbove = spaceBelow < 210 && spaceAbove > spaceBelow
    const availHeight = openAbove ? spaceAbove : spaceBelow
    const maxHeight = Math.max(180, Math.min(320, availHeight))

    const top = openAbove
      ? Math.max(8, rect.top - Math.min(estimatedMenuHeight, maxHeight) - 4)
      : Math.min(window.innerHeight - 120, rect.bottom + 4)

    const rawLeft = dir === 'rtl' ? rect.right - width : rect.left
    const left = Math.max(8, Math.min(rawLeft, window.innerWidth - width - 8))

    setFloatingPos({
      portalHost: document.body,
      position: 'fixed',
      top,
      left,
      width,
      maxHeight,
      openAbove,
    })
  }, [dir])

  useLayoutEffect(() => {
    if (!open) return
    computePosition()
  }, [open, computePosition])

  useEffect(() => {
    if (!open) return

    const focusTimer = requestAnimationFrame(() => {
      try {
        inputRef.current?.focus({ preventScroll: true })
      } catch {
        // ignore focus errors
      }
    })

    const onUpdate = (e?: Event) => {
      if (e?.type === 'scroll') {
        const target = e.target as Node | null
        if (target && menuRef.current?.contains(target)) {
          return
        }
      }
      computePosition()
    }
    window.addEventListener('resize', onUpdate)
    window.addEventListener('scroll', onUpdate, true)

    const onPointerDown = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node | null
      if (!target) return
      if (triggerRef.current?.contains(target) || menuRef.current?.contains(target)) {
        return
      }
      closeAndReset()
    }

    const onKeyDownGlobal = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        closeAndReset()
      }
    }

    document.addEventListener('mousedown', onPointerDown, true)
    document.addEventListener('touchstart', onPointerDown, true)
    document.addEventListener('keydown', onKeyDownGlobal, true)

    return () => {
      cancelAnimationFrame(focusTimer)
      window.removeEventListener('resize', onUpdate)
      window.removeEventListener('scroll', onUpdate, true)
      document.removeEventListener('mousedown', onPointerDown, true)
      document.removeEventListener('touchstart', onPointerDown, true)
      document.removeEventListener('keydown', onKeyDownGlobal, true)
    }
  }, [open, computePosition, closeAndReset])

  const pickOption = (opt: SearchableOption) => {
    onValueChange(opt.value)
    onSelectOption?.(opt)
    closeAndReset()
  }

  const pickCustom = (raw: string) => {
    const clean = raw.trim()
    if (!clean) return
    onValueChange(clean)
    onSelectOption?.(null, clean)
    closeAndReset()
  }

  const handleClear = (e: React.MouseEvent) => {
    e.preventDefault()
    e.stopPropagation()
    onValueChange('')
    onSelectOption?.(null, '')
  }

  const totalItems = filtered.length + (canCreateCustom ? 1 : 0)

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      if (totalItems > 0) setHighlightIdx((prev) => (prev + 1) % totalItems)
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      if (totalItems > 0) setHighlightIdx((prev) => (prev - 1 + totalItems) % totalItems)
    } else if (e.key === 'Enter') {
      e.preventDefault()
      e.stopPropagation()
      if (canCreateCustom && highlightIdx === filtered.length) {
        pickCustom(trimmedQuery)
      } else if (filtered[highlightIdx]) {
        pickOption(filtered[highlightIdx])
      } else if (canCreateCustom) {
        pickCustom(trimmedQuery)
      }
    } else if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      closeAndReset()
    }
  }

  const listMaxHeight = Math.max(120, (floatingPos?.maxHeight ?? 280) - 44)

  const dropdownEl =
    open && floatingPos && typeof document !== 'undefined'
      ? createPortal(
          <div
            ref={menuRef}
            dir={dir}
            data-searchable-select-menu="true"
            onClick={(e) => e.stopPropagation()}
            style={{
              position: floatingPos.position,
              top: floatingPos.top,
              left: floatingPos.left,
              width: floatingPos.width,
              zIndex: 'var(--z-admin-popover, 100120)',
            }}
            className={cn(
              'overflow-hidden rounded-xl border border-border/80 bg-popover text-popover-foreground shadow-xl ring-1 ring-black/5 dark:ring-white/10',
              popoverClassName,
            )}
          >
            <div className="flex items-center gap-2 border-b border-border/60 px-2.5 py-2">
              <Search className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value)
                  setHighlightIdx(0)
                }}
                onKeyDown={handleKeyDown}
                placeholder={searchPlaceholder}
                className="h-6 w-full min-w-0 bg-transparent text-xs text-foreground placeholder:text-muted-foreground outline-none"
              />
              {query && (
                <button
                  type="button"
                  aria-label="پاک کردن جستجو"
                  onClick={() => {
                    setQuery('')
                    setHighlightIdx(0)
                    inputRef.current?.focus({ preventScroll: true })
                  }}
                  className="rounded p-0.5 text-muted-foreground hover:text-foreground"
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </div>

            <div
              role="listbox"
              onWheel={(e) => e.stopPropagation()}
              style={{ maxHeight: listMaxHeight }}
              className="overflow-y-auto overscroll-contain p-1"
            >
              {filtered.map((opt, idx) => {
                const isSelected = opt.value === value
                const isHighlighted = idx === highlightIdx
                return (
                  <button
                    key={`${opt.value}-${idx}`}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onMouseEnter={() => setHighlightIdx(idx)}
                    onClick={(e) => {
                      e.preventDefault()
                      e.stopPropagation()
                      pickOption(opt)
                    }}
                    className={cn(
                      'flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-start text-xs transition-colors',
                      isHighlighted
                        ? 'bg-accent text-accent-foreground'
                        : 'text-foreground hover:bg-muted/60',
                      isSelected && 'bg-primary/10 font-semibold text-primary',
                    )}
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate">{opt.label}</span>
                      {opt.subtitle && (
                        <span
                          dir="ltr"
                          className="block truncate text-[11px] font-normal text-muted-foreground"
                        >
                          {opt.subtitle}
                        </span>
                      )}
                    </span>
                    <span className="flex shrink-0 items-center gap-1.5">
                      {opt.badge && (
                        <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                          {opt.badge}
                        </span>
                      )}
                      {isSelected && <Check className="h-3.5 w-3.5 text-primary" />}
                    </span>
                  </button>
                )
              })}

              {canCreateCustom && (
                <button
                  type="button"
                  onMouseEnter={() => setHighlightIdx(filtered.length)}
                  onClick={(e) => {
                    e.preventDefault()
                    e.stopPropagation()
                    pickCustom(trimmedQuery)
                  }}
                  className={cn(
                    'flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-start text-xs font-medium text-primary transition-colors',
                    highlightIdx === filtered.length ? 'bg-primary/12' : 'hover:bg-primary/10',
                  )}
                >
                  <Plus className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">
                    {customLabel ? customLabel(trimmedQuery) : `افزودن «${trimmedQuery}»`}
                  </span>
                </button>
              )}

              {filtered.length === 0 && !canCreateCustom && (
                <div className="px-3 py-5 text-center text-xs text-muted-foreground">
                  {emptyText}
                </div>
              )}
            </div>
          </div>,
          floatingPos.portalHost || document.body,
        )
      : null

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        dir={dir}
        aria-label={ariaLabel || placeholder}
        aria-expanded={open}
        aria-haspopup="listbox"
        onClick={(e) => {
          e.stopPropagation()
          if (disabled) return
          if (open) {
            closeAndReset()
          } else {
            computePosition()
            setOpen(true)
          }
        }}
        className={cn(
          'flex h-9 w-full items-center justify-between gap-2 rounded-lg border border-input bg-background px-3 text-start text-xs text-foreground shadow-xs transition-colors outline-none',
          'hover:bg-muted/35 focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50',
          open && 'border-ring ring-2 ring-ring/30',
          className,
        )}
      >
        <span className={cn('min-w-0 flex-1 truncate', !displayLabel && 'text-muted-foreground')}>
          {displayLabel || placeholder}
        </span>
        <span className="flex shrink-0 items-center gap-1">
          {clearable && displayLabel && !disabled && (
            <span
              role="button"
              tabIndex={-1}
              aria-label="پاک کردن انتخاب"
              onClick={handleClear}
              className="rounded p-0.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              <X className="h-3 w-3" />
            </span>
          )}
          <ChevronDown
            className={cn(
              'h-3.5 w-3.5 text-muted-foreground transition-transform duration-150',
              open && 'rotate-180',
            )}
          />
        </span>
      </button>
      {dropdownEl}
    </>
  )
}
