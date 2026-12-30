/**
 * Bookzi (بوکزی) — Cinema Trailer v18.0 Master Director Config
 *
 * ALL mock data (user profile, stats, 9-person leaderboard, 22 unlocked achievements,
 * vocab, highlights, lyric passages, AI Q&A, dictionary mock) is imported from
 * `./mock-data.mjs` so mock records stay completely separate from engine code.
 *
 * Millisecond-locked to trailer-music.mp3 (exact loop = 33.096s):
 *   - Logged in as علیرضا کارگر (Level 99) from Frame 1 to Final Frame!
 *   - Home -> Cursor-guided camera glide onto #theme-toggle -> Live Dark Mode
 *   - Search "Harry Potter" -> Click inside Search Modal -> Clean Reader Open
 *   - Live Persian Subtitle Toggle -> HUGE half-chapter smooth scroll WITH vertical motion blur
 *   - PIN @ 17.15s: Word-by-word drag highlight of "If you want it, you gotta prove it." -> Pink Highlight
 *   - Continuation "Like we do it" -> Native Dictionary -> PIN @ 25.45s: Studio British pronunciation
 *     over Underwater Low-Pass Reverb Ducking -> Live Add to Vocab!
 *   - Potterhead Muggles AI Chat -> Readable Persian answer -> Drop #2 @ 37.266s -> 7 Maxed Level-99 Feature Cards!
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  HP_SLUG,
  INITIAL_VOCAB,
  LEADERBOARD_ENTRIES,
  LYRIC_EN,
  LYRIC_FA,
  MOCK_STATS,
  MOCK_USER,
  MUGGLE_EN,
  MUGGLE_FA,
  SEEDED_AH_HIGHLIGHTS,
  SEEDED_HP_HIGHLIGHTS,
  SEEDED_LP_HIGHLIGHTS,
  buildBrowserSeedScript,
  buildNetworkMocks,
} from './mock-data.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const toFaNum = (n) => Number(n).toLocaleString('en-US').replace(/[0-9]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]);

// Live profile values driven by MOCK_USER / MOCK_STATS (updated from the leaderboard editor)
const mockMeLevelTitle = `${String(MOCK_STATS.levelTitle || 'کتاب‌خوان').split('·')[0].trim() || 'کتاب‌خوان'} · سطح ${toFaNum(MOCK_STATS.level)}`;
const mockMeLevelNumberFa = toFaNum(MOCK_STATS.level);
const mockMeXpLine = `${toFaNum(MOCK_STATS.totalXP)} XP`;
const mockMeStreakLine = `${toFaNum(MOCK_STATS.currentStreak)} روز استمرار`;
const mockMeBooksLine = `${toFaNum(MOCK_STATS.booksCompleted)} کتاب تمام‌شده`;
const mockMePagesLine = `${toFaNum(MOCK_STATS.pagesRead)} صفحه خوانده‌شده`;

export default {
  id: 'bookzi',
  defaultBaseUrl: process.env.BASE_URL || 'http://localhost:3000',
  publicDir: process.env.PUBLIC_DIR || path.resolve(__dirname, '../../../public'),
  iconRel: 'icons/icon-512.png',
  fontRel: 'fonts/Vazirmatn[wght].woff2',

  demoUser: {
    id: MOCK_USER.id,
    name: MOCK_USER.name,
    initial: MOCK_USER.initial,
    username: MOCK_USER.username,
    email: MOCK_USER.email,
    image: MOCK_USER.image || '',
  },

  brand: {
    nameFa: 'بوکزی',
    nameEn: 'Bookzi',
    tagline: 'زیست‌بومِ کتاب‌های دوزبانه',
    url: 'COMING SOON',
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

  // Isolated mock data from ./mock-data.mjs
  localStorageSeedScript: buildBrowserSeedScript({ onlyIfUnset: true }),
  networkMocks: buildNetworkMocks(),

  setupJourney: async (d) => {
    await d.goto('/', 1600);
    await d.eval(`
      document.documentElement.classList.remove('dark');
      document.documentElement.style.colorScheme = 'light';
      localStorage.setItem('theme', 'light');
      localStorage.setItem('bz:offline:vocab:v1', ${JSON.stringify(JSON.stringify(INITIAL_VOCAB))});
      // Start Harry Potter 100% FRESH like a brand-new user (zero saved page / scroll / old highlights!)
      try {
        const prog = JSON.parse(localStorage.getItem('ky_progress') || '{}');
        delete prog[${JSON.stringify(HP_SLUG)}];
        localStorage.setItem('ky_progress', JSON.stringify(prog));
      } catch {}
      for (const k of Object.keys(localStorage)) {
        if (k.includes(${JSON.stringify(HP_SLUG)})) localStorage.removeItem(k);
      }
      sessionStorage.clear();
      localStorage.setItem('ky_hl_atomic-habits', ${JSON.stringify(JSON.stringify(SEEDED_AH_HIGHLIGHTS))});
      localStorage.setItem('ky_hl_the-little-prince', ${JSON.stringify(JSON.stringify(SEEDED_LP_HIGHLIGHTS))});
      localStorage.setItem('ky_reader_prefs', JSON.stringify({
        fontSize: 23, lineHeight: 1.88, letterSpacing: 0, theme: 'dark', showSubtitles: false,
        translationMode: 'paragraph', language: 'english', autoScrollInterval: 15, columnWidth: 'wide',
        margin: 'normal', layout: 'continuous', fontFamily: 'vazirmatn', showParagraphNumbers: false, dropCaps: false,
      }));
    `);
    await d.sleep(360);
  },

  afterJourneyBeforeCards: async (d) => {
    // Re-seed Harry Potter highlights & progress AFTER Act 2 finishes so Act 3 /quotes & /dashboard cards are 100% rich!
    await d.eval(`
      localStorage.setItem('ky_hl_${HP_SLUG}', ${JSON.stringify(JSON.stringify(SEEDED_HP_HIGHLIGHTS))});
      try {
        const prog = JSON.parse(localStorage.getItem('ky_progress') || '{}');
        prog[${JSON.stringify(HP_SLUG)}] = { currentPage: 164, totalPages: 223, percent: 74, ts: Date.now() - 1800000, lastReadAt: new Date(Date.now() - 1800000).toISOString() };
        localStorage.setItem('ky_progress', JSON.stringify(prog));
      } catch {}
    `);
  },

  runJourney: async (d) => {
    // 1) Home (Light Mode, logged in as علیرضا کارگر!)
    d.mark('home', { x: 960, y: 540, beatWord: '', zoom: 1.0, holdSec: 0.45, preHoldSec: 0.25, sfx: 'impact' });
    await d.sleep(300);

    // 2) Short cursor-guided camera glide onto #theme-toggle (camera smoothly follows 120fps mouse at 1.11x!)
    const togglePos = await d.findElement('#theme-toggle');
    d.mark('theme_follow', {
      x: togglePos?.x || 137,
      y: togglePos?.y || 40,
      beatWord: '',
      zoom: 1.11,
      holdSec: 1.15,
      preHoldSec: 0.25,
      cameraMode: 'followCursor',
      sfx: 'swish',
    });
    await d.glideAndClick('#theme-toggle', { label: 'تغییر تم به دارک‌مود', durationMs: 760, curveDir: -1, hoverPauseMs: 120, pauseAfterMs: 140 });

    // Camera glides smoothly back to center as Dark Mode sweeps across!
    d.mark('theme_dark', { x: 960, y: 540, beatWord: 'وایبت دارک‌موده؟ حله.', zoom: 1.0, holdSec: 1.15, preHoldSec: 0.25, sfx: 'theme' });
    await d.sleep(820);

    // 3) Header Search -> Type "Harry Potter" -> Click result INSIDE Search modal!
    const searchBtn = await d.glideAndClick(['button[aria-label="جستجو (/)"]', 'button[aria-label*="جستجو"]'], {
      label: 'جستجو',
      durationMs: 580,
      curveDir: 1,
      hoverPauseMs: 110,
      pauseAfterMs: 360,
      inViewportOnly: true,
    });
    if (searchBtn) {
      await d.eval(`(() => {
        const inp = document.querySelector('[role="dialog"] input, input[type="search"], input[placeholder*="جستجو"]');
        if (inp) inp.focus();
      })()`);
      d.mark('search', { x: 960, y: 400, beatWord: 'هر کتابی تو ذهنته، اینجاست.', zoom: 1.05, holdSec: 1.8, preHoldSec: 0.30, sfx: 'swish' });
      await d.typeText('Harry Potter', 44);
      await d.sleep(720);

      const hpHit = await d.clickSearchResult('Harry Potter', {
        durationMs: 560,
        curveDir: -1,
        hoverPauseMs: 140,
        pauseAfterMs: 580,
      });
      const navOk = hpHit ? await d.waitForUrl('/books/', 2500) : false;
      if (!navOk) await d.goto(`/books/${HP_SLUG}`, 1300);
      else await d.sleep(620);
    } else {
      await d.goto(`/books/${HP_SLUG}`, 1300);
    }

    // 4) Enter Reader cleanly (NEVER click "تنظیمات مطالعه"!)
    const curUrl = await d.getUrl();
    if (!curUrl.includes('/books/read/')) {
      await d.scrollToTopAll();
      d.mark('book_detail', { x: 960, y: 540, beatWord: 'بزن بریم تو دلِ داستان.', zoom: 1.0, holdSec: 1.0, preHoldSec: 0.25, sfx: 'page_turn' });
      await d.sleep(360);
      const readLink = await d.glideAndClick(['a[href*="/books/read/"]'], {
        label: 'شروع مطالعه',
        durationMs: 560,
        curveDir: 1,
        hoverPauseMs: 70,
        pauseAfterMs: 220,
        inViewportOnly: true,
      });
      const entered = readLink ? await d.waitForUrl('/books/read/', 2000) : false;
      if (!entered) await d.goto(`/books/read/${HP_SLUG}?page=1`, 1200);
      else await d.sleep(40);
    }

    await d.waitForSelector('[data-paragraph-index], [role="article"]', 3200);
    const hasCh1 = await d.eval(`Boolean(window.__VS && window.__VS.findTextNode('Privet Drive'))`);
    if (!hasCh1) {
      await d.goto(`/books/read/${HP_SLUG}?page=1`, 1400);
      await d.waitForSelector('[data-paragraph-index], [role="article"]', 3200);
    }
    await d.eval(`document.documentElement.classList.add('dark');`);

    // Preload the deep page window around page ~188 WITHOUT blocking the reader:
    // kick it off in the background and inject the lyric paragraph immediately so
    // the viewer doesn't sit waiting on the opened book page before subtitles.
    await d.eval(`(() => {
      window.__vsPreloadPromise = (async () => {
        try {
          const ctrl = new AbortController();
          const tid = setTimeout(() => ctrl.abort(), 2600);
          const slug = ${JSON.stringify(HP_SLUG)};
          await Promise.all([
            fetch('/api/books/' + slug + '/pages?from=169&to=180&minimal=1', { signal: ctrl.signal }),
            fetch('/api/books/' + slug + '/pages?from=181&to=192&minimal=1', { signal: ctrl.signal }),
            fetch('/api/books/' + slug + '/pages?from=193&to=204&minimal=1', { signal: ctrl.signal }),
          ]);
          clearTimeout(tid);
        } catch {}
      })();
      return true;
    })()`);
    await d.scrollToTopAll();

    // Inject our seamless native-styled bilingual lyric + Muggles paragraphs deep at page 188!
    await d.injectLyricParagraph(LYRIC_EN, LYRIC_FA, MUGGLE_EN, MUGGLE_FA, 188);

    // 5) Reader opens -> click translation subtitles almost immediately -> silky deep fall!
    d.mark('reader_open', {
      x: 960,
      y: 540,
      beatWord: 'زیرنویسِ فارسی، درست مثل فیلم!',
      zoom: 1.0,
      holdSec: 0.16,
      preHoldSec: 0.02,
      sfx: 'page_turn',
    });
    const subBtn = await d.findElement([
      'button[aria-label="زیرنویس ترجمه فارسی"]',
      'button[title="زیرنویس ترجمه فارسی"]',
      'button[aria-label*="زیرنویس"]',
    ]);
    if (subBtn) {
      await d.glideAndClick(
        ['button[aria-label="زیرنویس ترجمه فارسی"]', 'button[title="زیرنویس ترجمه فارسی"]', 'button[aria-label*="زیرنویس"]'],
        {
          label: 'زیرنویس ترجمه فارسی',
          durationMs: 170,
          curveDir: 1,
          hoverPauseMs: 15,
          pauseAfterMs: 20,
          inViewportOnly: true,
        },
      );
      await d.eval(`document.body.setAttribute('data-vs-subtitles', 'on')`);
      // Real subtitles are now visible on the open pages -> copy their exact computed
      // font / size / color / border / spacing onto the injected lyric paragraph.
      const synced = await d.eval(`window.__VS && window.__VS.syncInjectedLyricStyles && window.__VS.syncInjectedLyricStyles()`);
      if (!synced) console.warn('      ⚠️ استایل زیرنویس واقعی برای پاراگراف تزریقی پیدا نشد');
    } else {
      await d.eval(`document.body.setAttribute('data-vs-subtitles', 'on')`);
      await d.eval(`window.__VS && window.__VS.syncInjectedLyricStyles && window.__VS.syncInjectedLyricStyles()`);
    }
    // Give the background preload at most a tiny grace window, then go straight to the slider!
    await d.eval(`Promise.race([window.__vsPreloadPromise || Promise.resolve(), new Promise((r) => setTimeout(r, 450))])`);

    // HUGE silky ease-in-ease-out deeper fall all the way down to page ~188 WITH vertical directional motion blur!
    d.mark('chapter_scroll', { x: 960, y: 540, beatWord: '', zoom: 1.0, holdSec: 4.7, preHoldSec: 0.16, sfx: 'dive_whoosh' });
    await d.smoothScrollToText('If you want it, you gotta prove it.', 4200, 0.40);
    await d.sleep(160);

    // =========================================================================
    // PIN #1 @ 17.250s — SILKY FULL-PHRASE HIGHLIGHT ("If you want it, you gotta prove it. Like we do it.")
    d.mark('lyrics_select_start', {
      x: 960,
      y: 440,
      beatWord: 'جمله‌های خفن رو قاپ بزن.',
      zoom: 1.10,
      holdSec: 4.9,
      preHoldSec: 0.20,
      pinGlobalSec: 17.25,
      sfx: 'select_tick',
    });
    const selFullLyric = await d.selectExactText('If you want it, you gotta prove it. Like we do it.', {
      dragDurationMs: 4050,
      glideDurationMs: 250,
    });
    // Bookzi's selection menu deliberately waits 260ms after mouseup before it appears.
    await d.sleep(430);

    if (selFullLyric) {
      await d.clickPinkHighlight({
        durationMs: 420,
        curveDir: -1,
        hoverPauseMs: 110,
        pauseAfterMs: 320,
      });
    }

    // =========================================================================
    // RE-SELECT "Like we do it" -> OPEN DICTIONARY -> WAIT FOR STABLE MODAL -> PIN #2 @ 25.15s SPEAK -> ADD TO VOCAB!
    // =========================================================================
    const selLike = await d.selectExactText('Like we do it', {
      dragDurationMs: 540,
      glideDurationMs: 260,
    });
    await d.sleep(430);

    if (selLike) {
      await d.clickSelectionAction('دیکشنری', {
        durationMs: 420,
        curveDir: -1,
        hoverPauseMs: 110,
        pauseAfterMs: 420,
      });

      const dlgOpen = await d.waitForSelector('[role="dialog"]', 4500);
      if (dlgOpen) {
        // Immediately install live observer guard before async fetches even finish so ZERO red error / Google literal text flashes!
        await d.eval('window.__VS && window.__VS.polishLikeWeDoItDialog()');
        await d.waitForNoText('در حال دریافت', 4500);
        await d.waitForStableBox('[role="dialog"]', 900);
        await d.eval('window.__VS && window.__VS.polishLikeWeDoItDialog()');
      }

      const stableDlg = (await d.waitForStableBox('[role="dialog"]', 600)) || (await d.measureBox('[role="dialog"]'));
      const dlgX = stableDlg?.x || 960;
      const dlgY = stableDlg?.y || 540;

      // 1) Glide cursor FIRST onto the exact Speaker button and hover calmly BEFORE pinning the click!
      const spkTarget = await d.eval(`window.__VS.findInDialog(['button[aria-label="پخش تلفظ صوتی"]', 'button[title="پخش تلفظ با صدای طبیعی"]', 'button[aria-label*="تلفظ"]'])`);
      if (spkTarget) {
        await d.glideOnly(spkTarget.x, spkTarget.y, { durationMs: 520, curveDir: 1 });
        await d.sleep(130);
      }

      // 2) PIN #2 @ 25.050s AT THE EXACT INSTANT OF CLICK -> Audio starts +130ms AFTER click (25.180s)!
      d.mark('lyrics_speak', {
        x: dlgX,
        y: dlgY,
        beatWord: 'معنی، تلفظ، ذخیره — بی‌دردسر.',
        zoom: 1.09,
        holdSec: 3.6,
        preHoldSec: 0.45,
        pinGlobalSec: 25.05,
        sfx: 'pop',
      });

      if (spkTarget) {
        await d.clickAt(spkTarget.x, spkTarget.y, {
          durationMs: 40,
          hoverPauseMs: 0,
          pauseAfterMs: 130,
          label: 'پخش تلفظ صوتی (Like we do it)',
          useDomClickFallback: true,
        });
      }
      // Audio strictly fires +130ms AFTER the click ripple (25.18s) — NEVER before the click!
      await d.capturePlayedAudio('like_we_do_it', 'Like we do it.', d.nowSec(), 25.18);
      await d.sleep(1450);

      // 3) Exact Add-to-Vocab button selector strictly inside [role="dialog"] + guaranteed error-free saved state!
      await d.clickDialogButton(
        [
          'button[title="افزودن به واژگان این کتاب"]',
          'button[title*="افزودن به واژگان"]',
          'button',
        ],
        {
          textIncludes: 'افزودن به واژگان',
          durationMs: 540,
          curveDir: -1,
          hoverPauseMs: 150,
          pauseAfterMs: 140,
          label: 'افزودن به واژگان این کتاب',
        },
      );
      await d.eval('window.__VS && window.__VS.ensureVocabAddedCleanly()');
      await d.sleep(780);

      // Cleanly close Dictionary dialog
      const closed = await d.clickDialogButton(
        ['button[aria-label="بستن پنجره"]', 'button[aria-label*="بستن"]', 'button[title*="بستن"]', 'button[aria-label="Close"]', 'button:has(svg.lucide-x)'],
        {
          durationMs: 360,
          hoverPauseMs: 70,
          pauseAfterMs: 240,
          label: 'بستن دیکشنری',
        },
      );
      if (!closed) {
        await d.pressKey('Escape');
        await d.sleep(260);
      }
    }

    // =========================================================================
    // OPEN AI ASSISTANT DIRECTLY (ZERO TEXT SELECTION ON MUGGLES!) -> POTTERHEAD QUESTION -> DROP #2 @ 37.266s!
    // =========================================================================
    await d.openReaderAiDirectly({ durationMs: 520, curveDir: 1, hoverPauseMs: 120, pauseAfterMs: 420 });
    // Wait up to 3.2s for the lazy-mounted AiChatPanel input to actually render in DOM
    for (let aiWait = 0; aiWait < 16; aiWait++) {
      const hasInput = await d.eval(`Boolean(document.querySelector('input[data-reader-input="true"], input[placeholder*="سوال"], textarea'))`);
      if (hasInput) break;
      await d.sleep(200);
    }
    const inp = await d.glideAndClick(['input[data-reader-input="true"]', 'input[placeholder*="سوال"]', 'textarea'], {
      label: 'ورودی AI',
      durationMs: 440,
      hoverPauseMs: 80,
      pauseAfterMs: 160,
      inViewportOnly: true,
    });
    if (inp) {
      const aiPanelBox = await d.measureBox(['aside', '[role="dialog"]', '[data-ai-panel]']);
      const aiX = aiPanelBox?.x || 1620;
      const aiY = aiPanelBox ? Math.max(300, aiPanelBox.y) : 500;

      d.mark('ai_typing', {
        x: aiX,
        y: aiY,
        beatWord: '',
        zoom: 1.07,
        holdSec: 2.5,
        preHoldSec: 0.25,
        sfx: 'swish',
      });

      const aiQuestion = 'توی کتاب اول هری پاتر، ماگل دقیقاً به کیا می‌گن و چرا دورسلی‌ها از جادو فراری‌اند؟';
      await d.eval(`(() => {
        const el = document.querySelector('input[data-reader-input="true"], input[placeholder*="سوال"], textarea');
        if (el) { el.focus(); el.select && el.select(); }
      })()`);
      await d.typeText(aiQuestion, 24);
      await d.sleep(180);
      // Guarantee the ENTIRE question is present in the controlled input before sending
      // (never submit a half-typed question if React dropped a fast insertText batch).
      const aiFilled = await d.eval(`(() => {
        const el = document.querySelector('input[data-reader-input="true"], input[placeholder*="سوال"], textarea');
        if (!el) return false;
        const want = ${JSON.stringify(aiQuestion)};
        if ((el.value || '').trim() === want) return true;
        const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
        const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
        if (setter) setter.call(el, want); else el.value = want;
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
        return (el.value || '').trim() === want;
      })()`);
      if (!aiFilled) console.warn('      ⚠️ متن سوال AI کامل در ورودی قرار نگرفت');
      await d.sleep(120);

      const sent = await d.glideAndClick(['form button[type="submit"]', 'button[type="submit"]'], {
        label: 'ارسال سوال پاترهد به AI',
        durationMs: 360,
        hoverPauseMs: 90,
        pauseAfterMs: 160,
        inViewportOnly: true,
      });
      if (!sent) {
        await d.pressKey('Enter');
        await d.sleep(160);
      }

      await d.waitForText('هاگوارتز', 5000);
      await d.sleep(240);

      d.mark('ai_reply', {
        x: aiX,
        y: Math.max(280, aiY - 20),
        beatWord: 'یه هم‌صحبتِ پاترهد وسط کتاب.',
        zoom: 1.09,
        holdSec: 3.4,
        preHoldSec: 0.25,
        sfx: 'ai_sparkle',
      });
      await d.sleep(3450);
    }
  },

  // =========================================================================
  // ACT 3: ALL 7 MAXED LEVEL-99 «علیرضا کارگر» FEATURE CARDS (ZERO EMPTY DATA!)
  // =========================================================================
  featureCards: [
    {
      id: 'vocab_game',
      route: '/vocabulary/match',
      title: 'لغت یاد بگیر، بی‌اینکه بفهمی',
      subtitle: 'مرور کلمه‌ها با بازی‌های سریع و باحال، به‌جای حفظ کردنِ خشک',
      waitMs: 1800,
      prepare: async (d) => {
        await d.eval(`(() => {
          const btn = Array.from(document.querySelectorAll('button')).find((b) => (b.innerText || '').includes('شروع بازی'));
          if (btn) btn.click();
        })()`);
        await d.sleep(900);

        const matchPairs = [
          ['trajectory', 'مسیر'],
          ['parchment', 'کاغذ'],
          ['craning', 'گردن'],
          ['relentless', 'بی‌وقفه'],
          ['serendipity', 'خوش‌اقبالی'],
          ['compounding', 'اثر مرکب'],
          ['ephemeral', 'گذرا'],
          ['resilience', 'تاب‌آوری'],
          ['luminous', 'درخشان'],
          ['solitude', 'خلوت'],
        ];
        const matched = await d.eval(`(async () => {
          const pairs = ${JSON.stringify(matchPairs)};
          const getBtns = () => Array.from(document.querySelectorAll('main button')).filter((b) => {
            const r = b.getBoundingClientRect();
            return r.width > 80 && r.height > 32 && !b.disabled;
          });
          let done = 0;
          for (const [en, faKey] of pairs) {
            if (done >= 2) break;
            const btns = getBtns();
            const enBtn = btns.find((b) => (b.innerText || b.getAttribute('aria-label') || '').toLowerCase().includes(en));
            const faBtn = btns.find((b) => (b.innerText || b.getAttribute('aria-label') || '').includes(faKey));
            if (enBtn && faBtn) {
              enBtn.click();
              await new Promise((r) => setTimeout(r, 220));
              faBtn.click();
              await new Promise((r) => setTimeout(r, 380));
              done++;
            }
          }
          const rem = getBtns().find((b) => /[A-Za-z]{4,}/.test(b.innerText || ''));
          if (rem) rem.click();
          return done;
        })()`);
        console.log('      🎮 جفت‌های وصل‌شده در بازی لغات:', matched);
        await d.sleep(320);
      },
    },
    {
      id: 'quotes',
      route: '/quotes',
      title: 'کوتِ کتاب، آماده‌ی اشتراک‌گذاری',
      subtitle: 'جملات محبوبت رو تو استودیوی طراحی نقل‌قول تبدیل به پست تلگرام یا استوری کن',
      waitMs: 1400,
      prepare: async (d) => {
        // Seed Harry Potter highlight directly on the http://localhost:3000 origin (not about:blank!)
        await d.eval(`(() => {
          const hl = ${JSON.stringify(JSON.stringify(SEEDED_HP_HIGHLIGHTS))};
          localStorage.setItem('ky_hl_${HP_SLUG}', hl);
          window.dispatchEvent(new Event('storage'));
        })()`);
        await d.sleep(300);
        // Reload directly on the 'هایلایت‌های من' tab so React reads ky_hl_${HP_SLUG} cleanly
        await d.goto('/quotes?tab=mine', 1500);
        await d.eval(`(() => {
          document.documentElement.classList.add('dark');
          document.documentElement.style.colorScheme = 'dark';
          const tabs = Array.from(document.querySelectorAll('button[role="tab"], button'));
          const myTab = tabs.find((b) => (b.innerText || '').includes('هایلایت‌های من'));
          if (myTab) myTab.click();
        })()`);
        await d.sleep(600);
        // Click the exact Harry Potter lyric highlight card ("If you want it, you gotta prove it. Like we do it.")
        await d.eval(`(() => {
          const matches = Array.from(document.querySelectorAll('article, section, div')).filter((el) => {
            const t = el.innerText || '';
            return /prove it|ثابتش کنی/i.test(t) && el.querySelector('button[title="طراحی و ساخت کارت استوری"], button[aria-label="طراحی و دانلود کارت"]');
          });
          matches.sort((a, b) => (a.innerText || '').length - (b.innerText || '').length);
          const btn = matches[0]?.querySelector('button[title="طراحی و ساخت کارت استوری"], button[aria-label="طراحی و دانلود کارت"]')
            || document.querySelector('button[title="طراحی و ساخت کارت استوری"]')
            || document.querySelector('button[aria-label="طراحی و دانلود کارت"]');
          if (btn) btn.click();
        })()`);
        for (let i = 0; i < 20; i++) {
          await d.sleep(150);
          const ready = await d.eval(`Boolean(document.querySelector('[role="dialog"] button'))`);
          if (ready) break;
        }
        await d.sleep(350);
        // Select Telegram banner (16:9), lined notebook paper ('کاغذ خط‌دار دفتری'), AND PINK marker!
        await d.eval(`(() => {
          const dialog = document.querySelector('[role="dialog"]');
          if (!dialog) return;
          const btns = Array.from(dialog.querySelectorAll('button'));
          const banner = btns.find((b) => /بنر افقی|۱۶:۹|16:9|کانال تلگرام/.test(b.innerText || ''));
          if (banner) banner.click();
          const notebook = btns.find((b) => /خط‌دار|خط دار|دفتری/.test(b.innerText || ''));
          if (notebook) notebook.click();
          const pinkBtn = btns.find((b) => {
            const lbl = (b.getAttribute('aria-label') || b.getAttribute('title') || b.innerText || '').toLowerCase();
            return /صورتی|pink|rose/.test(lbl);
          });
          if (pinkBtn) pinkBtn.click();
        })()`);
        await d.sleep(900);
      },
    },
    {
      id: 'dashboard',
      route: '/dashboard',
      title: 'میزِ مطالعه‌ی شخصی تو',
      subtitle: 'همه‌چیزِ کتاب‌خونی‌ت یک‌جا؛ دقیقاً از همون خطی ادامه بده که ولش کردی',
      fallbackRoute: '/library',
      fallbackTitle: 'کتابخانه‌ی سطح‌بندی‌شده',
      fallbackSubtitle: 'از مبتدی تا پیشرفته؛ داستانِ مناسبِ خودت رو خیلی راحت پیدا کن',
      waitMs: 1900,
      prepare: async (d) => {
        await d.dismissPopups();
        await d.sleep(240);
        await d.eval(`(() => {
          for (const el of document.querySelectorAll('[role="dialog"], .fixed.inset-0')) {
            const t = (el.innerText || '');
            if (/دستاورد جدید|آغاز سفر|خیلی خوبه/.test(t)) el.remove();
          }
          const main = document.querySelector('main') || document.body;

          // Show the selected profile photo (or initial) in the dashboard profile card
          const meAvatarImg = ${JSON.stringify(MOCK_USER.image || '')};
          const meInitial = ${JSON.stringify(MOCK_USER.initial || '')};
          const userIcon = main.querySelector('svg.lucide-user, svg[class*="lucide-user"]');
          if (userIcon && userIcon.parentElement) {
            const circle = userIcon.parentElement;
            if (meAvatarImg) {
              const img = document.createElement('img');
              img.src = meAvatarImg;
              img.alt = ${JSON.stringify(MOCK_USER.name)};
              img.style.cssText = 'width:100%;height:100%;object-fit:cover;border-radius:999px;display:block;';
              circle.innerHTML = '';
              circle.appendChild(img);
            } else if (meInitial) {
              circle.textContent = meInitial;
              circle.style.fontSize = '28px';
              circle.style.fontWeight = '900';
            }
          }

          const leafs = Array.from(main.querySelectorAll('h1, h2, h3, h4, p, span, div, strong')).filter((el) => el.children.length === 0);
          for (const el of leafs) {
            const t = (el.textContent || '').trim();
            if (t === 'داشبورد بوکزی' || t === 'کاربر مهمان') el.textContent = ${JSON.stringify(MOCK_USER.name)};
            else if (t === 'مبتدی' || /^مبتدی\\s/.test(t)) el.textContent = ${JSON.stringify(mockMeLevelTitle)};
            else if (/^عضو از/.test(t)) el.textContent = 'عضو از دی ۱۴۰۳ · حساب حرفه‌ای';
            else if (t === 'سطح ۱' || t === 'سطح 1') el.textContent = ${JSON.stringify(`سطح ${mockMeLevelNumberFa}`)};
            else if (/^[۰-۹0-9]+\\s*XP$/.test(t) || /^XP\\s*[۰-۹0-9]+$/.test(t)) el.textContent = ${JSON.stringify(mockMeXpLine)};
            else if (/تا سطح بعد/.test(t)) el.textContent = 'حداکثر سطح (MAX LEVEL)';
            else if (t === '۰ / ۳ انجام شده' || t === '0 / 3 انجام شده' || t === '۰/۳ انجام شده') el.textContent = '۳ / ۳ انجام شده';
            else if (/^[۰0]\\s*روز استمرار$/.test(t)) el.textContent = ${JSON.stringify(mockMeStreakLine)};
            else if (/^[۰0]\\s*کتاب تمام/.test(t)) el.textContent = ${JSON.stringify(mockMeBooksLine)};
            else if (/^[۰0]\\s*صفحه خوانده/.test(t)) el.textContent = ${JSON.stringify(mockMePagesLine)};
          }

          const allCards = Array.from(main.querySelectorAll('div')).filter((el) => {
            const r = el.getBoundingClientRect();
            return r.width > 160 && r.width < 460 && r.height > 70 && r.height < 190;
          });
          const setKpi = (needle, valueStr) => {
            const card = allCards.find((c) => (c.innerText || '').includes(needle));
            if (!card) return;
            const num = Array.from(card.querySelectorAll('span, p, div, strong, h2, h3')).find((el) => {
              const s = (el.textContent || '').trim();
              return el.children.length === 0 && (/^[۰-۹0-9,٬]+$/.test(s) || /XP/.test(s));
            });
            if (num) num.textContent = valueStr;
          };
          setKpi('امتیاز تجربه', ${JSON.stringify(mockMeXpLine)});
          setKpi('روز متوالی', ${JSON.stringify(toFaNum(MOCK_STATS.currentStreak))});
          setKpi('کتاب شروع', ${JSON.stringify(toFaNum(MOCK_STATS.booksStarted))});
          setKpi('صفحه خوانده', ${JSON.stringify(toFaNum(MOCK_STATS.pagesRead))});

          for (const el of leafs) {
            const t = (el.textContent || '').trim();
            const r = el.getBoundingClientRect();
            if ((t === '۱' || t === '1') && r.width < 48 && r.height < 48 && r.top > 200 && r.top < 720) {
              el.textContent = ${JSON.stringify(mockMeLevelNumberFa)};
            }
          }

          for (const bar of main.querySelectorAll('[role="progressbar"] > div, .bg-primary, [style*="width:"]')) {
            const st = bar.getAttribute('style') || '';
            const r = bar.getBoundingClientRect();
            if (r.height >= 4 && r.height <= 16 && /width:\\s*[0-9.]+%/.test(st)) {
              bar.style.width = '100%';
            }
          }
          for (const b of main.querySelectorAll('button, span, div')) {
            if (b.children.length === 0 && ((b.textContent || '').trim().includes('در حال انجام') || (b.textContent || '').trim().includes('دریافت پاداش'))) {
              b.textContent = '✓ تکمیل شد';
              b.style.color = '#7fe0a4';
              b.style.borderColor = 'rgba(127,224,164,0.45)';
            }
          }
        })()`);
      },
    },
    {
      id: 'goals',
      route: '/goals',
      fallbackRoute: '/vocabulary/practice',
      fallbackTitle: 'مرور هوشمند واژگان',
      fallbackSubtitle: 'لغت‌ها رو سر وقت مرور کن تا همیشه تو ذهنت بمونن',
      title: 'روتین بساز، نذار زنجیره‌ت پاره شه',
      subtitle: 'هدفِ روزانه‌ی خودت رو بذار و کم‌کم کتاب خوندن رو عادت کن',
      waitMs: 1800,
      prepare: async (d) => {
        await d.eval(`(() => {
          const main = document.querySelector('main') || document.body;

          const goalSpecs = [
            { title: 'هدف روزانه', rem: '۲ صفحه باقی‌مانده', cur: '۲۸', sub: 'از ۳۰ صفحه', pct: '۹۳٪', ratio: 0.93, color: '#d4b389' },
            { title: 'هدف هفتگی', rem: '۱۴ صفحه باقی‌مانده', cur: '۱۸۶', sub: 'از ۲۰۰ صفحه', pct: '۹۳٪', ratio: 0.93, color: '#e5a95c' },
            { title: 'هدف ماهانه', rem: '۴۰ صفحه باقی‌مانده', cur: '۷۶۰', sub: 'از ۸۰۰ صفحه', pct: '۹۵٪', ratio: 0.95, color: '#7fe0a4' },
          ];

          const allDivs = Array.from(main.querySelectorAll('div'));
          for (const g of goalSpecs) {
            const card = allDivs.find((el) => {
              const r = el.getBoundingClientRect();
              return r.width > 240 && r.width < 520 && r.height > 150 && r.height < 320 && (el.innerText || '').includes(g.title);
            });
            if (!card) continue;
            const leafs = Array.from(card.querySelectorAll('span, p, div, strong')).filter((el) => el.children.length === 0);
            for (const el of leafs) {
              const t = (el.textContent || '').trim();
              if (t.includes('باقی‌مانده')) el.textContent = g.rem;
              else if (/^از\\s*[۰-۹0-9]+\\s*صفحه/.test(t)) el.textContent = g.sub;
              else if (/^[۰-۹0-9]+\\s*[%٪]$/.test(t)) el.textContent = g.pct;
              else if (/^[۰-۹0-9]+$/.test(t)) el.textContent = g.cur;
            }
            const circles = Array.from(card.querySelectorAll('svg circle'));
            if (circles.length >= 2) {
              const prog = circles[circles.length - 1];
              const rad = parseFloat(prog.getAttribute('r') || '42');
              const circ = 2 * Math.PI * rad;
              prog.setAttribute('stroke-dasharray', circ.toFixed(1));
              prog.setAttribute('stroke-dashoffset', (circ * (1 - g.ratio)).toFixed(1));
              prog.style.strokeDasharray = circ.toFixed(1);
              prog.style.strokeDashoffset = (circ * (1 - g.ratio)).toFixed(1);
              prog.style.stroke = g.color;
              prog.setAttribute('stroke', g.color);
            }
          }

          const walk = document.createTreeWalker(main, NodeFilter.SHOW_TEXT);
          while (walk.nextNode()) {
            const n = walk.currentNode;
            let v = n.nodeValue || '';
            if (v.trim() === '۱ روز' || v.trim() === '۰ روز') v = '۳۱۲ روز';
            else if (v.includes('زنجیره فعلی:')) v = 'زنجیره فعلی: ۳۱۲ روز';
            else if (v.includes('طولانی‌ترین زنجیره:')) v = 'طولانی‌ترین زنجیره: ۳۱۲ روز';
            else if (v.includes('میانگین:')) v = 'میانگین: ۴۲ صفحه در روز';
            else if (v.includes('بهترین روز:')) v = 'بهترین روز: ۸۶ صفحه';
            else if (v.includes('با ۱ صفحه')) v = v.replace('با ۱ صفحه', 'با ۸۶ صفحه');
            n.nodeValue = v;
          }

          const speedHeading = Array.from(main.querySelectorAll('h2, h3, div, span')).find((el) =>
            el.children.length === 0 && (el.textContent || '').trim() === 'سرعت مطالعه'
          );
          if (speedHeading) {
            let box = speedHeading.parentElement;
            while (box && box !== main && box.getBoundingClientRect().height < 140) box = box.parentElement;
            const chartSvg = box ? Array.from(box.querySelectorAll('svg')).find((s) => s.getBoundingClientRect().width > 300) : null;
            if (chartSvg) {
              chartSvg.setAttribute('viewBox', '0 0 1000 180');
              chartSvg.innerHTML =
                '<defs><linearGradient id="spdFill" x1="0" y1="0" x2="0" y2="1">' +
                  '<stop offset="0%" stop-color="#e5a95c" stop-opacity="0.40"/>' +
                  '<stop offset="100%" stop-color="#e5a95c" stop-opacity="0.02"/>' +
                '</linearGradient></defs>' +
                '<path d="M20,136 C95,112 165,124 240,96 C320,68 400,98 485,72 C570,46 655,76 740,42 C825,18 905,36 980,18 L980,168 L20,168 Z" fill="url(#spdFill)"/>' +
                '<path d="M20,136 C95,112 165,124 240,96 C320,68 400,98 485,72 C570,46 655,76 740,42 C825,18 905,36 980,18" fill="none" stroke="#e5a95c" stroke-width="3.5" stroke-linecap="round"/>' +
                '<circle cx="240" cy="96" r="5" fill="#f4ede3" stroke="#e5a95c" stroke-width="2.5"/>' +
                '<circle cx="485" cy="72" r="5" fill="#f4ede3" stroke="#e5a95c" stroke-width="2.5"/>' +
                '<circle cx="740" cy="42" r="5" fill="#f4ede3" stroke="#e5a95c" stroke-width="2.5"/>' +
                '<circle cx="980" cy="18" r="6" fill="#e5a95c" stroke="#f4ede3" stroke-width="2.5"/>';
            }
          }

          const cells = Array.from(main.querySelectorAll('div, span')).filter((el) => {
            if (el.children.length > 0) return false;
            const r = el.getBoundingClientRect();
            return r.width >= 8 && r.width <= 28 && r.height >= 8 && r.height <= 28 && Math.abs(r.width - r.height) <= 4 && r.top > 620;
          });
          const shades = ['rgba(212,179,137,0.22)', 'rgba(212,179,137,0.45)', 'rgba(212,179,137,0.70)', 'rgba(229,169,92,0.88)', '#f2cb96'];
          cells.forEach((cell, i) => {
            const h = ((i * 2654435761) >>> 0) % 100;
            const lvl = h < 10 ? 0 : h < 30 ? 1 : h < 58 ? 2 : h < 84 ? 3 : 4;
            cell.style.backgroundColor = shades[lvl];
            cell.style.opacity = '1';
          });
        })()`);
      },
    },
    {
      id: 'achievements',
      route: '/achievements',
      title: 'برای هر قدم، یه حالِ خوب',
      subtitle: 'نشان‌ها و دستاوردهایی که انگیزه‌ی صفحه‌ی بعدی رو زنده نگه می‌دارن',
      waitMs: 1800,
      prepare: async (d) => {
        // Let the real Bookzi Achievements UI render cleanly (zero DOM hacks or fake boxes/checkmarks!)
        await d.sleep(600);
      },
    },
    {
      id: 'leaderboard',
      route: '/leaderboard',
      title: 'برای برنده شدن بیشتر تلاش کن',
      subtitle: 'جایگاهت رو تو جدول ببین و با مطالعه‌ی روزانه تا صدر بالا برو',
      waitMs: 1800,
      prepare: async (d) => {
        // Data comes cleanly from mock-data.mjs /api/leaderboard* mock — ZERO DOM hacking!
        await d.eval(`(() => {
          const wantTab = "ماه";
          const tabs = Array.from(document.querySelectorAll('button'));
          const hit = tabs.find((b) => (b.innerText || '').trim() === wantTab)
            || tabs.find((b) => (b.innerText || '').trim() === 'ماه');
          if (hit) hit.click();
        })()`);
        for (let i = 0; i < 20; i++) {
          await d.sleep(150);
          const ready = await d.eval(`(document.querySelector('main')?.innerText || '').includes(${JSON.stringify(LEADERBOARD_ENTRIES[0]?.name || '')})`);
          if (ready) break;
        }
        // Wait for AnimatedPersianNumber counters & spring layout animations to settle completely
        await d.sleep(1400);
      },
    },
  ],
};
