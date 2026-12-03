/**
 * Converts Payload CMS Lexical serialized editor JSON into clean Markdown so
 * `react-markdown` renders rich blog posts cleanly while passing legacy plain
 * Markdown strings through untouched.
 */

interface LexicalNode {
  type?: string
  text?: string
  format?: number | string
  tag?: string
  listType?: string
  start?: number
  url?: string
  fields?: {
    url?: string
    alt?: string
  }
  value?: {
    url?: string
    alt?: string
    filename?: string
  }
  language?: string
  children?: LexicalNode[]
}

interface LexicalDocument {
  root?: LexicalNode
}

// Lexical text node bitmask flags
const FORMAT_BOLD = 1
const FORMAT_ITALIC = 2
const FORMAT_STRIKETHROUGH = 4
const FORMAT_CODE = 16

function formatInlineText(text: string, format: number | string | undefined): string {
  if (!text) return ''
  const mask = typeof format === 'number' ? format : 0
  if (mask === 0) return text

  // Preserve leading/trailing whitespace outside emphasis markers for valid Markdown
  const leading = text.match(/^\s*/)?.[0] ?? ''
  const trailing = text.match(/\s*$/)?.[0] ?? ''
  const core = text.slice(leading.length, text.length - trailing.length)
  if (!core) return text

  let out = core
  if (mask & FORMAT_CODE) {
    out = out.includes('`') ? `\`\` ${out} \`\`` : `\`${out}\``
  } else {
    if (mask & FORMAT_STRIKETHROUGH) out = `~~${out}~~`
    if (mask & FORMAT_ITALIC) out = `*${out}*`
    if (mask & FORMAT_BOLD) out = `**${out}**`
  }

  return `${leading}${out}${trailing}`
}

function renderInline(nodes: LexicalNode[] | undefined): string {
  if (!Array.isArray(nodes) || nodes.length === 0) return ''

  return nodes
    .map((node) => {
      if (!node || typeof node !== 'object') return ''

      switch (node.type) {
        case 'text':
          return formatInlineText(node.text ?? '', node.format)
        case 'linebreak':
          return '  \n'
        case 'tab':
          return '\t'
        case 'link':
        case 'autolink': {
          const href = node.fields?.url || node.url || ''
          const label = renderInline(node.children).trim() || href
          if (!href) return label
          // Only emit safe link schemes
          if (!/^(https?:\/\/|\/|#|mailto:)/i.test(href)) return label
          return `[${label}](${href})`
        }
        default:
          if (Array.isArray(node.children)) {
            return renderInline(node.children)
          }
          return typeof node.text === 'string' ? node.text : ''
      }
    })
    .join('')
}

function renderListItems(items: LexicalNode[], ordered: boolean, start: number, depth: number): string {
  const indent = '  '.repeat(depth)
  let index = start

  return items
    .map((item) => {
      if (!item || typeof item !== 'object') return ''
      const children = Array.isArray(item.children) ? item.children : []
      const inlineParts: string[] = []
      const nestedLists: string[] = []

      for (const child of children) {
        if (child.type === 'list') {
          const isChildOrdered = child.listType === 'number'
          nestedLists.push(
            renderListItems(
              Array.isArray(child.children) ? child.children : [],
              isChildOrdered,
              child.start ?? 1,
              depth + 1,
            ),
          )
        } else if (child.type === 'paragraph') {
          inlineParts.push(renderInline(child.children))
        } else {
          inlineParts.push(renderInline([child]))
        }
      }

      const prefix = ordered ? `${index++}. ` : '- '
      const line = `${indent}${prefix}${inlineParts.join('').trim()}`
      return nestedLists.length > 0 ? `${line}\n${nestedLists.join('\n')}` : line
    })
    .filter(Boolean)
    .join('\n')
}

function renderBlock(node: LexicalNode): string {
  if (!node || typeof node !== 'object') return ''

  switch (node.type) {
    case 'paragraph':
      return renderInline(node.children).trim()
    case 'heading': {
      const levelNum = Number(String(node.tag || 'h2').replace(/^h/i, ''))
      const level = Number.isFinite(levelNum) && levelNum >= 1 && levelNum <= 6 ? levelNum : 2
      const text = renderInline(node.children).trim()
      return text ? `${'#'.repeat(level)} ${text}` : ''
    }
    case 'quote': {
      const inner = Array.isArray(node.children)
        ? node.children
            .map((child) =>
              child.type === 'paragraph' ? renderInline(child.children) : renderInline([child]),
            )
            .join('\n')
        : ''
      const trimmed = inner.trim()
      if (!trimmed) return ''
      return trimmed
        .split('\n')
        .map((line) => `> ${line}`)
        .join('\n')
    }
    case 'list': {
      const ordered = node.listType === 'number'
      return renderListItems(Array.isArray(node.children) ? node.children : [], ordered, node.start ?? 1, 0)
    }
    case 'code': {
      const lang = typeof node.language === 'string' ? node.language.trim() : ''
      const code = Array.isArray(node.children)
        ? node.children.map((c) => (c.type === 'linebreak' ? '\n' : c.text ?? '')).join('')
        : ''
      return `\`\`\`${lang}\n${code}\n\`\`\``
    }
    case 'horizontalrule':
      return '---'
    case 'upload': {
      const url = node.value?.url || node.fields?.url || ''
      if (!url || !/^(https?:\/\/|\/)/i.test(url)) return ''
      const alt = (node.fields?.alt || node.value?.alt || node.value?.filename || '').replace(/[[\]]/g, '')
      return `![${alt}](${url})`
    }
    default: {
      if (Array.isArray(node.children)) {
        return node.children.map(renderBlock).filter(Boolean).join('\n\n')
      }
      return typeof node.text === 'string' ? node.text.trim() : ''
    }
  }
}

export function lexicalObjectToMarkdown(doc: unknown): string {
  if (!doc || typeof doc !== 'object') return ''
  const root = (doc as LexicalDocument).root
  if (!root || !Array.isArray(root.children)) return ''
  return root.children.map(renderBlock).filter(Boolean).join('\n\n')
}

/**
 * Accepts either a plain Markdown string, a stringified Lexical JSON document,
 * or an in-memory Lexical object, and always returns clean Markdown.
 */
export function lexicalToMarkdown(raw: unknown): string {
  if (!raw) return ''
  if (typeof raw === 'object') {
    return lexicalObjectToMarkdown(raw)
  }
  if (typeof raw !== 'string') return ''

  const trimmed = raw.trim()
  if (trimmed.startsWith('{') && trimmed.includes('"root"')) {
    try {
      const parsed = JSON.parse(trimmed) as LexicalDocument
      if (parsed && typeof parsed === 'object' && parsed.root && Array.isArray(parsed.root.children)) {
        return lexicalObjectToMarkdown(parsed)
      }
    } catch {
      // Not valid Lexical JSON — fall through and treat as Markdown text
    }
  }

  return raw
}
