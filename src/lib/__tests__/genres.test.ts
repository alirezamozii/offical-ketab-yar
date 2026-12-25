import { describe, expect, it } from 'vitest';
import { aggregateGenresFromBooks, getGenreLabelFa } from '@/lib/genres';

describe('getGenreLabelFa', () => {
  it('maps English genres to clean Persian labels', () => {
    expect(getGenreLabelFa('Classic Literature')).toBe('ادبیات کلاسیک');
    expect(getGenreLabelFa('Fiction')).toBe('داستان و رمان');
    expect(getGenreLabelFa('Self-Help')).toBe('خودیاری و توسعه فردی');
    expect(getGenreLabelFa('Psychology')).toBe('روانشناسی');
    expect(getGenreLabelFa('Business')).toBe('کسب‌وکار و مدیریت');
    expect(getGenreLabelFa('Tragedy')).toBe('تراژدی');
  });

  it('preserves Persian genres and falls back cleanly for unknown tags', () => {
    expect(getGenreLabelFa('رمان اجتماعی')).toBe('رمان اجتماعی');
    expect(getGenreLabelFa('  Microhistory  ')).toBe('Microhistory');
    expect(getGenreLabelFa('   ')).toBe('');
  });
});

describe('aggregateGenresFromBooks', () => {
  it('derives genres strictly from the provided books sorted by count then views', () => {
    const books = [
      { genres: '["Fiction","Mystery"]', viewCount: 10 },
      { genres: ['Fiction', 'Drama'], viewCount: 50 },
      { genres: ['Drama'], viewCount: 5 },
    ];

    expect(aggregateGenresFromBooks(books, 'count')).toEqual([
      { name: 'Fiction', count: 2, views: 60 },
      { name: 'Drama', count: 2, views: 55 },
      { name: 'Mystery', count: 1, views: 10 },
    ]);

    expect(aggregateGenresFromBooks(books, 'views')).toEqual([
      { name: 'Fiction', count: 2, views: 60 },
      { name: 'Drama', count: 2, views: 55 },
      { name: 'Mystery', count: 1, views: 10 },
    ]);
  });

  it('returns an empty array when no books or genres exist', () => {
    expect(aggregateGenresFromBooks([])).toEqual([]);
    expect(aggregateGenresFromBooks([{ genres: '[]', viewCount: 20 }])).toEqual([]);
  });
});
