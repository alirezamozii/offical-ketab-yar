'use client'

import React, { useEffect, useRef } from 'react'
import {
  getHighlightBg,
  htmlNodeToMarkup,
  inlineMarkupToHtml,
} from '@/lib/reader/rich-inline-format'
import type { InlineFormatKind } from '@/lib/admin-helpers'

export interface WysiwygEditableBlockProps {
  value: string
  onChange: (nextValue: string) => void
  onFocusElement: (el: HTMLElement) => void
  onShortcutFormat?: (kind: InlineFormatKind) => void
  onShortcutSave?: () => void
  onShortcutUndo?: () => void
  onShortcutRedo?: () => void
  dir: 'ltr' | 'rtl'
  placeholder: string
  ariaLabel: string
  accent: string
  className?: string
  style?: React.CSSProperties
  /** Increment when external undo/redo/split replaces value to force DOM resync. */
  syncVersion?: number
}

function applyAccentToEditableDom(el: HTMLElement, accent: string) {
  el.querySelectorAll<HTMLElement>('mark[data-bz-fmt="highlight"], mark').forEach((node) => {
    const color = node.getAttribute('data-bz-hl-color') || 'gold'
    node.setAttribute('data-bz-fmt', 'highlight')
    node.setAttribute('data-bz-hl-color', color)
    node.style.background = getHighlightBg(color)
    node.style.color = 'inherit'
    node.style.borderRadius = '4px'
    node.style.padding = '0 3px'
  })
  el.querySelectorAll<HTMLElement>('span[data-bz-fmt="vocab"]').forEach((node) => {
    node.style.borderBottom = `2px dotted ${accent}`
    node.style.color = accent
    node.style.fontWeight = '600'
    node.style.padding = '0 2px'
  })
  el.querySelectorAll<HTMLElement>('h2[data-bz-block="heading"], h2').forEach((node) => {
    node.style.color = accent
  })
  el.querySelectorAll<HTMLElement>('blockquote[data-bz-block="quote"], blockquote').forEach(
    (node) => {
      node.style.borderInlineStart = `3px solid ${accent}`
    },
  )
}

/**
 * True WYSIWYG inline rich-text editor backed by contentEditable.
 * Renders **bold**, *italic*, ==highlight==, [[vocab]], ## headings, and > quotes
 * live without exposing raw markdown delimiters while editing, and cleanly
 * serializes back to the existing Bookzi string format on every change.
 */
export const WysiwygEditableBlock: React.FC<WysiwygEditableBlockProps> = React.memo(({
  value,
  onChange,
  onFocusElement,
  onShortcutFormat,
  onShortcutSave,
  onShortcutUndo,
  onShortcutRedo,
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
    } else {
      // Keep live colors synced when the reader theme changes
      applyAccentToEditableDom(el, accent)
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
    if (e.metaKey || e.ctrlKey) {
      const k = e.key.toLowerCase()
      if (k === 'b' && !e.shiftKey && onShortcutFormat) {
        e.preventDefault()
        onShortcutFormat('bold')
      } else if (k === 'i' && !e.shiftKey && onShortcutFormat) {
        e.preventDefault()
        onShortcutFormat('italic')
      } else if (k === 's' && !e.shiftKey && onShortcutSave) {
        e.preventDefault()
        onShortcutSave()
      } else if (k === 'z' && !e.shiftKey && onShortcutUndo) {
        e.preventDefault()
        onShortcutUndo()
      } else if (((k === 'z' && e.shiftKey) || (k === 'y' && !e.shiftKey)) && onShortcutRedo) {
        e.preventDefault()
        onShortcutRedo()
      }
    }
  }

  const isEmpty = !(value || '').trim()

  return (
    <div className="relative">
      {isEmpty && (
        <span
          aria-hidden="true"
          className="pointer-events-none select-none opacity-40"
          style={{
            position: 'absolute',
            insetInlineStart: '0.25rem',
            top: '0.15rem',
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
        className={`bz-wysiwyg-editor ${className || ''}`}
        style={{
          ...style,
          whiteSpace: 'pre-wrap',
          wordBreak: 'break-word',
          minHeight: '1.6em',
          textAlign: dir === 'rtl' ? 'right' : 'justify',
        }}
      />
    </div>
  )
})
WysiwygEditableBlock.displayName = 'WysiwygEditableBlock'
