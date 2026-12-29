import { describe, expect, it } from 'vitest'
import {
  computeContextSheetLayout,
  extractContextImagesFromPages,
} from '@/lib/reader/image-context-clipboard'
import { buildEpubBatchAiPrompt } from '@/payload/prompts/ai-prompts'

describe('extractContextImagesFromPages', () => {
  it('extracts only visual figures/diagrams and skips logos and dividers', () => {
    const pages = [
      {
        pageNumber: 3,
        meta: {
          version: 1,
          blocks: [
            {
              id: 'b-logo',
              type: 'image',
              url: '/logo.png',
              alt: 'Publisher logo',
              presentation: 'logo',
              hasLightBg: true,
              isMonochrome: true,
            },
            {
              id: 'b-fig1',
              type: 'image',
              url: '/uploads/fig1.png',
              alt: 'Plateau of Latent Potential',
              figureLabel: 'FIGURE 1',
              captionEn: 'Small habits compound over time.',
              presentation: 'diagram',
              hasLightBg: true,
              isMonochrome: true,
              width: 900,
              height: 600,
            },
            {
              id: 'b-div',
              type: 'image',
              url: '/divider.png',
              alt: '',
              presentation: 'divider',
              hasLightBg: false,
              isMonochrome: true,
            },
          ],
        },
      },
      {
        pageNumber: 4,
        meta: {
          version: 1,
          blocks: [
            {
              id: 'b-photo',
              type: 'image',
              url: '/uploads/photo.jpg',
              alt: 'British Cycling Team',
              presentation: 'photo',
              hasLightBg: false,
              isMonochrome: false,
            },
          ],
        },
      },
    ]

    const extracted = extractContextImagesFromPages(pages)
    expect(extracted).toHaveLength(2)
    expect(extracted[0]).toMatchObject({
      pageNumber: 3,
      blockId: 'b-fig1',
      url: '/uploads/fig1.png',
      label: 'FIGURE 1',
      captionEn: 'Small habits compound over time.',
    })
    expect(extracted[1]).toMatchObject({
      pageNumber: 4,
      blockId: 'b-photo',
      url: '/uploads/photo.jpg',
      label: 'British Cycling Team',
    })
  })
})

describe('computeContextSheetLayout', () => {
  it('uses single-column stack for compact batches and switches to two columns for tall stacks', () => {
    const compact = computeContextSheetLayout([
      { width: 800, height: 500 },
      { width: 600, height: 400 },
    ])
    expect(compact.columns).toBe(1)
    expect(compact.items).toHaveLength(2)
    expect(compact.items[1].y).toBeGreaterThan(compact.items[0].y)

    const tallBatch = Array.from({ length: 16 }, () => ({ width: 900, height: 900 }))
    const grid = computeContextSheetLayout(tallBatch, { maxCanvasHeight: 5000 })
    expect(grid.columns).toBe(2)
    expect(grid.items).toHaveLength(16)
    expect(grid.items[1].y).toBe(grid.items[0].y)
    expect(grid.items[1].x).toBeGreaterThan(grid.items[0].x)
  })
})

describe('buildEpubBatchAiPrompt visual context guidance', () => {
  it('mentions labeled attached images when selected pages include figure blocks', () => {
    const prompt = buildEpubBatchAiPrompt(
      [
        {
          pageNumber: 7,
          english: 'Look at the chart below.',
          meta: {
            version: 1,
            blocks: [
              {
                id: 'c02-b001',
                type: 'image',
                url: '/uploads/chart.png',
                alt: 'Compounding curve',
                presentation: 'diagram',
                hasLightBg: true,
                isMonochrome: true,
                ocrLines: [{ text: 'TIME', x: 50, y: 90, w: 12, h: 5, words: [] }],
              },
            ],
          },
        },
      ],
      { bookTitle: 'Atomic Habits', includeRules: true },
    )

    expect(prompt).toContain('Page <pageNumber> | <blockId>')
    expect(prompt).toContain('c02-b001')
  })
})
