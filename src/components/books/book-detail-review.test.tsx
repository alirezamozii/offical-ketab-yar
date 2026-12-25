import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BookDetailActions } from './book-detail-actions';
import { ReviewForm } from './review-form';

vi.mock('next/link', () => ({
  default: ({
    href,
    children,
    ...rest
  }: {
    href: string;
    children: React.ReactNode;
  } & React.AnchorHTMLAttributes<HTMLAnchorElement>) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const mockToast = vi.hoisted(() => ({
  error: vi.fn(),
  success: vi.fn(),
}));

vi.mock('sonner', () => ({
  toast: mockToast,
}));

vi.mock('@/hooks/reader/use-local-progress', () => ({
  getLocalProgress: () => ({}),
  clearLocalProgress: vi.fn(),
}));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  mockToast.error.mockReset();
  mockToast.success.mockReset();
});

describe('BookDetailActions', () => {
  it('renders a large prominent "شروع مطالعه" CTA and omits any book-text search link', () => {
    render(<BookDetailActions slug="of-mice-and-men" totalPages={50} />);

    const startLink = screen.getByRole('link', { name: /شروع مطالعه/ });
    expect(startLink.getAttribute('href')).toBe('/books/read/of-mice-and-men');
    expect(startLink.className).toContain('h-16');
    expect(startLink.className).toContain('w-full');

    expect(screen.queryByTitle('جستجو در متن این کتاب')).toBeNull();
    expect(screen.queryByText(/جستجو در متن/)).toBeNull();
  });
});

describe('ReviewForm', () => {
  it('uses session name/username automatically for logged-in users without showing #rv-name', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === '/api/auth/session') {
        return new Response(
          JSON.stringify({ user: { id: 'u1', name: 'سارا', username: 'sara' } }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      if (url === '/api/reviews') {
        return new Response(
          JSON.stringify({
            id: 'r1',
            userName: 'سارا',
            rating: 5,
            comment: 'کتاب فوق‌العاده‌ای بود',
            createdAt: '2026-12-03T00:00:00.000Z',
          }),
          { status: 201, headers: { 'content-type': 'application/json' } },
        );
      }
      throw new Error(`Unexpected fetch: ${url}`);
    });
    vi.stubGlobal('fetch', fetchMock);

    const onSubmitted = vi.fn();
    render(<ReviewForm bookSlug="of-mice-and-men" onSubmitted={onSubmitted} />);

    fireEvent.click(screen.getByRole('button', { name: /ثبت نظر/ }));

    await waitFor(() => {
      expect(screen.getByText('سارا')).toBeTruthy();
    });

    expect(document.getElementById('rv-name')).toBeNull();

    const commentBox = document.getElementById('rv-comment') as HTMLTextAreaElement;
    expect(commentBox).toBeTruthy();
    expect(commentBox.className).toContain('w-full');
    expect(commentBox.className).toContain('min-w-0');
    expect(commentBox.className).toContain('wrap-anywhere');
    expect(commentBox.className).toContain('break-words');
    expect(commentBox.className).toContain('overflow-x-hidden');
    expect(commentBox.className).toContain('[field-sizing:fixed]');

    // Star rating radiogroup exists without the 5-segment horizontal underline bar
    const radioGroup = screen.getByRole('radiogroup', { name: 'امتیاز شما به این کتاب' });
    expect(radioGroup.querySelectorAll('button[role="radio"]')).toHaveLength(5);
    expect(radioGroup.parentElement?.querySelector('.h-1.flex-1.rounded-full')).toBeNull();

    fireEvent.change(commentBox, { target: { value: 'کتاب فوق‌العاده‌ای بود' } });
    const submitButtons = screen.getAllByRole('button', { name: 'ثبت نظر' });
    fireEvent.click(submitButtons[submitButtons.length - 1]!);

    await waitFor(() => {
      expect(onSubmitted).toHaveBeenCalledTimes(1);
    });
    const postCall = fetchMock.mock.calls.find(([u]) => String(u) === '/api/reviews');
    expect(postCall).toBeTruthy();
    const payload = JSON.parse(String((postCall![1] as RequestInit).body));
    expect(payload.userName).toBe('سارا');
    expect(mockToast.error).not.toHaveBeenCalled();
  });

  it('handles unauthenticated guests gracefully with optional #rv-name fallback', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === '/api/auth/session') {
        return new Response(JSON.stringify({}), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      if (url === '/api/reviews') {
        return new Response(
          JSON.stringify({
            id: 'r2',
            userName: 'کاربر مهمان',
            rating: 5,
            comment: 'عالی بود',
            createdAt: '2026-12-03T00:00:00.000Z',
          }),
          { status: 201, headers: { 'content-type': 'application/json' } },
        );
      }
      throw new Error(`Unexpected fetch: ${url}`);
    });
    vi.stubGlobal('fetch', fetchMock);

    const onSubmitted = vi.fn();
    render(<ReviewForm bookSlug="of-mice-and-men" onSubmitted={onSubmitted} />);

    fireEvent.click(screen.getByRole('button', { name: /ثبت نظر/ }));

    await waitFor(() => {
      expect(document.getElementById('rv-name')).toBeTruthy();
    });

    const commentBox = document.getElementById('rv-comment') as HTMLTextAreaElement;
    fireEvent.change(commentBox, { target: { value: 'عالی بود' } });

    const submitButtons = screen.getAllByRole('button', { name: 'ثبت نظر' });
    fireEvent.click(submitButtons[submitButtons.length - 1]!);

    await waitFor(() => {
      expect(onSubmitted).toHaveBeenCalledTimes(1);
    });
    const postCall = fetchMock.mock.calls.find(([u]) => String(u) === '/api/reviews');
    const payload = JSON.parse(String((postCall![1] as RequestInit).body));
    expect(payload.userName).toBe('کاربر مهمان');
  });
});
