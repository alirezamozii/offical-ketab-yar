import Link from 'next/link';
import { SITE } from '@/lib/site';
import { SupportForm } from '@/components/support/support-form';
import {
  BookPlus,
  Bug,
  Clock,
  Copyright,
  GraduationCap,
  Handshake,
  HelpCircle,
  Mail,
  MessageCircle,
  Shield,
} from 'lucide-react';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'پشتیبانی و ارتباط با ما',
  description:
    'گزارش مشکل فنی یا ترجمه، پیشنهاد کتاب جدید، همکاری مدرسان و آموزشگاه‌ها، درخواست‌های DMCA و کپی‌رایت یا همکاری تجاری با بوکزی. پاسخ‌گویی معمولاً ظرف ۲۴ ساعت کاری.',
  keywords: [
    'پشتیبانی بوکزی',
    'تماس با بوکزی',
    'گزارش مشکل بوکزی',
    'پیشنهاد کتاب انگلیسی',
    'همکاری مدرسان زبان',
    'کپی‌رایت و DMCA بوکزی',
    'همکاری تجاری بوکزی',
    'support bookzi',
  ],
  alternates: { canonical: `${SITE.url}/support` },
  openGraph: {
    type: 'website',
    locale: 'fa_IR',
    url: `${SITE.url}/support`,
    title: 'پشتیبانی و ارتباط با بوکزی',
    description: 'سوال، پیشنهاد کتاب، گزارش مشکل فنی یا درخواست همکاری با تیم بوکزی.',
    siteName: 'بوکزی',
    images: [
      {
        url: '/api/og?title=Support&subtitle=Get%20in%20touch',
        width: 1200,
        height: 630,
        alt: 'پشتیبانی بوکزی',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'پشتیبانی و ارتباط با بوکزی',
    description: 'سوال، پیشنهاد کتاب، گزارش مشکل یا همکاری با تیم بوکزی.',
    images: ['/api/og?title=Support&subtitle=Get%20in%20touch'],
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

const SUPPORT_TOPICS = [
  {
    icon: Bug,
    title: 'گزارش مشکل فنی یا ترجمه',
    desc: 'خطا در صفحه مطالعه، صوت، آفلاین یا پیشنهاد ویرایش یک ترجمه فارسی.',
  },
  {
    icon: BookPlus,
    title: 'پیشنهاد کتاب جدید',
    desc: 'معرفی رمان‌ها، آثار روانشناسی یا کسب‌وکار پرطرفدار برای افزودن به کاتالوگ.',
  },
  {
    icon: GraduationCap,
    title: 'مدرسان و آموزشگاه‌های زبان',
    desc: 'هماهنگی برای استفاده از بوکزی به‌عنوان ابزار مکمل مطالعه و پلی‌لیست کلاس.',
  },
  {
    icon: Copyright,
    title: 'حقوق مؤلفان و DMCA',
    desc: 'گزارش ناشران، مترجمان یا دارندگان حق اثر برای بررسی سریع و شفاف.',
    href: '/dmca',
    linkLabel: 'روال DMCA',
  },
  {
    icon: Shield,
    title: 'حریم خصوصی و داده‌های حساب',
    desc: 'درخواست دسترسی، دریافت خروجی یا حذف کامل حساب و اطلاعات ذخیره‌شده.',
    href: '/privacy',
    linkLabel: 'حریم خصوصی',
  },
  {
    icon: Handshake,
    title: 'همکاری، منتورینگ و سرمایه‌گذاری',
    desc: 'ارتباط برای همکاری‌های رسانه‌ای، ویراستاری مشارکتی یا جلسه معرفی زنده دمو.',
  },
] as const;

export default function SupportPage() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6 sm:py-14">
      <header className="mb-8 space-y-3 text-center">
        <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-gold-500/15 text-gold-600 ring-1 ring-gold-500/25 dark:text-gold-400">
          <MessageCircle className="h-7 w-7" />
        </span>
        <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">
          پشتیبانی و ارتباط با ما
        </h1>
        <p className="mx-auto max-w-xl text-sm leading-relaxed text-muted-foreground sm:text-base">
          خوشحال می‌شویم نظر، پیشنهاد کتاب، گزارش خطا یا درخواست همکاری‌تان را بشنویم. معمولاً ظرف ۲۴
          ساعت کاری پاسخ می‌دهیم.
        </p>
      </header>

      {/* Quick info cards — response time, email, privacy */}
      <div className="mb-6 grid gap-3 sm:grid-cols-3">
        <div className="rounded-2xl border border-border/60 bg-card p-4 text-center shadow-sm">
          <Clock className="mx-auto mb-1.5 h-5 w-5 text-gold-600 dark:text-gold-400" />
          <p className="text-xs font-bold">زمان پاسخگویی</p>
          <p className="mt-0.5 text-xs text-muted-foreground">معمولاً کمتر از ۲۴ ساعت کاری</p>
        </div>
        <div className="rounded-2xl border border-border/60 bg-card p-4 text-center shadow-sm">
          <Mail className="mx-auto mb-1.5 h-5 w-5 text-gold-600 dark:text-gold-400" />
          <p className="text-xs font-bold">ایمیل مستقیم</p>
          <a
            href={`mailto:${SITE.email}`}
            className="mt-0.5 block break-all text-xs font-medium text-gold-700 hover:underline dark:text-gold-300"
            dir="ltr"
          >
            {SITE.email}
          </a>
        </div>
        <div className="rounded-2xl border border-border/60 bg-card p-4 text-center shadow-sm">
          <Shield className="mx-auto mb-1.5 h-5 w-5 text-gold-600 dark:text-gold-400" />
          <p className="text-xs font-bold">حریم خصوصی</p>
          <p className="mt-0.5 text-xs text-muted-foreground">پیام و ایمیل شما محرمانه می‌ماند</p>
        </div>
      </div>

      {/* Contact topics */}
      <section aria-labelledby="support-topics-heading" className="mb-8">
        <h2 id="support-topics-heading" className="mb-3 text-sm font-extrabold text-foreground">
          در چه موضوعاتی می‌توانیم کمکتان کنیم؟
        </h2>
        <div className="grid gap-3 sm:grid-cols-2">
          {SUPPORT_TOPICS.map((topic) => {
            const Icon = topic.icon;
            return (
              <div
                key={topic.title}
                className="flex items-start gap-3 rounded-2xl border border-border/60 bg-card/80 p-3.5 shadow-sm"
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gold-500/12 text-gold-700 dark:text-gold-300">
                  <Icon className="h-4 w-4" aria-hidden="true" />
                </span>
                <div className="min-w-0 space-y-1">
                  <p className="text-xs font-bold text-foreground sm:text-[13px]">{topic.title}</p>
                  <p className="text-[11px] leading-relaxed text-muted-foreground sm:text-xs">
                    {topic.desc}
                  </p>
                  {'href' in topic && topic.href ? (
                    <Link
                      href={topic.href}
                      className="inline-block pt-0.5 text-[11px] font-bold text-gold-700 underline-offset-4 hover:underline dark:text-gold-300"
                    >
                      مشاهده {topic.linkLabel} ←
                    </Link>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <SupportForm />

      <div className="mt-6 flex flex-wrap items-center justify-center gap-3 text-xs text-muted-foreground">
        <Link
          href="/help"
          className="inline-flex items-center gap-1.5 rounded-full border border-border/60 bg-card px-3.5 py-1.5 font-semibold text-foreground transition-colors hover:border-gold-500/50 hover:bg-gold-500/10"
        >
          <HelpCircle className="h-3.5 w-3.5 text-gold-600 dark:text-gold-400" aria-hidden="true" />
          <span>پیش از ارسال پیام، سوالات متداول را ببینید</span>
        </Link>
      </div>
    </div>
  );
}
