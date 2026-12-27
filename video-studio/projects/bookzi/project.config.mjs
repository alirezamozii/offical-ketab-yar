/**
 * Bookzi Project Configuration (projects/bookzi/project.config.mjs)
 *
 * All Bookzi-specific tokens (extracted from src/app/globals.css), routes, auth,
 * and DOM element extraction rules live here.
 * To reuse this entire video studio for another app, simply duplicate this folder!
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sleep } from '../../core/capture.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, '..', '..', '..');

const SENTENCE = 'Brailsford had been hired to put British Cycling on a new trajectory.';
const MIRROR = 'بریلسفورد استخدام شده بود تا دوچرخه‌سواری بریتانیا را در مسیر تازه‌ای قرار دهد.';

export default {
  id: 'bookzi',
  baseUrl: process.env.BASE_URL || 'http://localhost:3000',
  publicDir: process.env.PUBLIC_DIR || path.join(PROJECT_ROOT, 'public'),
  iconRel: 'icons/icon-512.png',
  fontRel: 'fonts/Vazirmatn[wght].woff2',
  covers: {
    'cover-atomic': 'covers/atomic-habits.webp',
    'cover-hp': 'covers/harry-potter-and-the-philosophers-stone-brit-ed.webp',
  },

  // Exact Bookzi warm sepia/bronze palette from src/app/globals.css (ZERO blue!)
  brand: {
    nameFa: 'بوکزی',
    nameEn: 'Bookzi',
    tagline: 'زیست‌بومِ کتاب‌های دوزبانه',
    url: 'bookzi.ir',
    lightBg: '#f5f2ed',      // --color-gold-100
    lightFg: '#282018',      // --foreground light
    lightMuted: '#6d523a',   // --color-gold-800
    lightAccent: '#8a6239',  // --primary light
    darkBg: '#14110e',       // --background dark (hsl 26 14% 7%)
    darkSurface: '#211c17',  // --card dark
    darkFg: '#efe8de',       // --foreground dark
    darkMuted: '#b5a490',    // --muted-foreground dark
    darkAccent: '#d0ae82',   // --primary dark (warm bronze-gold)
  },

  /**
   * Automated Live-App Capture & Isolated DOM Element Extractor.
   * Run via: node video-studio/cli.mjs capture bookzi
   */
  async capturePlan(api) {
    // 1) Optional NextAuth demo session cookie (if NEXTAUTH_SECRET is provided)
    const secret = process.env.NEXTAUTH_SECRET;
    if (secret) {
      try {
        const { encode } = await import('next-auth/jwt');
        const token = await encode({
          token: {
            id: 'u_demo_alireza',
            name: 'علیرضا محمدی',
            email: 'alireza@bookzi.ir',
            role: 'OWNER',
            username: 'alireza',
            onboardingCompleted: true,
            englishLevel: 'B2',
            _lastDbCheck: 0,
          },
          secret,
        });
        await api.eval(`document.cookie = ${JSON.stringify(`next-auth.session-token=${token}; path=/; SameSite=Lax`)};`);
      } catch (e) {
        console.warn('⚠️ next-auth session cookie skipped:', e.message);
      }
    }

    // 2) LIBRARY (Light Mode) + Extract real Book Cards!
    await api.navigate('/library', 2200);
    await api.setTheme('light');
    await api.waitFor(`document.querySelectorAll('a[href*="/books/"]').length > 0`, 12000);
    await api.capturePlate('library-light');
    await api.recordPoint('library-atomic', `[...document.querySelectorAll('a[href*="/books/"]')].find(a => (a.getAttribute('href')||'').includes('atomic-habits')) || document.querySelector('a[href*="/books/"]')`);
    await api.captureElement('book-card-1', `[...document.querySelectorAll('a[href*="/books/"]')].find(a => (a.getAttribute('href')||'').includes('atomic-habits')) || document.querySelectorAll('a[href*="/books/"]')[0]`);
    await api.captureElement('book-card-2', `document.querySelectorAll('a[href*="/books/"]')[1] || document.querySelectorAll('a[href*="/books/"]')[0]`);
    await api.captureElement('book-card-3', `document.querySelectorAll('a[href*="/books/"]')[2] || document.querySelectorAll('a[href*="/books/"]')[0]`);
    await api.captureElement('book-card-4', `document.querySelectorAll('a[href*="/books/"]')[3] || document.querySelectorAll('a[href*="/books/"]')[1] || document.querySelectorAll('a[href*="/books/"]')[0]`);

    // 3) BOOK DETAIL (Tall Full-Page Plate for silky compositor scrolling!)
    await api.navigate('/books/atomic-habits', 2000);
    await api.setTheme('light');
    await api.capturePlate('book-detail-light', { fullPage: true, maxHeight: 2200 });
    await api.captureElement('cta-read-btn', `[...document.querySelectorAll('a, button')].find(el => /شروع مطالعه|ادامه مطالعه|خواندن/.test(el.innerText || '') && el.getClientRects().length > 0)`);

    // 4) BILINGUAL READER (Light -> Subtitles -> Dark -> Dictionary Popup + Real Audio!)
    await api.eval(`(() => {
      localStorage.setItem('ky_reader_prefs', JSON.stringify({
        fontSize: 24, lineHeight: 1.85, letterSpacing: 0, theme: 'light', showSubtitles: true,
        translationMode: 'paragraph', language: 'english', autoScrollInterval: 15, columnWidth: 'wide',
        margin: 'normal', layout: 'continuous', fontFamily: 'vazirmatn', showParagraphNumbers: false, dropCaps: false,
      }));
    })()`);
    await api.navigate('/books/read/atomic-habits', 2600);
    await api.setTheme('light');
    await api.waitFor(`!!document.querySelector('[role="article"]')`, 16000);
    await api.eval(`(() => {
      const root = document.querySelector('[role="article"]') || document.body;
      const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      let n;
      while ((n = w.nextNode())) {
        if ((n.nodeValue || '').includes('trajectory')) {
          (n.parentElement || root).scrollIntoView({ block: 'center' });
          break;
        }
      }
    })()`);
    await sleep(450);
    await api.capturePlate('reader-light');

    // Switch to Dark Mode and capture aligned Dark Reader plate
    await api.setTheme('dark');
    await sleep(350);
    await api.capturePlate('reader-dark');

    // Open Dictionary modal on "trajectory" and extract it as an isolated 2x Retina element!
    const selected = await api.eval(`(() => {
      const root = document.querySelector('[role="article"]') || document.body;
      const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      let n;
      while ((n = w.nextNode())) {
        const idx = (n.nodeValue || '').indexOf('trajectory');
        if (idx >= 0) {
          const r = document.createRange();
          r.setStart(n, idx);
          r.setEnd(n, idx + 10);
          const rect = r.getBoundingClientRect();
          const sel = window.getSelection();
          sel.removeAllRanges();
          sel.addRange(r);
          (n.parentElement || root).dispatchEvent(new MouseEvent('mouseup', { bubbles: true, clientX: rect.left + rect.width/2, clientY: rect.top + rect.height/2 }));
          return true;
        }
      }
      return false;
    })()`);

    if (selected) {
      await sleep(300);
      await api.eval(`[...document.querySelectorAll('button, [role="button"]')].filter(b => ((b.getAttribute('aria-label') || b.getAttribute('title') || '') === 'دیکشنری') && b.getClientRects().length > 0).pop()?.click()`);
      const loaded = await api.waitFor(`(() => { const d = document.querySelector('[role="dialog"]'); return d && (d.innerText||'').includes('trajectory') && !(d.innerText||'').includes('در حال دریافت') && (d.innerText||'').length > 90; })()`, 16000);
      if (loaded) {
        await sleep(300);
        await api.captureElement('dictionary-card', `document.querySelector('[role="dialog"]')`, { pad: 4, scale: 2 });
        // Trigger pronunciation to capture real audio clip
        await api.eval(`[...document.querySelectorAll('[role="dialog"] button')].find(b => ((b.getAttribute('aria-label')||'') + (b.innerText||'')).includes('تلفظ'))?.click()`);
        await sleep(900);
        await api.saveLastAudio('pronunciation-trajectory');
      }
    }

    // 5) MATCH GAME
    await api.navigate('/vocabulary/match', 2200);
    await api.setTheme('dark');
    await api.eval(`[...document.querySelectorAll('button')].find(b => (b.innerText||'').includes('شروع بازی'))?.click()`);
    await sleep(1100);
    await api.captureElement('match-board', `document.querySelector('main')`, { pad: 0, scale: 2 });

    // 6) QUOTE CARD STUDIO
    await api.eval(`localStorage.setItem('ky_hl_atomic-habits', JSON.stringify([{
      id: 'hl_studio_1', page: 0, text: ${JSON.stringify(SENTENCE)}, color: 'gold',
      pairIds: [], blockId: 'c04-b0005', itemIndex: 0, mirrorText: ${JSON.stringify(MIRROR)},
      bookTitle: 'Atomic Habits', bookAuthor: 'James Clear', pageNumber: 15, timestamp: Date.now()
    }]))`);
    await api.navigate('/quotes', 2200);
    await api.setTheme('dark');
    await api.eval(`[...document.querySelectorAll('button')].find(b => (b.innerText||'').includes('طراحی و دانلود کارت'))?.click()`);
    await sleep(900);
    await api.captureElement('quote-card', `document.querySelector('[role="dialog"]') || document.querySelector('main')`, { pad: 4, scale: 2 });

    // 7) LEADERBOARD & STATS
    await api.navigate('/leaderboard', 1800);
    await api.setTheme('dark');
    await api.captureElement('leaderboard-card', `document.querySelector('main')`, { pad: 0, scale: 2 });
  },
};
