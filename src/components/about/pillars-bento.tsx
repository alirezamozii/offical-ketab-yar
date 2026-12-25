import Link from 'next/link';
import {
  ArrowLeft,
  Brain,
  Flame,
  Gamepad2,
  Languages,
  Smartphone,
  Sparkles,
  Volume2,
  WifiOff,
} from 'lucide-react';
import { toPersianDigits } from '@/lib/typography';

const WAVE_BARS = [35, 65, 90, 50, 80, 45, 95, 60, 40, 75, 55, 85];

export function PillarsBento() {
  return (
    <section
      aria-labelledby="bento-heading"
      className="mx-auto max-w-7xl px-4 py-12 sm:px-6 sm:py-16"
    >
      <div className="mx-auto max-w-2xl space-y-3 text-center">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-gold-400/35 bg-gold-500/10 px-3 py-1 text-xs font-semibold text-gold-800 dark:text-gold-300">
          <Sparkles className="h-3.5 w-3.5 text-gold-600 dark:text-gold-400" aria-hidden="true" />
          <span>امکانات کلیدی زیست‌بوم بوکزی</span>
        </span>
        <h2
          id="bento-heading"
          className="text-2xl font-extrabold tracking-tight text-foreground sm:text-3xl lg:text-4xl"
        >
          ابزارهایی که خواندن را به تسلط تبدیل می‌کنند
        </h2>
        <p className="text-sm leading-relaxed text-muted-foreground sm:text-base">
          هر بخش از بوکزی برای این ساخته شده که جریانِ غوطه‌وری در داستان را قطع نکند و یادگیری را
          طبیعی و ماندگار سازد.
        </p>
      </div>

      {/* Balanced grid: 1 col mobile, 2 cols tablet (2+1+1+1+1 = 3 full rows), 12 cols desktop (7+5, 4+4+4) */}
      <div className="mt-8 grid grid-cols-1 gap-4 md:mt-10 md:grid-cols-2 lg:grid-cols-12 lg:gap-5">
        {/* 1. True Bilingual Experience — Hero Bento Tile */}
        <article className="relative flex min-w-0 flex-col justify-between overflow-hidden rounded-3xl border border-gold-400/35 bg-gradient-to-br from-gold-500/[0.08] via-card to-card p-6 shadow-sm transition-all duration-300 hover:border-gold-400/60 hover:shadow-lg md:col-span-2 lg:col-span-7 sm:p-7">
          <div className="min-w-0">
            <div className="flex items-center justify-between gap-3">
              <span className="inline-flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-gold-500 to-gold-700 text-white shadow-md shadow-gold-500/25">
                <Languages className="h-5 w-5" aria-hidden="true" />
              </span>
              <span className="rounded-full border border-gold-400/35 bg-gold-500/10 px-3 py-1 text-[11px] font-bold text-gold-800 dark:text-gold-300">
                ستون اصلی بوکزی
              </span>
            </div>

            <h3 className="mt-4 text-xl font-extrabold text-foreground sm:text-2xl">
              دوزبانه واقعی؛ ترجمه ادبی در کنار متن اصلی
            </h3>
            <p className="mt-2 max-w-xl text-sm leading-relaxed text-muted-foreground sm:text-[15px]">
              هر پاراگراف انگلیسی با ترجمه فارسی روان خط‌به‌خط جفت شده است؛ با امکان خاموش‌کردن آنی
              زیرنویس، برجسته‌سازی جمله معادل، ۴ تم رنگی (روز، سپیا، شب و کنتراست بالا)، ۳ فونت و ۶
              رنگ هایلایت.
            </p>
          </div>

          <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div
              dir="ltr"
              className="min-w-0 rounded-2xl border border-border/60 bg-background/80 p-3.5 text-left"
            >
              <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                English Original
              </span>
              <p className="mt-1 text-xs leading-6 text-foreground">
                “It is only with the heart that one can see rightly; what is essential is invisible
                to the eye.”
              </p>
            </div>
            <div className="min-w-0 rounded-2xl border border-gold-400/30 bg-gold-500/[0.08] p-3.5 text-start">
              <span className="text-[10px] font-bold text-gold-700 dark:text-gold-300">
                ترجمه فارسی هماهنگ
              </span>
              <p className="mt-1 text-xs leading-6 text-foreground/90">
                «تنها با دل است که می‌توان درست دید؛ آنچه اصل است از چشمِ سر پنهان می‌ماند.»
              </p>
            </div>
          </div>
        </article>

        {/* 2. Natural Bilingual Narration */}
        <article className="relative flex min-w-0 flex-col justify-between overflow-hidden rounded-3xl border border-border/60 bg-card p-6 shadow-sm transition-all duration-300 hover:border-gold-400/60 hover:shadow-lg md:col-span-1 lg:col-span-5 sm:p-7">
          <div className="min-w-0">
            <span className="inline-flex h-11 w-11 items-center justify-center rounded-2xl bg-gold-500/15 text-gold-700 ring-1 ring-gold-500/25 dark:text-gold-300">
              <Volume2 className="h-5 w-5" aria-hidden="true" />
            </span>
            <h3 className="mt-4 text-lg font-extrabold text-foreground sm:text-xl">
              ۴ گوینده طبیعی + دیکشنری نزدیک به ۵۰ هزار لغت
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
              پخش صوت طبیعی زن و مرد فارسی و انگلیسی با سرعت ۰.۲۵ تا ۲ برابر و رنگ‌شدن زنده هر کلمه،
              همراه با معنی و تلفظ یک‌کلیکی مبتنی بر بانک داخلی نزدیک به ۵۰ هزار واژه (بدون نیاز به
              خروج از صفحه).
            </p>
          </div>

          <div className="mt-6 rounded-2xl border border-border/60 bg-background/70 p-3.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-foreground">
                گوینده انگلیسی · سرعت {toPersianDigits('1.0')}x
              </span>
              <span className="rounded-full bg-gold-500/15 px-2 py-0.5 text-[11px] font-semibold text-gold-700 dark:text-gold-300">
                EN / FA
              </span>
            </div>
            <div aria-hidden="true" className="mt-3 flex h-10 items-end justify-between gap-1.5">
              {WAVE_BARS.map((height, i) => (
                <span
                  key={i}
                  className="w-full rounded-full bg-gradient-to-t from-gold-600/70 to-gold-400/90"
                  style={{ height: `${height}%` }}
                />
              ))}
            </div>
          </div>
        </article>

        {/* 3. AI Companion */}
        <article className="relative flex min-w-0 flex-col justify-between rounded-3xl border border-border/60 bg-card p-6 shadow-sm transition-all duration-300 hover:border-gold-400/60 hover:shadow-lg md:col-span-1 lg:col-span-4">
          <div className="min-w-0">
            <span className="inline-flex h-11 w-11 items-center justify-center rounded-2xl bg-gold-500/15 text-gold-700 ring-1 ring-gold-500/25 dark:text-gold-300">
              <Brain className="h-5 w-5" aria-hidden="true" />
            </span>
            <h3 className="mt-4 text-lg font-extrabold text-foreground">
              دستیار هوش مصنوعی در صفحه
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
              برخلاف چت‌بات‌های عمومی، این دستیار دقیقاً متن همان صفحه را می‌بیند؛ گرامر و اصطلاحات را
              به فارسی توضیح می‌دهد، صفحه را در ۲ تا ۳ جمله خلاصه می‌کند و ۵ لغت سخت همان صفحه را
              استخراج می‌کند.
            </p>
          </div>

          <div className="mt-5 space-y-2 rounded-2xl border border-border/60 bg-background/70 p-3 text-xs">
            <div className="rounded-xl bg-muted/70 px-3 py-2 text-foreground/90">
              «چرا نویسنده اینجا از زمان گذشته استمراری استفاده کرده؟»
            </div>
            <div className="rounded-xl border border-gold-400/25 bg-gold-500/10 px-3 py-2 text-foreground">
              برای نشان‌دادن تداوم حسِ انتظار در پس‌زمینه صحنه...
            </div>
          </div>
        </article>

        {/* 4. Vocabulary & Gamification */}
        <article className="relative flex min-w-0 flex-col justify-between rounded-3xl border border-border/60 bg-card p-6 shadow-sm transition-all duration-300 hover:border-gold-400/60 hover:shadow-lg md:col-span-1 lg:col-span-4">
          <div className="min-w-0">
            <span className="inline-flex h-11 w-11 items-center justify-center rounded-2xl bg-gold-500/15 text-gold-700 ring-1 ring-gold-500/25 dark:text-gold-300">
              <Gamepad2 className="h-5 w-5" aria-hidden="true" />
            </span>
            <h3 className="mt-4 text-lg font-extrabold text-foreground">
              لایتنر ۷ جعبه، ۶ بازی تعاملی و عادت‌سازی
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
              مرور زمان‌بندی‌شده مهربان، ۶ بازی لغت (مرور، کوئیز، شنیداری، تطبیق، جمله‌سازی و املا)،
              سطح ۱ تا ۹۹، ۲۲ نشان، لیدربورد ۵ دوره‌ای، آمار شمسی با ۶ تیپ شخصیتی و استودیوی ساخت
              کارت نقل‌قول در ۲ کلیک.
            </p>
          </div>

          <div className="mt-5 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-border/60 bg-background/70 p-3">
            <div className="flex items-center gap-2 text-xs font-bold text-foreground">
              <Flame className="h-4 w-4 text-amber-500" aria-hidden="true" />
              <span>{toPersianDigits(14)} روز استریک</span>
            </div>
            <Link
              href="/vocabulary"
              prefetch={false}
              className="inline-flex items-center gap-1 text-xs font-bold text-gold-700 hover:underline dark:text-gold-300"
            >
              <span>بخش واژگان</span>
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
        </article>

        {/* 5. Offline PWA */}
        <article className="relative flex min-w-0 flex-col justify-between rounded-3xl border border-border/60 bg-card p-6 shadow-sm transition-all duration-300 hover:border-gold-400/60 hover:shadow-lg md:col-span-1 lg:col-span-4">
          <div className="min-w-0">
            <span className="inline-flex h-11 w-11 items-center justify-center rounded-2xl bg-gold-500/15 text-gold-700 ring-1 ring-gold-500/25 dark:text-gold-300">
              <WifiOff className="h-5 w-5" aria-hidden="true" />
            </span>
            <h3 className="mt-4 text-lg font-extrabold text-foreground">
              دسترسی آفلاین و وب‌اپ PWA
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
              بدون نیاز به نصب از مارکت‌ها و بدون کمیسیون ۱۵ تا ۳۰ درصدی اپ‌استورها روی آیفون، اندروید
              و دسکتاپ اجرا می‌شود؛ با کش خودکار کتابخانه، صفحات و صوت‌های پخش‌شده برای مطالعه روان
              آفلاین.
            </p>
          </div>

          <div className="mt-5 flex items-center justify-between gap-2 rounded-2xl border border-border/60 bg-background/70 p-3 text-xs">
            <span className="inline-flex items-center gap-1.5 font-semibold text-foreground">
              <Smartphone className="h-4 w-4 text-gold-600 dark:text-gold-400" aria-hidden="true" />
              نصب سریع بدون اپ‌استور
            </span>
            <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
              PWA
            </span>
          </div>
        </article>
      </div>
    </section>
  );
}
