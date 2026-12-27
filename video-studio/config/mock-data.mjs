/**
 * Bookzi Video Studio — Rich Demo Fixtures & Route Mocks
 * Prevents empty screens (empty vocab, empty profile, offline AI) during recording.
 * Injects realistic Persian user stats, 45 words from Atomic Habits & Harry Potter,
 * populated leaderboard, daily challenges, Jalali calendar activity, and live AI mock replies.
 */

export const DEMO_USER = {
  id: 'demo-alireza',
  name: 'علیرضا کارگر',
  avatar: 'ع',
  level: 24,
  levelTitle: 'کتاب‌خوانِ حرفه‌ای',
  totalXP: 3420,
  progressPercentage: 72,
  xpForCurrentLevel: 3100,
  xpForNextLevel: 3550,
  pagesRead: 318,
  booksCompleted: 4,
  streakDays: 18,
  longestStreak: 27,
  totalReadingDays: 46,
  totalReadingMinutes: 1420,
  consistencyScore: 88,
  personality: {
    id: 'night-owl',
    title: 'شب‌زنده‌دارِ عمیق',
    subtitle: 'بیشترین مطالعه بین ساعت ۲۱ تا ۲۳ با تمرکز پیوسته',
  },
};

export const DEMO_VOCAB_WORDS = [
  ['compounding', 'اثر مرکب، انباشته شدن', 'B2', 'The compounding effect of small daily habits.', 'atomic-habits', 4],
  ['trajectory', 'مسیر حرکت، روند', 'C1', 'Your outcomes are a lagging measure of your trajectory.', 'atomic-habits', 3],
  ['plateau', 'دوره رکود، کفه ثبات', 'B2', 'The Plateau of Latent Potential tests patience.', 'atomic-habits', 5],
  ['cue', 'سرنخ، محرک', 'B1', 'Every habit loop starts with a clear cue.', 'atomic-habits', 6],
  ['craving', 'اشتیاق، میل شدید', 'B2', 'Cravings are the motivational force behind every habit.', 'atomic-habits', 4],
  ['identity', 'هویت، چیستی', 'B1', 'True behavior change is identity change.', 'atomic-habits', 6],
  ['remarkable', 'چشمگیر، قابل توجه', 'B2', 'Tiny changes lead to remarkable results.', 'atomic-habits', 5],
  ['momentum', 'شتاب، نیروی پیش‌برنده', 'C1', 'Small wins create unstoppable momentum.', 'atomic-habits', 3],
  ['resilient', 'تاب‌آور، مقاوم', 'C1', 'Resilient readers stay consistent all year.', 'atomic-habits', 4],
  ['friction', 'اصطکاک، مانع', 'B2', 'Reduce friction for the habits you want to build.', 'atomic-habits', 5],
  ['leverage', 'اهرم، بهره بردن', 'C1', 'Environment design gives you effortless leverage.', 'atomic-habits', 2],
  ['automaticity', 'خودکار شدن', 'C2', 'Automaticity arrives after steady repetition.', 'atomic-habits', 2],
  ['corridor', 'راهرو', 'B1', 'The corridor smelled faintly of old parchment.', 'harry-potter', 5],
  ['peculiar', 'عجیب و خاص', 'B2', 'He had a peculiar glint behind his spectacles.', 'harry-potter', 4],
  ['parchment', 'کاغذ پوستی', 'C1', 'The letter was written on thick yellowish parchment.', 'harry-potter', 3],
  ['enchanted', 'جادویی، افسون‌شده', 'B2', 'The Great Hall had an enchanted ceiling.', 'harry-potter', 5],
  ['whisper', 'زمزمه کردن', 'A2', 'She leaned close to whisper the password.', 'harry-potter', 7],
  ['astonishing', 'شگفت‌انگیز', 'B2', 'An astonishing silence fell over the room.', 'harry-potter', 4],
  ['reluctant', 'بی‌میل، مردد', 'B2', 'He was reluctant to open the envelope.', 'harry-potter', 3],
  ['glimpse', 'نگاه گذرا', 'B2', 'They caught a glimpse of the tower at dusk.', 'harry-potter', 4],
  ['consistency', 'پیوستگی، ثبات', 'B2', 'Consistency beats intensity over the long run.', 'atomic-habits', 6],
  ['threshold', 'آستانه', 'C1', 'Once you cross the threshold, results accelerate.', 'atomic-habits', 3],
  ['deliberate', 'آگاهانه، عمدی', 'C1', 'Mastery requires deliberate practice.', 'atomic-habits', 2],
  ['inevitable', 'اجتناب‌ناپذیر', 'B2', 'Progress becomes inevitable with good systems.', 'atomic-habits', 5],
  ['ephemeral', 'زودگذر', 'C2', 'Motivation is ephemeral; systems endure.', 'atomic-habits', 2],
  ['curiosity', 'کنجکاوی', 'B1', 'Curiosity turned the first chapter into a habit.', 'harry-potter', 6],
  ['emerald', 'زمردی، سبز روشن', 'B2', 'The letter was sealed with emerald-green ink.', 'harry-potter', 4],
  ['spellbound', 'مسحور، مجذوب', 'C1', 'The readers sat spellbound by the ending.', 'harry-potter', 3],
  ['luminous', 'درخشان، نورانی', 'C1', 'Luminous words glowed across the dark page.', 'harry-potter', 3],
  ['solitude', 'خلوت، تنهایی آرام', 'C1', 'Evening solitude makes reading effortless.', 'atomic-habits', 4],
  ['distortion', 'تحریف، تغییر شکل', 'C1', 'Avoid cognitive distortion when tracking progress.', 'atomic-habits', 2],
  ['foundation', 'بنیاد، پایه', 'B2', 'Each page lays the foundation for fluency.', 'atomic-habits', 5],
  ['subtle', 'ظریف، نامحسوس', 'B2', 'Subtle shifts reshape an entire decade.', 'atomic-habits', 4],
  ['accumulate', 'انباشته کردن', 'B2', 'Vocabulary accumulates naturally through stories.', 'atomic-habits', 5],
  ['immersion', 'غوطه‌وری', 'C1', 'Daily immersion beats memorizing lists.', 'atomic-habits', 3],
  ['clarity', 'وضوح، شفافیت', 'B2', 'Bilingual subtitles add instant clarity.', 'atomic-habits', 6],
  ['anchor', 'لنگر انداختن، تکیه‌گاه', 'B2', 'Anchor new habits to existing routines.', 'atomic-habits', 4],
  ['serendipity', 'اتفاق خوشایند', 'C2', 'Reading invites quiet serendipity.', 'harry-potter', 2],
  ['silhouette', 'سایه‌نما', 'C1', 'The castle formed a crisp silhouette at night.', 'harry-potter', 3],
  ['lantern', 'فانوس', 'B1', 'A warm lantern lit the edge of the lake.', 'harry-potter', 5],
  ['horizon', 'افق', 'B2', 'A new horizon opens with every finished book.', 'harry-potter', 4],
  ['chronicle', 'گاه‌شمار، روایت', 'C1', 'The chronicle continued past midnight.', 'harry-potter', 2],
  ['persistence', 'پشتکار', 'B2', 'Persistence compounds quietly behind the scenes.', 'atomic-habits', 5],
  ['vivid', 'زنده، شفاف', 'B2', 'Vivid imagery keeps chapters memorable.', 'harry-potter', 4],
  ['harmony', 'هماهنگی، آرامش', 'B2', 'Text, audio, and meaning move in harmony.', 'atomic-habits', 6],
].map(([word, translation, level, context, bookSlug, box], i) => ({
  id: `demo-word-${i + 1}`,
  word,
  translation,
  level,
  definition: context,
  context,
  bookSlug,
  box,
  createdAt: new Date(Date.now() - i * 86_400_000).toISOString(),
}));

export const DEMO_LEADERBOARD = {
  period: 'weekly',
  currentUserRank: 3,
  currentUserRankChange: 2,
  totalUsers: 418,
  entries: [
    { rank: 1, ownerId: 'u1', name: 'سارا محمدی', avatar: 'س', xpGained: 940, pagesRead: 68, totalXP: 4820, level: 29, levelTitle: 'استادِ داستان', isCurrentUser: false, rankChange: 0 },
    { rank: 2, ownerId: 'u2', name: 'آرش کریمی', avatar: 'آ', xpGained: 810, pagesRead: 57, totalXP: 4150, level: 26, levelTitle: 'پژوهشگرِ پیگیر', isCurrentUser: false, rankChange: 1 },
    { rank: 3, ownerId: DEMO_USER.id, name: DEMO_USER.name, avatar: 'ع', xpGained: 745, pagesRead: 52, totalXP: DEMO_USER.totalXP, level: DEMO_USER.level, levelTitle: DEMO_USER.levelTitle, isCurrentUser: true, rankChange: 2 },
    { rank: 4, ownerId: 'u4', name: 'نیلوفر رضایی', avatar: 'ن', xpGained: 680, pagesRead: 49, totalXP: 3190, level: 22, levelTitle: 'کاوشگرِ واژه', isCurrentUser: false, rankChange: -1 },
    { rank: 5, ownerId: 'u5', name: 'مهراد نادری', avatar: 'م', xpGained: 625, pagesRead: 44, totalXP: 2940, level: 21, levelTitle: 'کاوشگرِ واژه', isCurrentUser: false, rankChange: 3 },
    { rank: 6, ownerId: 'u6', name: 'هانا مرادی', avatar: 'ه', xpGained: 540, pagesRead: 38, totalXP: 2510, level: 18, levelTitle: 'همسفرِ کتاب', isCurrentUser: false, rankChange: 0 },
  ],
};

export const DEMO_AI_CHAT_QA = {
  question: 'منظور نویسنده از «اثر مرکب» در این پاراگراف چیه؟',
  answer:
    'نویسنده با «اثر مرکب» (Compounding) نشان می‌دهد که بهبودهای کوچک ۱٪ در روز در کوتاه‌مدت تقریباً نامرئی‌اند؛ اما اگر این روند در طول یک سال ادامه پیدا کند، نتیجه نهایی حدود ۳۷ برابر بهتر می‌شود. نکته کلیدی این پاراگراف صبوری در عبور از «دوره رکود» (Plateau of Latent Potential) است.',
};

export const DEMO_READER_PASSAGE = {
  bookTitle: 'Atomic Habits',
  bookTitleFa: 'عادت‌های اتمی',
  author: 'James Clear',
  chapter: 'فصل ۱ — قدرت شگفت‌انگیز عادت‌های کوچک',
  enWords:
    'Habits are the compound interest of self-improvement. The same way that money multiplies through compound interest, the effects of your habits multiply as you repeat them.',
  enSecond:
    'They seem to make little difference on any given day and yet the impact they deliver over the months and years can be enormous.',
  faFirst:
    'عادت‌ها سودِ مرکبِ خودسازی هستند. همان‌طور که پول از طریق سود مرکب چند برابر می‌شود، اثر عادت‌های تو هم با تکرارشان تصاعدی رشد می‌کند.',
  faSecond:
    'شاید در یک روز مشخص تفاوت چندانی نکنند، اما تأثیری که در طول ماه‌ها و سال‌ها می‌گذارند می‌تواند شگفت‌انگیز باشد.',
  focusWord: {
    word: 'compound',
    ipa: '/ˈkɒm.paʊnd/',
    level: 'B2',
    pos: 'صفت / اسم',
    meaning: 'مرکب، انباشته، چندبرابرشونده',
    synonyms: ['accumulate', 'multiply', 'layered'],
    example: 'Small daily habits compound into remarkable results.',
  },
};

export const DEMO_QUOTE = {
  en: 'You do not rise to the level of your goals. You fall to the level of your systems.',
  fa: 'تو تا سطحِ هدف‌هایت بالا نمی‌روی؛ بلکه تا سطحِ سیستم‌هایت پایین می‌آیی.',
  book: 'Atomic Habits',
  author: 'James Clear',
};

/** Build localStorage injection script for capturing real populated Bookzi pages */
export function buildLocalStorageSeedScript() {
  const vocabPayload = JSON.stringify(DEMO_VOCAB_WORDS);
  const offlineStreak = JSON.stringify({
    current: DEMO_USER.streakDays,
    longest: DEMO_USER.longestStreak,
    totalReadingDays: DEMO_USER.totalReadingDays,
    lastReadDate: new Date().toISOString().slice(0, 10),
  });
  const history = {};
  for (let d = 0; d < 28; d++) {
    const key = new Date(Date.now() - d * 86_400_000).toISOString().slice(0, 10);
    history[key] = (d % 5 === 0) ? 24 : (d % 3 === 0) ? 14 : 9;
  }
  const readingHistory = JSON.stringify(history);
  return `(() => {
    try {
      localStorage.setItem('bz:offline:vocab:v1', ${JSON.stringify(vocabPayload)});
      localStorage.setItem('ky_streak', ${JSON.stringify(offlineStreak)});
      localStorage.setItem('ky_reading_history', ${JSON.stringify(readingHistory)});
      localStorage.setItem('bz:onboarding:completed', 'true');
      localStorage.setItem('bz:user:level', 'B2');
    } catch {}
  })();`;
}
