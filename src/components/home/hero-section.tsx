import { Button } from '@/components/ui/button';
import { ArrowLeft, BookOpen, Brain, ShieldCheck, Sparkles, Trophy, Languages } from 'lucide-react';
import Link from 'next/link';
import { Magnetic } from '@/components/home/magnetic';
import { AnimatedGlowBorder } from '@/components/ui/animated-glow-border';
import { OfflineDownloadButton } from '@/components/home/offline-download-button';
import { HeroMascot } from '@/components/home/hero-mascot';

const VALUE_PILLS = [
  { icon: Languages, label: 'دوزبانه فارسی/انگلیسی' },
  { icon: Brain, label: 'هوش مصنوعی' },
  { icon: Trophy, label: 'بازی‌وارسازی' },
];

export function HeroSection(_props: { booksCount?: number } = {}) {
  return (
    <section
      aria-labelledby="hero-heading"
      className="relative overflow-hidden bg-gradient-to-br from-gold-50 via-beige-100 to-gold-200/60 dark:from-[#17120e] dark:via-[#1d1712] dark:to-[#14100c]"
    >
      <div className="pointer-events-none absolute inset-0">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_25%_15%,rgba(184,149,106,0.18),transparent_45%)]" />
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_80%_75%,rgba(212,175,55,0.12),transparent_45%)]" />
        <div className="absolute inset-0 bg-dot-pattern opacity-30 dark:opacity-20" />

        <div
          aria-hidden="true"
          className="pointer-events-none absolute right-1/4 top-1/4 h-80 w-80 rounded-full bg-[radial-gradient(circle,rgba(184,149,106,0.14)_0%,transparent_70%)] dark:bg-[radial-gradient(circle,rgba(184,149,106,0.08)_0%,transparent_70%)]"
        />
      </div>

      <div className="relative mx-auto max-w-7xl px-4 pb-4 pt-3 sm:px-6 md:pb-6 md:pt-4 lg:flex lg:items-center lg:pb-6 lg:pt-4">
        <div className="grid w-full items-center gap-6 lg:grid-cols-12 lg:gap-8">
          <div className="space-y-4 text-center lg:col-span-6 lg:space-y-6 lg:text-start">
            <div className="inline-flex items-center gap-1.5 rounded-full border border-gold-300/50 bg-gold-500/12 px-4 py-1.5 text-xs font-semibold text-gold-800 dark:border-gold-500/25 dark:text-gold-300 sm:text-sm">
              <Sparkles
                aria-hidden="true"
                className="h-3.5 w-3.5 text-gold-600 dark:text-gold-400"
              />
              <span>پلتفرم هوشمند مطالعه دوزبانه</span>
            </div>

            <div className="space-y-2">
              <h1
                id="hero-heading"
                className="text-5xl font-black leading-none tracking-tight sm:text-7xl lg:text-[6.25rem] text-foreground"
              >
                <span className="relative inline-block">
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute -inset-x-8 -inset-y-4 rounded-full bg-[radial-gradient(ellipse_at_center,rgba(184,149,106,0.18)_0%,transparent_70%)] dark:bg-[radial-gradient(ellipse_at_center,rgba(212,175,55,0.2)_0%,transparent_70%)]"
                  />
                  <span className="relative text-gold-600 dark:text-gold-400 font-black">
                    بوکزی
                  </span>
                </span>
                <span className="mt-2 block text-xl font-extrabold leading-snug text-foreground/90 sm:text-2xl lg:text-4xl">
                  زیست‌بومِ کتاب‌های دوزبانه
                </span>
              </h1>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-1.5 sm:gap-2.5 lg:justify-start">
              {VALUE_PILLS.map((p) => {
                const Icon = p.icon;
                return (
                  <span
                    key={p.label}
                    className="inline-flex items-center gap-1.5 rounded-full border border-gold-400/25 bg-card/85 px-3 py-1 text-[11px] font-medium text-foreground/85 sm:px-3.5 sm:py-1.5 sm:text-xs"
                  >
                    <Icon
                      aria-hidden="true"
                      className="h-3.5 w-3.5 text-gold-600 dark:text-gold-400"
                    />
                    {p.label}
                  </span>
                );
              })}
            </div>

            <p className="mx-auto max-w-xl text-sm leading-relaxed text-muted-foreground sm:text-base sm:leading-loose lg:mx-0 lg:text-lg">
              زیرنویس و ترجمه پاراگراف به پاراگراف فارسی، دیکشنری فوری، چت هوش مصنوعی و سیستم
              امتیازدهی. یادگیری انگلیسی با لذت خواندن داستان‌های اصیل.
            </p>

            <div className="flex w-full flex-col justify-center gap-2 sm:w-auto sm:flex-row sm:gap-3 lg:justify-start pt-1">
              <Magnetic strength={12} className="w-full sm:w-auto">
                <div className="group/cta relative w-full sm:w-auto">
                  <span
                    aria-hidden="true"
                    className="absolute -inset-1 rounded-[9px] bg-gold-500/25 opacity-40 blur-md transition-opacity duration-300 group-hover/cta:opacity-80"
                  />
                  <Button
                    asChild
                    variant="glow"
                    className="relative h-11 w-full overflow-hidden rounded-[7px] px-5 text-sm font-bold sm:h-12 sm:rounded-[8px] sm:px-7 sm:text-base sm:w-auto shadow-md transition-all active:scale-95 hover:shadow-xl"
                  >
                    <Link
                      href="/library"
                      aria-label="شروع رایگان — ورود به کتابخانه"
                      title="شروع رایگان"
                    >
                      <AnimatedGlowBorder color="rgba(255,255,255,0.9)" thickness={2} />
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit]"
                      >
                        <span className="absolute inset-0 -translate-x-full bg-gradient-to-r from-transparent via-white/40 to-transparent transition-transform duration-[1100ms] ease-out-expo group-hover/cta:translate-x-full" />
                      </span>
                      <BookOpen aria-hidden="true" className="relative h-4.5 w-4.5 sm:h-5 sm:w-5" />
                      <span className="relative">شروع رایگان</span>
                      <ArrowLeft
                        aria-hidden="true"
                        className="relative h-4.5 w-4.5 transition-transform duration-300 ease-out-expo group-hover/cta:-translate-x-1 sm:h-5 sm:w-5"
                      />
                    </Link>
                  </Button>
                </div>
              </Magnetic>

              <Magnetic strength={10} className="w-full sm:w-auto">
                <OfflineDownloadButton className="h-11 w-full rounded-[7px] text-xs font-semibold sm:h-12 sm:rounded-[8px] sm:text-sm sm:w-auto" />
              </Magnetic>
            </div>

            {/* Trust microcopy */}
            <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground sm:text-xs lg:justify-start pt-1">
              <span className="inline-flex items-center gap-1">
                <ShieldCheck
                  aria-hidden="true"
                  className="h-3.5 w-3.5 text-gold-600 dark:text-gold-400"
                />
                بدون ثبت‌نام
              </span>
              <span aria-hidden="true">·</span>
              <span>شروع رایگان</span>
              <span aria-hidden="true">·</span>
              <span>دسترسی آفلاین</span>
            </div>
          </div>

          {/* Animated Bookzi Mascot — LEFT side on desktop (RTL: visual end) */}
          <div className="relative flex items-center justify-center pt-1 lg:col-span-6 lg:pt-0">
            <HeroMascot />
          </div>
        </div>
      </div>

      {/* Scroll-down indicator — removed per user feedback to save vertical
          space and ensure the hero fits in one viewport without scrolling. */}
    </section>
  );
}
