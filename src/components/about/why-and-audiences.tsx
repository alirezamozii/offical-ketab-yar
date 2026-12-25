import {
  Ban,
  BookOpen,
  Briefcase,
  Coins,
  FileWarning,
  GraduationCap,
  Layers,
  Sparkles,
  UserMinus,
  Users,
} from 'lucide-react';

const PROBLEMS = [
  {
    icon: Coins,
    title: 'هزینه بالای گزینه‌های فعلی',
    desc: 'رمان انگلیسی چاپی ۲۵۰ تا ۶۰۰ هزار تومان، یک ترم کلاس زبان ۱.۳ تا ۳.۵ میلیون تومان و اشتراک دلاری اپ‌های خارجی حدود ۳۵۰ هزار تومان در ماه هزینه دارد.',
  },
  {
    icon: FileWarning,
    title: 'PDFهای بی‌روح و پراکنده',
    desc: 'خوانندگان به ناچار میان فایل PDF، دیکشنری، مترجم و فایل صوتی سرگردان می‌شوند؛ بدون اینکه ابزارهای مطالعه یکجا در یک صفحه زنده باشند.',
  },
  {
    icon: Ban,
    title: 'بن‌بست اپ‌های خارجی در ایران',
    desc: 'تحریم، پرداخت دلاری، پشتیبانی ضعیف از زبان فارسی و محدودیت کپی‌رایت جهانی باعث می‌شود این سرویس‌ها پاسخ‌گوی مخاطب ایرانی نباشند.',
  },
  {
    icon: UserMinus,
    title: 'مطالعه تنها و رها کردن کتاب',
    desc: 'بدون مرور هوشمند لغات، رکورد روزانه، رقابت و فضای اجتماعی، بسیاری از خوانندگان همان فصل‌های اول کتاب را نیمه‌کاره رها می‌کنند.',
  },
] as const;

const AUDIENCES = [
  {
    icon: BookOpen,
    title: 'کتاب‌خوان‌های زبان اصلی',
    age: '۱۸ تا ۳۸ سال',
    need: 'متن اصیل نویسنده بدون ترجمه ضعیف، با محیط شیک، آفلاین، هایلایت رنگی و خاموش‌کردن زیرنویس فارسی.',
  },
  {
    icon: Sparkles,
    title: 'دانشجویان و نسل جوان',
    age: '۱۶ تا ۲۶ سال',
    need: 'هویت و پرستیژ مطالعه زبان اصلی، استوری‌کردن نقل‌قول‌های دوزبانه در ۲ کلیک، استریک و جدول رتبه‌بندی.',
  },
  {
    icon: GraduationCap,
    title: 'داوطلبان آیلتس، مهاجرت و ارشد',
    age: '۲۰ تا ۳۲ سال',
    need: 'افزایش سرعت درک مطلب و جلوگیری از فراموشی لغات با مرور روزانه هدفمند و بسیار اقتصادی‌تر از کلاس.',
  },
  {
    icon: Briefcase,
    title: 'شاغلان و متخصصان پرمشغله',
    age: '۲۵ تا ۴۰ سال',
    need: 'مطالعه و شنیدن کتاب‌های مدیریت، فناوری و روانشناسی در ۱۵ دقیقه روزانه بدون جابه‌جایی میان چند اپ.',
  },
  {
    icon: Layers,
    title: 'زبان‌آموزان سطح متوسط',
    age: '۱۸ تا ۳۲ سال',
    need: 'عبور از خشکی کتاب‌های درسی و خواندن اولین رمان انگلیسی با کمک زیرنویس فارسی، دیکشنری و ۶ بازی لغت.',
  },
] as const;

export function WhyAndAudiences() {
  return (
    <>
      {/* Why Iran needs Bookzi — 4 real barriers */}
      <section
        aria-labelledby="why-heading"
        className="mx-auto max-w-7xl px-4 py-12 sm:px-6 sm:py-16"
      >
        <div className="mx-auto max-w-2xl space-y-3 text-center">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-gold-400/35 bg-gold-500/10 px-3 py-1 text-xs font-semibold text-gold-800 dark:text-gold-300">
            <FileWarning
              className="h-3.5 w-3.5 text-gold-600 dark:text-gold-400"
              aria-hidden="true"
            />
            <span>مسئله‌ای که بوکزی حل می‌کند</span>
          </span>
          <h2
            id="why-heading"
            className="text-2xl font-extrabold tracking-tight text-foreground sm:text-3xl lg:text-4xl"
          >
            چرا به یک زیست‌بوم بومی مطالعه دوزبانه نیاز بود؟
          </h2>
          <p className="text-sm leading-relaxed text-muted-foreground sm:text-base">
            بوکزی دقیقاً روی تقاطع دو بازار کتاب دیجیتال و یادگیری زبان شکل گرفت تا چهار مانع واقعی
            خوانندگان فارسی‌زبان را برطرف کند.
          </p>
        </div>

        <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4 md:mt-10 md:gap-5">
          {PROBLEMS.map((item) => {
            const Icon = item.icon;
            return (
              <article
                key={item.title}
                className="min-w-0 rounded-3xl border border-border/60 bg-card p-5 shadow-sm transition-colors hover:border-gold-400/50 sm:p-6"
              >
                <span className="inline-flex h-11 w-11 items-center justify-center rounded-2xl bg-gold-500/15 text-gold-700 ring-1 ring-gold-500/25 dark:text-gold-300">
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </span>
                <h3 className="mt-4 text-base font-extrabold text-foreground sm:text-lg">
                  {item.title}
                </h3>
                <p className="mt-2 text-xs leading-relaxed text-muted-foreground sm:text-sm">
                  {item.desc}
                </p>
              </article>
            );
          })}
        </div>
      </section>

      {/* 5 Audience groups */}
      <section
        aria-labelledby="audiences-heading"
        className="mx-auto max-w-7xl px-4 pb-12 pt-4 sm:px-6 sm:pb-16"
      >
        <div className="mx-auto max-w-2xl space-y-3 text-center">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-gold-400/35 bg-gold-500/10 px-3 py-1 text-xs font-semibold text-gold-800 dark:text-gold-300">
            <Users className="h-3.5 w-3.5 text-gold-600 dark:text-gold-400" aria-hidden="true" />
            <span>جعبه‌ابزار هوشمند برای همه سبک‌های مطالعه</span>
          </span>
          <h2
            id="audiences-heading"
            className="text-2xl font-extrabold tracking-tight text-foreground sm:text-3xl lg:text-4xl"
          >
            بوکزی برای چه کسانی ساخته شده؟
          </h2>
          <p className="text-sm leading-relaxed text-muted-foreground sm:text-base">
            هیچ‌کس مجبور به یک شیوه ثابت نیست؛ هر مخاطب دقیقاً ابزار مورد نیاز خودش را برمی‌دارد.
          </p>
        </div>

        <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5 md:mt-10">
          {AUDIENCES.map((aud) => {
            const Icon = aud.icon;
            return (
              <div
                key={aud.title}
                className="flex min-w-0 flex-col rounded-3xl border border-border/60 bg-card/90 p-5 shadow-sm transition-colors hover:border-gold-400/50"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gold-500/15 text-gold-700 dark:text-gold-300">
                    <Icon className="h-4.5 w-4.5" aria-hidden="true" />
                  </span>
                  <span className="rounded-full border border-gold-400/30 bg-gold-500/10 px-2 py-0.5 text-[10px] font-bold text-gold-800 dark:text-gold-300">
                    {aud.age}
                  </span>
                </div>
                <h3 className="mt-3.5 text-sm font-extrabold leading-snug text-foreground">
                  {aud.title}
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">{aud.need}</p>
              </div>
            );
          })}
        </div>
      </section>
    </>
  );
}
