/**
 * Bookzi (بوکزی) — Live Video Recording Config (v7.0)
 *
 * 100% REAL Bookzi UI from the running Next.js app (ZERO fake UI mockups!).
 * Exact DOM selectors verified directly against `src/components/`:
 *  - Theme toggle on Home: `#theme-toggle` (`aria-label="تغییر تم روشن/تاریک"`)
 *  - Text selection menu: `button[aria-label="هایلایت طلایی"]`, `button[aria-label="پرسش از AI"]`,
 *    `button[aria-label="دیکشنری"]`, `button[aria-label="افزودن به واژگان"]`
 *  - Network mocks: `POST /api/ai/chat` (so Bookzi's REAL AIChatPanel streams a natural Persian answer
 *    without external API keys) & `GET /api/vocabulary` (so `/vocabulary` is always rich with real words).
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const SEEDED_VOCAB = [
  { id: 'v1', word: 'trajectory', translation: 'مسیر حرکت، روند', definition: 'The path followed by an object or course of development.', context: 'Brailsford had been hired to put British Cycling on a new trajectory.', bookSlug: 'atomic-habits', createdAt: new Date(Date.now() - 3600_000).toISOString() },
  { id: 'v2', word: 'relentless', translation: 'بی‌وقفه، سرسختانه', definition: 'Continuing without becoming weaker or less severe.', context: 'His relentless commitment to marginal gains transformed the team.', bookSlug: 'atomic-habits', createdAt: new Date(Date.now() - 7200_000).toISOString() },
  { id: 'v3', word: 'aggregation', translation: 'انباشت، گردآوری', definition: 'The formation of a number of things into a cluster or whole.', context: 'He called it the aggregation of marginal gains.', bookSlug: 'atomic-habits', createdAt: new Date(Date.now() - 10800_000).toISOString() },
  { id: 'v4', word: 'compounding', translation: 'اثر مرکب، تجمعی', definition: 'Growing exponentially as gains build upon prior gains.', context: 'Habits are the compound interest of self-improvement.', bookSlug: 'atomic-habits', createdAt: new Date(Date.now() - 14400_000).toISOString() },
  { id: 'v5', word: 'marginal', translation: 'جزئی، اندک', definition: 'Relating to or at the edge; small but meaningful.', context: 'Improving by just 1 percent yields remarkable marginal gains.', bookSlug: 'atomic-habits', createdAt: new Date(Date.now() - 18000_000).toISOString() },
  { id: 'v6', word: 'remarkable', translation: 'چشمگیر، خارق‌العاده', definition: 'Worthy of attention; striking and extraordinary.', context: 'Tiny changes create remarkable results over time.', bookSlug: 'atomic-habits', createdAt: new Date(Date.now() - 21600_000).toISOString() },
];

export default {
  id: 'bookzi',
  defaultBaseUrl: process.env.BASE_URL || 'http://localhost:3000',
  publicDir: process.env.PUBLIC_DIR || path.resolve(__dirname, '../../../public'),
  iconRel: 'icons/icon-512.png',
  fontRel: 'fonts/Vazirmatn[wght].woff2',

  // Strict Bookzi palette from src/app/globals.css — ZERO blue!
  brand: {
    nameFa: 'بوکزی',
    nameEn: 'Bookzi',
    tagline: 'زیست‌بومِ کتاب‌های دوزبانه',
    url: 'bookzi.ir',
    lightBg: '#f5f2ed',
    lightFg: '#261e17',
    lightAccent: '#8a5d32',
    lightMuted: '#6f5c49',
    darkBg: '#14110e',
    darkSurface: '#1f1a15',
    darkFg: '#f4ede3',
    darkAccent: '#d4b389',
    darkMuted: '#a69888',
  },

  // CDP Fetch mocks: ONLY network responses — UI is 100% REAL Bookzi!
  networkMocks: [
    {
      urlPattern: '*/api/ai/chat*',
      method: 'POST',
      matchSubstring: '/api/ai/chat',
      delayMs: 450,
      body: {
        content:
          'در این بخش نویسنده توضیح می‌دهد که «انباشت بهبودهای ۱ درصدی» مسیر حرکت تیم دوچرخه‌سواری بریتانیا را کاملاً تغییر داد. کلمه‌ی کلیدی **trajectory** اینجا به معنی «مسیر و جهت حرکت» به‌کار رفته است.',
      },
    },
    {
      urlPattern: '*/api/vocabulary*',
      method: 'GET',
      matchSubstring: '/api/vocabulary',
      delayMs: 80,
      body: SEEDED_VOCAB,
    },
  ],

  // Live Real-App Video Clips (Recorded at 30fps directly from the running Next.js app!)
  clips: [
    {
      id: 'home-theme-to-library',
      title: 'شروع از صفحه اصلی، تغییر تم به حالت شب و ورود به کتابخانه',
      setup: async (d) => {
        await d.goto('/', 1600);
        // Ensure we start in Light Mode so the live switch to Dark Mode is dramatic!
        await d.eval(`document.documentElement.classList.remove('dark'); localStorage.setItem('theme','light');`);
        await d.sleep(350);
      },
      run: async (d) => {
        await d.sleep(450);
        // Glide directly to the REAL #theme-toggle button in SiteHeaderControls
        await d.glideAndClick('#theme-toggle', { durationMs: 650, curveDir: -1, pauseAfterMs: 950 });
        // Now glide to the REAL "کتابخانه" link in the header and click it
        await d.glideAndClick(['header a[href="/library"]', 'a[href="/library"]'], { durationMs: 620, curveDir: 1, pauseAfterMs: 1100 });
      },
    },
    {
      id: 'library-to-book',
      title: 'گشت‌وگذار سریع در کتابخانه واقعی و انتخاب Atomic Habits',
      setup: async (d) => {
        await d.goto('/library', 1500);
      },
      run: async (d) => {
        await d.sleep(350);
        await d.smoothScroll(260, 750);
        await d.sleep(250);
        await d.glideAndClick(['a[href*="/books/atomic-habits"]', 'a[href^="/books/"]'], { durationMs: 600, curveDir: -1, pauseAfterMs: 1100 });
      },
    },
    {
      id: 'book-detail-scroll',
      title: 'اسکرول نرم صفحه جزئیات کتاب و کلیک روی شروع مطالعه',
      setup: async (d) => {
        await d.goto('/books/atomic-habits', 1500);
      },
      run: async (d) => {
        await d.sleep(350);
        await d.smoothScroll(520, 1150);
        await d.sleep(300);
        await d.smoothScroll(0, 800);
        await d.sleep(250);
        await d.glideAndClick(['a[href*="/books/read/"]'], { durationMs: 560, curveDir: 1, pauseAfterMs: 950 });
      },
    },
    {
      id: 'reader-highlight-and-ai',
      title: 'هایلایت متن واقعی در کتاب‌خوان و پرسش از هوش مصنوعی درباره همان بخش',
      setup: async (d) => {
        await d.goto('/books/read/atomic-habits', 2200);
      },
      run: async (d) => {
        await d.sleep(500);
        // Select a real English sentence in the reader -> REAL TextSelectionMenu pops up!
        const sel = await d.selectEnglishPhrase(5);
        await d.sleep(450);
        if (sel) {
          // 1) Click REAL highlight gold swatch
          await d.glideAndClick(['button[aria-label="هایلایت طلایی"]', 'button[aria-label^="هایلایت"]'], { durationMs: 420, curveDir: -1, pauseAfterMs: 550 });
          // Re-select briefly to open AI chat on that highlighted passage
          await d.selectEnglishPhrase(5);
          await d.sleep(380);
          // 2) Click REAL "پرسش از AI" button
          await d.glideAndClick('button[aria-label="پرسش از AI"]', { durationMs: 450, curveDir: 1, pauseAfterMs: 700 });
          // 3) Click REAL chat textarea/input inside AIChatPanel, type question, send!
          const inputHit = await d.glideAndClick(['input[data-reader-input="true"]', 'input[placeholder*="سوال"]'], { durationMs: 450, pauseAfterMs: 220 });
          if (inputHit) {
            await d.typeText('منظور نویسنده از این بخش چیه؟', 26);
            await d.sleep(180);
            const sent = await d.glideAndClick(['form button[type="submit"]', 'button[type="submit"]'], { durationMs: 360, curveDir: -1, pauseAfterMs: 2100 });
            if (!sent) { await d.pressKey('Enter'); await d.sleep(2100); }
          }
        } else {
          await d.sleep(1500);
        }
      },
    },
    {
      id: 'reader-dictionary-save',
      title: 'کلیک روی کلمه واقعی، بازشدن دیکشنری واقعی بوکزی و افزودن به واژگان',
      setup: async (d) => {
        await d.goto('/books/read/atomic-habits', 2000);
      },
      run: async (d) => {
        await d.sleep(400);
        const w = await d.findClickableWord();
        if (w) {
          await d.glideToPoint(w.x, w.y, 480, -1);
          await d.clickPoint(w.x, w.y, 1100);
        } else {
          // Fallback: select a single word and click REAL "دیکشنری" button in TextSelectionMenu
          await d.selectEnglishPhrase(1);
          await d.sleep(350);
          await d.glideAndClick('button[aria-label="دیکشنری"]', { durationMs: 420, pauseAfterMs: 1100 });
        }
        // Inside Bookzi's REAL WordPopupDictionary: click pronunciation & Add to Vocabulary!
        await d.glideAndClick(['button[aria-label="پخش تلفظ صوتی"]', 'button[aria-label*="تلفظ"]'], { durationMs: 420, pauseAfterMs: 750 });
        await d.glideAndClick(['button', '[role="dialog"] button'], { textIncludes: 'افزودن به واژگان', durationMs: 460, pauseAfterMs: 950 });
      },
    },
    {
      id: 'vocabulary-live',
      title: 'صفحه واقعی واژگان با کلمات ذخیره‌شده + تعامل واقعی',
      setup: async (d) => {
        await d.goto('/vocabulary', 900);
        await d.eval(`localStorage.setItem('bz:offline:vocab:v1', ${JSON.stringify(JSON.stringify(SEEDED_VOCAB))});`);
        await d.goto('/vocabulary', 1400);
      },
      run: async (d) => {
        await d.sleep(450);
        await d.smoothScroll(260, 850);
        await d.sleep(300);
        await d.glideAndClick(['button[aria-label*="تلفظ"]', 'a[href*="/vocabulary/"]'], { durationMs: 520, curveDir: -1, pauseAfterMs: 900 });
      },
    },
    {
      id: 'quotes-and-leaderboard',
      title: 'استودیوی کارت نقل‌قول و جدول رتبه‌بندی واقعی بوکزی',
      setup: async (d) => {
        await d.goto('/quotes', 1500);
      },
      run: async (d) => {
        await d.sleep(500);
        await d.smoothScroll(340, 950);
        await d.sleep(350);
        await d.goto('/leaderboard', 1200);
        await d.smoothScroll(280, 900);
        await d.sleep(450);
      },
    },
  ],
};
