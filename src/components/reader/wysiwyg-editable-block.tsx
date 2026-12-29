'use client'

import React, { useEffect, useRef } from 'react'
import { htmlNodeToMarkup, inlineMarkupToHtml } from '@/lib/reader/rich-inline-format'
import type { InlineFormatKind } from '@/lib/admin-helpers'

export interface WysiwygEditableBlockProps {
  value: string
  onChange: (nextValue: string) => void
  onFocusElement: (el: HTMLElement) => void
  onShortcutFormat?: (kind: InlineFormatKind) => void
  dir: 'ltr' | 'rtl'
  placeholder: string
  ariaLabel: string
  accent: string
  className?: string
  style?: React.CSSProperties
  /** Increment when external undo/redo/split replaces value to force DOM resync. */
  syncVersion?: number
}

/**
 * True WYSIWYG inline rich-text editor backed by contentEditable.
 * Renders **bold**, *italic*, ==highlight==, [[vocab]], ## headings, and > quotes
 * live without exposing raw markdown delimiters while editing, and cleanly
 * serializes back to the existing Bookzi string format on every change.
 */
export const WysiwygEditableBlock: React.FC<WysiwygEditableBlockProps> = ({
  value,
  onChange,
  onFocusElement,
  onShortcutFormat,
  dir,
  placeholder,
  ariaLabel,
  accent,
  className,
  style,
  syncVersion = 0,
}) => {
  const ref = useRef<HTMLDivElement | null>(null)
  const lastEmittedRef = useRef<string>(value)
  const isFocusedRef = useRef(false)
  const prevSyncVersionRef = useRef(syncVersion)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    const versionChanged = prevSyncVersionRef.current !== syncVersion
    prevSyncVersionRef.current = syncVersion

    // Only replace innerHTML when NOT actively typing, or when an external
    // command (undo/redo/split/toolbar format) explicitly bumped syncVersion.
    if (versionChanged || (!isFocusedRef.current && value !== lastEmittedRef.current)) {
      el.innerHTML = inlineMarkupToHtml(value, accent)
      lastEmittedRef.current = value
    } else if (!el.innerHTML) {
      el.innerHTML = inlineMarkupToHtml(value, accent)
      lastEmittedRef.current = value
    }
  }, [value, accent, syncVersion])

  // Initial mount hydration
  useEffect(() => {
    const el = ref.current
    if (!el) return
    el.innerHTML = inlineMarkupToHtml(value, accent)
    lastEmittedRef.current = value
    // eslint-disable-next-line react-hooks/exhaustive-deps -- run once on mount
  }, [])

  const emitChange = () => {
    const el = ref.current
    if (!el) return
    const serialized = htmlNodeToMarkup(el)
    if (serialized !== lastEmittedRef.current) {
      lastEmittedRef.current = serialized
      onChange(serialized)
    }
  }

  const handlePaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
    e.preventDefault()
    const text = e.clipboardData.getData('text/plain')
    if (!text) return
    document.execCommand('insertText', false, text)
    emitChange()
  }

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    // Allow reader shortcut isolation while editing
    e.stopPropagation()
    if ((e.metaKey || e.ctrlKey) && !e.shiftKey) {
      const k = e.key.toLowerCase()
      if (k === 'b' && onShortcutFormat) {
        e.preventDefault()
        onShortcutFormat('bold')
      } else if (k === 'i' && onShortcutFormat) {
        e.preventDefault()
        onShortcutFormat('italic')
      }
    }
  }

  const isEmpty = !(value || '').trim()

  return (
    <div className="relative">
      {isEmpty && (
        <span
          aria-hidden="true"
          className="pointer-events-none select-none opacity-45"
          style={{
            position: 'absolute',
            insetInlineStart: '0.85rem',
            top: '0.65rem',
            fontSize: style?.fontSize,
            lineHeight: style?.lineHeight,
          }}
        >
          {placeholder}
        </span>
      )}
      <div
        ref={ref}
        contentEditable
        suppressContentEditableWarning
        role="textbox"
        aria-multiline="true"
        aria-label={ariaLabel}
        dir={dir}
        data-bz-wysiwyg="true"
        onFocus={(e) => {
          isFocusedRef.current = true
          onFocusElement(e.currentTarget)
        }}
        onBlur={() => {
          isFocusedRef.current = false
          emitChange()
        }}
        onInput={emitChange}
        onPaste={handlePaste}
        onKeyDown={handleKeyDown}
        onClick={(e) => e.stopPropagation()}
        className={className}
        style={{
          ...style,
          whiteSpace: 'pre-wrap',
          wordBreak: 'break-word',
          minHeight: '3.2rem',
          textAlign: dir === 'rtl' ? 'right' : 'justify',
        }}
      />
    </div>
  )
}
