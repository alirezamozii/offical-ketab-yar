import Link from 'next/link';
import type { Metadata } from 'next';
import {
  ArrowLeft,
  BookOpen,
  FileText,
  HelpCircle,
  ShieldCheck,
  Sparkles,
  Users,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { CountUp } from '@/components/ui/count-up';
import { Magnetic } from '@/components/home/magnetic';
import { SectionDivider } from '@/components/home/section-divider';
import { BilingualPreviewDemo } from '@/components/about/bilingual-preview-demo';
import { WhyAndAudiences } from '@/components/about/why-and-audiences';
import { ReadingJourney } from '@/components/about/reading-journey';
import { PillarsBento } from '@/components/about/pillars-bento';
import { ValuesAndCta } from '@/components/about/values-and-cta';
import { getCatalogStats } from '@/lib/data';
import { safeJsonLd } from '@/lib/json-ld';
import { SITE } from '@/lib/site';

export const metadata: Metadata = {
  title: 'درباره ما — زیست‌بومِ کتاب‌های دوزبانه',
  description:
    'بوکزی؛ زیست‌بومِ کتاب‌های دوزبانه. پلتفرمی برای مطالعه هوشمند رمان‌های انگلیسی با ترجمه موازی، دیکشنری در لحظه و واژگان‌ساز. مأموریت ما، ترکیب لذت خواندن با یادگیری زبان است.',
  keywords: [
    'درباره بوکزی',
    'بوکزی',
    'Bookzi',
    'زیست‌بوم کتاب‌های دوزبانه',
    'پلتفرم مطالعه دوزبانه',
    'یادگیری زبان با کتاب',
    'دیکشنری هوشمند',
    'مطالعه دوزبانه',
    'بوکزی چیست',
    'تیم بوکزی',
    'مأموریت بوکزی',
    'about bookzi',
  ],
  alternates: { canonical: `${SITE.url}/about` },
  openGraph: {
    type: 'website',
    locale: 'fa_IR',
    url: `${SITE.url}/about`,
    title: 'درباره بوکزی — زیست‌بومِ کتاب‌های دوزبانه',
    description:
      'بوکزی؛ زیست‌بومِ کتاب‌های دوزبانه. پلتفرمی برای مطالعه رمان‌های انگلیسی با ترجمه موازی، دیکشنری و واژگان‌ساز.',
    siteName: 'بوکزی',
    images: [
      {
        url: '/api/og?title=About%20Bookzi&subtitle=The%20Bilingual%20Books%20Ecosystem',
        width: 1200,
        height: 630,
        alt: 'درباره بوکزی',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'درباره بوکزی — زیست‌بومِ کتاب‌های دوزبانه',
    description: 'بوکزی؛ زیست‌بومِ کتاب‌های دوزبانه و مطالعه هوشمند رمان‌های انگلیسی.',
    images: ['/api/og?title=About%20Bookzi&subtitle=The%20Bilingual%20Books%20Ecosystem'],
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      'max-image-preview': 'large',
      'max-snippet': -1,
    },
  },
};

const HERO_TRUST_POINTS = [
  'شروع رایگان و بدون ثبت‌نام',
  'تحت وب · بدون نیاز به نصب',
  'مناسب A1 تا C2',
] as const;

export default async function AboutPage() {
  const stats = await getCatalogStats();

  const aboutPageLd = {
    '@context': 'https://schema.org',
    '@type': 'AboutPage',
    '@id': `${SITE.url}/about#webpage`,
    url: `${SITE.url}/about`,
    name: 'درباره بوکزی — زیست‌بومِ کتاب‌های دوزبانه',
    description:
      'بوکزی؛ زیست‌بومِ کتاب‌های دوزبانه برای مطالعه هوشمند رمان‌های انگلیسی با ترجمه موازی، دیکشنری در لحظه، صوت و دستیار هوش مصنوعی.',
    inLanguage: 'fa-IR',
    isPartOf: { '@id': `${SITE.url}/#website` },
  };

  const heroStats = [
    { icon: BookOpen, value: stats.booksCount, suffix: '', label: 'کتاب دوزبانه' },
    { icon: FileText, value: stats.pagesCount, suffix: '', label: 'صفحه ترجمه‌شده' },
    { icon: Users, value: stats.totalReads, suffix: '+', label: 'نوبت مطالعه' },
  ];

  return (
    <div className="overflow-x-clip">
      <script
        id="about-page-ld"
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd(aboutPageLd) }}
      />

      {/* Editorial Gold Hero Banner */}
      <section
        aria-labelledby="about-hero-heading"
        className="relative overflow-hidden border-b border-border/50 bg-gradient-to-br from-gold-50 via-beige-100 to-gold-200/50 dark:from-background dark:via-card dark:to-background"
      >
        <div aria-hidden="true" className="pointer-events-none absolute inset-0">
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_22%_18%,rgba(184,149,106,0.2),transparent_48%)]" />
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_82%_78%,rgba(212,175,55,0.14),transparent_46%)]" />
          <div className="bg-dot-pattern absolute inset-0 opacity-30 dark:opacity-20" />
        </div>

        <div className="relative mx-auto max-w-7xl px-4 py-10 sm:px-6 sm:py-14 lg:py-20">
          <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-12 lg:gap-12">
            {/* Hero Copy (Right in RTL) */}
            <div className="min-w-0 space-y-5 text-center lg:col-span-6 lg:text-start">
              <div className="inline-flex items-center gap-2 rounded-full border border-gold-400/40 bg-gold-500/10 px-3.5 py-1 text-xs font-bold text-gold-800 backdrop-blur-sm dark:border-gold-500/25 dark:text-gold-300">
                <Sparkles
                  className="h-3.5 w-3.5 text-gold-600 dark:text-gold-400"
                  aria-hidden="true"
                />
                <span>داستان و مأموریت بوکزی</span>
              </div>

              <h1
                id="about-hero-heading"
                className="text-3xl font-black leading-tight tracking-tight text-foreground sm:text-5xl lg:text-[3.25rem]"
              >
                لذتِ خواندن داستان؛
                <span className="mt-1.5 block text-gold-600 dark:text-gold-400">
                  مسیرِ طبیعی یادگیری زبان
                </span>
              </h1>

              <p className="mx-auto max-w-xl text-sm leading-relaxed text-muted-foreground sm:text-base lg:mx-0">
                بوکزی پلتفرم تحت وب کتاب‌خوانی انگلیسی با زیرنویس فارسی اختیاری است؛ جایی که متن اصل،
                معنی و تلفظ یک‌کلیکی، صوت طبیعی ۴ گوینده، هوش مصنوعی متصل به صفحه، ۶ بازی لغت و حالت
                آفلاین در یک محیط یکپارچه جمع شده‌اند.
              </p>

              <div className="flex flex-col items-center justify-center gap-3 pt-1 sm:flex-row lg:justify-start">
                <Magnetic strength={12} className="w-full sm:w-auto">
                  <Button
                    asChild
                    variant="glow"
                    size="xl"
                    className="group/cta w-full rounded-2xl font-bold sm:w-auto"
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
                  variant="outline"
                  size="xl"
                  className="w-full rounded-2xl border-gold-400/45 bg-card/70 font-semibold backdrop-blur-sm hover:border-gold-500/70 hover:bg-gold-500/10 sm:w-auto"
                >
                  <Link href="/help" prefetch={false}>
                    <HelpCircle
                      className="h-5 w-5 text-gold-600 dark:text-gold-400"
                      aria-hidden="true"
                    />
                    <span>راهنما و سوالات متداول</span>
                  </Link>
                </Button>
              </div>

              {/* Trust Microcopy */}
              <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1.5 pt-1 text-xs text-muted-foreground lg:justify-start">
                <span className="inline-flex items-center gap-1 font-medium text-foreground/85">
                  <ShieldCheck
                    className="h-4 w-4 text-gold-600 dark:text-gold-400"
                    aria-hidden="true"
                  />
                  {HERO_TRUST_POINTS[0]}
                </span>
                <span aria-hidden="true">·</span>
                <span>{HERO_TRUST_POINTS[1]}</span>
                <span aria-hidden="true">·</span>
                <span>{HERO_TRUST_POINTS[2]}</span>
              </div>

              {/* Compact Live Catalog Pulse */}
              <div className="grid grid-cols-3 gap-2.5 pt-2 sm:gap-3">
                {heroStats.map((stat) => {
                  const Icon = stat.icon;
                  return (
                    <div
                      key={stat.label}
                      className="min-w-0 rounded-2xl border border-border/60 bg-card/75 p-2.5 text-center backdrop-blur-sm sm:p-3 lg:text-start"
                    >
                      <div className="flex items-center justify-center gap-1.5 text-gold-700 dark:text-gold-400 lg:justify-start">
                        <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span className="text-base font-black text-foreground sm:text-lg">
                          <CountUp to={stat.value} />
                          {stat.suffix}
                        </span>
                      </div>
                      <p className="mt-0.5 truncate text-[11px] text-muted-foreground sm:text-xs">
                        {stat.label}
                      </p>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Interactive Bilingual Reader Showcase (Left in RTL) */}
            <div className="min-w-0 lg:col-span-6">
              <BilingualPreviewDemo />
            </div>
          </div>
        </div>
      </section>

      <SectionDivider variant="wide" />

      {/* Why Bookzi + 5 Audience Groups */}
      <WhyAndAudiences />

      <SectionDivider />

      {/* 3-Step Reading Journey */}
      <ReadingJourney />

      <SectionDivider />

      {/* Core Pillars Bento Grid */}
      <PillarsBento />

      <SectionDivider />

      {/* Values, Commitment Strip & Closing CTA */}
      <ValuesAndCta />
    </div>
  );
}
