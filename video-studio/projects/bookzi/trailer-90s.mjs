/**
 * Bookzi (بوکزی) — Official 90-Second Cinematic Trailer Storyboard (v5.0)
 *
 * Visual DNA:
 *   - Addx Studio (N-WftcsNjPA): Warm paper curiosity hook, scattered spatial typography,
 *     split-frame hero visuals, zero brand mention until the finale.
 *   - LangEase (SgmuplXU2iY): High-energy beat-synced cuts, 3D fanned isolated UI cards,
 *     tilted 3D app windows, isolated center CTA, 3D depth-of-field carousel, 3-beat climax.
 *
 * Total runtime: ~90.0 seconds across 11 tightly choreographed scenes.
 */
import { makeBeatGrid } from '../../core/spring.mjs';

const grid = makeBeatGrid(120); // 120 BPM (0.5s/beat, 2.0s/bar)

export default {
  slug: 'bookzi-trailer-90s',
  bpm: 120,
  scenes: [
    // 1) ADDX-STYLE CURIOSITY HOOK (0:00 – 0:11) — NO BOOKZI LOGO!
    {
      id: '01-curiosity-hook',
      type: 'addx_hook',
      mode: 'light',
      duration: 11.0,
      noFadeIn: true,
      introLead: 'ببخشید وسط کارت اومدم،',
      introPill: 'یه سوال…',
      scattered: [
        { text: 'آخرین', x: 1420, y: 310, at: 0.12, size: 52 },
        { text: 'بار', x: 960, y: 240, at: 0.55, size: 48 },
        { text: 'کِی', x: 520, y: 390, at: 0.98, size: 56, accent: true },
        { text: 'یه کتاب انگلیسی رو', x: 1240, y: 660, at: 1.45, size: 50 },
        { text: 'بدون سرگردونی بین دیکشنری‌ها', x: 740, y: 790, at: 1.98, size: 38 },
      ],
      snapWord: 'تا صفحه‌ی آخر خوندی؟',
      closingLine1: 'اگه مجبور شدی مکث کنی و فکر کنی…',
      closingLine2: 'خیلی وقت گذشته.',
      sfx: [
        { type: 'pop', at: 0.65 },
        { type: 'type', at: 2.72 },
        { type: 'type', at: 3.15 },
        { type: 'pop', at: 3.58 },
        { type: 'type', at: 4.05 },
        { type: 'type', at: 4.58 },
        { type: 'impact', at: 5.30, vol: 0.85 },
        { type: 'whoosh', at: 6.80, dur: 0.35 },
        { type: 'pop', at: 8.05 },
        { type: 'riser', at: 9.85, dur: 1.15 },
      ],
    },

    // 2) SPLIT-FRAME ISOLATED HERO REVEAL (0:11 – 0:17) — Addx 0:25 + LangEase 0:02
    {
      id: '02-split-hero-book',
      type: 'split_hero',
      mode: 'light',
      duration: 6.0,
      rightWord: 'کتاب انگلیسی',
      leftWord: 'با زیرنویس فارسی',
      assetKey: 'book-card-1',
      fallbackKind: 'cover-atomic',
      cardW: 370,
      cardH: 540,
      sfx: [
        { type: 'impact', at: 0.02, vol: 0.9 },
        { type: 'whoosh', at: 0.15, dur: 0.4 },
      ],
    },

    // 3) 3D FANNED ISOLATED BOOK CARDS (0:17 – 0:23) — LangEase 0:17
    {
      id: '03-fan-library-cards',
      type: 'fan_cards',
      mode: 'light',
      duration: 6.0,
      headline: 'از A1 تا C2',
      sub: 'کتابخانه‌ی سطح‌بندی‌شده، بدون ترجمه‌های خشک',
      cards: [
        { assetKey: 'book-card-1', fallbackKind: 'cover-atomic', x: -570, y: -190, rot: -14, w: 260, h: 380, z: 20 },
        { assetKey: 'book-card-2', fallbackKind: 'cover-hp', x: 580, y: -170, rot: 13, w: 260, h: 380, z: 30 },
        { assetKey: 'book-card-3', fallbackKind: 'cover-hp', x: -520, y: 240, rot: -9, w: 245, h: 360, z: 10 },
        { assetKey: 'book-card-4', fallbackKind: 'cover-atomic', x: 540, y: 230, rot: 11, w: 245, h: 360, z: 15 },
      ],
      sfx: [
        { type: 'whoosh_deep', at: 0.0, dur: 0.5 },
        { type: 'pop', at: 0.18, vol: 0.7 },
        { type: 'pop', at: 0.28, vol: 0.7 },
        { type: 'pop', at: 0.38, vol: 0.7 },
      ],
    },

    // 4) 3D TILTED LIBRARY WINDOW + SILKY HUMAN CURSOR CLICK (0:23 – 0:30)
    {
      id: '04-library-3d-click',
      type: 'window_3d',
      mode: 'light',
      duration: 7.0,
      tag: 'ورود دو ثانیه‌ای، بدون نصب اپلیکیشن',
      plateKey: 'library-light',
      fallbackKind: 'reader_light',
      startRotY: -12,
      endRotY: -2,
      startRotX: 6,
      endRotX: 1,
      zoom: { at: 2.2, dur: 1.8, from: 1.0, to: 1.16, fx: 0.65, fy: 0.46 },
      cursor: { fromX: 520, fromY: 720, toX: 1040, toY: 420, startAt: 0.8, moveDur: 1.5, clickAt: 3.1, curveDir: -1 },
      sfx: [
        { type: 'whoosh', at: 0.0, dur: 0.4 },
      ],
    },

    // 5) 3D BOOK DETAIL SMOOTH SCROLL (0:30 – 0:38)
    {
      id: '05-book-detail-scroll',
      type: 'window_3d',
      mode: 'light',
      duration: 8.0,
      tag: 'سطح زبان، فهرست فصل‌ها و جزئیات کامل کتاب',
      plateKey: 'book-detail-light',
      fallbackKind: 'reader_light',
      startRotY: 8,
      endRotY: 0,
      startRotX: 4,
      endRotX: 0,
      scroll: { at: 1.1, dur: 4.8, from: 0, to: 680 },
      cursor: { fromX: 1120, fromY: 520, toX: 980, toY: 360, startAt: 1.2, moveDur: 3.8, curveDir: 1 },
      sfx: [
        { type: 'page_turn', at: 0.2 },
        { type: 'page_turn', at: 3.0, vol: 0.7 },
      ],
    },

    // 6) ISOLATED GLOWING CTA BUTTON (0:38 – 0:42) — LangEase 0:22
    {
      id: '06-isolated-cta',
      type: 'isolated_cta',
      mode: 'light',
      duration: 4.0,
      eyebrow: 'یک کلیک تا شروع داستان',
      label: 'شروع مطالعه',
      clickAt: 1.75,
      sfx: [
        { type: 'whoosh', at: 0.0, dur: 0.35 },
      ],
    },

    // 7) BILINGUAL READER + LIVE LIGHT -> DARK MODE WIPE (0:42 – 0:53)
    {
      id: '07-reader-light-to-dark',
      type: 'window_3d',
      mode: 'dark',
      duration: 11.0,
      tag: 'زیرنویس فارسی قابل کنترل · سوییچ آنی به حالت شب',
      plateKey: 'reader-light',
      fallbackKind: 'reader_light',
      wipeToPlate: 'reader-dark',
      wipeFallback: 'reader_dark',
      wipeAt: 4.8,
      wipeDur: 1.05,
      startRotY: -6,
      endRotY: 0,
      startRotX: 4,
      endRotX: 0,
      zoom: { at: 6.4, dur: 2.0, from: 1.0, to: 1.14, fx: 0.52, fy: 0.48 },
      cursor: { fromX: 920, fromY: 560, toX: 230, toY: 84, startAt: 2.6, moveDur: 1.7, clickAt: 4.65, sfxType: 'theme', curveDir: 1 },
      sfx: [
        { type: 'page_turn', at: 0.15 },
        { type: 'whoosh_deep', at: 4.85, dur: 0.65, vol: 0.8 },
      ],
    },

    // 8) ISOLATED DICTIONARY POP-OUT + PRONUNCIATION + SAVE (0:53 – 1:02)
    {
      id: '08-dictionary-popout',
      type: 'popout_element',
      mode: 'dark',
      duration: 9.0,
      bgPlateKey: 'reader-dark',
      elementKey: 'dictionary-card',
      fallbackKind: 'dictionary',
      rightWord: 'معنی و تلفظ',
      leftWord: 'وسط همان صفحه',
      cardW: 640,
      cardH: 410,
      cursor: { fromX: 1140, fromY: 720, toX: 1030, toY: 675, startAt: 2.0, moveDur: 1.4, clickAt: 3.7, sfxType: 'success' },
      appAudio: { key: 'pronunciation-trajectory', at: 1.4 },
      sfx: [
        { type: 'pop', at: 0.1, vol: 1.0 },
      ],
    },

    // 9) PAGE-AWARE AI ASSISTANT — LIVE TYPING & STREAMING (1:02 – 1:11)
    {
      id: '09-ai-assistant',
      type: 'ai_live_card',
      mode: 'dark',
      duration: 9.0,
      bgPlateKey: 'reader-dark',
      question: 'منظور نویسنده از «new trajectory» در این پاراگراف چیه؟',
      answer: '«trajectory» یعنی مسیر و جهت حرکت؛ اینجا نویسنده نشان می‌دهد چطور بهبودهای کوچکِ ۱ درصدی، مسیر تیم دوچرخه‌سواری بریتانیا را به‌کلی عوض کرد.',
      sfx: [
        { type: 'whoosh', at: 0.0, dur: 0.4 },
      ],
    },

    // 10) 3D HORIZONTAL DEPTH-OF-FIELD CAROUSEL (1:11 – 1:21) — LangEase 0:14
    {
      id: '10-ecosystem-carousel',
      type: 'carousel_3d',
      mode: 'dark',
      duration: 10.0,
      items: [
        { assetKey: 'match-board', fallbackKind: 'match_game', title: '۶ بازی تعاملی برای تثبیت لغات', sub: 'مرور زمان‌بندی‌شده لایتنر + امتیاز XP' },
        { assetKey: 'quote-card', fallbackKind: 'quote_card', title: 'استودیوی کارت نقل‌قول دوزبانه', sub: 'آماده‌ی استوری در ۲ کلیک، بدون نیاز به طراحی' },
        { assetKey: 'leaderboard-card', fallbackKind: 'leaderboard', title: 'رقابت، رکورد روزانه و آمار شمسی', sub: 'مطالعه‌ی زبان اصلی تبدیل به عادت روزمره می‌شود' },
      ],
      sfx: [
        { type: 'whoosh_deep', at: 0.0, dur: 0.45 },
        { type: 'success', at: 1.6, vol: 0.8 },
        { type: 'whoosh', at: 3.8, dur: 0.4 },
        { type: 'pop', at: 4.5, vol: 0.85 },
        { type: 'whoosh', at: 6.9, dur: 0.4 },
        { type: 'success', at: 7.7, vol: 0.85 },
      ],
    },

    // 11) 3-BEAT KINETIC CLIMAX (1:21 – 1:25) — LangEase 0:25
    {
      id: '11-kinetic-climax',
      type: 'kinetic_climax',
      mode: 'dark',
      duration: 4.0,
      words: ['بخوان.', 'بشنو.', 'مسلط شو.'],
    },

    // 12) GRAND BOOKZI REVEAL — ONLY AT THE VERY END! (1:25 – 1:30)
    {
      id: '12-brand-outro',
      type: 'brand_outro',
      mode: 'dark',
      duration: 5.0,
      noFadeOut: true,
      sfx: [
        { type: 'impact', at: 0.02, vol: 1.0 },
        { type: 'theme', at: 0.08, vol: 0.9 },
      ],
    },
  ],
};
