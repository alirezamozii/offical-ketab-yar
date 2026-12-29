import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockWords = [
  {
    id: 'w1',
    word: 'ephemeral',
    definition: 'lasting for a very short time',
    translation: 'زودگذر',
    context: 'Fame is ephemeral in this town.',
    bookSlug: 'of-mice-and-men',
    createdAt: '2026-12-01T10:00:00.000Z',
  },
  {
    id: 'w2',
    word: 'resilient',
    definition: 'able to recover quickly',
    translation: 'تاب‌آور',
    context: '',
    bookSlug: '',
    createdAt: '2026-12-02T10:00:00.000Z',
  },
];

vi.mock('@/lib/api/queries', () => ({
  fetchVocabulary: vi.fn(async () => mockWords),
}));

vi.mock('@/hooks/reader/use-srs', () => ({
  masteryFor: () => 'new',
  masteryLabel: () => 'جدید',
  boxColor: () => 'bg-amber-500',
  useSrs: () => ({
    getStatus: () => ({ box: 1, nextReview: 0, reviews: 0 }),
    isDue: () => true,
    isNew: () => true,
    getDueWordIds: (ids: string[]) => ids,
    getDailyReviewQueue: (ids: string[]) => ids,
    resetWord: vi.fn(),
  }),
}));

vi.mock('@/hooks/use-tts', () => ({
  useTTS: () => ({
    currentText: '',
    isPlaying: false,
    isPaused: false,
    isLoading: false,
    speak: vi.fn(),
    stop: vi.fn(),
  }),
}));

vi.mock('@/hooks/tts-provider', () => ({
  useTTSOrStandalone: () => ({
    currentText: '',
    isPlaying: false,
    isPaused: false,
    isLoading: false,
    speak: vi.fn(),
    stop: vi.fn(),
  }),
}));

import VocabularyPage from '@/app/(frontend)/vocabulary/page';
import { DailyWordsSection } from './daily-words-section';
import { VocabularyClient } from './vocabulary-client';

describe('Vocabulary UX & Mobile Layout', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.startsWith('/api/books')) {
          return {
            ok: true,
            json: async () => [{ slug: 'of-mice-and-men', title: 'موش‌ها و آدم‌ها' }],
          } as Response;
        }
        return { ok: true, json: async () => ({}) } as Response;
      }),
    );
  });

  it('adds pb-24 sm:pb-12 bottom clearance on the vocabulary page', async () => {
    const { container } = render(<VocabularyPage />);
    await screen.findAllByText('ephemeral');
    const wrapper = container.firstElementChild as HTMLElement;
    expect(wrapper.className).toContain('pb-24');
    expect(wrapper.className).toContain('sm:pb-12');
  });

  it('unifies daily words and daily review CTA with clean book titles and toggleable list', () => {
    render(
      <DailyWordsSection
        savedWords={mockWords}
        dailyReviewCount={2}
        bookTitles={{ 'of-mice-and-men': 'موش‌ها و آدم‌ها' }}
      />,
    );

    expect(screen.getByText('کلمات روزانه')).toBeInTheDocument();
    expect(screen.getByText(/بررسی روزانه:/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /مرور همه/ })).toHaveAttribute(
      'href',
      '/vocabulary/practice',
    );
    expect(screen.getByText('موش‌ها و آدم‌ها')).toBeInTheDocument();
    expect(screen.queryByText('of-mice-and-men')).not.toBeInTheDocument();

    // Collapse & expand daily words
    const toggle = screen.getByRole('button', { name: 'جمع‌کردن کلمات روزانه' });
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByText('ephemeral')).not.toBeInTheDocument();
  });

  it('eliminates horizontal clipping across tabs, toolbar, and practice grid and cleans up word cards', async () => {
    const { container } = render(<VocabularyClient />);

    await waitFor(() => {
      expect(screen.getAllByText('ephemeral').length).toBeGreaterThan(0);
    });

    // No horizontal scroll-clipping strip on tabs or action/practice rows
    expect(container.querySelector('.scroll-x-mobile')).toBeNull();

    // Status tabs wrap cleanly
    const tabGroup = screen.getByRole('group', { name: 'فیلتر وضعیت واژگان' });
    expect(tabGroup.className).toContain('flex-wrap');
    expect(within(tabGroup).getByRole('button', { name: 'همه' })).toBeInTheDocument();
    expect(within(tabGroup).getByRole('button', { name: /مرور امروز/ })).toBeInTheDocument();
    expect(within(tabGroup).getByRole('button', { name: 'جدید' })).toBeInTheDocument();
    expect(within(tabGroup).getByRole('button', { name: 'در حال یادگیری' })).toBeInTheDocument();
    expect(within(tabGroup).getByRole('button', { name: 'آشنا' })).toBeInTheDocument();
    expect(within(tabGroup).getByRole('button', { name: 'تسلط یافته' })).toBeInTheDocument();

    // Interactive 6-game arcade hub uses responsive 2-column grid on mobile
    const arcadeSection = screen.getByRole('region', { name: '۶ بازی تعاملی واژگان' });
    expect(arcadeSection.className).toContain('grid-cols-2');
    expect(arcadeSection.className).toContain('lg:grid-cols-6');
    expect(screen.getByRole('link', { name: /مرور هوشمند/ })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /کوئیز سریع/ })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /شنیداری/ })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /تطبیق سریع/ })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /جمله‌سازی/ })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /بازی املا/ })).toBeInTheDocument();

    // Only ONE unified daily review banner (inside DailyWordsSection)
    expect(screen.getAllByText(/بررسی روزانه:/)).toHaveLength(1);

    // Delete button is in the card footer flow (not overlapping via absolute bottom-3 end-3)
    const deleteBtn = screen.getByRole('button', { name: 'حذف ephemeral' });
    expect(deleteBtn.className).not.toContain('absolute');
  });
});
