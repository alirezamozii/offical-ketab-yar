import { describe, it, expect } from 'vitest'
import { tokenize, joinTokens } from '@/components/vocabulary/sentence-game-client'

describe('sentence game pure tokenization helpers', () => {
  it('strips punctuation and splits whitespace cleanly', () => {
    expect(tokenize('"Hello, world!" she said.')).toEqual(['Hello', 'world', 'she', 'said'])
    expect(tokenize("Don't wait — hurry; now (today).")).toEqual([
      'Don',
      't',
      'wait',
      'hurry',
      'now',
      'today',
    ])
    expect(tokenize('')).toEqual([])
  })

  it('joins tokens lowercased for case-insensitive answer comparison', () => {
    const tokens = tokenize('Alice fell down the rabbit-hole.')
    expect(joinTokens(tokens)).toBe('alice fell down the rabbit hole')
  })
})
