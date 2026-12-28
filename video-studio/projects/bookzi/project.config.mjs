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
 *   - Potterhead Muggles AI Chat -> Readable Persian answer -> Drop #2 @ 37.266s -> 9 Maxed Level-99 Feature Cards!
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  HP_SLUG,
  INITIAL_VOCAB,
  LEADERBOARD_ENTRIES,
  LYRIC_EN,
  LYRIC_FA,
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
      localStorage.setItem('ky_hl_${HP_SLUG}', ${JSON.stringify(JSON.stringify(SEEDED_HP_HIGHLIGHTS))});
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
    d.mark('theme_dark', { x: 960, y: 540, beatWord: 'وایبت شبانه‌ست؟ حله.', zoom: 1.0, holdSec: 1.15, preHoldSec: 0.25, sfx: 'theme' });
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
        hoverPauseMs: 130,
        pauseAfterMs: 650,
        inViewportOnly: true,
      });
      const entered = readLink ? await d.waitForUrl('/books/read/', 2400) : false;
      if (!entered) await d.goto(`/books/read/${HP_SLUG}?page=2`, 1800);
      else await d.sleep(1000);
    }

    await d.waitForSelector('[data-paragraph-index], [role="article"]', 4500);
    const hasCh1 = await d.eval(`Boolean(window.__VS && window.__VS.findTextNode('Privet Drive'))`);
    if (!hasCh1) {
      await d.goto(`/books/read/${HP_SLUG}?page=2`, 1800);
      await d.waitForSelector('[data-paragraph-index], [role="article"]', 4500);
    }
    await d.eval(`document.documentElement.classList.add('dark');`);
    await d.scrollToTopAll();

    // Inject our seamless native-styled bilingual lyric + Muggles paragraphs deep down in Chapter 1!
    await d.injectLyricParagraph(LYRIC_EN, LYRIC_FA, MUGGLE_EN, MUGGLE_FA);
    await d.sleep(320);

    // 5) Reader opens clean (zoom=1.00) -> Click real "زیرنویس ترجمه فارسی" -> HUGE silky half-chapter scroll WITH vertical motion blur!
    d.mark('reader_open', {
      x: 960,
      y: 540,
      beatWord: 'زیرنویسِ فارسی، درست مثل فیلم!',
      zoom: 1.0,
      holdSec: 2.2,
      preHoldSec: 0.30,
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
          durationMs: 620,
          curveDir: 1,
          hoverPauseMs: 130,
          pauseAfterMs: 420,
          inViewportOnly: true,
        },
      );
      await d.eval(`document.body.setAttribute('data-vs-subtitles', 'on')`);
    } else {
      await d.eval(`document.body.setAttribute('data-vs-subtitles', 'on')`);
      await d.sleep(450);
    }

    // HUGE silky ease-in-ease-out half-chapter drop WITH vertical directional motion blur!
    d.mark('chapter_scroll', { x: 960, y: 540, beatWord: '', zoom: 1.0, holdSec: 2.55, preHoldSec: 0.25, sfx: 'whoosh' });
    await d.smoothScrollToText('If you want it, you gotta prove it.', 2450, 0.40);
    await d.sleep(220);

    // =========================================================================
    // PIN #1 @ 17.150s — WORD-BY-WORD SLOW HIGHLIGHT ON "IF YOU WANT IT! YOU GOTTA PROVE IT!"
    // =========================================================================
    d.mark('lyrics_select_start', {
      x: 960,
      y: 440,
      beatWord: 'جمله‌های خفن رو قاپ بزن.',
      zoom: 1.11,
      holdSec: 4.5,
      preHoldSec: 0.20,
      pinGlobalSec: 17.15,
      sfx: 'select_tick',
    });
    const selLyric = await d.selectExactText('If you want it, you gotta prove it.', {
      dragDurationMs: 3250,
      glideDurationMs: 260,
    });
    await d.sleep(380);

    if (selLyric) {
      // Click PINK HIGHLIGHT right as "LIKE WE DO IT!" (#1) hits (~20.9s)!
      await d.clickPinkHighlight({
        durationMs: 440,
        curveDir: -1,
        hoverPauseMs: 110,
        pauseAfterMs: 380,
      });
    }

    // =========================================================================
    // CONTINUATION (~21.9s): SELECT "Like we do it" -> OPEN DICTIONARY -> PIN #2 @ 25.45s SPEAK!
    // =========================================================================
    const selLike = await d.selectExactText('Like we do it', {
      dragDurationMs: 620,
      glideDurationMs: 280,
    });
    await d.sleep(380);

    if (selLike) {
      await d.clickSelectionAction('دیکشنری', {
        durationMs: 440,
        curveDir: -1,
        hoverPauseMs: 110,
        pauseAfterMs: 420,
      });

      const dlgOpen = await d.waitForSelector('[role="dialog"]', 4500);
      if (dlgOpen) {
        await d.waitForNoText('در حال دریافت', 4500);
        // Guarantee crisp native-looking Dictionary content for the phrase "Like we do it" even if API schema differs!
        await d.eval(`(() => {
          const dlg = document.querySelector('[role="dialog"]');
          if (!dlg) return;
          const txt = dlg.innerText || '';
          if (txt.includes('پیدا نشد') || txt.includes('یافت نشد') || txt.includes('خطا') || txt.length < 110) {
            const titleEl = dlg.querySelector('h2, h3');
            if (titleEl) titleEl.textContent = 'Like we do it';
            const area = Array.from(dlg.querySelectorAll('div')).find((el) =>
              (el.innerText || '').includes('پیدا نشد') || (el.innerText || '').includes('یافت نشد') || (el.innerText || '').includes('خطا')
            );
            if (area) {
              area.innerHTML =
                '<div dir="rtl" style="padding:14px 18px;border-radius:14px;background:rgba(212,179,137,0.09);border:1px solid rgba(212,179,137,0.28);text-align:right;">' +
                  '<div style="font-size:24px;font-weight:900;color:#f4ede3;margin-bottom:6px;">به سبکِ خودمون</div>' +
                  '<div style="font-size:14px;color:#d4b389;margin-bottom:12px;">اون‌جوری که ما انجامش می‌دیم — با استایل و کیفیتِ بی‌رقیب</div>' +
                  '<div style="display:flex;flex-wrap:wrap;gap:8px;margin-bottom:14px;">' +
                    '<span style="padding:4px 12px;border-radius:999px;background:rgba(212,179,137,0.16);color:#f4ede3;font-size:12px;">به روش خودمون</span>' +
                    '<span style="padding:4px 12px;border-radius:999px;background:rgba(212,179,137,0.16);color:#f4ede3;font-size:12px;">حرفه‌ای و بی‌نقص</span>' +
                    '<span style="padding:4px 12px;border-radius:999px;background:rgba(212,179,137,0.16);color:#f4ede3;font-size:12px;">با استایل خاص</span>' +
                  '</div>' +
                  '<div dir="ltr" style="font-size:13px;color:#c9bfb2;border-top:1px solid rgba(212,179,137,0.16);padding-top:10px;text-align:left;">' +
                    '“If you want it, you gotta prove it — <b>like we do it</b>.”' +
                  '</div>' +
                '</div>';
            }
          }
        })()`);
      }

      const dialogBox = await d.measureBox('[role="dialog"]');
      const dlgX = dialogBox?.x || 960;
      const dlgY = dialogBox?.y || 540;

      // Move cursor calmly onto the Speaker button BEFORE the exact 25.45s vocal pocket!
      const spkPos = await d.findElement(
        ['[role="dialog"] button[aria-label="پخش تلفظ صوتی"]', '[role="dialog"] button[aria-label*="تلفظ"]', 'button[aria-label="پخش تلفظ صوتی"]'],
        null,
        { inViewportOnly: true },
      );
      if (spkPos) {
        await d.glideOnly(spkPos.x, spkPos.y, { durationMs: 650, curveDir: 1 });
        await d.sleep(160);
      }

      // PIN #2 @ 25.450s — RIGHT IN THE CLEAN VOCAL POCKET AFTER "LIKE WE DOOOOO IT!"
      d.mark('lyrics_speak', {
        x: dlgX,
        y: dlgY,
        beatWord: 'معنی، تلفظ، ذخیره — بی‌دردسر.',
        zoom: 1.10,
        holdSec: 3.6,
        preHoldSec: 0.35,
        pinGlobalSec: 25.45,
        sfx: 'pop',
      });
      if (spkPos) {
        await d.clickAt(spkPos.x, spkPos.y, { durationMs: 80, hoverPauseMs: 0, pauseAfterMs: 160, label: 'تلفظ صوتی Like we do it' });
        await d.capturePlayedAudio('like_we_do_it', 'Like we do it.', d.nowSec(), 25.45);
      } else {
        await d.capturePlayedAudio('like_we_do_it', 'Like we do it.', d.nowSec(), 25.45);
      }
      await d.sleep(1550);

      // Calmly click "افزودن به واژگان" (genuinely unsaved -> flips live to "اضافه شد ✓"!)
      await d.glideAndClick(['[role="dialog"] button', 'button'], {
        textIncludes: 'افزودن به واژگان',
        label: 'افزودن به واژگان',
        durationMs: 680,
        curveDir: -1,
        hoverPauseMs: 200,
        pauseAfterMs: 950,
        inViewportOnly: true,
      });

      const closed = await d.glideAndClick(['[role="dialog"] button[aria-label="بستن پنجره"]', '[role="dialog"] button[aria-label*="بستن"]'], {
        label: 'بستن دیکشنری',
        durationMs: 380,
        hoverPauseMs: 70,
        pauseAfterMs: 260,
        inViewportOnly: true,
      });
      if (!closed) {
        await d.pressKey('Escape');
        await d.sleep(300);
      }
    }

    // =========================================================================
    // POTTERHEAD MUGGLES AI QUESTION -> MEDIUM PERSIAN REPLY -> DROP #2 @ 37.266s!
    // =========================================================================
    const selMuggle = await d.selectExactText('ordinary Muggles', {
      dragDurationMs: 420,
      glideDurationMs: 360,
    });
    await d.sleep(320);
    if (selMuggle) {
      await d.clickSelectionAction('پرسش از AI', {
        durationMs: 480,
        curveDir: 1,
        hoverPauseMs: 140,
        pauseAfterMs: 520,
      });

      const inp = await d.glideAndClick(['input[data-reader-input="true"]', 'input[placeholder*="سوال"]', 'textarea'], {
        label: 'ورودی AI',
        durationMs: 440,
        hoverPauseMs: 90,
        pauseAfterMs: 180,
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
          zoom: 1.08,
          holdSec: 2.6,
          preHoldSec: 0.30,
          sfx: 'swish',
        });

        await d.typeText('توی کتاب اول هری پاتر، ماگل دقیقاً به کیا می‌گن و چرا دورسلی‌ها از جادو فراری‌ان؟', 24);
        await d.sleep(200);

        const sent = await d.glideAndClick(['form button[type="submit"]', 'button[type="submit"]'], {
          label: 'ارسال سوال پاترهد به AI',
          durationMs: 380,
          hoverPauseMs: 110,
          pauseAfterMs: 180,
          inViewportOnly: true,
        });
        if (!sent) {
          await d.pressKey('Enter');
          await d.sleep(180);
        }

        await d.waitForText('ماگل', 4500);
        await d.sleep(240);

        d.mark('ai_reply', {
          x: aiX,
          y: Math.max(280, aiY - 20),
          beatWord: 'یه هم‌صحبتِ پاترهد وسط کتاب.',
          zoom: 1.10,
          holdSec: 3.6,
          preHoldSec: 0.25,
          sfx: 'ai_sparkle',
        });
        await d.sleep(3650);
      }
    }
  },

  // =========================================================================
  // ACT 3: ALL 9 MAXED LEVEL-99 «علیرضا کارگر» FEATURE CARDS (ZERO EMPTY DATA!)
  // =========================================================================
  featureCards: [
    {
      id: 'vocabulary',
      route: '/vocabulary',
      title: 'بانکِ لغتِ اختصاصی خودت',
      subtitle: 'هر کلمه‌ای که چشمت رو گرفت، با معنی و جمله‌ی اصلی کتاب همیشه پیشته',
      waitMs: 1900,
      waitForNoText: 'بارگذاری واژگان',
      prepare: async (d) => {
        await d.eval(`(() => {
          const cards = Array.from(document.querySelectorAll('main div, section div'));
          const setMetric = (labelNeedle, faVal) => {
            for (const c of cards) {
              const txt = (c.innerText || '').trim();
              if (txt.length < 48 && txt.includes(labelNeedle)) {
                const nums = Array.from(c.querySelectorAll('span, p, div, strong, h2, h3')).filter((el) => {
                  const t = (el.textContent || '').trim();
                  return el.children.length === 0 && /^[۰-۹0-9,٬]+$/.test(t);
                });
                if (nums.length) { nums[0].textContent = faVal; break; }
              }
            }
          };
          setMetric('کل واژه', '۱,۴۲۰');
          setMetric('مرور شده', '۱,۲۸۵');
          setMetric('تسلط کامل', '۱,۱۲۰');
          setMetric('جدید', '۴۵');
        })()`);
      },
    },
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
      title: 'کوتِ کتاب، آماده‌ی استوری',
      subtitle: 'پاراگراف‌های محبوبت رو با چند کلیک تبدیل به کارت‌های شیک کن',
      waitMs: 1800,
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

          const leafs = Array.from(main.querySelectorAll('h1, h2, h3, h4, p, span, div, strong')).filter((el) => el.children.length === 0);
          for (const el of leafs) {
            const t = (el.textContent || '').trim();
            if (t === 'داشبورد بوکزی' || t === 'کاربر مهمان') el.textContent = 'علیرضا کارگر';
            else if (t === 'مبتدی' || /^مبتدی\\s/.test(t)) el.textContent = 'افسانه‌ای · سطح ۹۹';
            else if (/^عضو از/.test(t)) el.textContent = 'عضو از دی ۱۴۰۳ · حساب حرفه‌ای';
            else if (t === 'سطح ۱' || t === 'سطح 1') el.textContent = 'سطح ۹۹';
            else if (/^[۰-۹0-9]+\\s*XP$/.test(t) || /^XP\\s*[۰-۹0-9]+$/.test(t)) el.textContent = '۹۸,۴۵۰ XP';
            else if (/تا سطح بعد/.test(t)) el.textContent = 'حداکثر سطح (MAX LEVEL)';
            else if (t === '۰ / ۳ انجام شده' || t === '0 / 3 انجام شده' || t === '۰/۳ انجام شده') el.textContent = '۳ / ۳ انجام شده';
            else if (/^[۰0]\\s*روز استمرار$/.test(t)) el.textContent = '۳۱۲ روز استمرار';
            else if (/^[۰0]\\s*کتاب تمام/.test(t)) el.textContent = '۴۸ کتاب تمام‌شده';
            else if (/^[۰0]\\s*صفحه خوانده/.test(t)) el.textContent = '۱۲,۴۸۰ صفحه خوانده‌شده';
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
          setKpi('امتیاز تجربه', '۹۸,۴۵۰ XP');
          setKpi('روز متوالی', '۳۱۲');
          setKpi('کتاب شروع', '۴۸');
          setKpi('صفحه خوانده', '۱۲,۴۸۰');

          for (const el of leafs) {
            const t = (el.textContent || '').trim();
            const r = el.getBoundingClientRect();
            if ((t === '۱' || t === '1') && r.width < 48 && r.height < 48 && r.top > 200 && r.top < 720) {
              el.textContent = '۹۹';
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
            if (b.children.length === 0 && (b.textContent || '').trim() === 'در حال انجام') {
              b.textContent = '✓ تکمیل شد';
              b.style.color = '#7fe0a4';
              b.style.borderColor = 'rgba(127,224,164,0.45)';
            }
          }
        })()`);
      },
    },
    {
      id: 'stats',
      route: '/stats',
      title: 'ببین چقدر پیشرفت کردی',
      subtitle: 'تصویرِ شفاف از مسیر مطالعه‌ت، بدون شلوغی و جدول‌های خسته‌کننده',
      waitMs: 1800,
      prepare: async (d) => {
        await d.eval(`(() => {
          const main = document.querySelector('main') || document.body;

          const leafs = Array.from(main.querySelectorAll('h1, h2, h3, p, span, div, strong')).filter((el) => el.children.length === 0);
          for (const el of leafs) {
            const t = (el.textContent || '').trim();
            const r = el.getBoundingClientRect();
            if (/^[۰-۹0-9,٬]+$/.test(t) && r.height > 42 && r.top < 460) {
              el.textContent = '۱۲,۴۸۰';
            } else if (/^[۰-۹0-9]+\\s*کتاب$/.test(t)) {
              el.textContent = '۴۸ کتاب';
            } else if (/^[۰-۹0-9,٬]+\\s*صفحه$/.test(t)) {
              el.textContent = '۱۲,۴۸۰ صفحه';
            } else if (/^[۰-۹0-9,٬]+\\s*دقیقه$/.test(t)) {
              el.textContent = '۴,۹۲۰ دقیقه';
            } else if (/^[۰-۹0-9]+\\s*\\/\\s*[۰-۹0-9]+$/.test(t)) {
              el.textContent = '۲۲ / ۲۲';
            }
          }

          const boxes = Array.from(main.querySelectorAll('div')).filter((el) => {
            const r = el.getBoundingClientRect();
            return r.width > 120 && r.width < 380 && r.height > 44 && r.height < 120;
          });
          const fillBox = (lbl, val) => {
            const box = boxes.find((b) => (b.innerText || '').includes(lbl));
            if (!box) return;
            const n = Array.from(box.querySelectorAll('span, p, div, strong')).find((el) => {
              const s = (el.textContent || '').trim();
              return el.children.length === 0 && /^[۰-۹0-9,٬\\s/]+$/.test(s);
            });
            if (n) n.textContent = val;
          };
          fillBox('سطح', '۹۹');
          fillBox('استریک', '۳۱۲');
          fillBox('واژه', '۱,۴۲۰');
          fillBox('دستاورد', '۲۲ / ۲۲');

          const emptyGenre = Array.from(main.querySelectorAll('p, div, span')).find((el) =>
            (el.innerText || '').includes('هنوز ژانری برای نمایش وجود ندارد')
          );
          if (emptyGenre) {
            let panel = emptyGenre.parentElement;
            while (panel && panel !== main && panel.getBoundingClientRect().width < 520) panel = panel.parentElement;
            if (panel) {
              const genres = [
                ['فانتزی و جادویی', 42, '۲۰ کتاب', 'linear-gradient(90deg,#e2be8e,#b88346)'],
                ['توسعه‌ی فردی و روان‌شناسی', 26, '۱۲ کتاب', 'linear-gradient(90deg,#7fe0a4,#3a9e68)'],
                ['علمی‌تخیلی', 16, '۸ کتاب', 'linear-gradient(90deg,#7cb4f5,#3c6eb8)'],
                ['ادبیات کلاسیک جهان', 10, '۵ کتاب', 'linear-gradient(90deg,#d894e8,#8a4da6)'],
                ['معمایی و هیجان‌انگیز', 6, '۳ کتاب', 'linear-gradient(90deg,#f08ca8,#b54868)'],
              ];
              panel.innerHTML =
                '<div dir="rtl" style="width:100%;display:flex;flex-direction:column;gap:14px;padding:12px 10px;">' +
                genres.map(([name, pct, count, grad]) =>
                  '<div style="display:flex;flex-direction:column;gap:6px;">' +
                    '<div style="display:flex;justify-content:space-between;font-size:14px;">' +
                      '<span style="color:#f4ede3;font-weight:700;">' + name + '</span>' +
                      '<span style="color:#d4b389;font-weight:700;">' + count + ' · ' + String(pct).replace(/[0-9]/g, d => '۰۱۲۳۴۵۶۷۸۹'[d]) + '٪</span>' +
                    '</div>' +
                    '<div style="width:100%;height:10px;border-radius:999px;background:rgba(255,255,255,0.07);overflow:hidden;">' +
                      '<div style="width:' + pct + '%;height:100%;border-radius:999px;background:' + grad + ';"></div>' +
                    '</div>' +
                  '</div>'
                ).join('') +
                '</div>';
            }
          }
        })()`);
      },
    },
    {
      id: 'goals',
      route: '/goals',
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
        await d.eval(`(() => {
          const main = document.querySelector('main') || document.body;

          const leafs = Array.from(main.querySelectorAll('h1, h2, h3, p, span, div, strong')).filter((el) => el.children.length === 0);
          for (const el of leafs) {
            const t = (el.textContent || '').trim();
            if (/^[۰-۹0-9]+\\s*از\\s*[۰-۹0-9]+\\s*دستاورد/.test(t)) {
              el.textContent = '۲۲ از ۲۲ دستاورد باز شده — ۱۰۰٪ تکمیل شده';
            } else if (/مجموع XP کسب/.test(t)) {
              el.textContent = 'مجموع XP کسب‌شده از دستاوردها: ۱۸,۵۰۰ XP';
            } else if (/^[۰-۹0-9]{1,2}\\s*[%٪]$/.test(t)) {
              el.textContent = '۱۰۰٪';
            } else if (/^[۰-۹0-9,٬]+\\s*XP$/.test(t) || /^XP\\s*[۰-۹0-9,٬]+$/.test(t)) {
              el.textContent = '۱۸,۵۰۰ XP';
            } else if (t === '۱' || t === '1') {
              const r = el.getBoundingClientRect();
              if (r.top > 220 && r.top < 410) el.textContent = '۲۲';
            } else if (/^[۰-۹0-9]+\\s*\\/\\s*([۰-۹0-9]+)/.test(t)) {
              const m = t.match(/\\/\\s*([۰-۹0-9,٬]+)/);
              if (m) el.textContent = t.replace(/^[۰-۹0-9]+/, m[1]);
            }
          }

          for (const c of main.querySelectorAll('svg circle')) {
            const r = parseFloat(c.getAttribute('r') || '0');
            if (r >= 22) {
              const circ = 2 * Math.PI * r;
              c.setAttribute('stroke-dasharray', circ.toFixed(1));
              c.setAttribute('stroke-dashoffset', '0');
              c.style.strokeDashoffset = '0';
              c.style.stroke = '#e5b876';
            }
          }

          const cards = Array.from(main.querySelectorAll('div')).filter((el) => {
            const r = el.getBoundingClientRect();
            return r.width > 200 && r.width < 460 && r.height > 100 && r.height < 260 && r.top > 420;
          });
          const uniqueCards = cards.filter((el) => !cards.some((other) => other !== el && other.contains(el)));
          uniqueCards.forEach((card) => {
            card.style.opacity = '1';
            card.style.filter = 'none';
            card.style.borderColor = 'rgba(212,179,137,0.44)';
            card.style.background = 'linear-gradient(145deg, rgba(46,36,26,0.94), rgba(26,20,15,0.96))';
            const iconBox = Array.from(card.querySelectorAll('div')).find((d) => {
              const r = d.getBoundingClientRect();
              return r.width >= 30 && r.width <= 64 && r.height >= 30 && r.height <= 64 && d.querySelector('svg');
            });
            if (iconBox && !iconBox.dataset.vsUnlocked) {
              iconBox.dataset.vsUnlocked = '1';
              iconBox.style.background = 'linear-gradient(135deg,#f0c77f,#b57834)';
              iconBox.style.color = '#1a140e';
              iconBox.innerHTML = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>';
            }
            for (const bar of card.querySelectorAll('[style*="width:"]')) {
              const r = bar.getBoundingClientRect();
              if (r.height >= 2 && r.height <= 12) {
                bar.style.width = '100%';
                bar.style.background = 'linear-gradient(90deg,#e5b876,#7fe0a4)';
              }
            }
          });
        })()`);
      },
    },
    {
      id: 'collections',
      route: '/collections',
      title: 'قفسه‌ی کتاب‌ها به سلیقه‌ی خودت',
      subtitle: 'کتاب‌ها رو هرجور دوست داری دسته‌بندی کن؛ از حس‌وحال تا سطح زبان',
      waitMs: 1800,
      prepare: async (d) => {
        await d.eval(`(() => {
          const main = document.querySelector('main') || document.body;

          const kpiCards = Array.from(main.querySelectorAll('div')).filter((el) => {
            const r = el.getBoundingClientRect();
            return r.width > 180 && r.width < 460 && r.height > 60 && r.height < 160 && r.top < 360;
          });
          const setKpi = (needle, val) => {
            const c = kpiCards.find((x) => (x.innerText || '').includes(needle));
            if (!c) return;
            const n = Array.from(c.querySelectorAll('span, p, div, strong')).find((el) =>
              el.children.length === 0 && /^[۰-۹0-9]+$/.test((el.textContent || '').trim())
            );
            if (n) n.textContent = val;
          };
          setKpi('کل پلی‌لیست', '۶');
          setKpi('سفارشی', '۲');
          setKpi('دسته‌بندی', '۶۴');
          setKpi('بیشترین کتاب', '۲۸');

          const counts = [
            ['علاقه‌مندی', '۱۸ کتاب'],
            ['بعداً می‌خوانم', '۱۴ کتاب'],
            ['در حال مطالعه', '۴ کتاب'],
            ['تکمیل شده', '۲۸ کتاب'],
          ];
          const tiles = Array.from(main.querySelectorAll('a, div')).filter((el) => {
            const r = el.getBoundingClientRect();
            return r.width > 240 && r.width < 560 && r.height > 140 && r.height < 340 && r.top > 300;
          });
          for (const [titleKey, valStr] of counts) {
            const tile = tiles.find((t) => (t.innerText || '').includes(titleKey));
            if (!tile) continue;
            const w = document.createTreeWalker(tile, NodeFilter.SHOW_TEXT);
            while (w.nextNode()) {
              const s = w.currentNode.nodeValue || '';
              if (/^[۰0]\\s*کتاب$/.test(s.trim()) || s.includes('۰ کتاب')) {
                w.currentNode.nodeValue = s.replace(/[۰0]\\s*کتاب/, valStr);
              }
            }
          }
        })()`);
      },
    },
    {
      id: 'leaderboard',
      route: '/leaderboard',
      title: 'رقابتِ رفاقتیِ کتاب‌خون‌ها',
      subtitle: 'ببین این هفته کی بیشتر غرقِ داستان شده و رتبه‌ت رو بکش بالا',
      waitMs: 1800,
      prepare: async (d) => {
        // Click "ماه" (not SSR-cached "هفته") so TanStack Query fetches /api/leaderboard
        // through our CDP mock and renders all 9 entries from mock-data.mjs natively!
        await d.eval(`(() => {
          const tab = Array.from(document.querySelectorAll('button')).find((b) => (b.innerText || '').trim() === 'ماه');
          if (tab) tab.click();
        })()`);
        for (let i = 0; i < 16; i++) {
          await d.sleep(150);
          const ready = await d.eval(`(document.querySelector('main')?.innerText || '').includes(${JSON.stringify(LEADERBOARD_ENTRIES[0].name)})`);
          if (ready) break;
        }

        // Read dynamically from LEADERBOARD_ENTRIES in ./mock-data.mjs
        // In RTL Bookzi podium: Left = #2 Silver, Center = #1 Gold, Right = #3 Bronze
        const me = LEADERBOARD_ENTRIES.find((u) => u.isCurrentUser) || LEADERBOARD_ENTRIES[2];
        const podiumLeft = LEADERBOARD_ENTRIES[1];   // #2 Neda
        const podiumCenter = LEADERBOARD_ENTRIES[0]; // #1 محمود مرادی
        const podiumRight = LEADERBOARD_ENTRIES[2];  // #3 علیرضا کارگر
        const rowSpecs = LEADERBOARD_ENTRIES.slice(3, 9).map((u) => ({
          name: u.name,
          xp: toFaNum(u.xpGained),
          pages: `${toFaNum(u.pagesRead)} صفحه`,
          lvl: `سطح ${toFaNum(u.level)}`,
        }));
        const podiumTargets = [podiumLeft, podiumCenter, podiumRight].map((u) => ({
          name: u.name,
          initial: u.avatar,
          xp: toFaNum(u.xpGained),
        }));
        const meRankFa = toFaNum(me.rank);
        const meXpFa = `${toFaNum(me.xpGained)} XP`;
        const mePagesFa = `${toFaNum(me.pagesRead)} صفحه`;

        const verified = await d.eval(`(() => {
          const main = document.querySelector('main') || document.body;
          const podiumTargets = ${JSON.stringify(podiumTargets)};
          const rowSpecs = ${JSON.stringify(rowSpecs)};

          const wTop = document.createTreeWalker(main, NodeFilter.SHOW_TEXT);
          while (wTop.nextNode()) {
            const n = wTop.currentNode;
            const t = (n.nodeValue || '').trim();
            if (t === '#۱۱' || t === '#11' || t === '۱۱#') n.nodeValue = ${JSON.stringify('#' + meRankFa)};
            else if (/۱۱\\s*از\\s*۱۱|11\\s*از\\s*11/.test(t)) n.nodeValue = ${JSON.stringify(meRankFa + ' از ۱,۲۴۰')};
            else if (t === '۰ XP' || t === 'XP ۰' || t === '0 XP') n.nodeValue = ${JSON.stringify(meXpFa)};
            else if (t === '۰ صفحه' || t === '0 صفحه') n.nodeValue = ${JSON.stringify(mePagesFa)};
            else if (t === 'بدون تغییر') n.nodeValue = '+۲ صعود';
          }

          const initialTxt = main.innerText || '';
          const alreadyMocked = podiumTargets.every((t) => initialTxt.includes(t.name));

          if (!alreadyMocked) {
            const podiumNames = Array.from(main.querySelectorAll('span, p, div, h3, h4, strong')).filter((el) => {
              if (el.children.length > 0) return false;
              const t = (el.textContent || '').trim();
              const r = el.getBoundingClientRect();
              if (r.top < 320 || r.top > 660 || r.width < 36) return false;
              // Match actual full names (including Neda or Persian names, excluding short badges like "شما")
              if (!(/^[\\u0600-\\u06FF\\s\\u200c]{4,28}$/.test(t) && t.includes(' ')) && !/^[A-Za-z][A-Za-z\\s]{2,20}$/.test(t)) return false;
              if (/هفته|ماه|سال|همیشه|امروز|لیدربرد|امتیاز|صفحه|سطح|رتبه|صعود|تغییر|شما/.test(t)) return false;
              return true;
            });

            if (podiumNames.length >= 3) {
              // In RTL grid-cols-3 [top3[1], top3[0], top3[2]]: rightmost = #2, center = #1, leftmost = #3
              const top3 = podiumNames.slice(0, 3).sort((a, b) => b.getBoundingClientRect().left - a.getBoundingClientRect().left);
              const rtlOrderTargets = [podiumTargets[0], podiumTargets[1], podiumTargets[2]];
              top3.forEach((nameEl, idx) => {
                const target = rtlOrderTargets[idx];
                nameEl.textContent = target.name;
                let col = nameEl.parentElement;
                for (let d = 0; d < 4 && col && col !== main; d++) {
                  const r = col.getBoundingClientRect();
                  if (r.height > 120 && r.width < 320) break;
                  col = col.parentElement;
                }
                if (col) {
                  const colLeafs = Array.from(col.querySelectorAll('span, p, div, strong')).filter((x) => x.children.length === 0);
                  for (const lf of colLeafs) {
                    const s = (lf.textContent || '').trim();
                    if (/^[آ-یA-Za-z]$/.test(s)) lf.textContent = target.initial;
                    else if (/^[۰-۹0-9,٬]{2,7}$/.test(s) && s !== '۱' && s !== '۲' && s !== '۳') lf.textContent = target.xp;
                  }
                }
              });
            }

            const rows = Array.from(main.querySelectorAll('div, li')).filter((el) => {
              const r = el.getBoundingClientRect();
              return r.top > 630 && r.width > 420 && r.height >= 44 && r.height <= 115;
            });
            const uniqueRows = rows.filter((el) => !rows.some((other) => other !== el && other.contains(el)));
            uniqueRows.sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top);
            uniqueRows.slice(0, rowSpecs.length).forEach((row, idx) => {
              const spec = rowSpecs[idx];
              if (!spec) return;
              const rLeafs = Array.from(row.querySelectorAll('span, p, div, strong')).filter((x) => x.children.length === 0);
              for (const lf of rLeafs) {
                const s = (lf.textContent || '').trim();
                if (/^[۰-۹0-9,٬]{2,6}$/.test(s)) lf.textContent = spec.xp;
                else if (/صفحه\\s*[۰-۹0-9]+|[۰-۹0-9]+\\s*صفحه/.test(s)) lf.textContent = spec.pages;
                else if (/^سطح\\s*[۰-۹0-9]+/.test(s)) lf.textContent = spec.lvl;
              }
            });
          }

          const txt = main.innerText || '';
          return {
            first: podiumTargets[1].name,
            second: podiumTargets[0].name,
            third: podiumTargets[2].name,
            alreadyMocked,
            okFirst: txt.includes(podiumTargets[1].name),
            okSecond: txt.includes(podiumTargets[0].name),
            okThird: txt.includes(podiumTargets[2].name),
          };
        })()`);
        console.log('      🏆 تایید سکوی لیدربرد از mock-data.mjs:', JSON.stringify(verified));
      },
    },
  ],
};
