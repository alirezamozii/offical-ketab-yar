/**
 * Bookzi (بوکزی) — v22.0 Exact Millisecond Beat-Locked Storyboard
 *
 * Act 3 timing budget (LOCKED at 13.030s so Act 4 Chorus #2 lands at EXACT 50.296s!):
 *   - Bento Wall        : 2.080s
 *   - 5 Feature Cards   : 0.880s each (4.400s total)
 *   - Leaderboard Hero  : 6.550s (leaderboardWeight: 7.45 -> 1.25s readable "رفاقت و رقابت"
 *                         + silky 0.90s zoom-to-fullscreen + slower #100->#3 climb + 1.10s Podium lock!)
 */
export default {
  id: 'bookzi-trailer-v22',
  musicVolume: 0.45,
  musicStart: 0,
  act2EndTargetSec: 37.266,

  acts: [
    {
      type: 'curiosity_zigzag',
      duration: 4.170,
      snapAt: 2.18,
      words: [
        { text: 'آخرین بار کِی', x: 0.72, y: 0.25, t: 0.14, size: 90, dotOffsetY: 82, sfx: 'bubble' },
        { text: 'یه کتاب انگلیسی رو', x: 0.29, y: 0.47, t: 0.84, size: 82, dotOffsetY: 82, sfx: 'swish' },
        { text: 'بدون جنگ با دیکشنری', x: 0.56, y: 0.72, t: 1.48, size: 70, dotOffsetY: 84, accent: true, sfx: 'type' },
      ],
      punchline1: 'تا صفحه‌ی آخر خوندی؟',
      punchline2: 'بیا قفلش رو بشکنیم.',
    },
    {
      type: 'one_take_cinema',
      duration: 33.096,
    },
    {
      type: 'feature_cards',
      duration: 13.030,
      bentoDuration: 2.080,
      leaderboardWeight: 7.45,
      bentoHeadlineHtml: 'یه دنیای کامل برای <span>عاشقان کتاب</span>',
    },
    {
      type: 'kinetic_climax',
      duration: 5.000,
      beats: ['داستانت رو.', 'راحت.', 'زندگی کن.'],
      beatTimes: [0.0, 1.75, 3.70, 5.00],
    },
    {
      type: 'brand_outro',
      duration: 5.554,
      lyricStartLocal: 0.550,
      weLocal: 0.780,
      doLocal: 1.050,
      itLocal: 1.880,
    },
  ],
};
