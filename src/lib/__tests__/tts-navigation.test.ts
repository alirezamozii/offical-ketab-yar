import { describe, expect, it } from 'vitest';
import { splitIntoChunks } from '@/hooks/use-tts';
import { getActiveWordInParagraph } from '@/components/reader/reader-page-view';
import {
  computeSafeLookahead,
  extractReadablePageBlocks,
  extractSpokenWords,
  inferTTSNavMode,
  locateSelectionInBlocks,
  splitAdaptiveChunks,
} from '@/lib/reader/tts-navigation';

describe('Smart TTS navigation & adaptive buffering', () => {
  it('infers word / phrase / page modes from selection', () => {
    expect(inferTTSNavMode('')).toBe('page');
    expect(inferTTSNavMode('   ')).toBe('page');
    expect(inferTTSNavMode('habits,')).toBe('word');
    expect(inferTTSNavMode('"Atomic"')).toBe('word');
    expect(inferTTSNavMode('atomic habits')).toBe('phrase');
    expect(inferTTSNavMode('Line one.\nLine two.')).toBe('paragraph');
    expect(inferTTSNavMode('one two three four five six seven eight nine')).toBe('paragraph');
  });

  it('extracts clean spoken words without edge punctuation', () => {
    expect(extractSpokenWords('“Changes” — tiny, atomic habits!')).toEqual([
      'Changes',
      'tiny',
      'atomic',
      'habits',
    ]);
  });

  it('splits long text with a fast-start first chunk without dropping words', () => {
    const passage = [
      'First short sentence starts audio right away.',
      'Second sentence keeps the opener fast and natural.',
      'Third sentence adds more body text for steady-state synthesis and buffering across the page.',
      'Fourth sentence continues building out a realistic long paragraph so the splitter must emit multiple chunks cleanly without ever dropping a single word or period.',
      'Fifth sentence finishes the full page cleanly with proper punctuation and rhythm.',
    ].join(' ');

    const chunks = splitAdaptiveChunks(passage, 180, 480, splitIntoChunks);
    expect(chunks.length).toBeGreaterThanOrEqual(2);
    expect(chunks[0].length).toBeLessThanOrEqual(180);
    expect(chunks.join(' ').replace(/\s+/g, ' ')).toBe(passage.replace(/\s+/g, ' '));
  });

  it('computes adaptive safe lookahead window based on latency pressure', () => {
    // Very fast synthesis -> minimal buffer (1)
    expect(
      computeSafeLookahead({
        avgMsPerChar: 3,
        avgRttMs: 250,
        nextChunkChars: 420,
        speed: 1,
        remainingChunks: 5,
      }),
    ).toBe(1);

    // Moderate synthesis -> 2 chunks ahead
    expect(
      computeSafeLookahead({
        avgMsPerChar: 32,
        avgRttMs: 1400,
        nextChunkChars: 350,
        speed: 1,
        remainingChunks: 5,
      }),
    ).toBe(2);

    // Slow synthesis or high speed -> deep 3-chunk safety margin
    expect(
      computeSafeLookahead({
        avgMsPerChar: 55,
        avgRttMs: 2000,
        nextChunkChars: 400,
        speed: 1.5,
        remainingChunks: 5,
      }),
    ).toBe(3);

    // Never exceeds remaining chunks
    expect(
      computeSafeLookahead({
        avgMsPerChar: 55,
        avgRttMs: 2000,
        nextChunkChars: 400,
        speed: 1.5,
        remainingChunks: 1,
      }),
    ).toBe(1);
  });

  it('extracts readable blocks from rich meta.blocks and skips images/dividers', () => {
    const blocks = extractReadablePageBlocks(
      {
        pageNumber: 12,
        items: [{ english: 'fallback', farsi: '', type: 'text' }],
        meta: {
          blocks: [
            { id: 'b0', type: 'heading', level: 2, english: 'Chapter One', farsi: 'فصل اول' },
            { id: 'b1', type: 'image', url: '/x.webp', alt: 'Chart' },
            {
              id: 'b2',
              type: 'paragraph',
              english: 'Tiny changes compound.',
              farsi: 'تغییرات کوچک انباشته می‌شوند.',
            },
            { id: 'b3', type: 'divider', style: 'dots' },
            { id: 'b4', type: 'list', ordered: false, itemsEn: ['Cue', 'Craving'], itemsFa: [] },
          ],
        },
      },
      'english',
    );
    expect(blocks).toEqual([
      { blockId: 'b0', text: 'Chapter One' },
      { blockId: 'b2', text: 'Tiny changes compound.' },
      { blockId: 'b4', text: 'Cue. Craving' },
    ]);

    expect(locateSelectionInBlocks(blocks, 'changes', 'b2')).toEqual({
      paragraphIdx: 1,
      wordCursor: 1,
      blockId: 'b2',
    });
  });

  it('tracks words inside headings and mid-paragraph split chunks', () => {
    const chunkWithHeading = [
      'pieces that hinder you?',
      '',
      'THE TWO-STEP PROCESS TO CHANGING YOUR IDENTITY',
      '',
      'Your identity emerges out of your habits. You are not born with preset beliefs.',
    ].join('\n');

    // Heading word "PROCESS" (4 words before + index 2 -> 6)
    expect(
      getActiveWordInParagraph(
        'THE TWO-STEP PROCESS TO CHANGING YOUR IDENTITY',
        chunkWithHeading,
        6,
      ),
    ).toBe(2);

    // Continuation paragraph after heading (4 + 7 = 11 words before -> index 12 is "identity")
    expect(
      getActiveWordInParagraph(
        'Your identity emerges out of your habits. You are not born with preset beliefs. Every belief is learned.',
        chunkWithHeading,
        12,
      ),
    ).toBe(1);

    // Short 2-word heading on its own line
    expect(
      getActiveWordInParagraph('Chapter One', 'Ending line.\n\nChapter One\n\nStarts here.', 3),
    ).toBe(1);
  });
});
