import {
  ArrowLeft,
  BookMarked,
  BrainCircuit,
  Headphones,
  Layers,
  Sparkles,
  Volume2,
} from 'lucide-react';
import { toPersianDigits } from '@/lib/typography';

const STEPS = [
  {
    step: 1,
    icon: BookMarked,
    eyebrow: 'انتخاب هوشمند',
    title: 'انتخاب کتاب متناسب با سطح شما',
    description:
      'از میان رمان‌ها و کتاب‌های سطح‌بندی‌شده (A1 تا C2)، کتابِ هم‌سطح خودتان را بر اساس ژانر و زمان مطالعه پیدا کنید — بدون نیاز به ثبت‌نام اجباری.',
    preview: (
      <div className="mt-4 rounded-2xl border border-border/60 bg-background/70 p-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="rounded-full bg-gold-500/20 px-2.5 py-0.5 text-[11px] font-bold text-gold-800 dark:text-gold-300">
            سطح B1
          </span>
          <span className="rounded-full border border-border/60 bg-card px-2 py-0.5 text-[11px] text-muted-foreground">
            کلاسیک
          </span>
          <span className="rounded-full border border-border/60 bg-card px-2 py-0.5 text-[11px] text-muted-foreground">
            {toPersianDigits(15)} دقیقه/روز
          </span>
        </div>
        <div className="mt-2.5 flex items-center justify-between gap-2 text-xs">
          <span className="truncate font-semibold text-foreground">The Great Gatsby</span>
          <span className="shrink-0 text-[11px] font-bold text-gold-700 dark:text-gold-400">
            آماده مطالعه
          </span>
        </div>
      </div>
    ),
  },
  {
    step: 2,
    icon: Headphones,
    eyebrow: 'خواندن بدون وقفه',
    title: 'مطالعه پاراگراف‌به‌پاراگراف + دیکشنری و صوت',
    description:
      'متن انگلیسی را بخوانید، زیرنویس فارسی را هر وقت خواستید خاموش/روشن کنید، با یک کلیک معنی و تلفظ بگیرید و با ۴ گوینده طبیعی هماهنگ با متن بشنوید.',
    preview: (
      <div className="mt-4 rounded-2xl border border-border/60 bg-background/70 p-3">
        <div className="flex items-center justify-between gap-2">
          <span dir="ltr" className="truncate text-xs font-semibold text-foreground">
            “Hope is a waking dream.”
          </span>
          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-gold-500/15 px-2 py-0.5 text-[11px] font-semibold text-gold-800 dark:text-gold-300">
            <Volume2 className="h-3 w-3" aria-hidden="true" />
            صوت
          </span>
        </div>
        <p className="mt-1.5 text-[11px] leading-relaxed text-muted-foreground">
          «امید، رویایی در بیداری است.» — لمس کلمه = دیکشنری فوری
        </p>
      </div>
    ),
  },
  {
    step: 3,
    icon: BrainCircuit,
    eyebrow: 'ماندگاری در ذهن',
    title: 'مرور هوشمند واژگان و هوش مصنوعی',
    description:
      'واژه‌ها را در لایتنر ۷ جعبه مهربان ذخیره کنید، با ۶ بازی تعاملی مرورشان کنید و هر سوالی درباره همان صفحه داشتید از دستیار AI بپرسید.',
    preview: (
      <div className="mt-4 rounded-2xl border border-border/60 bg-background/70 p-3">
        <div className="flex items-center justify-between gap-2 text-[11px]">
          <span className="inline-flex items-center gap-1 font-bold text-gold-700 dark:text-gold-300">
            <Sparkles className="h-3 w-3" aria-hidden="true" />
            پرسش از هوش مصنوعی
          </span>
          <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 font-bold text-emerald-700 dark:text-emerald-300">
            +{toPersianDigits(25)} XP
          </span>
        </div>
        <p className="mt-1.5 truncate text-[11px] text-muted-foreground">
          «تفاوت nuance و shade در این جمله چیست؟»
        </p>
      </div>
    ),
  },
] as const;

export function ReadingJourney() {
  return (
    <section
      aria-labelledby="journey-heading"
      className="mx-auto max-w-7xl px-4 py-12 sm:px-6 sm:py-16"
    >
      <div className="mx-auto max-w-2xl space-y-3 text-center">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-gold-400/35 bg-gold-500/10 px-3 py-1 text-xs font-semibold text-gold-800 dark:text-gold-300">
          <Layers className="h-3.5 w-3.5 text-gold-600 dark:text-gold-400" aria-hidden="true" />
          <span>مسیر سه مرحله‌ای مطالعه</span>
        </span>
        <h2
          id="journey-heading"
          className="text-2xl font-extrabold tracking-tight text-foreground sm:text-3xl lg:text-4xl"
        >
          چطور بوکزی کار می‌کند؟
        </h2>
        <p className="text-sm leading-relaxed text-muted-foreground sm:text-base">
          از لحظه باز کردن اولین کتاب تا تثبیت واژه‌ها در حافظه بلندمدت، همه‌چیز در یک تجربه یکپارچه و
          آرام طراحی شده است.
        </p>
      </div>

      <ol className="mt-8 grid grid-cols-1 gap-5 md:mt-10 md:grid-cols-3 md:gap-6">
        {STEPS.map((item, idx) => {
          const Icon = item.icon;
          const isLast = idx === STEPS.length - 1;
          return (
            <li
              key={item.step}
              className="group relative flex min-w-0 flex-col justify-between rounded-3xl border border-border/60 bg-card p-5 shadow-sm transition-all duration-300 hover:-translate-y-1 hover:border-gold-400/60 hover:shadow-lg sm:p-6"
            >
              {/* Subtle RTL flow arrow between cards on desktop */}
              {!isLast && (
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute -left-4 top-1/2 z-10 hidden h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full border border-gold-400/40 bg-card text-gold-600 shadow-sm md:flex dark:text-gold-400"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                </span>
              )}

              <div className="min-w-0">
                <div className="flex items-center justify-between gap-3">
                  <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-gold-500/20 to-gold-700/10 text-gold-700 ring-1 ring-gold-500/25 dark:text-gold-300">
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <span className="rounded-full border border-gold-400/30 bg-gold-500/10 px-3 py-1 text-xs font-extrabold tabular-nums text-gold-800 dark:text-gold-300">
                    گام {toPersianDigits(`0${item.step}`)}
                  </span>
                </div>

                <p className="mt-4 text-xs font-semibold text-gold-700 dark:text-gold-400">
                  {item.eyebrow}
                </p>
                <h3 className="mt-1 text-lg font-extrabold leading-snug text-foreground">
                  {item.title}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                  {item.description}
                </p>
              </div>

              {item.preview}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
