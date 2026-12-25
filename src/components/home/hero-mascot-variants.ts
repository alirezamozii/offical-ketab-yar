/**
 * Pure client-side showcase data for the landing hero preview cards.
 *
 * 20 bilingual reader excerpts, 20 instant dictionary lookups, and
 * 20 habit/gamification badges — zero server calls, zero bundle bloat,
 * zero hydration mismatch (index 0 renders on SSR, randomized on mount).
 */

export type HeroHighlightColor = 'yellow' | 'orange' | 'gold' | 'green' | 'pink' | 'blue';

export interface BilingualPreviewVariant {
  page: string;
  before: string;
  highlight: string;
  after: string;
  fa: string;
  color: HeroHighlightColor;
}

export interface DictionaryPreviewVariant {
  word: string;
  level: 'A1' | 'A2' | 'B1' | 'B2' | 'C1' | 'C2';
  meaning: string;
  pos: string;
}

export interface StreakPreviewVariant {
  title: string;
  subtitle: string;
  icon: 'flame' | 'trophy' | 'sparkles' | 'zap' | 'award' | 'star' | 'target' | 'book';
  tone: 'amber' | 'emerald' | 'gold' | 'rose';
}

export const BILINGUAL_VARIANTS: BilingualPreviewVariant[] = [
  {
    page: '۴۳',
    before: 'I stayed up to read one chapter, and suddenly the sun ',
    highlight: 'betrayed me',
    after: '.',
    fa: 'نشستم فقط یک فصل بخوانم؛ یهو خورشید خیانت کرد و صبح شد.',
    color: 'yellow',
  },
  {
    page: '۱۲',
    before: 'He smiled like a man who had ',
    highlight: 'clearly lost',
    after: ' the map.',
    fa: 'جوری لبخند زد انگار اصلاً از اول نقشه را گم کرده بود.',
    color: 'orange',
  },
  {
    page: '۷۸',
    before: 'I am not procrastinating; I am letting the plot ',
    highlight: 'marinate',
    after: '.',
    fa: 'تنبلی نمی‌کنم؛ گذاشته‌ام داستان قشنگ جا بیفتد.',
    color: 'green',
  },
  {
    page: '۲۵',
    before: 'Her coffee was cold, her patience was ',
    highlight: 'fictional',
    after: '.',
    fa: 'قهوه‌اش سرد شده بود و صبرش هم کلاً افسانه‌ای بیش نبود.',
    color: 'pink',
  },
  {
    page: '۱۴',
    before: 'I promised myself I would be wise, not ',
    highlight: 'dramatic',
    after: '. Oops.',
    fa: 'قول داده بودم عاقل باشم نه دراماتیک. خب… نشد!',
    color: 'blue',
  },
  {
    page: '۹',
    before: 'Some doors are locked for a reason; I still ',
    highlight: 'knocked loudly',
    after: '.',
    fa: 'بعضی درها بی‌دلیل قفل نیستند؛ ولی من باز هم محکم زدم.',
    color: 'gold',
  },
  {
    page: '۱۰۲',
    before: 'My brain has too many tabs open and ',
    highlight: 'zero bookmarks',
    after: '.',
    fa: 'توی سرم صدهزار تب باز است و حتی یک بوک‌مارک هم ندارم.',
    color: 'yellow',
  },
  {
    page: '۵۶',
    before: 'I argued with the narrator and, sadly, ',
    highlight: 'he won',
    after: '.',
    fa: 'با راوی کتاب کل‌کل کردم و متأسفانه او برد.',
    color: 'pink',
  },
  {
    page: '۳۳',
    before: 'Great ideas only visit me right when I ',
    highlight: 'close the notebook',
    after: '.',
    fa: 'ایده‌های ناب دقیقاً وقتی می‌رسند که دفتر را می‌بندم.',
    color: 'blue',
  },
  {
    page: '۸۸',
    before: 'He whispered a secret so loud the ',
    highlight: 'furniture blinked',
    after: '.',
    fa: 'رازی را آن‌قدر بلند نجوا کرد که مبل‌ها هم پلک زدند.',
    color: 'orange',
  },
  {
    page: '۱۹',
    before: 'I speak fluent English—mostly inside ',
    highlight: 'my own shower',
    after: '.',
    fa: 'انگلیسی را مثل بلبل حرف می‌زنم؛ البته فقط زیر دوش!',
    color: 'green',
  },
  {
    page: '۶۴',
    before: 'She bought another book, pretending the shelf was ',
    highlight: 'empty',
    after: '.',
    fa: 'یک کتاب دیگر هم خرید؛ انگار نه انگار قفسه جا ندارد.',
    color: 'gold',
  },
  {
    page: '۴۱',
    before: 'Fate knocked politely, then kicked the ',
    highlight: 'whole porch down',
    after: '.',
    fa: 'سرنوشت اول مودبانه در زد، بعد کل ایوان را آورد پایین.',
    color: 'orange',
  },
  {
    page: '۲۷',
    before: 'I read the footnote and accidentally entered ',
    highlight: 'another century',
    after: '.',
    fa: 'پاورقی را خواندم و اشتباهی سر از یک قرن دیگر درآوردم.',
    color: 'blue',
  },
  {
    page: '۱۱۵',
    before: 'Trust the process—even if the process looks ',
    highlight: 'slightly suspicious',
    after: '.',
    fa: 'به مسیر اعتماد کن؛ حتی اگر یکم مشکوک به نظر برسد.',
    color: 'yellow',
  },
  {
    page: '۵',
    before: 'Yes, I am judging a book by its ',
    highlight: 'suspiciously shiny',
    after: ' cover.',
    fa: 'بله، دارم کتاب را از روی جلدِ زیادی براقش قضاوت می‌کنم.',
    color: 'pink',
  },
  {
    page: '۱۶',
    before: 'The plot twist arrived wearing sunglasses and ',
    highlight: 'no apology',
    after: '.',
    fa: 'پیچش داستان با عینک آفتابی آمد و حتی معذرت‌خواهی هم نکرد.',
    color: 'gold',
  },
  {
    page: '۲۹',
    before: 'I underlined one line, then nervously ',
    highlight: 'painted the page',
    after: '.',
    fa: 'قرار بود یک خط را هایلایت کنم؛ هول شدم کل صفحه را رنگ زدم.',
    color: 'green',
  },
  {
    page: '۷۱',
    before: 'Silence is golden, until a character ',
    highlight: 'clears his throat',
    after: '.',
    fa: 'سکوت طلا است، تا وقتی یک شخصیت گلویش را صاف کند.',
    color: 'blue',
  },
  {
    page: '۵۲',
    before: 'I took notes on the mystery and only ',
    highlight: 'confused myself',
    after: '.',
    fa: 'از معمای داستان یادداشت برداشتم؛ فقط خودم را گیج‌تر کردم.',
    color: 'orange',
  },
];

export const DICTIONARY_VARIANTS: DictionaryPreviewVariant[] = [
  { word: 'Poignant', level: 'C1', meaning: 'تأثیرگذار، سوزناک', pos: 'صفت' },
  { word: 'Serendipity', level: 'C2', meaning: 'اتفاق خوشایندِ غیرمنتظره', pos: 'اسم' },
  { word: 'Resilient', level: 'B2', meaning: 'تاب‌آور، انعطاف‌پذیر', pos: 'صفت' },
  { word: 'Eloquent', level: 'C1', meaning: 'شیوا، سخن‌ور', pos: 'صفت' },
  { word: 'Solitude', level: 'B2', meaning: 'تنهاییِ آرامش‌بخش', pos: 'اسم' },
  { word: 'Inevitable', level: 'B2', meaning: 'اجتناب‌ناپذیر', pos: 'صفت' },
  { word: 'Ephemeral', level: 'C2', meaning: 'زودگذر، کوتاه‌مدت', pos: 'صفت' },
  { word: 'Wanderlust', level: 'C1', meaning: 'شوق سفر و ماجراجویی', pos: 'اسم' },
  { word: 'Vivid', level: 'B1', meaning: 'زنده، شفاف و روشن', pos: 'صفت' },
  { word: 'Nostalgia', level: 'B2', meaning: 'دلتنگیِ خاطرات گذشته', pos: 'اسم' },
  { word: 'Glimpse', level: 'B2', meaning: 'نگاه گذرا و کوتاه', pos: 'اسم' },
  { word: 'Persevere', level: 'C1', meaning: 'پشتکار داشتن', pos: 'فعل' },
  { word: 'Curiosity', level: 'B1', meaning: 'کنجکاوی', pos: 'اسم' },
  { word: 'Whisper', level: 'A2', meaning: 'زمزمه کردن', pos: 'فعل' },
  { word: 'Fragile', level: 'B2', meaning: 'شکننده، ظریف', pos: 'صفت' },
  { word: 'Ambitious', level: 'B1', meaning: 'بلندپرواز، باانگیزه', pos: 'صفت' },
  { word: 'Compassion', level: 'B2', meaning: 'همدلی، مهربانی', pos: 'اسم' },
  { word: 'Luminous', level: 'C1', meaning: 'درخشان، نورانی', pos: 'صفت' },
  { word: 'Journey', level: 'A2', meaning: 'سفر، مسیر', pos: 'اسم' },
  { word: 'Harmony', level: 'B2', meaning: 'هماهنگی، آرامش', pos: 'اسم' },
];

export const STREAK_VARIANTS: StreakPreviewVariant[] = [
  { title: '۱۴ روز استمرار', subtitle: '+۵۰ XP امروز', icon: 'flame', tone: 'amber' },
  { title: 'رتبه #۳ هفته', subtitle: 'جدول رتبه‌بندی', icon: 'trophy', tone: 'gold' },
  { title: '۳ چالش تکمیل', subtitle: '+۱۰۵ XP جایزه', icon: 'target', tone: 'emerald' },
  { title: 'سطح ۱۲ · پیشرفته', subtitle: '۷۸٪ تا سطح بعدی', icon: 'star', tone: 'gold' },
  { title: '۱۸۰ واژه ذخیره‌شده', subtitle: 'جعبه ۷ لایتنر', icon: 'book', tone: 'emerald' },
  { title: 'رکورد جدید!', subtitle: '۲۱ روز متوالی', icon: 'flame', tone: 'amber' },
  { title: 'نشان حماسی باز شد', subtitle: 'ماراتن‌خوان', icon: 'award', tone: 'rose' },
  { title: '۶ بازی لغت آماده', subtitle: 'مرور امروز: ۲۰ کلمه', icon: 'sparkles', tone: 'gold' },
  { title: 'ضریب استمرار ۱.۸×', subtitle: 'امتیاز مطالعه دوبرابر', icon: 'zap', tone: 'amber' },
  { title: 'اولین کتاب تمام شد', subtitle: '+۲۰۰ XP هدیه', icon: 'trophy', tone: 'emerald' },
  { title: 'امتیاز ثبات ۹۲', subtitle: 'از ۱۰۰ امتیاز', icon: 'target', tone: 'emerald' },
  { title: 'خواننده شب‌کوش', subtitle: 'تیپ شخصیتی مطالعه', icon: 'star', tone: 'gold' },
  { title: '۳۰ دقیقه مطالعه', subtitle: 'هدف روزانه تکمیل', icon: 'flame', tone: 'amber' },
  { title: '۵۰ صفحه این هفته', subtitle: '+۳۵٪ بیشتر از قبل', icon: 'book', tone: 'emerald' },
  { title: 'تلفظ طبیعی فعال', subtitle: '۴ گوینده فارسی/انگلیسی', icon: 'sparkles', tone: 'gold' },
  { title: 'کارت نقل‌قول آماده', subtitle: 'خروجی استوری ۲ کلیک', icon: 'award', tone: 'rose' },
  { title: '۵ روز متوالی مرور', subtitle: 'دقت پاسخ: ۹۴٪', icon: 'zap', tone: 'emerald' },
  { title: '۱۰ نقل‌قول ذخیره‌شده', subtitle: 'قفسه محبوب‌ها', icon: 'book', tone: 'gold' },
  { title: 'دستاورد نادر', subtitle: 'واژه‌شناس ماهر', icon: 'award', tone: 'amber' },
  { title: '۷ روز بدون وقفه', subtitle: 'انرژی عالی!', icon: 'flame', tone: 'amber' },
];

export function pickHeroVariantIndices(): { bi: number; dict: number; streak: number } {
  return {
    bi: Math.floor(Math.random() * BILINGUAL_VARIANTS.length),
    dict: Math.floor(Math.random() * DICTIONARY_VARIANTS.length),
    streak: Math.floor(Math.random() * STREAK_VARIANTS.length),
  };
}
