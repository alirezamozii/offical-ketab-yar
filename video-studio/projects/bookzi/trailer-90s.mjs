/**
 * Bookzi (بوکزی) — Fast, High-Energy Live-Video Trailer Storyboard (v7.0)
 *
 * - ZERO cringe intro — opens straight into fast zig-zag kinetic typography!
 * - ZERO fake UI & ZERO static screenshots — 100% REAL live recorded Bookzi video clips!
 * - Story flow:
 *   1) Fast Zig-Zag Kinetic Opener (0:00 – 0:03.6)
 *   2) REAL Home Page -> Live Light-to-Dark Theme Toggle Click -> Enter Library
 *   3) REAL Library -> Energetic Browse -> Open Atomic Habits
 *   4) REAL Book Detail -> Smooth Scroll -> Click «شروع مطالعه»
 *   5) REAL Reader -> Select & Highlight Passage -> Open REAL AI Panel -> Live Answer
 *   6) REAL Reader -> Click Word -> Open REAL Dictionary -> Pronunciation & Save to Vocab
 *   7) REAL Vocabulary Page (Seeded & Rich!) -> Interactive Cards
 *   8) REAL Quotes Studio & Leaderboard
 *   9) Rapid Cascading Stack Finale (All real clips fly in from top/bottom/left/right stacking on beat!)
 *  10) Sweeping Sparkle 3-Beat Climax: «بخوان. بشنو. مسلط شو.»
 *  11) Grand Bookzi Reveal: «بوکزی — زیست‌بومِ کتاب‌های دوزبانه» (ONLY AT THE END!)
 *
 * Tight energetic runtime: ~46.5s (snappy LangEase trailer tempo — zero slow dragging!)
 */
export default {
  slug: 'bookzi-trailer-v7',
  bpm: 124,
  musicDelaySec: 0, // Energetic music right from beat 1!
  scenes: [
    // 1) FAST ZIG-ZAG KINETIC OPENER (0:00 – 0:03.6) — Straight to the point, ZERO cringe!
    {
      id: '01-zigzag-opener',
      type: 'kinetic_zigzag',
      mode: 'light',
      duration: 3.6,
      noFadeIn: true,
      nodes: [
        { text: 'کتاب انگلیسی.', x: 1440, y: 270, at: 0.10, size: 54 },
        { text: 'بدون سرگردونی بین دیکشنری‌ها.', x: 640, y: 520, at: 0.95, size: 46 },
        { text: 'با صوت، زیرنویس و هوش مصنوعی.', x: 1260, y: 790, at: 1.85, size: 50, accent: true },
      ],
    },

    // 2) REAL HOME PAGE -> CLICK #theme-toggle (LIGHT -> DARK!) -> CLICK LIBRARY
    {
      id: '02-home-theme-live',
      type: 'live_video_3d',
      mode: 'dark',
      duration: 4.5,
      clipId: 'home-theme-to-library',
      speed: 1.25,
      title: 'از صفحه اصلی با یک کلیک به حالت شب و کتابخانه',
      startRotY: -10,
      endRotY: 0,
      startRotX: 5,
      endRotX: 0,
      sfx: [{ type: 'whoosh', at: 0.0, dur: 0.3 }],
    },

    // 3) REAL LIBRARY -> BROWSE & OPEN ATOMIC HABITS
    {
      id: '03-library-live',
      type: 'live_video_3d',
      mode: 'dark',
      duration: 4.2,
      clipId: 'library-to-book',
      speed: 1.3,
      title: 'کتابخانه‌ی سطح‌بندی‌شده از A1 تا C2',
      startRotY: 9,
      endRotY: 0,
      startRotX: 4,
      endRotX: 0,
      sfx: [{ type: 'swish', at: 0.0, dur: 0.28 }],
    },

    // 4) REAL BOOK DETAIL -> SMOOTH SCROLL -> CLICK START READING
    {
      id: '04-book-detail-live',
      type: 'live_video_3d',
      mode: 'dark',
      duration: 4.8,
      clipId: 'book-detail-scroll',
      speed: 1.35,
      title: 'جزئیات کامل، سطح زبان و شروع مطالعه',
      startRotY: -8,
      endRotY: 0,
      startRotX: 4,
      endRotX: 0,
      sfx: [{ type: 'page_turn', at: 0.1 }],
    },

    // 5) REAL READER -> HIGHLIGHT PASSAGE -> REAL AI CHAT PANEL LIVE ANSWER!
    {
      id: '05-reader-highlight-ai',
      type: 'live_video_3d',
      mode: 'dark',
      duration: 7.2,
      clipId: 'reader-highlight-and-ai',
      speed: 1.2,
      title: 'هایلایت کن و همان‌جا از هوش مصنوعی بپرس',
      startRotY: 7,
      endRotY: 0,
      startRotX: 3,
      endRotX: 0,
      zoom: { at: 2.5, dur: 1.6, from: 1.0, to: 1.08, fx: 0.25, fy: 0.5 },
      sfx: [
        { type: 'whoosh_deep', at: 0.0, dur: 0.35 },
        { type: 'ai_sparkle', at: 4.2, vol: 0.85 },
      ],
    },

    // 6) REAL READER -> REAL DICTIONARY POPUP -> PRONUNCIATION + SAVE TO VOCAB!
    {
      id: '06-reader-dictionary-live',
      type: 'live_video_3d',
      mode: 'dark',
      duration: 5.0,
      clipId: 'reader-dictionary-save',
      speed: 1.25,
      title: 'معنی، تلفظ و ذخیره در واژگان با یک کلیک',
      startRotY: -8,
      endRotY: 0,
      startRotX: 4,
      endRotX: 0,
      sfx: [
        { type: 'bubble', at: 0.15, vol: 0.9 },
        { type: 'success', at: 3.6, vol: 0.9 },
      ],
    },

    // 7) REAL VOCABULARY PAGE (POPULATED WITH REAL WORDS!)
    {
      id: '07-vocabulary-live',
      type: 'live_video_3d',
      mode: 'dark',
      duration: 4.2,
      clipId: 'vocabulary-live',
      speed: 1.3,
      title: 'واژگان ذخیره‌شده و تمرین هوشمند',
      startRotY: 8,
      endRotY: 0,
      startRotX: 4,
      endRotX: 0,
      sfx: [{ type: 'swish', at: 0.0, dur: 0.28 }],
    },

    // 8) REAL QUOTES STUDIO & LEADERBOARD
    {
      id: '08-quotes-leaderboard-live',
      type: 'live_video_3d',
      mode: 'dark',
      duration: 4.2,
      clipId: 'quotes-and-leaderboard',
      speed: 1.35,
      title: 'کارت نقل‌قول دوزبانه و جدول رتبه‌بندی',
      startRotY: -7,
      endRotY: 0,
      startRotX: 3,
      endRotX: 0,
      sfx: [{ type: 'whoosh', at: 0.0, dur: 0.28 }],
    },

    // 9) RAPID CASCADING STACK FINALE (Real clips fly in from top/bottom/left/right stacking on beat!)
    {
      id: '09-cascade-stack',
      type: 'cascade_stack',
      mode: 'dark',
      duration: 3.4,
      banner: 'همه‌چیز در یک زیست‌بوم زنده',
      layers: [
        { clipId: 'home-theme-to-library', from: 'top', at: 0.05, x: -70, y: -35, rot: -4 },
        { clipId: 'library-to-book', from: 'right', at: 0.45, x: 75, y: 20, rot: 4 },
        { clipId: 'book-detail-scroll', from: 'bottom', at: 0.85, x: -55, y: 35, rot: -3 },
        { clipId: 'reader-highlight-and-ai', from: 'left', at: 1.25, x: 55, y: -20, rot: 3 },
        { clipId: 'reader-dictionary-save', from: 'top', at: 1.65, x: -20, y: 10, rot: -2 },
        { clipId: 'vocabulary-live', from: 'bottom', at: 2.05, x: 0, y: 0, rot: 0 },
      ],
    },

    // 10) SWEEPING SPARKLE 3-BEAT CLIMAX («بخوان. بشنو. مسلط شو.»)
    {
      id: '10-kinetic-climax',
      type: 'kinetic_climax',
      mode: 'dark',
      duration: 2.8,
      words: ['بخوان.', 'بشنو.', 'مسلط شو.'],
    },

    // 11) GRAND BOOKZI REVEAL — ONLY AT THE VERY END!
    {
      id: '11-brand-outro',
      type: 'brand_outro',
      mode: 'dark',
      duration: 4.0,
      noFadeOut: true,
      sfx: [
        { type: 'impact', at: 0.02, vol: 1.0 },
        { type: 'theme', at: 0.08, vol: 0.9 },
      ],
    },
  ],
};
