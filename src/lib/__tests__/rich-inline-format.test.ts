import { describe, expect, it } from 'vitest'
import {
  detectBlockPrefix,
  escapeHtml,
  inlineMarkupToHtml,
  parseFormattedBlocks,
  parseInlineTokens,
  stripInlineMarkup,
} from '@/lib/reader/rich-inline-format'

describe('rich-inline-format', () => {
  it('parses bold, italic, highlight, and vocab tokens safely', () => {
    const nodes = parseInlineTokens(
      'This is **bold**, *italic*, ==bright==, and [[lexicon]].',
    )
    expect(nodes).toEqual([
      { type: 'text', value: 'This is ' },
      { type: 'bold', value: 'bold' },
      { type: 'text', value: ', ' },
      { type: 'italic', value: 'italic' },
      { type: 'text', value: ', ' },
      { type: 'highlight', value: 'bright', color: 'gold' },
      { type: 'text', value: ', and ' },
      { type: 'vocab', value: 'lexicon' },
      { type: 'text', value: '.' },
    ])
  })

  it('escapes HTML tags to prevent injection', () => {
    expect(escapeHtml('<script>alert("x")</script>')).toBe(
      '&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;',
    )
    const html = inlineMarkupToHtml('**<b>bad</b>** and <img src=x onerror=alert(1)>', '#b8860b')
    expect(html).not.toContain('<script>')
    expect(html).not.toContain('<img ')
    expect(html).toContain('<strong>&lt;b&gt;bad&lt;/b&gt;</strong>')
  })

  it('renders heading, quote, highlight, and vocab markup cleanly without raw delimiters', () => {
    const html = inlineMarkupToHtml(
      '## Chapter One\n\n> A **wise** ==note==\n\nWord [[ephemeral]].',
      '#b8860b',
    )
    expect(html).toContain('<h2 data-bz-block="heading"')
    expect(html).toContain('<blockquote data-bz-block="quote"')
    expect(html).toContain('<strong>wise</strong>')
    expect(html).toContain('<mark data-bz-fmt="highlight"')
    expect(html).toContain('<span data-bz-fmt="vocab"')
    expect(html).not.toContain('**')
    expect(html).not.toContain('==')
    expect(html).not.toContain('[[')
  })

  it('parses formatted blocks and detects block prefixes consistently for Read and Edit modes', () => {
    const blocks = parseFormattedBlocks('### Subheading\n\n> Quote line\n\nNormal text.')
    expect(blocks).toEqual([
      { type: 'heading', level: 3, text: 'Subheading' },
      { type: 'quote', text: 'Quote line' },
      { type: 'paragraph', text: 'Normal text.' },
    ])
    expect(detectBlockPrefix('## Heading Two')).toEqual({
      kind: 'heading',
      level: 2,
      text: 'Heading Two',
    })
    expect(detectBlockPrefix('> First line\n> Second line')).toEqual({
      kind: 'quote',
      text: 'First line\nSecond line',
    })
    expect(detectBlockPrefix('Plain line')).toEqual({
      kind: 'paragraph',
      text: 'Plain line',
    })
  })

  it('strips inline formatting markers for plain-text comparison', () => {
    expect(stripInlineMarkup('## Title\n> **Bold** ==hi== [[word]] *it*')).toBe(
      'Title\nBold hi word it',
    )
  })
})
