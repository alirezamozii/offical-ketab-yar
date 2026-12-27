/**
 * Bookzi (بوکزی) — v18.0 Exact Millisecond Beat-Locked Storyboard
 *
 * Mathematically locked to trailer-music.mp3 (exact loop duration = 33.096s):
 *   Act 1 (4.170s)   curiosity_zigzag — 00.000s -> 04.170s (Countdown -> Drop #1!)
 *   Act 2 (33.096s)  one_take_cinema  — 04.170s -> 37.266s (Pinned @ 17.15s "If you want it, you gotta prove it"
 *                                       & @ 25.45s Dictionary speaks "Like we do it." -> Drop #2 @ 37.266s!)
 *   Act 3 (13.030s)  feature_cards    — 37.266s -> 50.296s (9 Level-99 Feature Cards + 3x3 Bento Wall)
 *   Act 4 (5.000s)   kinetic_climax   — 50.296s -> 55.296s (Exact Chorus #2 hits: 50.30s / 52.05s / 54.00s!)
 *   Act 5 (5.154s)   brand_outro      — 55.296s -> 60.450s (Logo + radial-masked "LIKE WEEEEEE DOOOOOOO IT!" @ 55.946s -> 58.30s!)
 */

export default {
  id: 'bookzi-trailer-v18',
  musicVolume: 0.45,
  musicStart: 0,
  act2EndTargetSec: 37.266,

  acts: [
    {
      type: 'curiosity_zigzag',
      duration: 4.170,
      snapAt: 2.25,
      words: [
        { text: 'آخرین بار کِی', x: 0.72, y: 0.27, t: 0.14, size: 74, dotOffsetY: 72, sfx: 'bubble' },
        { text: 'یه کتاب انگلیسی رو', x: 0.30, y: 0.48, t: 0.88, size: 68, dotOffsetY: 72, sfx: 'swish' },
        { text: 'بدون جنگ با دیکشنری', x: 0.56, y: 0.72, t: 1.54, size: 58, dotOffsetY: 72, accent: true, sfx: 'type' },
      ],
      punchline1: 'تا صفحه‌ی آخر خوندی؟',
      punchline2: 'بیا قلقش رو عوض کنیم.',
    },
    {
      type: 'one_take_cinema',
      duration: 33.096,
    },
    {
      type: 'feature_cards',
      duration: 13.030,
      bentoDuration: 3.130,
      bentoHeadlineHtml: 'یه دنیای کامل برای <span>عاشق‌های داستان</span>',
    },
    {
      type: 'kinetic_climax',
      duration: 5.000,
      beats: ['داستانت رو.', 'راحت.', 'زندگی کن.'],
      // Exact local beat edges matching 50.296s ("If you want it"), 52.046s ("You gotta prove it"), 53.996s ("Like we do it")!
      beatTimes: [0.0, 1.75, 3.70, 5.00],
    },
    {
      type: 'brand_outro',
      duration: 5.154,
      // Starts at 55.296s + 0.650s = 55.946s (EXACT start of final stretched "LIKE WEEEEEEE DOOOOOOO IT!!")
      lyricStartLocal: 0.650,
    },
  ],
};
