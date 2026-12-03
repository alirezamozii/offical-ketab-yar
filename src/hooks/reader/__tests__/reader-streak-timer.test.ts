import { describe, expect, it } from 'vitest'
import { computeStreaks } from '@/hooks/reader/use-reading-streak'
import { formatSessionTime } from '@/hooks/reader/use-reading-session-timer'

describe('computeStreaks', () => {
  it('counts consecutive active days accurately across month boundaries', () => {
    const res = computeStreaks(
      ['2026-11-29', '2026-11-30', '2026-12-01'],
      '2026-12-01',
    )
    expect(res).toEqual({ current: 3, longest: 3 })
  })

  it('keeps streak alive when yesterday was active even if today is not yet recorded', () => {
    const res = computeStreaks(
      ['2026-11-28', '2026-11-29', '2026-11-30'],
      '2026-12-01',
    )
    expect(res).toEqual({ current: 3, longest: 3 })
  })

  it('resets current streak to 0 when both today and yesterday were missed', () => {
    const res = computeStreaks(
      ['2026-11-27', '2026-11-28', '2026-11-29'],
      '2026-12-01',
    )
    expect(res).toEqual({ current: 0, longest: 3 })
  })

  it('handles DST transition dates cleanly without off-by-one drift', () => {
    const res = computeStreaks(
      ['2026-03-07', '2026-03-08', '2026-03-09', '2026-03-10'],
      '2026-03-10',
    )
    expect(res).toEqual({ current: 4, longest: 4 })
  })
})

describe('formatSessionTime', () => {
  it('formats sub-minute durations with Persian digits and zero padding', () => {
    expect(formatSessionTime(0)).toBe('۰:۰۰')
    expect(formatSessionTime(5)).toBe('۰:۰۵')
    expect(formatSessionTime(59)).toBe('۰:۵۹')
  })

  it('formats minutes and hours cleanly with Persian digits', () => {
    expect(formatSessionTime(65)).toBe('۱:۰۵')
    expect(formatSessionTime(3661)).toBe('۱:۰۱:۰۱')
  })

  it('clamps negative and non-finite numbers safely', () => {
    expect(formatSessionTime(-10)).toBe('۰:۰۰')
    expect(formatSessionTime(Number.NaN)).toBe('۰:۰۰')
  })
})
