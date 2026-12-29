export type InlineNode =
  | { type: 'text'; value: string }
  | { type: 'bold'; value: string }
  | { type: 'italic'; value: string }
  | { type: 'highlight'; value: string }
  | { type: 'vocab'; value: string }

export type FormattedBlock =
  | { type: 'heading'; text: string; level: 1 | 2 | 3 }
  | { type: 'quote'; text: string }
  | { type: 'paragraph'; text: string }

/**
 * Escapes HTML special characters so markup converted for contentEditable
 * can never inject raw HTML or scripts.
 */
export function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function sanitizeCssAccent(accent: string): string {
  return /^[#a-zA-Z0-9(),.%\s-]+$/.test(accent) ? accent : '#b8860b'
}

/**
 * Parses Bookzi inline markup (`**bold**`, `*italic*`, `==highlight==`, `[[vocab]]`)
 * into safe typed nodes without regex backtracking pitfalls.
 */
export function parseInlineTokens(input: string): InlineNode[] {
  if (!input) return []
  const nodes: InlineNode[] = []
  const pattern = /(\*\*([^*\n]+?)\*\*|==([^=\n]+?)==|\[\[([^\]\n]+?)\]\]|\*([^*\n]+?)\*)/g
  let lastIndex = 0
  let match: RegExpExecArray | null

  while ((match = pattern.exec(input)) !== null) {
    if (match.index > lastIndex) {
      nodes.push({ type: 'text', value: input.slice(lastIndex, match.index) })
    }
    if (match[2] !== undefined) {
      nodes.push({ type: 'bold', value: match[2] })
    } else if (match[3] !== undefined) {
      nodes.push({ type: 'highlight', value: match[3] })
    } else if (match[4] !== undefined) {
      nodes.push({ type: 'vocab', value: match[4] })
    } else if (match[5] !== undefined) {
      nodes.push({ type: 'italic', value: match[5] })
    }
    lastIndex = pattern.lastIndex
  }

  if (lastIndex < input.length) {
    nodes.push({ type: 'text', value: input.slice(lastIndex) })
  }

  return nodes
}

/**
 * Parses a block string into structured heading / quote / paragraph entries
 * so Read Mode and Edit Mode render identically with zero raw markers.
 */
export function parseFormattedBlocks(source: string): FormattedBlock[] {
  const normalized = (source || '').replace(/\r\n/g, '\n')
  if (!normalized.trim()) return []

  return normalized
    .split(/\n{2,}/)
    .map<FormattedBlock | null>((rawBlock) => {
      const trimmed = rawBlock.trim()
      if (!trimmed) return null

      const headingMatch = trimmed.match(/^(#{1,3})\s+([\s\S]+)$/)
      if (headingMatch) {
        const level = Math.min(3, Math.max(1, headingMatch[1].length)) as 1 | 2 | 3
        return {
          type: 'heading',
          level,
          text: headingMatch[2].replace(/\n+/g, ' ').trim(),
        }
      }

      const lines = trimmed.split('\n')
      if (lines.every((l) => l.trim().startsWith('>'))) {
        return {
          type: 'quote',
          text: lines.map((l) => l.trim().replace(/^>\s?/, '')).join('\n'),
        }
      }

      return { type: 'paragraph', text: trimmed }
    })
    .filter((b): b is FormattedBlock => b !== null)
}

/**
 * Checks whether a single block/paragraph starts with a block-level prefix (`## `, `### `, `> `).
 */
export function detectBlockPrefix(raw: string):
  | { kind: 'heading'; level: 1 | 2 | 3; text: string }
  | { kind: 'quote'; text: string }
  | { kind: 'paragraph'; text: string } {
  const trimmed = (raw || '').trim()
  const headingMatch = trimmed.match(/^(#{1,3})\s+([\s\S]+)$/)
  if (headingMatch) {
    return {
      kind: 'heading',
      level: Math.min(3, Math.max(1, headingMatch[1].length)) as 1 | 2 | 3,
      text: headingMatch[2].replace(/\n+/g, ' ').trim(),
    }
  }
  const lines = trimmed.split('\n')
  if (lines.length > 0 && lines.every((l) => l.trim().startsWith('>'))) {
    return {
      kind: 'quote',
      text: lines.map((l) => l.trim().replace(/^>\s?/, '')).join('\n'),
    }
  }
  return { kind: 'paragraph', text: raw }
}

/**
 * Removes inline and block formatting markers while keeping the readable text intact.
 */
export function stripInlineMarkup(input: string): string {
  if (!input) return ''
  return input
    .replace(/^(#{1,3}|>)\s+/gm, '')
    .replace(/\*\*([^*\n]+?)\*\*/g, '$1')
    .replace(/==([^=\n]+?)==/g, '$1')
    .replace(/\[\[([^\]\n]+?)\]\]/g, '$1')
    .replace(/\*([^*\n]+?)\*/g, '$1')
}

function inlineTokensToHtml(line: string, accent: string): string {
  const nodes = parseInlineTokens(line)
  return nodes
    .map((node) => {
      const safe = escapeHtml(node.value)
      switch (node.type) {
        case 'bold':
          return `<strong>${safe}</strong>`
        case 'italic':
          return `<em>${safe}</em>`
        case 'highlight':
          return `<mark data-bz-fmt="highlight" style="background: color-mix(in srgb, ${accent} 24%, transparent); color: inherit; border-radius: 4px; padding: 0 3px;">${safe}</mark>`
        case 'vocab':
          return `<span data-bz-fmt="vocab" style="border-bottom: 2px dotted ${accent}; color: ${accent}; font-weight: 600; padding: 0 2px;">${safe}</span>`
        default:
          return safe
      }
    })
    .join('')
}

/**
 * Converts Bookzi stored markup string into sanitized semantic HTML for
 * true WYSIWYG editing inside contentEditable.
 */
export function inlineMarkupToHtml(source: string, accent: string = '#b8860b'): string {
  const blocks = parseFormattedBlocks(source)
  if (blocks.length === 0) {
    return '<p><br></p>'
  }

  const safeAccent = sanitizeCssAccent(accent)

  return blocks
    .map((block) => {
      if (block.type === 'heading') {
        const size = block.level === 1 ? '1.35em' : block.level === 3 ? '1.12em' : '1.25em'
        return `<h2 data-bz-block="heading" style="color: ${safeAccent}; font-weight: 700; font-size: ${size}; line-height: 1.35; margin: 0.35em 0;">${inlineTokensToHtml(block.text, safeAccent)}</h2>`
      }
      if (block.type === 'quote') {
        const inner = block.text
          .split('\n')
          .map((l) => inlineTokensToHtml(l, safeAccent))
          .join('<br>')
        return `<blockquote data-bz-block="quote" style="border-inline-start: 3px solid ${safeAccent}; padding-inline-start: 0.85rem; margin: 0.4em 0; opacity: 0.9; font-style: italic;">${inner}</blockquote>`
      }
      const inner = block.text
        .split('\n')
        .map((l) => inlineTokensToHtml(l, safeAccent))
        .join('<br>')
      return `<p style="margin: 0;">${inner}</p>`
    })
    .join('')
}

function serializeInlineChildren(
  node: Node,
  activeMarks: { bold?: boolean; italic?: boolean; highlight?: boolean; vocab?: boolean } = {},
): string {
  if (node.nodeType === 3) {
    return (node.textContent || '').replace(/\u00a0/g, ' ')
  }
  if (node.nodeType !== 1) return ''

  const el = node as HTMLElement
  const tag = el.tagName.toUpperCase()
  const fmt = el.getAttribute('data-bz-fmt')

  if (tag === 'BR') return '\n'

  const isHighlight = fmt === 'highlight' || tag === 'MARK'
  const isVocab = fmt === 'vocab'
  const isBold = tag === 'STRONG' || tag === 'B'
  const isItalic = tag === 'EM' || tag === 'I'

  const nextMarks = {
    bold: activeMarks.bold || isBold,
    italic: activeMarks.italic || isItalic,
    highlight: activeMarks.highlight || isHighlight,
    vocab: activeMarks.vocab || isVocab,
  }

  const inner = Array.from(el.childNodes)
    .map((child) => serializeInlineChildren(child, nextMarks))
    .join('')
  if (!inner) return ''

  // Avoid double-wrapping identical nested markers (e.g. ====text==== or [[[[text]]]])
  if (isHighlight && !activeMarks.highlight) {
    return `==${inner}==`
  }
  if (isVocab && !activeMarks.vocab) {
    return `[[${inner}]]`
  }
  if (isBold && !activeMarks.bold) {
    return `**${inner}**`
  }
  if (isItalic && !activeMarks.italic) {
    return `*${inner}*`
  }
  return inner
}

function serializeBlockElement(el: HTMLElement): string {
  const tag = el.tagName.toUpperCase()
  const blockKind = el.getAttribute('data-bz-block')
  const content = Array.from(el.childNodes)
    .map((child) => serializeInlineChildren(child))
    .join('')
    .trim()

  if (!content) return ''

  if (blockKind === 'heading' || tag === 'H1' || tag === 'H2' || tag === 'H3') {
    return `## ${content.replace(/\n+/g, ' ')}`
  }
  if (blockKind === 'quote' || tag === 'BLOCKQUOTE') {
    return content
      .split('\n')
      .map((line) => (line.trim() ? `> ${line.trim()}` : '>'))
      .join('\n')
  }
  return content
}

/**
 * Serializes a contentEditable root element back into Bookzi's lossless
 * plain-string format compatible with Reader storage and server actions.
 */
export function htmlNodeToMarkup(root: HTMLElement): string {
  const blocks: string[] = []
  let inlineBuffer = ''

  const flushInline = () => {
    const cleaned = inlineBuffer.replace(/^\n+|\n+$/g, '').trim()
    if (cleaned) blocks.push(cleaned)
    inlineBuffer = ''
  }

  for (const child of Array.from(root.childNodes)) {
    if (child.nodeType === 3) {
      inlineBuffer += (child.textContent || '').replace(/\u00a0/g, ' ')
      continue
    }
    if (child.nodeType !== 1) continue
    const el = child as HTMLElement
    const tag = el.tagName.toUpperCase()

    if (
      tag === 'P' ||
      tag === 'DIV' ||
      tag === 'H1' ||
      tag === 'H2' ||
      tag === 'H3' ||
      tag === 'BLOCKQUOTE'
    ) {
      flushInline()
      const serialized = serializeBlockElement(el)
      if (serialized) blocks.push(serialized)
    } else {
      inlineBuffer += serializeInlineChildren(el)
    }
  }

  flushInline()
  return blocks.join('\n\n')
}
