import { describe, it, expect } from 'vitest'
import fs from 'fs'
import zlib from 'zlib'

import { parseEpubBuffer, parseZipBuffer } from '@/lib/epub-parser'
import {
  EPUB_BATCH_TRANSLATE_PROMPT,
  buildEpubBatchAiPrompt,
} from '@/payload/prompts/ai-prompts'

function buildSyntheticZip(
  files: Array<{ name: string; content: string; useDataDescriptor?: boolean; deflate?: boolean }>,
): Buffer {
  const localParts: Buffer[] = []
  const cdParts: Buffer[] = []
  let offset = 0

  for (const file of files) {
    const nameBuf = Buffer.from(file.name, 'utf8')
    const rawBuf = Buffer.from(file.content, 'utf8')
    const compressedBuf = file.deflate ? zlib.deflateRawSync(rawBuf) : rawBuf
    const method = file.deflate ? 8 : 0
    const flags = file.useDataDescriptor ? 0x0008 : 0x0000

    const localHeader = Buffer.alloc(30)
    localHeader.writeUInt32LE(0x04034b50, 0)
    localHeader.writeUInt16LE(20, 4)
    localHeader.writeUInt16LE(flags, 6)
    localHeader.writeUInt16LE(method, 8)
    // Intentionally write 0 sizes in local header when using Data Descriptor
    localHeader.writeUInt32LE(file.useDataDescriptor ? 0 : compressedBuf.length, 18)
    localHeader.writeUInt32LE(file.useDataDescriptor ? 0 : rawBuf.length, 22)
    localHeader.writeUInt16LE(nameBuf.length, 26)
    localHeader.writeUInt16LE(0, 28)

    const ddBuf = file.useDataDescriptor ? Buffer.alloc(16) : Buffer.alloc(0)
    if (file.useDataDescriptor) {
      ddBuf.writeUInt32LE(0x08074b50, 0)
      ddBuf.writeUInt32LE(0, 4)
      ddBuf.writeUInt32LE(compressedBuf.length, 8)
      ddBuf.writeUInt32LE(rawBuf.length, 12)
    }

    const cdHeader = Buffer.alloc(46)
    cdHeader.writeUInt32LE(0x02014b50, 0)
    cdHeader.writeUInt16LE(20, 4)
    cdHeader.writeUInt16LE(20, 6)
    cdHeader.writeUInt16LE(flags, 8)
    cdHeader.writeUInt16LE(method, 10)
    cdHeader.writeUInt32LE(compressedBuf.length, 20)
    cdHeader.writeUInt32LE(rawBuf.length, 24)
    cdHeader.writeUInt16LE(nameBuf.length, 28)
    cdHeader.writeUInt16LE(0, 30)
    cdHeader.writeUInt16LE(0, 32)
    cdHeader.writeUInt32LE(offset, 42)

    localParts.push(localHeader, nameBuf, compressedBuf, ddBuf)
    cdParts.push(cdHeader, nameBuf)
    offset += localHeader.length + nameBuf.length + compressedBuf.length + ddBuf.length
  }

  const cdBuffer = Buffer.concat(cdParts)
  const eocd = Buffer.alloc(22)
  eocd.writeUInt32LE(0x06054b50, 0)
  eocd.writeUInt16LE(files.length, 8)
  eocd.writeUInt16LE(files.length, 10)
  eocd.writeUInt32LE(cdBuffer.length, 12)
  eocd.writeUInt32LE(offset, 16)
  eocd.writeUInt16LE(0, 20)

  return Buffer.concat([...localParts, cdBuffer, eocd])
}

describe('EPUB Studio & Batch Translation System', () => {
  it('should verify EPUB_BATCH_TRANSLATE_PROMPT definition', () => {
    expect(EPUB_BATCH_TRANSLATE_PROMPT.id).toBe('epub-batch')
    expect(EPUB_BATCH_TRANSLATE_PROMPT.systemPrompt).toContain('Direct Autonomous Mode')
    expect(EPUB_BATCH_TRANSLATE_PROMPT.sampleJson.pages[0].pageNumber).toBe(1)
    expect(EPUB_BATCH_TRANSLATE_PROMPT.sampleJson.pages[0].fa).toBeTruthy()
  })

  it('should build a complete dynamic AI prompt without interactive chatter', () => {
    const mockPages = [
      {
        pageNumber: 1,
        english: 'Mr. Dursley was the director of a firm called Grunnings.\n\nHe was a big, beefy man.',
      },
      {
        pageNumber: 2,
        english: 'Mrs. Dursley was thin and blonde.',
      },
    ]

    const prompt = buildEpubBatchAiPrompt(mockPages, {
      bookTitle: "Harry Potter and the Philosopher's Stone",
      chapterTitle: 'Chapter 1: The Boy Who Lived',
      includeRules: true,
    })

    expect(prompt).toContain("Harry Potter and the Philosopher's Stone")
    expect(prompt).toContain('Chapter 1: The Boy Who Lived')
    expect(prompt).toContain('قالب الزامی خروجی')
    expect(prompt).toContain('Mr. Dursley was the director')
    expect(prompt).toContain('Mrs. Dursley was thin and blonde')
  })

  it('parses Data-Descriptor ZIPs via Central Directory and handles root OPF + numeric entities', () => {
    const zip = buildSyntheticZip([
      {
        name: 'META-INF/container.xml',
        content: `<?xml version="1.0"?><container><rootfiles><rootfile full-path="content.opf"/></rootfiles></container>`,
        useDataDescriptor: true,
        deflate: true,
      },
      {
        name: 'content.opf',
        content: `<?xml version="1.0"?>
          <package>
            <metadata><dc:title>Test Story</dc:title><dc:creator>Ada Lovelace</dc:creator></metadata>
            <manifest><item id="ch1" href="chapter1.xhtml"/></manifest>
            <spine><itemref idref="ch1"/></spine>
          </package>`,
        useDataDescriptor: true,
        deflate: true,
      },
      {
        name: 'chapter1.xhtml',
        content: `<html><body><h1>Chapter One</h1><p>Hello &#x201C;World&#x201D;&#8212;from root OPF.</p></body></html>`,
        useDataDescriptor: true,
        deflate: true,
      },
    ])

    const parsed = parseEpubBuffer(zip)
    expect(parsed.title).toBe('Test Story')
    expect(parsed.author.name).toBe('Ada Lovelace')
    expect(parsed.chapters).toHaveLength(1)
    expect(parsed.chapters[0].title).toBe('Chapter One')
    expect(parsed.pages[0].english).toContain('“World”—from root OPF.')
    expect(parsed.pages[0].farsi).toBe('')
  })

  it('safely handles truncated or corrupt ZIP buffers without throwing RangeError', () => {
    const truncated = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00, 0x00, 0x00, 0x08, 0x00])
    expect(() => parseZipBuffer(truncated)).not.toThrow()
    expect(parseZipBuffer(truncated).size).toBe(0)

    const badLocalSizes = Buffer.alloc(40)
    badLocalSizes.writeUInt32LE(0x04034b50, 0)
    badLocalSizes.writeUInt32LE(999999, 18) // exceeds buffer
    badLocalSizes.writeUInt16LE(50, 26)
    expect(() => parseZipBuffer(badLocalSizes)).not.toThrow()
    expect(parseZipBuffer(badLocalSizes).size).toBe(0)
  })

  it('should parse actual Harry Potter EPUB archive if present', () => {
    const testEpubPath =
      'C:/Users/Mozi.DESKTOP-0CR3HGN/Downloads/Harry Potter and the Philosophers Stone 1 (J. K. Rowling) (z-library.sk, 1lib.sk, z-lib.sk).epub'

    if (fs.existsSync(testEpubPath)) {
      const buffer = fs.readFileSync(testEpubPath)
      const parsed = parseEpubBuffer(buffer, 220)

      expect(parsed.title).toContain('Harry Potter')
      expect(parsed.author.name).toContain('Rowling')
      expect(parsed.chapters.length).toBe(17)
      expect(parsed.totalPages).toBeGreaterThan(300)
      expect(parsed.pages[0].english).toBeTruthy()
      expect(parsed.pages[0].pageNumber).toBe(1)
    }
  })
})

