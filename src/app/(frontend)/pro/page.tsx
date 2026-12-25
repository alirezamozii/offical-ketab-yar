import Link from 'next/link';
import type { Metadata } from 'next';
import {
  ArrowLeft,
  BookOpen,
  Bot,
  Check,
  Crown,
  Gamepad2,
  Headphones,
  Minus,
  ShieldCheck,
  Sparkles,
  VolumeX,
  WifiOff,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { AnimatedGlowBorder } from '@/components/ui/animated-glow-border';
import { SITE } from '@/lib/site';

export const metadata: Metadata = {
  title: 'بوکزی پرو',
  description:
    'اشتراک بوکزی پرو — کل کتابخانه، صوت نامحدود، آفلاین کامل، ۶ بازی لغت و هوش مصنوعی صفحه، بدون تبلیغات.',
  alternates: { canonical: `${SITE.url}/pro` },
};

const PERK_CHIPS = [
  { icon: BookOpen, label: 'کل کتابخانه' },
  { icon: VolumeX, label: 'بدون تبلیغ' },
  { icon: Headphones, label: 'صوت و آفلاین' },
  { icon: Gamepad2, label: '۶ بازی لغت' },
  { icon: Bot, label: 'هوش مصنوعی' },
] as const;

const PLANS = [
  {
    id: 'weekly',
    label: '۷ روزه',
    price: '۴۷,۰۰۰',
    oldPrice: null,
    perMonth: null,
    badge: null,
    badgeTone: '',
    cta: 'شروع تست',
    featured: false,
    accent: 'quiet',
    ticks: ['کل کتابخانه', 'بدون تبلیغ', 'هوش مصنوعی'],
  },
  {
    id: 'monthly',
    label: '۱ ماهه',
    price: '۱۰۷,۰۰۰',
    oldPrice: null,
    perMonth: '۱۰۷ هزار / ماه',
    badge: null,
    badgeTone: '',
    cta: 'انتخاب پلن',
    featured: false,
    accent: 'quiet',
    ticks: ['کل کتابخانه', 'صوت و آفلاین', '۶ بازی + AI'],
  },
  {
    id: 'quarterly',
    label: '۳ ماهه',
    price: '۲۶۷,۰۰۰',
    oldPrice: '۳۲۱,۰۰۰',
    perMonth: '۸۹ هزار / ماه',
    badge: '۱۷٪ تخفیف · پیشنهاد ما',
    badgeTone: 'gold',
    cta: 'انتخاب ۳ ماهه',
    featured: true,
    accent: 'hero',
    ticks: ['کل کتابخانه', 'صوت + آفلاین کامل', '۶ بازی + هوش مصنوعی'],
  },
  {
    id: 'yearly',
    label: '۱ ساله',
    price: '۷۷۷,۰۰۰',
    oldPrice: '۱,۲۸۴,۰۰۰',
    perMonth: '۶۴,۷۵۰ / ماه',
    badge: '۴۰٪ تخفیف',
    badgeTone: 'emerald',
    cta: 'انتخاب سالانه',
    featured: false,
    accent: 'savings',
    ticks: ['۵۰۷,۰۰۰ تومان صرفه‌جویی', 'صوت + آفلاین کامل', '۶ بازی + هوش مصنوعی'],
  },
] as const;

const COMPARE_ROWS = [
  { label: 'کل کتابخانه', free: 'منتخب', pro: 'نامحدود', freeKind: 'text' },
  { label: 'تبلیغات', free: 'دارد', pro: 'صفر', freeKind: 'no' },
  { label: 'دوزبانه و دیکشنری', free: 'کامل', pro: 'نامحدود', freeKind: 'ok' },
  { label: 'صوت و آفلاین', free: 'محدود', pro: 'نامحدود', freeKind: 'text' },
  { label: 'واژگان و ۶ بازی', free: 'پایه', pro: 'کامل', freeKind: 'text' },
  { label: 'هوش مصنوعی صفحه', free: '', pro: 'فعال', freeKind: 'no' },
] as const;

const PRICE_BARS = [
  { label: 'کلاس زبان', value: '۱.۳ تا ۳.۵ م', width: '100%', highlight: false },
  { label: 'رمان چاپی', value: '۲۵۰ تا ۶۰۰ هزار', width: '68%', highlight: false },
  { label: 'اپ خارجی', value: '۳۵۰ هزار/ماه', width: '48%', highlight: false },
  { label: 'بوکزی پرو', value: '۸۹ هزار/ماه', width: '24%', highlight: true },
] as const;

export default function ProPage() {
  return (
    <div className="relative overflow-hidden">
      {/* Subtle warm ambient spotlight behind the pricing deck */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-[560px] bg-[radial-gradient(ellipse_75%_55%_at_50%_18%,rgba(222,168,74,0.22),transparent_72%)] dark:bg-[radial-gradient(ellipse_75%_55%_at_50%_18%,rgba(218,158,64,0.18),transparent_72%)]"
      />

      <div className="relative mx-auto max-w-6xl px-4 pb-14 pt-4 sm:px-6 sm:pt-6">
        {/* ─── Ultra-clean Hero (zero wall of text!) ─── */}
        <header className="mx-auto max-w-2xl text-center">
          <div className="inline-flex items-center gap-2 rounded-full border border-gold-400/45 bg-gradient-to-r from-gold-500/15 via-amber-400/15 to-gold-500/15 px-3.5 py-0.5 text-xs font-extrabold text-gold-800 shadow-sm dark:text-gold-300">
            <Crown className="h-3.5 w-3.5 fill-current/25" aria-hidden="true" />
            <span>بوکزی پرو</span>
          </div>

          <h1 className="mt-2.5 text-3xl font-black leading-[1.15] tracking-tight text-foreground sm:text-4xl lg:text-[2.9rem]">
            بدون تبلیغ.{' '}
            <span className="bg-gradient-to-l from-[#d69635] via-[#f1c970] to-[#c7862b] bg-clip-text text-transparent">
              بدون محدودیت.
            </span>
          </h1>

          {/* Scannable icon pills */}
          <div className="mt-3 flex flex-wrap items-center justify-center gap-1.5 sm:gap-2">
            {PERK_CHIPS.map(({ icon: Icon, label }) => (
              <span
                key={label}
                className="inline-flex items-center gap-1.5 rounded-full border border-gold-400/25 bg-card/80 px-2.5 py-1 text-[11px] font-bold text-foreground/90 backdrop-blur-sm sm:px-3 sm:text-xs"
              >
                <Icon className="h-3.5 w-3.5 text-gold-600 dark:text-gold-400" aria-hidden="true" />
                {label}
              </span>
            ))}
          </div>

          {/* 1-line honest status pill */}
          <p className="mt-2.5 inline-flex items-center gap-1.5 rounded-full border border-border/60 bg-muted/50 px-3 py-0.5 text-[11px] font-medium text-muted-foreground">
            <Sparkles className="h-3 w-3 text-gold-600 dark:text-gold-400" aria-hidden="true" />
            درگاه پرداخت به‌زودی فعال می‌شود · فعلاً تست رایگان
          </p>
        </header>

        {/* ─── 4 Visual Pricing Cards (3-month is the unmistakable glowing hero!) ─── */}
        <section
          aria-label="پلن‌های بوکزی پرو"
          className="mt-6 grid items-stretch gap-4 sm:grid-cols-2 lg:mt-8 lg:grid-cols-4 lg:items-center lg:gap-4"
        >
          {PLANS.map((plan) => {
            const isHero = plan.featured;
            const isSavings = plan.accent === 'savings';

            return (
              <article
                key={plan.id}
                className={`relative flex flex-col rounded-3xl transition-all duration-300 ${
                  isHero
                    ? 'z-10 order-first overflow-hidden border-2 border-[#e5b459] bg-gradient-to-b from-[#fff4d8] via-[#fffaf0] to-[#f9ebd0] p-5 shadow-[0_24px_65px_rgba(196,136,42,0.35)] ring-4 ring-gold-400/20 dark:from-[#342617] dark:via-[#261d15] dark:to-[#1d1610] dark:shadow-[0_24px_70px_rgba(222,168,74,0.28)] sm:order-none lg:-my-2.5 lg:scale-[1.045] lg:p-5.5'
                    : isSavings
                      ? 'border border-emerald-500/45 bg-gradient-to-b from-emerald-500/[0.08] via-card to-card p-4.5 shadow-md hover:-translate-y-1 hover:border-emerald-400/70 sm:p-5'
                      : 'border border-border/70 bg-card/85 p-4.5 opacity-95 shadow-sm transition-opacity hover:-translate-y-0.5 hover:border-gold-400/40 hover:opacity-100 sm:p-5'
                }`}
              >
                {isHero && (
                  <>
                    <AnimatedGlowBorder color="rgba(255, 226, 150, 0.9)" thickness={2} />
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute -top-12 left-1/2 h-32 w-56 -translate-x-1/2 rounded-full bg-gold-400/35 blur-2xl dark:bg-gold-400/25"
                    />
                  </>
                )}

                {/* Top Badge (discount / recommended) */}
                <div className="relative mb-3 flex min-h-[26px] items-center justify-between gap-2">
                  <span
                    className={`text-sm font-black ${
                      isHero ? 'text-gold-800 dark:text-gold-200' : 'text-foreground'
                    }`}
                  >
                    {plan.label}
                  </span>

                  {plan.badge && (
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-black shadow-sm ${
                        plan.badgeTone === 'gold'
                          ? 'bg-gradient-to-r from-[#d6912e] via-[#f0bf62] to-[#c98426] text-[#281503] shadow-gold-500/30'
                          : 'bg-emerald-500 text-white shadow-emerald-500/30 dark:bg-emerald-400 dark:text-[#052e1e]'
                      }`}
                    >
                      {isHero && <Crown className="h-3 w-3" aria-hidden="true" />}
                      {plan.badge}
                    </span>
                  )}
                </div>

                {/* Big Price Block with crossed-out anchor */}
                <div className="relative my-2 space-y-1">
                  {plan.oldPrice ? (
                    <p className="text-xs font-bold text-muted-foreground/80 line-through decoration-rose-500/75 decoration-2 tabular-nums">
                      {plan.oldPrice} تومان
                    </p>
                  ) : (
                    <p className="h-4" aria-hidden="true" />
                  )}

                  <div className="flex items-baseline gap-1.5">
                    <span
                      className={`font-black tabular-nums tracking-tight ${
                        isHero
                          ? 'text-4xl text-foreground sm:text-[2.6rem]'
                          : isSavings
                            ? 'text-3xl text-foreground'
                            : 'text-3xl text-foreground/90'
                      }`}
                    >
                      {plan.price}
                    </span>
                    <span className="text-xs font-bold text-muted-foreground">تومان</span>
                  </div>

                  <p
                    className={`min-h-[18px] text-xs font-extrabold ${
                      isHero
                        ? 'text-gold-700 dark:text-gold-300'
                        : isSavings
                          ? 'text-emerald-700 dark:text-emerald-300'
                          : 'text-muted-foreground'
                    }`}
                  >
                    {plan.perMonth ?? 'پرداخت یک‌باره'}
                  </p>
                </div>

                {/* Ultra-short 3 ticks */}
                <ul className="relative my-3.5 space-y-2 border-t border-border/50 pt-3 text-xs font-bold">
                  {plan.ticks.map((tick) => (
                    <li key={tick} className="flex items-center gap-2 text-foreground/90">
                      <span
                        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full ${
                          isHero
                            ? 'bg-gradient-to-br from-[#f2c86b] to-[#d08e30] text-[#281503]'
                            : isSavings
                              ? 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300'
                              : 'bg-gold-500/15 text-gold-700 dark:text-gold-300'
                        }`}
                      >
                        <Check className="h-3 w-3" strokeWidth={3} aria-hidden="true" />
                      </span>
                      <span>{tick}</span>
                    </li>
                  ))}
                </ul>

                {/* Primary CTA */}
                <Button
                  asChild
                  variant={isHero ? 'glow' : 'outline'}
                  size={isHero ? 'lg' : 'default'}
                  className={`relative mt-auto w-full rounded-2xl font-black transition-transform active:scale-95 ${
                    isHero
                      ? 'h-12 bg-gradient-to-r from-[#d28f2e] via-[#f0bf62] to-[#cb8727] text-sm text-[#241404] shadow-lg shadow-gold-500/35 hover:brightness-105'
                      : isSavings
                        ? 'h-11 border-emerald-500/45 bg-emerald-500/10 text-emerald-800 hover:bg-emerald-500/20 dark:text-emerald-200'
                        : 'h-10 border-border/80 bg-background/60 text-foreground/85 hover:border-gold-400/50 hover:bg-gold-500/10'
                  }`}
                >
                  <Link href="/support">
                    <span>{plan.cta}</span>
                    <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                  </Link>
                </Button>
              </article>
            );
          })}
        </section>

        {/* ─── Compact Visual Free vs Pro Matrix (icons + 1-word cells!) ─── */}
        <section aria-label="مقایسه سریع" className="mx-auto mt-14 max-w-2xl">
          <div className="overflow-hidden rounded-3xl border border-border/70 bg-card/90 shadow-sm">
            <div className="grid grid-cols-3 border-b border-border/60 bg-muted/40 px-4 py-3 text-xs font-black sm:px-6 sm:text-sm">
              <span className="text-foreground">امکانات</span>
              <span className="text-center text-muted-foreground">رایگان</span>
              <span className="flex items-center justify-center gap-1 text-gold-700 dark:text-gold-300">
                <Crown className="h-3.5 w-3.5" aria-hidden="true" />
                پرو
              </span>
            </div>

            <div className="divide-y divide-border/40">
              {COMPARE_ROWS.map((row) => (
                <div
                  key={row.label}
                  className="grid grid-cols-3 items-center px-4 py-3 text-xs sm:px-6 sm:text-sm"
                >
                  <span className="font-bold text-foreground">{row.label}</span>
                  <span className="flex justify-center text-muted-foreground">
                    {row.freeKind === 'no' ? (
                      row.free ? (
                        <span className="rounded-full bg-rose-500/12 px-2 py-0.5 text-[11px] font-bold text-rose-600 dark:text-rose-400">
                          {row.free}
                        </span>
                      ) : (
                        <X className="h-4 w-4 text-rose-500/70" aria-label="ندارد" />
                      )
                    ) : row.freeKind === 'ok' ? (
                      <Check className="h-4 w-4 text-emerald-500" aria-label="دارد" />
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold">
                        <Minus className="h-3 w-3 opacity-60" aria-hidden="true" />
                        {row.free}
                      </span>
                    )}
                  </span>
                  <span className="flex justify-center">
                    <span className="inline-flex items-center gap-1 rounded-full bg-gold-500/15 px-2.5 py-0.5 text-[11px] font-black text-gold-800 dark:text-gold-200">
                      <Check className="h-3 w-3" strokeWidth={3} aria-hidden="true" />
                      {row.pro}
                    </span>
                  </span>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* ─── Visual Bar Comparison (ZERO paragraphs!) ─── */}
        <section aria-label="مقایسه هزینه" className="mx-auto mt-10 max-w-2xl">
          <div className="space-y-3 rounded-3xl border border-border/60 bg-card/80 p-5 shadow-sm sm:p-6">
            {PRICE_BARS.map((bar) => (
              <div key={bar.label} className="space-y-1">
                <div className="flex items-center justify-between text-xs font-bold">
                  <span
                    className={
                      bar.highlight ? 'text-gold-700 dark:text-gold-300' : 'text-muted-foreground'
                    }
                  >
                    {bar.label}
                  </span>
                  <span
                    className={
                      bar.highlight
                        ? 'font-black text-gold-700 dark:text-gold-300'
                        : 'tabular-nums text-foreground/75'
                    }
                  >
                    {bar.value}
                  </span>
                </div>
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-muted/70">
                  <div
                    className={`h-full rounded-full ${
                      bar.highlight
                        ? 'bg-gradient-to-l from-[#f0c061] to-[#c98425] shadow-[0_0_12px_rgba(232,174,78,0.6)]'
                        : 'bg-muted-foreground/30'
                    }`}
                    style={{ width: bar.width }}
                  />
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* ─── Bottom tiny trust row + action ─── */}
        <div className="mt-8 flex flex-col items-center gap-4 text-center">
          <div className="flex flex-wrap items-center justify-center gap-4 text-[11px] font-semibold text-muted-foreground">
            <span className="inline-flex items-center gap-1">
              <ShieldCheck className="h-3.5 w-3.5 text-gold-600 dark:text-gold-400" />
              پرداخت مستقیم وب
            </span>
            <span className="inline-flex items-center gap-1">
              <WifiOff className="h-3.5 w-3.5 text-gold-600 dark:text-gold-400" />
              آفلاین کامل
            </span>
            <span className="inline-flex items-center gap-1">
              <Sparkles className="h-3.5 w-3.5 text-gold-600 dark:text-gold-400" />
              لغو هر زمان
            </span>
          </div>

          <Button asChild variant="outline" size="sm" className="rounded-full px-5 font-bold">
            <Link href="/library">
              <BookOpen className="h-4 w-4" aria-hidden="true" />
              تست رایگان در کتابخانه
            </Link>
          </Button>
        </div>
      </div>
    </div>
  );
}
