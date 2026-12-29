import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { BookListItem } from '@/lib/data';
import { LibraryClient } from '@/components/library/library-client';
import { MobileFiltersDrawer } from '@/components/library/mobile-filters-drawer';

const sampleBooks: BookListItem[] = [
  {
    id: 'b1',
    slug: 'book-1',
    title: 'Sample Mystery',
    author: 'Author One',
    description: 'Desc',
    coverFrom: '#000',
    coverTo: '#111',
    coverAccent: '#fff',
    genres: ['Mystery', 'Thriller'],
    level: 'B1',
    rating: 4.2,
    reviewCount: 3,
    viewCount: 120,
    pageCount: 50,
    isPremium: false,
    isPublished: true,
    publishedYear: 2020,
    allowDownload: true,
  },
  {
    id: 'b2',
    slug: 'book-2',
    title: 'Sample Sci-Fi',
    author: 'Author Two',
    description: 'Desc 2',
    coverFrom: '#222',
    coverTo: '#333',
    coverAccent: '#eee',
    genres: ['Mystery'],
    level: 'A2',
    rating: 3.8,
    reviewCount: 1,
    viewCount: 40,
    pageCount: 30,
    isPremium: false,
    isPublished: true,
    publishedYear: 2022,
    allowDownload: true,
  },
];

describe('LibraryClient dynamic genres dropdown', () => {
  it('derives genre dropdown options strictly from actual books without hardcoded fallback genres', () => {
    render(<LibraryClient initial={sampleBooks} />);

    const genreTrigger = screen.getByRole('button', { name: 'فیلتر ژانر' });
    expect(genreTrigger).toBeInTheDocument();

    fireEvent.click(genreTrigger);

    expect(screen.getByRole('button', { name: /معمایی و کارآگاهی/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /هیجان‌انگیز/ })).toBeInTheDocument();

    // Unrelated genres from other books must not appear
    expect(screen.queryByText(/Self-Help|خودیاری/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Classic Literature|ادبیات کلاسیک/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Business|کسب‌وکار/)).not.toBeInTheDocument();
  });

  it('omits the genre dropdown entirely when current books have no genres', () => {
    render(<LibraryClient initial={[]} />);
    expect(screen.queryByRole('button', { name: 'فیلتر ژانر' })).not.toBeInTheDocument();
  });
});

describe('MobileFiltersDrawer RTL mobile layout & dynamic genres', () => {
  it('renders RTL bottom sheet with balanced safe horizontal padding and dynamic genres', () => {
    render(
      <MobileFiltersDrawer
        open={true}
        onOpenChange={vi.fn()}
        activeFiltersCount={0}
        status="all"
        setStatus={vi.fn()}
        minRating={0}
        setMinRating={vi.fn()}
        genre=""
        setGenre={vi.fn()}
        genres={[
          { name: 'Mystery', count: 2, views: 160 },
          { name: 'Thriller', count: 1, views: 120 },
        ]}
        statusOptions={[
          { value: 'all', label: 'همه' },
          { value: 'reading', label: 'در حال مطالعه' },
        ]}
        ratingOptions={[{ value: 0, label: 'همه' }]}
        activeFilters={[]}
        clearAll={vi.fn()}
        filteredCount={2}
      />,
    );

    const sheet = document.querySelector('[data-slot="sheet-content"]') as HTMLElement | null;
    expect(sheet).not.toBeNull();
    expect(sheet).toHaveAttribute('dir', 'rtl');
    expect(sheet?.className).toContain('w-full');
    expect(sheet?.className).toContain('max-w-full');
    expect(sheet?.className).toContain('overflow-hidden');
    expect(sheet?.className).toContain('gap-0');

    const header = document.querySelector('[data-slot="sheet-header"]') as HTMLElement | null;
    expect(header?.className).toContain('ps-[max(1.25rem,env(safe-area-inset-right))]');
    expect(header?.className).toContain('pe-[max(3rem,env(safe-area-inset-left))]');

    expect(screen.getByText('فیلترها')).toBeInTheDocument();
    expect(screen.getByText('وضعیت مطالعه')).toBeInTheDocument();
    expect(screen.getByText('حداقل امتیاز')).toBeInTheDocument();
    expect(screen.getByText('ژانر')).toBeInTheDocument();
    expect(screen.getByText('معمایی و کارآگاهی')).toBeInTheDocument();
    expect(screen.getByText('هیجان‌انگیز')).toBeInTheDocument();
    expect(screen.queryByText(/Classic Literature|Self-Help|Business/)).not.toBeInTheDocument();
  });

  it('calls setGenre with the canonical genre key when a translated pill is clicked', () => {
    const setGenre = vi.fn();
    render(
      <MobileFiltersDrawer
        open={true}
        onOpenChange={vi.fn()}
        activeFiltersCount={0}
        status="all"
        setStatus={vi.fn()}
        minRating={0}
        setMinRating={vi.fn()}
        genre=""
        setGenre={setGenre}
        genres={[{ name: 'Classic Literature', count: 1, views: 50 }]}
        statusOptions={[{ value: 'all', label: 'همه' }]}
        ratingOptions={[{ value: 0, label: 'همه' }]}
        activeFilters={[]}
        clearAll={vi.fn()}
        filteredCount={1}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /ادبیات کلاسیک/ }));
    expect(setGenre).toHaveBeenCalledWith('Classic Literature');
  });
});
