/**
 * Bookzi Video Studio — Master Storyboard & 14 Feature Clips Manifest
 * Combines Addx Studio warmth/hook/typography + LangEase 120 BPM kinetic energy.
 */

export const TRAILER_90S_ACTS = [
  {
    id: 'act-1-hook',
    title: 'قلاب و معرفی درد',
    style: 'Addx Studio — warm paper & organic typing',
    startSec: 0,
    endSec: 10,
  },
  {
    id: 'act-2-library-detail',
    title: 'ورود ۲ ثانیه‌ای، کتابخانه و دیتیل کتاب',
    style: 'LangEase — 3D perspective entrance & smooth scroll',
    startSec: 10,
    endSec: 25,
  },
  {
    id: 'act-3-bilingual-theme-dict',
    title: 'کتاب‌خوان دوزبانه + لایت به دارک + معنی یک‌کلیکی',
    style: 'Apple keynote focus — live Light→Dark wave & spring zoom',
    startSec: 25,
    endSec: 45,
  },
  {
    id: 'act-4-audio-ai',
    title: 'صوت هماهنگ ۴ گوینده + هوش مصنوعی متصل به صفحه',
    style: 'Kinetic highlight karaoke & live streamed AI response',
    startSec: 45,
    endSec: 62,
  },
  {
    id: 'act-5-games-gamification-quote',
    title: 'بازی‌های لغت + استریک و لیدربورد + کارت نقل‌قول ۳بعدی',
    style: 'LangEase rapid beat cuts (1.5–2.5s rhythm)',
    startSec: 62,
    endSec: 80,
  },
  {
    id: 'act-6-outro',
    title: 'بخوان. بشنو. مسلط شو.',
    style: 'Beat-locked tri-word kinetic finale → Bookzi logo',
    startSec: 80,
    endSec: 90,
  },
];

export const FEATURE_CLIPS_14 = [
  { num: 1, slug: 'feat-01-library', title: 'کتابخانه سطح‌بندی‌شده A1 تا C2 و ورود ۲ ثانیه‌ای', route: '/library', durationSec: 14, thumbNote: 'نمای کتابخانه با فیلتر فعال و کاور کتاب‌ها' },
  { num: 2, slug: 'feat-02-bilingual-reader', title: 'محیط کتاب‌خوانی دوزبانه با هم‌ترازی دوطرفه', route: '/books/read/atomic-habits', durationSec: 16, thumbNote: 'دو پاراگراف هم‌تراز با هایلایت رنگی' },
  { num: 3, slug: 'feat-03-themes', title: 'شخصی‌سازی و ۴ تم مطالعه (روز، سپیا، شب)', route: '/books/read/atomic-habits', durationSec: 14, thumbNote: 'لحظه تبدیل لایت‌مود به دارک‌مود' },
  { num: 4, slug: 'feat-04-audio-sync', title: 'پخش صوت طبیعی ۴ گوینده با رنگ‌شدن زنده کلمات', route: '/books/read/atomic-habits', durationSec: 15, thumbNote: 'پاراگراف در حال خواندن با موج صوتی' },
  { num: 5, slug: 'feat-05-dictionary', title: 'معنی و تلفظ فوری با یک کلیک وسط متن', route: '/books/read/atomic-habits', durationSec: 14, thumbNote: 'زوم روی پاپ‌آپ بازِ دیکشنری وسط متن' },
  { num: 6, slug: 'feat-06-ai-assistant', title: 'دستیار هوش مصنوعی متصل به متن همان صفحه', route: '/books/read/atomic-habits', durationSec: 16, thumbNote: 'پنل چت AI کنار متن کتاب با پاسخ فارسی' },
  { num: 7, slug: 'feat-07-vocabulary', title: 'دفترچه واژگان و لایتنر ۷ جعبه مهربان', route: '/vocabulary', durationSec: 15, thumbNote: 'جعبه‌های لایتنر پر و ۴۵ لغت واقعی' },
  { num: 8, slug: 'feat-08-games', title: 'شش بازی تعاملی برای تثبیت لغات کتاب', route: '/vocabulary/match', durationSec: 16, thumbNote: 'کارت‌های بازی تطبیق در لحظه مچ شدن' },
  { num: 9, slug: 'feat-09-gamification', title: 'XP ضدتقلب، سطح ۲۴، رکورد ۱۸ روزه و چالش‌ها', route: '/dashboard', durationSec: 15, thumbNote: 'هدر پروفایل با استریک ۱۸ روزه و XP' },
  { num: 10, slug: 'feat-10-leaderboard', title: 'جدول رتبه‌بندی ۵ دوره‌ای و ۲۲ دستاورد', route: '/leaderboard', durationSec: 14, thumbNote: 'رتبه‌بندی ۳ نفر اول با آواتار و امتیاز' },
  { num: 11, slug: 'feat-11-stats', title: 'آمار مطالعه شمسی و ۶ تیپ شخصیتی', route: '/stats', durationSec: 15, thumbNote: 'کارت تیپ شخصیتی + تقویم فعالیت شمسی' },
  { num: 12, slug: 'feat-12-quotes', title: 'استودیوی ساخت کارت نقل‌قول آماده استوری', route: '/quotes', durationSec: 14, thumbNote: 'پیش‌نمایش کارت نقل‌قول دوزبانه ۳بعدی' },
  { num: 13, slug: 'feat-13-collections', title: 'قفسه‌ها و پلی‌لیست‌های شخصی کتاب', route: '/collections', durationSec: 13, thumbNote: 'نمای شبکه‌ای قفسه‌های رنگی با درصد پیشرفت' },
  { num: 14, slug: 'feat-14-admin', title: 'پنل مدیریت و ابزار تولید سریع کتاب دوزبانه', route: '/admin', durationSec: 15, thumbNote: 'جدول جفت‌سازی پاراگراف انگلیسی/فارسی' },
];
