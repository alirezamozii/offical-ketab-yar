/**
 * Bookzi (بوکزی) — Standalone Showcase Mock Data Module (v18.0)
 *
 * ALL mock data for video recording lives strictly in THIS file — never mixed
 * into the recording engine (`core/recorder.mjs`, `core/compositor.mjs`) or
 * Bookzi's production app/database.
 *
 * Used by:
 *   1. `video-studio/projects/bookzi/project.config.mjs` (automated 120fps recording)
 *   2. `video-studio/scripts/apply-mock-data.mjs` (standalone .bat launcher / export)
 *   3. `video-studio/apply-mock-data.bat` (one-click Windows launcher)
 */

export const HP_SLUG = 'harry-potter-and-the-philosophers-stone-brit-ed';

const NOW = Date.now();
const DAY = 86_400_000;

// ── 1) Logged-in Showcase User ──────────────────────────────────────────────
export const MOCK_USER = {
  id: 'u_alireza_kargar',
  name: 'علیرضا کارگر',
  initial: 'ع',
  username: 'alireza',
  email: 'alireza@bookzi.ir',
  role: 'OWNER',
  image: null,
};

// ── 2) Maxed-out, Coherent v18.0 Showcase Stats ─────────────────────────────
export const MOCK_STATS = {
  totalXP: 98_450,
  totalXPDisplayFa: '۹۸,۴۵۰ XP',
  level: 99,
  levelTitle: 'افسانه‌ای · سطح ۹۹',
  progressPercentage: 100,
  xpForCurrentLevel: 98_450,
  xpForNextLevel: 98_450,
  pagesRead: 12_480,
  booksStarted: 48,
  booksCompleted: 48,
  booksInProgress: 4,
  totalReadingMinutes: 4_920,
  totalReadingHours: 82,
  currentStreak: 312,
  longestStreak: 312,
  totalReadingDays: 312,
  vocabCount: 1_420,
  vocabReviewed: 1_285,
  vocabMastered: 1_120,
  vocabNew: 45,
  gamesPlayed: 186,
  consistencyScore: 96,
  avgPagesPerDay: 42,
  bestDayPages: 86,
  bestHour: 22,
  bestDayOfWeek: 5, // پنجشنبه
  achievementsTotalXP: 18_500,
  collectionsTotalBooks: 64,
  memberSinceIso: new Date(NOW - 410 * DAY).toISOString(),
};

// ── 3) Exact Leaderboard Order (9 users as requested: 1 محمود مرادی, 2 Neda, 3 علیرضا کارگر...) ──
export const LEADERBOARD_ENTRIES = [
  { rank: 1, ownerId: 'u1', name: 'محمود مرادی', username: 'mahmood', avatar: 'م', xpGained: 12_840, pagesRead: 712, totalXP: 104_200, level: 99, levelTitle: 'افسانه‌ای', isCurrentUser: false, rankChange: 1 },
  { rank: 2, ownerId: 'u2', name: 'Neda', username: 'neda', avatar: 'N', xpGained: 11_920, pagesRead: 648, totalXP: 99_800, level: 99, levelTitle: 'افسانه‌ای', isCurrentUser: false, rankChange: 0 },
  { rank: 3, ownerId: MOCK_USER.id, name: MOCK_USER.name, username: MOCK_USER.username, avatar: MOCK_USER.initial, xpGained: 10_650, pagesRead: 584, totalXP: MOCK_STATS.totalXP, level: 99, levelTitle: 'افسانه‌ای', isCurrentUser: true, rankChange: 2 },
  { rank: 4, ownerId: 'u4', name: 'آریانا قویدل', username: 'ariana', avatar: 'آ', xpGained: 9_480, pagesRead: 512, totalXP: 84_100, level: 94, levelTitle: 'پیشرفته', isCurrentUser: false, rankChange: 1 },
  { rank: 5, ownerId: 'u5', name: 'آیسان رضایی', username: 'aysan', avatar: 'آ', xpGained: 8_720, pagesRead: 468, totalXP: 78_900, level: 89, levelTitle: 'پیشرفته', isCurrentUser: false, rankChange: -1 },
  { rank: 6, ownerId: 'u6', name: 'مجید آذرخش', username: 'majid_az', avatar: 'م', xpGained: 7_960, pagesRead: 425, totalXP: 72_400, level: 85, levelTitle: 'حرفه‌ای', isCurrentUser: false, rankChange: 2 },
  { rank: 7, ownerId: 'u7', name: 'علی', username: 'ali', avatar: 'ع', xpGained: 6_840, pagesRead: 372, totalXP: 64_200, level: 80, levelTitle: 'حرفه‌ای', isCurrentUser: false, rankChange: 0 },
  { rank: 8, ownerId: 'u8', name: 'رضا', username: 'reza', avatar: 'ر', xpGained: 5_920, pagesRead: 318, totalXP: 56_800, level: 75, levelTitle: 'پیشگام', isCurrentUser: false, rankChange: -1 },
  { rank: 9, ownerId: 'u9', name: 'مجید', username: 'majid', avatar: 'م', xpGained: 5_140, pagesRead: 274, totalXP: 49_500, level: 70, levelTitle: 'پیشگام', isCurrentUser: false, rankChange: 0 },
];

export const SEEDED_LEADERBOARD = {
  period: 'weekly',
  entries: LEADERBOARD_ENTRIES,
  leaderboard: LEADERBOARD_ENTRIES,
  users: LEADERBOARD_ENTRIES,
  currentUserRank: LEADERBOARD_ENTRIES.find((u) => u.isCurrentUser)?.rank || 3,
  currentUserRankChange: LEADERBOARD_ENTRIES.find((u) => u.isCurrentUser)?.rankChange || 2,
  totalUsers: 1240,
};

// ── 4) All 22 Real Bookzi Achievements (100% Unlocked!) ────────────────────
const ACHIEVEMENT_CATALOG = [
  { id: 'first-book', title: 'آغاز سفر', description: 'اولین کتاب را شروع کن', icon: '📖', color: 'from-amber-400 to-orange-500', rarity: 'common', category: 'reading', xpReward: 250, maxProgress: 1, unit: 'کتاب', daysAgo: 390 },
  { id: 'books-5', title: 'کتاب‌خوان', description: '۵ کتاب را شروع کن', icon: '🌟', color: 'from-amber-500 to-yellow-600', rarity: 'common', category: 'reading', xpReward: 350, maxProgress: 5, unit: 'کتاب', daysAgo: 340 },
  { id: 'books-10-start', title: 'فصل‌خوان', description: '۱۰ کتاب را شروع کن', icon: '🗂️', color: 'from-emerald-400 to-teal-600', rarity: 'rare', category: 'reading', xpReward: 450, maxProgress: 10, unit: 'کتاب', daysAgo: 295 },
  { id: 'first-finish', title: 'پایان اولین کتاب', description: 'یک کتاب را تا انتها بخوان', icon: '🏆', color: 'from-emerald-400 to-teal-500', rarity: 'common', category: 'reading', xpReward: 350, maxProgress: 1, unit: 'کتاب', daysAgo: 375 },
  { id: 'books-finish-3', title: 'پایان‌بنده', description: '۳ کتاب را تمام کن', icon: '🎓', color: 'from-teal-400 to-emerald-600', rarity: 'rare', category: 'reading', xpReward: 550, maxProgress: 3, unit: 'کتاب', daysAgo: 315 },
  { id: 'books-finish-10', title: 'استاد کتابخانه', description: '۱۰ کتاب را کامل بخوان', icon: '📚', color: 'from-amber-400 to-amber-700', rarity: 'epic', category: 'reading', xpReward: 950, maxProgress: 10, unit: 'کتاب', daysAgo: 180 },
  { id: 'pages-100', title: 'صد برگ', description: '۱۰۰ صفحه مطالعه کن', icon: '📄', color: 'from-stone-400 to-stone-600', rarity: 'common', category: 'reading', xpReward: 300, maxProgress: 100, unit: 'صفحه', daysAgo: 365 },
  { id: 'pages-500', title: 'پانصد برگ', description: '۵۰۰ صفحه مطالعه کن', icon: '📜', color: 'from-emerald-400 to-teal-600', rarity: 'rare', category: 'reading', xpReward: 600, maxProgress: 500, unit: 'صفحه', daysAgo: 270 },
  { id: 'reader-10', title: 'وفادار به کتاب', description: 'در ۱۰ روز مختلف مطالعه کن', icon: '🗓️', color: 'from-amber-400 to-orange-500', rarity: 'common', category: 'streak', xpReward: 350, maxProgress: 10, unit: 'روز', daysAgo: 350 },
  { id: 'streak-3', title: 'سه روز متوالی', description: '۳ روز پشت سر هم بخوان', icon: '🔥', color: 'from-amber-400 to-orange-600', rarity: 'common', category: 'streak', xpReward: 250, maxProgress: 3, unit: 'روز', daysAgo: 380 },
  { id: 'streak-7', title: 'یک هفته پایدار', description: '۷ روز متوالی مطالعه', icon: '⚡', color: 'from-emerald-400 to-teal-600', rarity: 'rare', category: 'streak', xpReward: 500, maxProgress: 7, unit: 'روز', daysAgo: 360 },
  { id: 'streak-30', title: 'یک ماه پایدار', description: '۳۰ روز متوالی مطالعه', icon: '👑', color: 'from-yellow-400 to-amber-600', rarity: 'epic', category: 'streak', xpReward: 950, maxProgress: 30, unit: 'روز', daysAgo: 260 },
  { id: 'streak-30-cur', title: 'شعله‌ی خاموش‌نشدنی', description: 'استمرار فعلی ۳۰ روزه', icon: '🌙', color: 'from-amber-300 to-orange-600', rarity: 'epic', category: 'streak', xpReward: 950, maxProgress: 30, unit: 'روز', daysAgo: 98 },
  { id: 'vocab-50', title: 'واژه‌شناس', description: '۵۰ واژه ذخیره کن', icon: '📝', color: 'from-emerald-400 to-teal-600', rarity: 'common', category: 'vocabulary', xpReward: 400, maxProgress: 50, unit: 'واژه', daysAgo: 330 },
  { id: 'vocab-200', title: 'گنجینه‌دار واژگان', description: '۲۰۰ واژه ذخیره کن', icon: '💎', color: 'from-amber-400 to-amber-600', rarity: 'rare', category: 'vocabulary', xpReward: 800, maxProgress: 200, unit: 'واژه', daysAgo: 220 },
  { id: 'vocab-500', title: 'فرهنگ‌نامه‌ی زنده', description: '۵۰۰ واژه ذخیره کن', icon: '🧠', color: 'from-rose-400 to-amber-600', rarity: 'legendary', category: 'vocabulary', xpReward: 1500, maxProgress: 500, unit: 'واژه', daysAgo: 112 },
  { id: 'games-5', title: 'بازی‌باز', description: '۵ بازی واژگان انجام بده', icon: '🎮', color: 'from-emerald-400 to-teal-600', rarity: 'common', category: 'games', xpReward: 400, maxProgress: 5, unit: 'بازی', daysAgo: 325 },
  { id: 'games-25', title: 'استاد رقابت واژگان', description: '۲۵ بازی واژگان انجام بده', icon: '🎯', color: 'from-amber-400 to-orange-600', rarity: 'epic', category: 'games', xpReward: 900, maxProgress: 25, unit: 'بازی', daysAgo: 145 },
  { id: 'level-10', title: 'سطح ۱۰', description: 'به سطح ۱۰ برس', icon: '🌱', color: 'from-stone-400 to-stone-600', rarity: 'common', category: 'level', xpReward: 500, maxProgress: 10, unit: 'سطح', daysAgo: 345 },
  { id: 'level-30', title: 'دانشمند بوکزی', description: 'به سطح ۳۰ برس', icon: '✨', color: 'from-emerald-400 to-teal-600', rarity: 'rare', category: 'level', xpReward: 1200, maxProgress: 30, unit: 'سطح', daysAgo: 240 },
  { id: 'level-50', title: 'استاد بزرگ', description: 'به سطح ۵۰ برس', icon: '🌠', color: 'from-amber-400 to-yellow-600', rarity: 'epic', category: 'level', xpReward: 2000, maxProgress: 50, unit: 'سطح', daysAgo: 130 },
  { id: 'level-99', title: 'افسانه‌ی بوکزی', description: 'به بالاترین سطح یعنی ۹۹ برس', icon: '🏅', color: 'from-rose-400 via-amber-500 to-yellow-500', rarity: 'legendary', category: 'level', xpReward: 4000, maxProgress: 99, unit: 'سطح', daysAgo: 14 },
];

export const ALL_ACHIEVEMENTS = ACHIEVEMENT_CATALOG.map((a) => ({
  ...a,
  unlocked: true,
  progress: a.maxProgress,
  progressPct: 100,
  unlockedAt: new Date(NOW - a.daysAgo * DAY).toISOString(),
}));

// ── 5) Rich Vocabulary List (does NOT pre-include "Like we do it" so Add to Vocab genuinely flips live!) ──
export const INITIAL_VOCAB = [
  { id: 'v01', word: 'trajectory', translation: 'مسیر حرکت، روند', definition: 'The path followed by an object or a course of development.', context: 'Brailsford had been hired to put British Cycling on a new trajectory.', bookSlug: 'atomic-habits', status: 'mastered', mastery: 100, reviewCount: 14, mastered: true, createdAt: new Date(NOW - 2 * DAY).toISOString() },
  { id: 'v02', word: 'parchment', translation: 'کاغذ پوستی', definition: 'A stiff, flat material made from prepared animal skin for writing.', context: 'The envelope was thick and heavy, made of yellowish parchment.', bookSlug: HP_SLUG, status: 'mastered', mastery: 100, reviewCount: 11, mastered: true, createdAt: new Date(NOW - 5 * DAY).toISOString() },
  { id: 'v03', word: 'craning', translation: 'گردن کشیدن', definition: 'Stretching out one’s body or neck to see something.', context: 'She spent so much of her time craning over garden fences.', bookSlug: HP_SLUG, status: 'mastered', mastery: 100, reviewCount: 9, mastered: true, createdAt: new Date(NOW - 8 * DAY).toISOString() },
  { id: 'v04', word: 'relentless', translation: 'بی‌وقفه، سرسختانه', definition: 'Continuing without becoming weaker or less severe.', context: 'His relentless commitment to marginal gains transformed the team.', bookSlug: 'atomic-habits', status: 'mastered', mastery: 100, reviewCount: 13, mastered: true, createdAt: new Date(NOW - 12 * DAY).toISOString() },
  { id: 'v05', word: 'serendipity', translation: 'خوش‌اقبالی اتفاقی', definition: 'The occurrence of finding valuable things not sought for.', context: 'The journey across the desert was full of unexpected serendipity.', bookSlug: 'the-alchemist', status: 'mastered', mastery: 100, reviewCount: 10, mastered: true, createdAt: new Date(NOW - 18 * DAY).toISOString() },
  { id: 'v06', word: 'compounding', translation: 'اثر مرکب، تجمیعی', definition: 'Increasing rapidly as gains build upon previous gains.', context: 'Habits are the compound interest of self-improvement.', bookSlug: 'atomic-habits', status: 'mastered', mastery: 100, reviewCount: 15, mastered: true, createdAt: new Date(NOW - 25 * DAY).toISOString() },
  { id: 'v07', word: 'ephemeral', translation: 'گذرا، ناپایدار', definition: 'Lasting for a very short time.', context: 'Fame in the wizarding world was anything but ephemeral for Harry.', bookSlug: HP_SLUG, status: 'mastered', mastery: 100, reviewCount: 11, mastered: true, createdAt: new Date(NOW - 34 * DAY).toISOString() },
  { id: 'v08', word: 'resilience', translation: 'تاب‌آوری، استقامت', definition: 'The capacity to withstand or recover quickly from difficulties.', context: 'Small daily habits build extraordinary mental resilience over time.', bookSlug: 'atomic-habits', status: 'mastered', mastery: 100, reviewCount: 16, mastered: true, createdAt: new Date(NOW - 45 * DAY).toISOString() },
  { id: 'v09', word: 'luminous', translation: 'درخشان، نورانی', definition: 'Full of or shedding steady light; bright or shining.', context: 'A luminous silver mist rose from the tip of the wand.', bookSlug: HP_SLUG, status: 'mastered', mastery: 100, reviewCount: 8, mastered: true, createdAt: new Date(NOW - 60 * DAY).toISOString() },
  { id: 'v10', word: 'solitude', translation: 'خلوت، تنهایی آرام', definition: 'The state or situation of being peacefully alone.', context: 'In the quiet solitude of the desert night, he finally understood.', bookSlug: 'the-alchemist', status: 'mastered', mastery: 100, reviewCount: 12, mastered: true, createdAt: new Date(NOW - 80 * DAY).toISOString() },
];

// ── 6) Seeded Reader Highlights (Harry Potter, Atomic Habits, Little Prince) ──
export const SEEDED_HP_HIGHLIGHTS = [
  {
    id: 'hl_hp_1',
    page: 2,
    text: 'If you want it, you gotta prove it. Like we do it.',
    color: 'pink',
    pairIds: [],
    blockId: 'c01-b0012',
    itemIndex: 0,
    mirrorText: 'اگه می‌خوایش، باید ثابتش کنی؛ دقیقاً به سبکِ خودمون!',
    bookTitle: "Harry Potter and the Philosopher's Stone",
    bookAuthor: 'J.K. Rowling',
    pageNumber: 2,
    timestamp: NOW - 1 * DAY,
  },
  {
    id: 'hl_hp_2',
    page: 184,
    text: 'It does not do to dwell on dreams and forget to live.',
    color: 'gold',
    pairIds: [],
    blockId: 'c12-b0014',
    itemIndex: 0,
    mirrorText: 'درست نیست آن‌قدر در رؤیاها غرق شویم که زندگی کردن را از یاد ببریم.',
    bookTitle: "Harry Potter and the Philosopher's Stone",
    bookAuthor: 'J.K. Rowling',
    pageNumber: 184,
    timestamp: NOW - 12 * DAY,
  },
];

export const SEEDED_AH_HIGHLIGHTS = [
  {
    id: 'hl_ah_1',
    page: 15,
    text: 'Brailsford had been hired to put British Cycling on a new trajectory.',
    color: 'blue',
    pairIds: [],
    blockId: 'c04-b0005',
    itemIndex: 0,
    mirrorText: 'بریلسفورد استخدام شده بود تا دوچرخه‌سواری بریتانیا را در مسیر تازه‌ای قرار دهد.',
    bookTitle: 'Atomic Habits',
    bookAuthor: 'James Clear',
    pageNumber: 15,
    timestamp: NOW - 28 * DAY,
  },
  {
    id: 'hl_ah_2',
    page: 27,
    text: 'You do not rise to the level of your goals. You fall to the level of your systems.',
    color: 'green',
    pairIds: [],
    blockId: 'c01-b0042',
    itemIndex: 0,
    mirrorText: 'شما تا سطح هدف‌هایتان بالا نمی‌روید؛ تا سطح سیستم‌هایتان پایین می‌آیید.',
    bookTitle: 'Atomic Habits',
    bookAuthor: 'James Clear',
    pageNumber: 27,
    timestamp: NOW - 64 * DAY,
  },
];

export const SEEDED_LP_HIGHLIGHTS = [
  {
    id: 'hl_lp_1',
    page: 63,
    text: 'It is only with the heart that one can see rightly; what is essential is invisible to the eye.',
    color: 'purple',
    pairIds: [],
    blockId: 'c21-b0009',
    itemIndex: 0,
    mirrorText: 'تنها با دل است که می‌توان درست دید؛ آنچه اصل است از دیده‌ی چشم پنهان می‌ماند.',
    bookTitle: 'The Little Prince',
    bookAuthor: 'Antoine de Saint-Exupéry',
    pageNumber: 63,
    timestamp: NOW - 120 * DAY,
  },
];

// ── 7) Music-Synced v18.0 Reader Passages & AI Q&A ──────────────────────────
export const LYRIC_EN =
  'And somewhere beyond Privet Drive, a quiet voice echoed through the night: If you want it, you gotta prove it. Like we do it. — a reminder that magic only opens its doors to those who dare to read between the lines.';
export const LYRIC_FA =
  'و جایی آن‌سوی پرایوت درایو، صدایی آرام در شب پیچید: «اگه می‌خوایش، باید ثابتش کنی؛ دقیقاً به سبکِ خودمون!» — یادآوریِ این‌که جادو درهایش را فقط به روی کسانی باز می‌کند که جرئتِ خواندنِ بین سطرها را دارند.';

export const MUGGLE_EN =
  'To the Dursleys, being ordinary Muggles was the greatest pride of all, and nothing terrified them more than the whisper of magic beyond their neat garden hedge.';
export const MUGGLE_FA =
  'برای دورسلی‌ها، یک ماگلِ کاملاً معمولی بودن بزرگ‌ترین افتخار دنیا بود و هیچ‌چیز به اندازه‌ی زمزمه‌ی جادو آن‌سوی پرچینِ مرتب باغچه‌شان آن‌ها را نمی‌ترساند.';

export const HARRY_POTTER_MUGGLES_QA = {
  question: 'توی کتاب اول هری پاتر، ماگل دقیقاً به کیا می‌گن و چرا دورسلی‌ها از جادو فراری‌ان؟',
  answer:
    'توی دنیای هری پاتر، **«ماگل» (Muggle)** به آدم‌های غیرجادویی می‌گن که هیچ جادویی تو خونشون نیست. دورسلی‌ها خودشون ماگل‌ان و انقدر وسواسِ «عادی بودن» دارن که از هر چیز عجیب و مرموز فرار می‌کنن؛ چون می‌ترسن راز هری و هاگوارتز آبروی محله‌ی پرایوت درایو رو ببره!',
};

export const LIKE_WE_DO_IT_DICT = {
  word: 'Like we do it',
  phonetic: '/laɪk wiː duː ɪt/',
  persian: 'به سبکِ خودمون',
  translation: 'به سبکِ خودمون، اون‌جوری که ما انجامش می‌دیم',
  translations: ['به سبکِ خودمون', 'اون‌جوری که ما انجامش می‌دیم', 'با استایل خاص خودمون', 'حرفه‌ای و بی‌نقص'],
  synonyms: ['به سبکِ خودمون', 'به روشِ ما', 'با استایلِ خاص', 'حرفه‌ای'],
  difficultyLevel: 'B1',
  frequencyBand: 'common',
  etymology: 'Modern English idiomatic expression emphasizing signature style and mastery.',
  meanings: [
    {
      partOfSpeech: 'expression',
      definitions: [
        {
          definition: 'In our own signature, effortless, and unbeatable way.',
          example: 'No one reads bilingual stories like we do it.',
        },
        {
          definition: 'With unmatched energy, clarity, and style.',
          example: 'If you want it, you gotta prove it — like we do it.',
        },
      ],
    },
  ],
};

// ── 8) Coherent localStorage Seed Bundle (safe for both standalone & v18.0) ─
function isoDateDaysAgo(daysAgo) {
  const d = new Date(NOW - daysAgo * DAY);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function buildLocalStorageSeed() {
  const activeDays = [];
  for (let i = 0; i < MOCK_STATS.currentStreak; i++) activeDays.push(isoDateDaysAgo(i));

  const readingHistory = [];
  for (let i = 89; i >= 0; i--) {
    const wave = 0.72 + 0.55 * Math.sin(i * 0.41) + 0.25 * Math.cos(i * 0.19);
    const pages = Math.max(20, Math.round(42 * wave));
    const seconds = Math.round(pages * 155);
    const byHour = Array(24).fill(0);
    byHour[8] = Math.round(seconds * 0.14);
    byHour[13] = Math.round(seconds * 0.16);
    byHour[19] = Math.round(seconds * 0.22);
    byHour[21] = Math.round(seconds * 0.26);
    byHour[22] = Math.round(seconds * 0.22);
    readingHistory.push({ date: isoDateDaysAgo(i), pages, seconds, byHour });
  }

  const achievementsUnlockedAt = {};
  const achievementsSeen = [];
  for (const a of ALL_ACHIEVEMENTS) {
    achievementsUnlockedAt[a.id] = a.unlockedAt;
    achievementsSeen.push(a.id);
  }

  const vocabActivity = {};
  for (let i = 0; i < 60; i++) {
    vocabActivity[isoDateDaysAgo(i)] = 18 + Math.round(14 * Math.abs(Math.sin(i * 0.55)));
  }

  return {
    ky_member_since: MOCK_STATS.memberSinceIso,
    ky_progress: {
      [HP_SLUG]: { currentPage: 164, totalPages: 223, percent: 74, ts: NOW - 1800_000, lastReadAt: new Date(NOW - 1800_000).toISOString() },
      'atomic-habits': { currentPage: 288, totalPages: 288, percent: 100, ts: NOW - DAY, lastReadAt: new Date(NOW - DAY).toISOString() },
      'the-great-gatsby': { currentPage: 180, totalPages: 180, percent: 100, ts: NOW - 4 * DAY, lastReadAt: new Date(NOW - 4 * DAY).toISOString() },
      'the-alchemist': { currentPage: 197, totalPages: 197, percent: 100, ts: NOW - 7 * DAY, lastReadAt: new Date(NOW - 7 * DAY).toISOString() },
      'of-mice-and-men': { currentPage: 107, totalPages: 107, percent: 100, ts: NOW - 11 * DAY, lastReadAt: new Date(NOW - 11 * DAY).toISOString() },
    },
    ky_streak: {
      activeDays,
      currentStreak: MOCK_STATS.currentStreak,
      longestStreak: MOCK_STATS.longestStreak,
      totalReadingDays: MOCK_STATS.totalReadingDays,
      todayStartedAt: new Date(NOW - 4200_000).toISOString(),
      todaySeconds: 4320,
      dailyGoalSeconds: 1800,
    },
    ky_reading_history: readingHistory,
    // Use Bookzi's exact DEFAULT_COLLECTIONS ids ('default-*') + valid color/icon enums
    // so CollectionsPageClient NEVER appends duplicate empty default shelves!
    ky_collections: [
      {
        id: 'default-favorites',
        name: 'علاقه‌مندی‌ها',
        description: 'کتاب‌هایی که دوست دارید بعداً دوباره بخوانید.',
        bookSlugs: [HP_SLUG, 'atomic-habits', 'the-great-gatsby', 'the-alchemist'],
        color: 'rose',
        icon: 'Heart',
        createdAt: new Date(NOW - 220 * DAY).toISOString(),
        updatedAt: new Date(NOW - 3600_000).toISOString(),
        isDefault: true,
      },
      {
        id: 'default-to-read',
        name: 'بعداً می‌خوانم',
        description: 'فهرست کتاب‌هایی که قصد خواندنشان را دارید.',
        bookSlugs: ['of-mice-and-men', 'the-great-gatsby'],
        color: 'gold',
        icon: 'Bookmark',
        createdAt: new Date(NOW - 150 * DAY).toISOString(),
        updatedAt: new Date(NOW - 7200_000).toISOString(),
        isDefault: true,
      },
      {
        id: 'default-reading',
        name: 'در حال مطالعه',
        description: 'کتاب‌هایی که الان در حال خواندن آن‌ها هستید.',
        bookSlugs: [HP_SLUG, 'atomic-habits'],
        color: 'teal',
        icon: 'BookOpen',
        createdAt: new Date(NOW - 120 * DAY).toISOString(),
        updatedAt: new Date(NOW - DAY).toISOString(),
        isDefault: true,
      },
      {
        id: 'default-completed',
        name: 'تکمیل شده',
        description: 'کتاب‌هایی که تا انتها خوانده‌اید.',
        bookSlugs: ['atomic-habits', 'the-alchemist', 'the-great-gatsby', 'of-mice-and-men'],
        color: 'emerald',
        icon: 'CheckCircle',
        createdAt: new Date(NOW - 90 * DAY).toISOString(),
        updatedAt: new Date(NOW - 2 * DAY).toISOString(),
        isDefault: true,
      },
      {
        id: 'col-harry-potter',
        name: 'سری هری پاتر و دنیای جادو ⚡',
        description: 'قفسه‌ی جادویی هاگوارتز برای لذت‌بردن از انگلیسی طبیعی و داستان‌های فانتزی.',
        bookSlugs: [HP_SLUG, 'the-alchemist'],
        color: 'amber',
        icon: 'Star',
        createdAt: new Date(NOW - 60 * DAY).toISOString(),
        updatedAt: new Date(NOW - 1800_000).toISOString(),
        isDefault: false,
      },
      {
        id: 'col-university',
        name: 'زبان دانشگاهی و آکادمیک 🎓',
        description: 'منابع منتخب برای تقویت ریدینگ دانشگاهی، آیلتس و تفکر تحلیلی.',
        bookSlugs: ['atomic-habits', 'of-mice-and-men', 'the-great-gatsby'],
        color: 'teal',
        icon: 'Clock',
        createdAt: new Date(NOW - 45 * DAY).toISOString(),
        updatedAt: new Date(NOW - 3 * DAY).toISOString(),
        isDefault: false,
      },
      {
        id: 'col-psychology',
        name: 'روان‌شناسی و رشد فردی 🧠',
        description: 'کتاب‌های کاربردی درباره‌ی ساخت عادت‌های پایدار، تمرکز و خودشناسی.',
        bookSlugs: ['atomic-habits', 'the-alchemist'],
        color: 'emerald',
        icon: 'Flame',
        createdAt: new Date(NOW - 30 * DAY).toISOString(),
        updatedAt: new Date(NOW - 5 * DAY).toISOString(),
        isDefault: false,
      },
      {
        id: 'col-classics',
        name: 'شاهکارهای ادبیات کلاسیک 🏛️',
        description: 'رمان‌های جاودانه‌ی جهان با نثر اصیل انگلیسی و ترجمه‌ی روان فارسی.',
        bookSlugs: ['the-great-gatsby', 'of-mice-and-men'],
        color: 'stone',
        icon: 'Trophy',
        createdAt: new Date(NOW - 18 * DAY).toISOString(),
        updatedAt: new Date(NOW - 8 * DAY).toISOString(),
        isDefault: false,
      },
    ],
    ky_vocab_games_played: String(MOCK_STATS.gamesPlayed),
    ky_vocab_activity: vocabActivity,
    ky_achievements_unlocked_at: achievementsUnlockedAt,
    ky_achievements_seen: achievementsSeen,
    ky_goals_milestones: {
      'ms-pages-100': isoDateDaysAgo(365),
      'ms-pages-500': isoDateDaysAgo(270),
      'ms-pages-2000': isoDateDaysAgo(160),
      'ms-pages-10000': isoDateDaysAgo(24),
      'ms-books-1': isoDateDaysAgo(375),
      'ms-books-10': isoDateDaysAgo(180),
      'ms-streak-7': isoDateDaysAgo(360),
      'ms-streak-30': isoDateDaysAgo(260),
      'ms-streak-100': isoDateDaysAgo(212),
      'ms-vocab-500': isoDateDaysAgo(112),
      'ms-level-99': isoDateDaysAgo(14),
    },
    ky_last_level: String(MOCK_STATS.level),
    ky_xp_today: { date: isoDateDaysAgo(0), baseline: MOCK_STATS.totalXP - 1240, gained: 1240 },
    ky_goals: {
      daily: { target: 30, unit: 'pages' },
      weekly: { target: 200, unit: 'pages' },
      monthly: { target: 800, unit: 'pages' },
    },
    [`ky_hl_${HP_SLUG}`]: SEEDED_HP_HIGHLIGHTS,
    ky_hl_atomic_habits: SEEDED_AH_HIGHLIGHTS,
    'ky_hl_atomic-habits': SEEDED_AH_HIGHLIGHTS,
    'ky_hl_the-little-prince': SEEDED_LP_HIGHLIGHTS,
    'ky_complete_atomic-habits': '1',
    'ky_complete_the-great-gatsby': '1',
    'ky_complete_the-alchemist': '1',
    'ky_complete_of-mice-and-men': '1',
    ky_onboarding: { completed: true, skipped: false, level: 'C1', genres: ['fantasy', 'self-help', 'classics'], firstBook: HP_SLUG },
    ky_notif_banner_dismissed: 'true',
    ky_reader_shortcuts_hint_seen: 'true',
    'bz:offline:vocab:v1': INITIAL_VOCAB,
  };
}

// ── 9) Complete CDP Network Mocks (Dictionary, AI Chat, Stats, Goals, Achievements, Leaderboard, Vocab) ──
export function buildNetworkMocks() {
  const unlockedCount = ALL_ACHIEVEMENTS.length;
  const totalAchXP = MOCK_STATS.achievementsTotalXP;

  const monthsFa = ['فروردین', 'اردیبهشت', 'خرداد', 'تیر', 'مرداد', 'شهریور', 'مهر', 'آبان', 'آذر', 'دی', 'بهمن', 'اسفند'];
  const readingByMonth = monthsFa.map((label, i) => ({
    key: `2026-${String(i + 1).padStart(2, '0')}`,
    label,
    pages: 780 + Math.round(320 * Math.abs(Math.sin(i * 0.72))),
    minutes: 1420 + Math.round(620 * Math.abs(Math.sin(i * 0.72))),
  }));

  const weekdaysFa = ['شنبه', 'یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنجشنبه', 'جمعه'];
  const readingByDayOfWeek = weekdaysFa.map((label, day) => ({
    day,
    label,
    pages: 140 + (day === 5 ? 95 : Math.round(55 * Math.abs(Math.cos(day * 0.9)))),
    minutes: 340 + (day === 5 ? 210 : Math.round(120 * Math.abs(Math.cos(day * 0.9)))),
  }));

  const readingByHour = Array.from({ length: 24 }, (_, hour) => ({
    hour,
    minutes: hour >= 19 && hour <= 23 ? 2800 - Math.abs(22 - hour) * 320 : hour >= 7 && hour <= 10 ? 1150 : 240,
  }));

  const timeDistribution = readingByHour.map((h) => ({
    hour: h.hour,
    minutes: h.minutes,
    label: String(h.hour).padStart(2, '0'),
  }));

  const weekdayShortMap = ['ی', 'د', 'س', 'چ', 'پ', 'ج', 'ش'];
  const velocity = Array.from({ length: 14 }, (_, i) => {
    const daysAgo = 13 - i;
    const d = new Date(NOW - daysAgo * DAY);
    const pages = 34 + Math.round(28 * Math.abs(Math.sin(i * 0.65)));
    return {
      date: isoDateDaysAgo(daysAgo),
      label: weekdayShortMap[d.getDay()],
      pages,
      isToday: daysAgo === 0,
    };
  });

  const milestones = [
    { id: 'ms-pages-100', title: 'صد صفحه مطالعه', description: '۱۰۰ صفحه کتاب انگلیسی بخوانید', icon: '📖', kind: 'pages', target: 100, daysAgo: 365 },
    { id: 'ms-pages-500', title: 'پانصد صفحه مطالعه', description: '۵۰۰ صفحه از مرز داستان‌ها بگذرید', icon: '📜', kind: 'pages', target: 500, daysAgo: 270 },
    { id: 'ms-pages-2000', title: 'دو هزار صفحه', description: '۲۰۰۰ صفحه مطالعه‌ی عمیق', icon: '🔥', kind: 'pages', target: 2000, daysAgo: 160 },
    { id: 'ms-pages-10000', title: 'باشگاه ده‌هزار صفحه‌ای‌ها', description: '۱۰,۰۰۰ صفحه مطالعه دوزبانه', icon: '👑', kind: 'pages', target: 10000, daysAgo: 24 },
    { id: 'ms-books-1', title: 'اولین کتاب کامل', description: 'یک کتاب را تا صفحه‌ی آخر بخوانید', icon: '🏆', kind: 'booksCompleted', target: 1, daysAgo: 375 },
    { id: 'ms-books-10', title: 'استاد کتابخانه', description: '۱۰ کتاب را کامل تمام کنید', icon: '📚', kind: 'booksCompleted', target: 10, daysAgo: 180 },
    { id: 'ms-streak-7', title: 'یک هفته پایدار', description: '۷ روز متوالی مطالعه', icon: '⚡', kind: 'streak', target: 7, daysAgo: 360 },
    { id: 'ms-streak-30', title: 'یک ماه بدون وقفه', description: '۳۰ روز متوالی مطالعه', icon: '🌙', kind: 'streak', target: 30, daysAgo: 260 },
    { id: 'ms-streak-100', title: 'زنجیره‌ی صدروزه', description: '۱۰۰ روز متوالی مطالعه', icon: '💎', kind: 'streak', target: 100, daysAgo: 212 },
    { id: 'ms-vocab-500', title: 'گنجینه‌ی واژگان', description: '۵۰۰ واژه‌ی جدید ذخیره کنید', icon: '🧠', kind: 'vocab', target: 500, daysAgo: 112 },
    { id: 'ms-level-99', title: 'افسانه‌ی سطح ۹۹', description: 'به بالاترین سطح بوکزی برسید', icon: '🏅', kind: 'level', target: 99, daysAgo: 14 },
  ].map((m) => ({
    id: m.id,
    title: m.title,
    description: m.description,
    icon: m.icon,
    kind: m.kind,
    target: m.target,
    progress: m.target,
    pct: 100,
    unlocked: true,
    unlockedAt: isoDateDaysAgo(m.daysAgo),
  }));

  const vocabGrowth = Array.from({ length: 14 }, (_, i) => {
    const daysAgo = 13 - i;
    const reviewed = 18 + Math.round(14 * Math.abs(Math.sin(i * 0.55)));
    return {
      date: isoDateDaysAgo(daysAgo),
      total: Math.max(980, MOCK_STATS.vocabCount - daysAgo * 22),
      reviewed,
    };
  });

  const bookJourney = [
    { slug: HP_SLUG, title: "Harry Potter and the Philosopher's Stone", author: 'J.K. Rowling', pages: 164, totalPages: 223, percent: 74, coverFrom: '#4a1d1f', coverTo: '#1f0d0f', coverAccent: '#d4af37' },
    { slug: 'atomic-habits', title: 'Atomic Habits', author: 'James Clear', pages: 288, totalPages: 288, percent: 100, coverFrom: '#1f2937', coverTo: '#0f172a', coverAccent: '#f59e0b' },
    { slug: 'the-alchemist', title: 'The Alchemist', author: 'Paulo Coelho', pages: 197, totalPages: 197, percent: 100, coverFrom: '#78350f', coverTo: '#451a03', coverAccent: '#fbbf24' },
    { slug: 'the-great-gatsby', title: 'The Great Gatsby', author: 'F. Scott Fitzgerald', pages: 180, totalPages: 180, percent: 100, coverFrom: '#064e3b', coverTo: '#022c22', coverAccent: '#34d399' },
    { slug: 'of-mice-and-men', title: 'Of Mice and Men', author: 'John Steinbeck', pages: 107, totalPages: 107, percent: 100, coverFrom: '#3f3f46', coverTo: '#18181b', coverAccent: '#d4b389' },
  ];

  const recentAchievements = ALL_ACHIEVEMENTS.slice(-6).reverse().map((a) => ({
    id: a.id,
    title: a.title,
    icon: a.icon,
    rarity: a.rarity,
    unlockedAt: a.unlockedAt,
  }));

  return [
    {
      urlPattern: '*/api/dictionary*',
      method: 'GET',
      matchFn: (u) => /like|do/i.test(decodeURIComponent(u || '')),
      delayMs: 80,
      body: LIKE_WE_DO_IT_DICT,
    },
    {
      urlPattern: '*/api/ai/chat*',
      method: 'POST',
      matchSubstring: '/api/ai/chat',
      delayMs: 260,
      body: { content: HARRY_POTTER_MUGGLES_QA.answer },
    },
    {
      urlPattern: '*/api/vocabulary*',
      method: 'GET',
      matchSubstring: '/api/vocabulary',
      delayMs: 25,
      body: INITIAL_VOCAB,
    },
    {
      urlPattern: '*/api/leaderboard*',
      method: 'GET',
      matchSubstring: '/api/leaderboard',
      delayMs: 25,
      body: (req) => {
        let period = 'monthly';
        try {
          const u = new URL(req?.url || 'http://localhost:3000/api/leaderboard');
          period = u.searchParams.get('period') || 'monthly';
        } catch {}
        return { ...SEEDED_LEADERBOARD, period };
      },
    },
    {
      urlPattern: '*/api/auth/session*',
      method: 'GET',
      matchSubstring: '/api/auth/session',
      delayMs: 20,
      body: {
        user: MOCK_USER,
        expires: new Date(NOW + 30 * DAY).toISOString(),
      },
    },
    {
      urlPattern: '*/api/xp*',
      method: 'GET',
      matchSubstring: '/api/xp',
      delayMs: 25,
      body: {
        totalXP: MOCK_STATS.totalXP,
        level: MOCK_STATS.level,
        levelTitle: 'افسانه‌ای',
        progressPercentage: 100,
        xpForCurrentLevel: MOCK_STATS.totalXP,
        xpForNextLevel: MOCK_STATS.totalXP,
        pagesRead: MOCK_STATS.pagesRead,
        booksCompleted: MOCK_STATS.booksCompleted,
        streakDays: MOCK_STATS.currentStreak,
        fatigue: { todayXP: 1240, dailyCap: 3500, multiplier: 1, tier: 'fresh', percentUsed: 35 },
      },
    },
    {
      urlPattern: '*/api/achievements*',
      method: 'GET',
      matchSubstring: '/api/achievements',
      delayMs: 30,
      body: {
        achievements: ALL_ACHIEVEMENTS,
        stats: {
          booksStarted: MOCK_STATS.booksStarted,
          booksCompleted: MOCK_STATS.booksCompleted,
          pagesRead: MOCK_STATS.pagesRead,
          currentStreak: MOCK_STATS.currentStreak,
          longestStreak: MOCK_STATS.longestStreak,
          totalReadingDays: MOCK_STATS.totalReadingDays,
          totalXP: MOCK_STATS.totalXP,
          level: MOCK_STATS.level,
          vocabCount: MOCK_STATS.vocabCount,
          gamesPlayed: MOCK_STATS.gamesPlayed,
        },
        summary: { total: unlockedCount, unlocked: unlockedCount, totalXPEarned: totalAchXP, completionPct: 100 },
      },
    },
    {
      urlPattern: '*/api/stats*',
      method: 'GET',
      matchSubstring: '/api/stats',
      delayMs: 30,
      body: {
        totals: {
          booksStarted: MOCK_STATS.booksStarted,
          booksCompleted: MOCK_STATS.booksCompleted,
          booksInProgress: MOCK_STATS.booksInProgress,
          totalPages: MOCK_STATS.pagesRead,
          totalReadingMinutes: MOCK_STATS.totalReadingMinutes,
          totalXP: MOCK_STATS.totalXP,
          level: MOCK_STATS.level,
          vocabCount: MOCK_STATS.vocabCount,
          gamesPlayed: MOCK_STATS.gamesPlayed,
          achievementsUnlocked: unlockedCount,
          achievementsTotal: unlockedCount,
          consistencyScore: MOCK_STATS.consistencyScore,
          avgPagesPerDay: MOCK_STATS.avgPagesPerDay,
        },
        streak: { current: MOCK_STATS.currentStreak, longest: MOCK_STATS.longestStreak, totalReadingDays: MOCK_STATS.totalReadingDays },
        topGenres: [
          { name: 'فانتزی و جادویی', count: 20, pages: 4820 },
          { name: 'توسعه‌ی فردی و روان‌شناسی', count: 12, pages: 3140 },
          { name: 'علمی‌تخیلی', count: 8, pages: 1960 },
          { name: 'ادبیات کلاسیک جهان', count: 5, pages: 1580 },
          { name: 'فلسفه و داستان', count: 3, pages: 980 },
        ],
        topAuthors: [
          { name: 'J.K. Rowling', count: 4, pages: 3420 },
          { name: 'James Clear', count: 3, pages: 2150 },
          { name: 'F. Scott Fitzgerald', count: 2, pages: 1840 },
          { name: 'Paulo Coelho', count: 2, pages: 1620 },
          { name: 'John Steinbeck', count: 2, pages: 1210 },
        ],
        readingByMonth,
        readingByDayOfWeek,
        readingByHour,
        bestHour: MOCK_STATS.bestHour,
        bestDayOfWeek: MOCK_STATS.bestDayOfWeek,
        bookJourney,
        vocabGrowth,
        achievements: {
          unlocked: unlockedCount,
          total: unlockedCount,
          rarest: { id: 'level-99', title: 'افسانه‌ی بوکزی', icon: '🏅', rarity: 'legendary' },
          recent: recentAchievements,
        },
        personality: {
          kind: 'night-owl',
          title: 'خواننده شب‌کوش',
          description: 'وقتی همه خوابند، شما در دنیای کتاب‌ها غرق می‌شوید. سکوت شب، همراه همیشگی شماست.',
          icon: '🌙',
          color: 'from-amber-300 to-orange-500',
        },
        isEmpty: false,
      },
    },
    {
      urlPattern: '*/api/goals*',
      method: 'GET',
      matchSubstring: '/api/goals',
      delayMs: 30,
      body: {
        goals: { daily: { target: 30, unit: 'pages' }, weekly: { target: 200, unit: 'pages' }, monthly: { target: 800, unit: 'pages' } },
        daily: { current: 28, target: 30, pct: 93, reached: false },
        weekly: { current: 186, target: 200, pct: 93, reached: false },
        monthly: { current: 760, target: 800, pct: 95, reached: false },
        velocity,
        avgPagesPerDay: MOCK_STATS.avgPagesPerDay,
        bestDayPages: MOCK_STATS.bestDayPages,
        bestDayDate: isoDateDaysAgo(6),
        timeDistribution,
        bestHour: MOCK_STATS.bestHour,
        streak: { current: MOCK_STATS.currentStreak, longest: MOCK_STATS.longestStreak, totalReadingDays: MOCK_STATS.totalReadingDays },
        milestones,
        weeklySummary: {
          pagesRead: 294,
          secondsRead: 45570,
          booksTouched: 5,
          avgPagesPerDay: MOCK_STATS.avgPagesPerDay,
          vsLastWeekPct: 18,
        },
        stats: { totalXP: MOCK_STATS.totalXP, level: MOCK_STATS.level, pagesRead: MOCK_STATS.pagesRead, booksCompleted: MOCK_STATS.booksCompleted, streakDays: MOCK_STATS.currentStreak, vocabCount: MOCK_STATS.vocabCount },
      },
    },
    {
      urlPattern: '*/api/collections/sync*',
      method: 'POST',
      matchSubstring: '/api/collections/sync',
      delayMs: 15,
      body: { ok: true },
    },
    {
      urlPattern: '*/api/goals/sync*',
      method: 'POST',
      matchSubstring: '/api/goals/sync',
      delayMs: 15,
      body: { ok: true },
    },
    {
      urlPattern: '*/api/reading/history/sync*',
      method: 'POST',
      matchSubstring: '/api/reading/history/sync',
      delayMs: 15,
      body: { ok: true },
    },
  ];
}

// ── 10) Standalone Browser localStorage Seed / Clear JS Snippets ───────────
export function buildBrowserSeedScript({ onlyIfUnset = false } = {}) {
  const seed = buildLocalStorageSeed();
  return `(() => {
    try {
      const DATA = ${JSON.stringify(seed)};
      const onlyIfUnset = ${onlyIfUnset ? 'true' : 'false'};
      if (onlyIfUnset && localStorage.getItem('__vs_mock_seeded') === 'v18_2') return;
      for (const [k, v] of Object.entries(DATA)) {
        localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v));
      }
      localStorage.setItem('__vs_mock_seeded', 'v18_2');
      window.__kyVocabCount = ${MOCK_STATS.vocabCount};
    } catch (e) {}
  })();`;
}

export function buildBrowserClearScript() {
  const keys = Object.keys(buildLocalStorageSeed()).concat(['__vs_mock_seeded']);
  return `(() => {
    const KEYS = ${JSON.stringify(keys)};
    for (const k of KEYS) {
      try { localStorage.removeItem(k); } catch (e) {}
    }
    return KEYS.length;
  })();`;
}
