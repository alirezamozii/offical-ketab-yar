import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ChaptersPanel } from '@/components/reader/chapters-panel';
import type { ReaderBook, ReaderBookmark } from '@/lib/reader/types';

function makeBook(): ReaderBook {
  return {
    slug: 'of-mice-and-men',
    title: 'Of Mice and Men',
    author: 'John Steinbeck',
    chapters: [
      {
        id: 'ch-1',
        title: 'Chapter 1: The Salinas River',
        titleFa: 'فصل اول: رود سالیناس',
        slug: 'chapter-1',
        order: 1,
        startPage: 1,
      },
      {
        id: 'ch-2',
        title: 'Chapter 2: The Bunk House',
        titleFa: 'فصل دوم: خوابگاه کارگران',
        slug: 'chapter-2',
        order: 2,
        startPage: 4,
      },
    ],
    pages: [
      {
        pageNumber: 1,
        items: [{ type: 'heading', english: 'Chapter 1: The Salinas River', farsi: 'فصل اول' }],
      },
      {
        pageNumber: 2,
        items: [{ type: 'text', english: 'A few miles south of Soledad.', farsi: 'چند مایل...' }],
      },
      {
        pageNumber: 3,
        items: [{ type: 'text', english: 'The water is warm too.', farsi: 'آب گرم است.' }],
      },
      {
        pageNumber: 4,
        items: [{ type: 'heading', english: 'Chapter 2: The Bunk House', farsi: 'فصل دوم' }],
      },
      {
        pageNumber: 5,
        items: [
          {
            type: 'text',
            english: 'The bunkhouse was a long rectangular building.',
            farsi: 'خوابگاه...',
          },
        ],
      },
    ],
  };
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('ChaptersPanel', () => {
  it('renders all chapters collapsed by default with titles, page ranges, and counts', () => {
    const onJumpToPage = vi.fn();
    render(
      <ChaptersPanel
        book={makeBook()}
        currentPage={1}
        theme="sepia"
        open={true}
        onClose={vi.fn()}
        onJumpToPage={onJumpToPage}
      />,
    );

    const ch1Btn = screen.getByRole('button', { name: /Chapter 1: The Salinas River/ });
    const ch2Btn = screen.getByRole('button', { name: /Chapter 2: The Bunk House/ });

    expect(ch1Btn).toHaveAttribute('aria-expanded', 'false');
    expect(ch2Btn).toHaveAttribute('aria-expanded', 'false');
    expect(ch1Btn).toHaveAttribute('aria-current', 'true');
    expect(ch2Btn).not.toHaveAttribute('aria-current');

    // Chapter Persian titles, page ranges, and counts are visible while collapsed
    expect(screen.getByText('فصل اول: رود سالیناس')).toBeInTheDocument();
    expect(screen.getByText('ص ۱–۳')).toBeInTheDocument();
    expect(screen.getByText('۳ صفحه')).toBeInTheDocument();

    expect(screen.getByText('فصل دوم: خوابگاه کارگران')).toBeInTheDocument();
    expect(screen.getByText('ص ۴–۵')).toBeInTheDocument();
    expect(screen.getByText('۲ صفحه')).toBeInTheDocument();

    // Individual page rows must NOT be rendered while collapsed
    expect(screen.queryByRole('button', { name: /صفحه ۲:/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /صفحه ۵:/ })).toBeNull();
    expect(onJumpToPage).not.toHaveBeenCalled();
  });

  it('toggles a chapter open and closed on header click and navigates on page click', () => {
    const onJumpToPage = vi.fn();
    const onToggleBookmark = vi.fn();
    const bookmarks: ReaderBookmark[] = [
      { id: 'bm-1', page: 2, label: 'The water is warm too.', timestamp: 1000 },
    ];

    render(
      <ChaptersPanel
        book={makeBook()}
        currentPage={1}
        bookmarks={bookmarks}
        theme="dark"
        open={true}
        onClose={vi.fn()}
        onJumpToPage={onJumpToPage}
        onToggleBookmark={onToggleBookmark}
      />,
    );

    const ch1Btn = screen.getByRole('button', { name: /Chapter 1: The Salinas River/ });
    const ch2Btn = screen.getByRole('button', { name: /Chapter 2: The Bunk House/ });

    // Expand chapter 1
    fireEvent.click(ch1Btn);
    expect(ch1Btn).toHaveAttribute('aria-expanded', 'true');
    expect(ch2Btn).toHaveAttribute('aria-expanded', 'false');
    expect(onJumpToPage).not.toHaveBeenCalled();

    // Chapter 1 pages appear in its region; chapter 2 pages remain hidden
    const ch1Region = screen.getByRole('region', { name: /Chapter 1: The Salinas River/ });
    expect(within(ch1Region).getByRole('button', { name: /صفحه ۱:/ })).toBeInTheDocument();
    expect(within(ch1Region).getByRole('button', { name: /صفحه ۲:/ })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(within(ch1Region).getByText(/نشان‌شده/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /صفحه ۵:/ })).toBeNull();

    // Bookmark button inside expanded chapter works cleanly
    const removeBookmarkBtn = within(ch1Region).getByRole('button', { name: 'حذف نشان صفحه ۳' });
    expect(removeBookmarkBtn).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(removeBookmarkBtn);
    expect(onToggleBookmark).toHaveBeenCalledWith(2);

    // Clicking a page navigates to that page index
    fireEvent.click(within(ch1Region).getByRole('button', { name: /صفحه ۳:/ }));
    expect(onJumpToPage).toHaveBeenCalledWith(2);

    // Clicking chapter 1 header again collapses it
    fireEvent.click(ch1Btn);
    expect(ch1Btn).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('button', { name: /صفحه ۲:/ })).toBeNull();
  });

  it('resets expanded chapters back to collapsed when reopened', () => {
    const book = makeBook();
    const { rerender } = render(
      <ChaptersPanel
        book={book}
        currentPage={0}
        theme="light"
        open={true}
        onClose={vi.fn()}
        onJumpToPage={vi.fn()}
      />,
    );

    const ch1Btn = screen.getByRole('button', { name: /Chapter 1: The Salinas River/ });
    fireEvent.click(ch1Btn);
    expect(ch1Btn).toHaveAttribute('aria-expanded', 'true');

    rerender(
      <ChaptersPanel
        book={book}
        currentPage={0}
        theme="light"
        open={false}
        onClose={vi.fn()}
        onJumpToPage={vi.fn()}
      />,
    );

    rerender(
      <ChaptersPanel
        book={book}
        currentPage={0}
        theme="light"
        open={true}
        onClose={vi.fn()}
        onJumpToPage={vi.fn()}
      />,
    );

    expect(screen.getByRole('button', { name: /Chapter 1: The Salinas River/ })).toHaveAttribute(
      'aria-expanded',
      'false',
    );
    expect(screen.queryByRole('button', { name: /صفحه ۲:/ })).toBeNull();
  });

  it('renders flat page list when a book defines no chapters', () => {
    const book = makeBook();
    book.chapters = [];
    const onJumpToPage = vi.fn();

    render(
      <ChaptersPanel
        book={book}
        currentPage={0}
        theme="high-contrast"
        open={true}
        onClose={vi.fn()}
        onJumpToPage={onJumpToPage}
      />,
    );

    const page4Btn = screen.getByRole('button', { name: /صفحه ۴:/ });
    fireEvent.click(page4Btn);
    expect(onJumpToPage).toHaveBeenCalledWith(3);
  });
});
