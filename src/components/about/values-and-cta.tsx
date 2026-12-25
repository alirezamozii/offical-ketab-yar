import Link from 'next/link';
import {
  ArrowLeft,
  BookOpen,
  Check,
  Copyright,
  HeartHandshake,
  HelpCircle,
  LifeBuoy,
  Palette,
  Scale,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Magnetic } from '@/components/home/magnetic';

const VALUES = [
  {
    icon: HeartHandshake,
    title: 'هسته رایگان و اشتراک اقتصادی وب',
    description:
      'نسخه رایگان با هسته اصلی مطالعه همیشه در دسترس خواهد بود. در فاز تجاری نیز اشتراک بوکزی پرو به لطف فروش مستقیم تحت وب (بدون کمیسیون ۱۵ تا ۳۰ درصدی مارکت‌ها) بسیار اقتصادی‌تر از کتاب چاپی و کلاس زبان عرضه می‌شود.',
  },
  {
    icon: Palette,
    title: 'طراحی گرمِ کاغذی و فارسی‌محور',
    description:
      'به‌جای صفحه‌های سرد و شلوغ، ۴ تم مطالعه (از جمله سپیا و شب گرم)، تایپوگرافی دقیق فارسی، آمار شمسی و چیدمان کاملاً راست‌به‌چپ طراحی کرده‌ایم تا چشم خسته نشود.',
  },
  {
    icon: ShieldCheck,
    title: 'احترام کامل به ناشران و مترجمان ایرانی',
    description:
      'بوکزی از هیچ ترجمه چاپیِ متعلق به ناشران داخلی کپی‌برداری نمی‌کند؛ ترجمه‌های فارسی اختصاصی تولید می‌شوند و در صورت توسعه بین‌المللی، کاتالوگ خارج به‌طور کامل تفکیک خواهد شد.',
  },
] as const;

const TRUST_LINKS = [
  { href: '/dmca', label: 'DMCA و حقوق مؤلفان', icon: Copyright },
  { href: '/help', label: 'سوالات متداول و قیمت‌ها', icon: HelpCircle },
  { href: '/support', label: 'پشتیبانی و همکاری', icon: LifeBuoy },
  { href: '/terms', label: 'شرایط استفاده', icon: Scale },
  { href: '/privacy', label: 'حریم خصوصی', icon: ShieldCheck },
] as const;

const CLOSING_BENEFITS = [
  'ورود ۲ ثانیه‌ای و بدون نیاز به ثبت‌نام اجباری',
  'زیرنویس فارسی اختیاری + دیکشنری و صوت ۴ گوینده',
  '۶ بازی مرور لغت، استودیوی کوت و مطالعه آفلاین (PWA)',
] as const;

export function ValuesAndCta() {
  return (
    <>
      {/* Values & Community / Copyright Commitment */}
      <section
        aria-labelledby="values-heading"
        className="mx-auto max-w-7xl px-4 py-12 sm:px-6 sm:py-16"
      >
        <div className="mx-auto max-w-2xl space-y-3 text-center">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-gold-400/35 bg-gold-500/10 px-3 py-1 text-xs font-semibold text-gold-800 dark:text-gold-300">
            <HeartHandshake
              className="h-3.5 w-3.5 text-gold-600 dark:text-gold-400"
              aria-hidden="true"
            />
            <span>ارزش‌ها و تعهد ما</span>
          </span>
          <h2
            id="values-heading"
            className="text-2xl font-extrabold tracking-tight text-foreground sm:text-3xl lg:text-4xl"
          >
            چرا بوکزی را ساختیم؟
          </h2>
          <p className="text-sm leading-relaxed text-muted-foreground sm:text-base">
            بوکزی از یک دغدغه ساده متولد شد: اینکه هر فارسی‌زبان بتواند از خواندنِ متن اصلی شاهکارهای
            ادبی لذت ببرد و زبان را در جریان داستان بیاموزد.
          </p>
        </div>

        <div className="mt-8 grid grid-cols-1 gap-4 md:mt-10 md:grid-cols-3 md:gap-5">
          {VALUES.map((val) => {
            const Icon = val.icon;
            return (
              <div
                key={val.title}
                className="min-w-0 rounded-3xl border border-border/60 bg-card p-6 shadow-sm transition-colors hover:border-gold-400/50"
              >
                <span className="inline-flex h-11 w-11 items-center justify-center rounded-2xl bg-gold-500/15 text-gold-700 ring-1 ring-gold-500/25 dark:text-gold-300">
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </span>
                <h3 className="mt-4 text-lg font-extrabold text-foreground">{val.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                  {val.description}
                </p>
              </div>
            );
          })}
        </div>

        {/* Community & Copyright Commitment Strip */}
        <div className="mt-6 rounded-3xl border border-gold-400/30 bg-gradient-to-l from-gold-500/[0.07] via-card to-card p-5 sm:p-6">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="min-w-0 space-y-1">
              <div className="inline-flex items-center gap-1.5 text-xs font-bold text-gold-700 dark:text-gold-300">
                <Copyright className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>تعهد به جامعه خوانندگان و شفافیت کپی‌رایت</span>
              </div>
              <p className="text-xs leading-relaxed text-muted-foreground sm:text-sm">
                بازخورد شما مسیر رشد بوکزی را می‌سازد. راهنمای استفاده، قوانین حریم خصوصی و روال
                بررسی مالکیت محتوا همیشه در دسترس شماست.
              </p>
            </div>

            <nav
              aria-label="لینک‌های شفافیت و جامعه بوکزی"
              className="flex flex-wrap items-center gap-2"
            >
              {TRUST_LINKS.map((item) => {
                const Icon = item.icon;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    prefetch={false}
                    className="inline-flex items-center gap-1.5 rounded-full border border-border/70 bg-background/80 px-3 py-1.5 text-xs font-semibold text-foreground transition-colors hover:border-gold-500/50 hover:bg-gold-500/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <Icon
                      className="h-3.5 w-3.5 shrink-0 text-gold-600 dark:text-gold-400"
                      aria-hidden="true"
                    />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </nav>
          </div>
        </div>
      </section>

      {/* Closing CTA Card */}
      <section
        aria-labelledby="about-cta-heading"
        className="mx-auto max-w-7xl px-4 pb-16 pt-4 sm:px-6 sm:pb-20"
      >
        <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-gold-600 via-gold-500 to-gold-700 px-5 py-10 shadow-2xl shadow-gold-500/25 sm:px-10 sm:py-14">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-dot-pattern opacity-15"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 opacity-60"
            style={{
              backgroundImage:
                'radial-gradient(ellipse 65% 60% at 85% 15%, rgba(255, 245, 215, 0.4), transparent 60%)',
            }}
          />

          <div className="relative mx-auto flex max-w-3xl flex-col items-center space-y-5 text-center">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/20 px-3.5 py-1 text-xs font-bold text-white backdrop-blur-sm">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              <span>اولین فصل منتظر شماست</span>
            </span>

            <h2
              id="about-cta-heading"
              className="text-2xl font-black leading-tight tracking-tight text-white drop-shadow sm:text-4xl"
            >
              آماده‌اید خواندنِ انگلیسی را به عادتِ شیرین روزانه تبدیل کنید؟
            </h2>

            <p className="max-w-xl text-sm leading-relaxed text-white/90 sm:text-base">
              همین حالا وارد کتابخانه بوکزی شوید، کتاب مورد علاقه‌تان را باز کنید و مطالعه دوزبانه را
              تجربه کنید.
            </p>

            <ul className="flex flex-col items-start gap-2 text-start text-xs font-medium text-white/95 sm:flex-row sm:flex-wrap sm:justify-center sm:gap-x-5 sm:gap-y-2 sm:text-sm">
              {CLOSING_BENEFITS.map((benefit) => (
                <li key={benefit} className="flex items-center gap-2">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-white/25">
                    <Check className="h-3 w-3 text-white" aria-hidden="true" />
                  </span>
                  <span>{benefit}</span>
                </li>
              ))}
            </ul>

            <div className="flex w-full flex-col items-center justify-center gap-3 pt-2 sm:w-auto sm:flex-row">
              <Magnetic strength={12} className="w-full sm:w-auto">
                <Button
                  asChild
                  size="xl"
                  className="group/cta relative w-full overflow-hidden bg-white font-bold text-gold-800 shadow-xl hover:bg-white/90 sm:w-auto"
                >
                  <Link href="/library" prefetch={false}>
                    <BookOpen className="h-5 w-5" aria-hidden="true" />
                    <span>شروع مطالعه رایگان</span>
                    <ArrowLeft
                      className="h-5 w-5 transition-transform duration-300 ease-out-expo group-hover/cta:-translate-x-1"
                      aria-hidden="true"
                    />
                  </Link>
                </Button>
              </Magnetic>

              <Button
                asChild
                size="xl"
                variant="outline"
                className="w-full border-white/70 bg-white/10 font-semibold text-white backdrop-blur-sm hover:bg-white/20 hover:text-white sm:w-auto"
              >
                <Link href="/help" prefetch={false}>
                  <HelpCircle className="h-5 w-5" aria-hidden="true" />
                  <span>راهنما و سوالات متداول</span>
                </Link>
              </Button>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
