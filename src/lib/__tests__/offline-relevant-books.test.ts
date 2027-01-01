import { beforeEach, describe, expect, it } from 'vitest';
import { addWantedOfflineBook, excludeOfflineBook } from '@/lib/offline-cache';
import { collectUserRelevantBookSlugs } from '@/lib/offline-package';

beforeEach(() => {
  localStorage.clear();
});

describe('collectUserRelevantBookSlugs', () => {
  it('collects only the user shelf books from local data', () => {
    localStorage.setItem('ky_progress', JSON.stringify({ alice: { percent: 12 } }));
    localStorage.setItem('ky_favorites', JSON.stringify(['frankenstein']));
    localStorage.setItem(
      'ky_collections',
      JSON.stringify([{ bookSlugs: ['dorian-gray', 'alice'] }]),
    );
    localStorage.setItem('ky_onboarding', JSON.stringify({ firstBookSlug: 'jane-eyre' }));
    localStorage.setItem('ky_recent_pages', JSON.stringify({ sherlock: { page: 2 } }));
    localStorage.setItem('ky_reader_session_history', JSON.stringify([{ slug: 'dracula' }]));
    localStorage.setItem('ky_hl_emma', '[]');
    localStorage.setItem('ky_bm_pride', '[]');
    localStorage.setItem('ky_chat_moby', '[]');
    localStorage.setItem('ky_complete_hamlet', '1');

    expect(new Set(collectUserRelevantBookSlugs())).toEqual(
      new Set([
        'alice',
        'frankenstein',
        'dorian-gray',
        'jane-eyre',
        'sherlock',
        'dracula',
        'emma',
        'pride',
        'moby',
        'hamlet',
      ]),
    );
  });

  it('adds recently wanted books and honors explicit exclusions', () => {
    addWantedOfflineBook('wanted-book');
    expect(collectUserRelevantBookSlugs()).toContain('wanted-book');

    excludeOfflineBook('wanted-book');
    expect(collectUserRelevantBookSlugs()).not.toContain('wanted-book');
  });
});
