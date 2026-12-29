import { Button } from '@/components/ui/button';
import {
  ArrowLeft,
  BookOpen,
  Check,
  Crown,
  Flame,
  Gamepad2,
  Sparkles,
  Volume2,
} from 'lucide-react';
import Link from 'next/link';
import { Magnetic } from '@/components/home/magnetic';

const BENEFITS = [
  'هسته مطالعه دوزبانه، دیکشنری و ذخیره لغت با شروع رایگان',
  'ترجمه فارسی اختیاری کنار هر پاراگراف + صوت طبیعی ۴ گوینده',
  'هوش مصنوعی مسلط به همان صفحه، ۶ بازی لغت و حالت آفلاین',
];

export function CTASection() {
  return (
    <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6 sm:py-16">
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-gold-600 via-gold-500 to-gold-700 px-6 py-10 shadow-2xl shadow-gold-500/30 sm:px-10 sm:py-14">
        <div className="pointer-events-none absolute inset-0 bg-dot-pattern opacity-15" />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-60"
          style={{
            backgroundImage:
              'radial-gradient(ellipse 70% 60% at 80% 20%, rgba(255, 245, 215, 0.4), transparent 60%)',
          }}
        />

        <div className="relative grid items-center gap-8 lg:grid-cols-2 lg:gap-12">
          {/* ─── Copy + CTAs ─── */}
          <div className="space-y-5 text-center lg:text-start">
            <div className="inline-flex items-center gap-2 rounded-full bg-white/20 px-3 py-1 text-xs font-bold text-white backdrop-blur-sm">
              <Sparkles className="h-3.5 w-3.5" />
              همین امروز شروع کن
            </div>

            <h2 className="text-3xl font-extrabold tracking-tight text-white drop-shadow sm:text-4xl">
              یادگیری زبان با کتاب، هوش مصنوعی و بازی
            </h2>
            <p className="mx-auto max-w-xl text-base text-white/90 sm:text-lg lg:mx-0">
              اولین کتاب انگلیسی‌ات را در ۲ ثانیه باز کن — بدون نصب اپلیکیشن و بدون ثبت‌نام اجباری. هر
              وقت آماده بودی، با بوکزی پرو تمام محدودیت‌ها و تبلیغات را بردار.
            </p>

            <ul className="mx-auto flex max-w-xl flex-col gap-2.5 lg:mx-0">
              {BENEFITS.map((b) => (
                <li
                  key={b}
                  className="flex items-center gap-2.5 text-sm font-medium text-white/95 sm:text-base"
                >
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-white/25">
                    <Check className="h-3.5 w-3.5 text-white" />
                  </span>
                  {b}
                </li>
              ))}
            </ul>

            <div className="flex flex-col items-center justify-center gap-3 pt-2 sm:flex-row sm:flex-wrap lg:justify-start">
              <Magnetic strength={12} className="w-full sm:w-auto">
                <Button
                  asChild
                  size="xl"
                  className="group/cta relative w-full overflow-hidden bg-white text-gold-800 shadow-xl hover:bg-white/90 sm:w-auto"
                >
                  <Link href="/library" prefetch={false} aria-label="ورود به کتابخانه">
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit]"
                    >
                      <span className="absolute inset-0 -translate-x-full bg-gradient-to-r from-transparent via-gold-400/30 to-transparent transition-transform duration-[1100ms] ease-out-expo group-hover/cta:translate-x-full" />
                    </span>
                    <BookOpen className="relative h-5 w-5" />
                    <span className="relative">ورود به کتابخانه</span>
                    <ArrowLeft className="relative h-5 w-5 transition-transform duration-300 ease-out-expo group-hover/cta:-translate-x-1" />
                  </Link>
                </Button>
              </Magnetic>
              <Button
                asChild
                size="xl"
                variant="outline"
                className="w-full border-white/70 bg-white/10 text-white backdrop-blur-sm hover:bg-white/20 hover:text-white sm:w-auto"
              >
                <Link href="/vocabulary/game" prefetch={false} aria-label="بازی واژگان">
                  <Gamepad2 className="h-5 w-5" />
                  بازی واژگان
                </Link>
              </Button>
              <Button
                asChild
                size="xl"
                variant="outline"
                className="w-full border-white/50 bg-black/10 text-white backdrop-blur-sm hover:bg-white/20 hover:text-white sm:w-auto"
              >
                <Link href="/pro" prefetch={false} aria-label="آشنایی با بوکزی پرو">
                  <Crown className="h-5 w-5" />
                  بوکزی پرو
                </Link>
              </Button>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 pt-1 text-xs text-white/85 lg:justify-start">
              <span>شروع رایگان</span>
              <span aria-hidden="true">·</span>
              <span>بدون ثبت‌نام اجباری</span>
              <span aria-hidden="true">·</span>
              <span>پشتیبانی آفلاین (PWA)</span>
            </div>
          </div>

          {/* ─── Crisp Live Product Preview Showcase (replaces old placeholder) ─── */}
          <div className="relative mx-auto w-full max-w-md">
            <div className="relative rounded-3xl border border-white/35 bg-[#fbf7ef] p-5 text-[#2d2015] shadow-2xl shadow-black/25 dark:bg-[#231c15] dark:text-[#f5ede0]">
              {/* Top chrome */}
              <div className="mb-4 flex items-center justify-between border-b border-black/10 pb-3 dark:border-white/10">
                <div className="flex items-center gap-2">
                  <span className="flex h-8 w-8 overflow-hidden rounded-full ring-2 ring-gold-400/50">
                    {/* eslint-disable-next-line @next/next/no-img-element -- tiny 3KB brand preview */}
                    <img
                      src="/icons/brand-icon.webp"
                      alt=""
                      width={32}
                      height={32}
                      decoding="async"
                      className="h-full w-full object-cover"
                    />
                  </span>
                  <div className="text-start">
                    <p className="text-xs font-extrabold">محیط مطالعه بوکزی</p>
                    <p className="text-[10px] opacity-80">فصل ۳ · زیرنویس فارسی فعال</p>
                  </div>
                </div>
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-1 text-[10px] font-bold text-amber-900 dark:text-amber-200">
                  <Flame className="h-3 w-3" />
                  ۱۴ روز
                </span>
              </div>

              {/* Bilingual sample */}
              <div className="space-y-3">
                <p
                  dir="ltr"
                  className="rounded-2xl bg-black/[0.04] p-3.5 text-left text-sm leading-7 dark:bg-white/[0.05]"
                >
                  He looked out over the quiet valley with a{' '}
                  <span className="rounded bg-[#fbd120]/50 px-1 py-0.5 font-bold text-stone-900 dark:bg-[#fbd120]/30 dark:text-amber-100">
                    resilient
                  </span>{' '}
                  hope, ready to turn the page.
                </p>
                <p className="rounded-2xl border border-gold-500/25 bg-gold-500/10 p-3 text-xs leading-6">
                  او با امیدی تاب‌آور به دره آرام چشم دوخت و آماده شد ورق را برگرداند.
                </p>
              </div>

              {/* Instant dictionary popover preview */}
              <div className="mt-4 flex items-center justify-between gap-3 rounded-2xl border border-gold-500/35 bg-white p-3 shadow-md dark:bg-[#2d241b]">
                <div className="min-w-0">
                  <div className="flex items-center gap-2" dir="ltr">
                    <span className="text-sm font-black">resilient</span>
                    <span className="rounded bg-gold-500/20 px-1.5 py-0.5 text-[10px] font-bold text-gold-800 dark:text-gold-200">
                      B2
                    </span>
                  </div>
                  <p className="mt-0.5 truncate text-xs opacity-80">تاب‌آور، مقاوم و انعطاف‌پذیر</p>
                </div>
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gold-500/20 text-gold-700 dark:text-gold-300">
                  <Volume2 className="h-4 w-4" />
                </span>
              </div>

              {/* Subtle audio sync bar */}
              <div className="mt-4 flex items-center gap-2.5 text-[11px] font-semibold opacity-85">
                <span>گوینده طبیعی</span>
                <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-black/10 dark:bg-white/10">
                  <div className="h-full w-3/5 rounded-full bg-gradient-to-l from-gold-500 to-amber-400" />
                </div>
                <span dir="ltr">1.0×</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
