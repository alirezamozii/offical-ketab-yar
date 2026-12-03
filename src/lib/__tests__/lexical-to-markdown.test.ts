import { describe, expect, it } from 'vitest'
import { lexicalToMarkdown } from '../lexical-to-markdown'

describe('lexicalToMarkdown', () => {
  it('passes plain markdown through untouched', () => {
    const md = '# عنوان\n\nیک پاراگراف **مهم**.'
    expect(lexicalToMarkdown(md)).toBe(md)
  })

  it('converts a serialized Lexical JSON document into Markdown', () => {
    const lexicalDoc = {
      root: {
        type: 'root',
        children: [
          {
            type: 'heading',
            tag: 'h2',
            children: [{ type: 'text', text: 'چرا مطالعه دوزبانه مؤثر است؟', format: 0 }],
          },
          {
            type: 'paragraph',
            children: [
              { type: 'text', text: 'یادگیری با ', format: 0 },
              { type: 'text', text: 'داستان', format: 1 },
              { type: 'text', text: ' و ', format: 0 },
              { type: 'text', text: 'تکرار', format: 2 },
              { type: 'text', text: ' ماندگارتر است.', format: 0 },
            ],
          },
          {
            type: 'quote',
            children: [
              {
                type: 'paragraph',
                children: [{ type: 'text', text: 'کتاب بهترین معلم است.', format: 0 }],
              },
            ],
          },
          {
            type: 'list',
            listType: 'bullet',
            children: [
              { type: 'listitem', children: [{ type: 'text', text: 'واژگان در بافت', format: 0 }] },
              { type: 'listitem', children: [{ type: 'text', text: 'تلفظ صوتی', format: 0 }] },
            ],
          },
          {
            type: 'paragraph',
            children: [
              {
                type: 'link',
                fields: { url: 'https://bookzi.ir/library' },
                children: [{ type: 'text', text: 'مشاهده کتابخانه', format: 0 }],
              },
            ],
          },
        ],
      },
    }

    const expected = [
      '## چرا مطالعه دوزبانه مؤثر است؟',
      'یادگیری با **داستان** و *تکرار* ماندگارتر است.',
      '> کتاب بهترین معلم است.',
      '- واژگان در بافت\n- تلفظ صوتی',
      '[مشاهده کتابخانه](https://bookzi.ir/library)',
    ].join('\n\n')

    expect(lexicalToMarkdown(lexicalDoc)).toBe(expected)
    expect(lexicalToMarkdown(JSON.stringify(lexicalDoc))).toBe(expected)
  })

  it('strips unsafe link schemes such as javascript:', () => {
    const doc = {
      root: {
        children: [
          {
            type: 'paragraph',
            children: [
              {
                type: 'link',
                fields: { url: 'javascript:alert(1)' },
                children: [{ type: 'text', text: 'کلیک', format: 0 }],
              },
            ],
          },
        ],
      },
    }
    expect(lexicalToMarkdown(doc)).toBe('کلیک')
  })

  it('handles empty and malformed inputs gracefully', () => {
    expect(lexicalToMarkdown('')).toBe('')
    expect(lexicalToMarkdown(null)).toBe('')
    expect(lexicalToMarkdown('{"root": broken')).toBe('{"root": broken')
  })
})
