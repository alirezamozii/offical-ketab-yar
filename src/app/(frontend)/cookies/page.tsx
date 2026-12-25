import { SITE } from '@/lib/site';
import { Ban, Cookie, KeyRound, SlidersHorizontal } from 'lucide-react';
import type { Metadata } from 'next';
import {
  LegalPageShell,
  P,
  Ul,
  Li,
  Callout,
  ContactLine,
} from '@/components/legal/legal-page-shell';

export const metadata: Metadata = {
  title: 'سیاست کوکی و ذخیره‌سازی محلی',
  description:
    'فهرست کوکی‌ها و کلیدهای ذخیره‌سازی محلی (localStorage و IndexedDB و کش آفلاین PWA) در بوکزی، وضعیت شفاف کوکی‌های تبلیغاتی در نسخه فعلی و فاز تجاری، و روش مدیریت آن‌ها.',
  keywords: [
    'سیاست کوکی بوکزی',
    'cookie policy',
    'مدیریت کوکی',
    'IndexedDB بوکزی',
    'ذخیره‌سازی آفلاین PWA',
  ],
  alternates: { canonical: `${SITE.url}/cookies` },
  openGraph: {
    type: 'article',
    locale: 'fa_IR',
    url: `${SITE.url}/cookies`,
    title: 'سیاست کوکی و ذخیره‌سازی محلی — بوکزی',
    description: 'انواع کوکی‌ها و حافظه‌های محلی آفلاین در بوکزی و روش مدیریت یا پاک‌کردن آن‌ها.',
    siteName: 'بوکزی',
    images: [
      {
        url: '/api/og?title=Cookie%20Policy&subtitle=Bookzi',
        width: 1200,
        height: 630,
        alt: 'سیاست کوکی بوکزی',
      },
    ],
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

const STORAGE_ROWS = [
  {
    name: 'next-auth.session-token',
    purpose: 'حفظ نشست ورود کاربر عضو (Cookie)',
    duration: 'تا خروج یا انقضا',
    type: 'ضروری',
  },
  {
    name: 'next-auth.csrf-token',
    purpose: 'محافظت امنیتی در برابر حملات CSRF (Cookie)',
    duration: 'نشست مرورگر',
    type: 'ضروری',
  },
  {
    name: 'theme / reader-settings',
    purpose: 'تم روشن/تاریک، فونت، اندازه متن و تنظیمات مطالعه',
    duration: 'ماندگار روی دستگاه',
    type: 'ترجیحات',
  },
  {
    name: 'bz:offline:library:v1',
    purpose: 'تصویر کاتالوگ کتابخانه برای کارکرد آفلاین (IndexedDB)',
    duration: 'به‌روزرسانی خودکار در اتصال',
    type: 'آفلاین',
  },
  {
    name: 'bz:offline:book-pages:*',
    purpose: 'متن دوزبانه صفحات کتاب‌های بازشده برای مطالعه بی‌اینترنت (IndexedDB)',
    duration: 'ماندگار تا پاک‌سازی حافظه',
    type: 'آفلاین',
  },
  {
    name: 'bz:offline:tts:*',
    purpose: 'کش فایل‌های صوتی پخش‌شده و زمان‌بندی کلمات (IndexedDB)',
    duration: 'حداکثر ۱۲۰ کلیپ اخیر',
    type: 'آفلاین',
  },
  {
    name: 'bz:offline:blog:*',
    purpose: 'صفحات لیست بلاگ برای مشاهده آفلاین (localStorage)',
    duration: 'به‌روزرسانی خودکار در اتصال',
    type: 'آفلاین',
  },
  {
    name: 'bookzi-* (Service Worker)',
    purpose: 'کش استایل، اسکریپت، تصاویر و صفحات برای بارگذاری سریع و آفلاین',
    duration: 'مدیریت خودکار توسط مرورگر',
    type: 'آفلاین',
  },
] as const;

export default function CookiesPage() {
  return (
    <LegalPageShell
      icon={Cookie}
      eyebrow="کوکی‌ها و حافظه آفلاین مرورگر"
      accent="cyan"
      currentPath="/cookies"
      title="سیاست کوکی و ذخیره‌سازی محلی"
      subtitle="این سند توضیح می‌دهد بوکزی از چه کوکی‌ها، حافظه‌های محلی (localStorage / IndexedDB) و کش آفلاین (PWA) استفاده می‌کند و چگونه می‌توانید آن‌ها را مدیریت کنید."
      lastUpdated="۴ دی ۱۴۰۵"
      footerCta={<ContactLine email={SITE.email} />}
      highlights={
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="rounded-2xl border border-cyan-500/20 bg-cyan-500/5 p-4">
            <div className="mb-1.5 flex items-center gap-2 text-xs font-bold text-cyan-700 dark:text-cyan-300">
              <KeyRound className="h-4 w-4 shrink-0" />
              کوکی‌های ضروری و امنیتی
            </div>
            <p className="text-xs leading-relaxed text-muted-foreground">
              صرفاً برای حفظ نشست ورود گوگل، امنیت CSRF و کارکرد صحیح سایت.
            </p>
          </div>
          <div className="rounded-2xl border border-cyan-500/20 bg-cyan-500/5 p-4">
            <div className="mb-1.5 flex items-center gap-2 text-xs font-bold text-cyan-700 dark:text-cyan-300">
              <SlidersHorizontal className="h-4 w-4 shrink-0" />
              مطالعه آفلاین واقعی
            </div>
            <p className="text-xs leading-relaxed text-muted-foreground">
              کتابخانه، صفحات بازشده و صوت‌های پخش‌شده برای استفاده بی‌اینترنت روی دستگاه کش می‌شوند.
            </p>
          </div>
          <div className="rounded-2xl border border-emerald-500/20 bg-emerald-500/5 p-4">
            <div className="mb-1.5 flex items-center gap-2 text-xs font-bold text-emerald-700 dark:text-emerald-300">
              <Ban className="h-4 w-4 shrink-0" />
              وضعیت فعلی بدون تبلیغ
            </div>
            <p className="text-xs leading-relaxed text-muted-foreground">
              در نسخه فعلی هیچ کوکی تبلیغاتی فعال نیست؛ در فاز تجاری با شفافیت اعلام می‌شود.
            </p>
          </div>
        </div>
      }
      sections={[
        {
          id: 'what-are-cookies',
          title: 'کوکی و ذخیره‌سازی محلی چیست؟',
          body: (
            <>
              <P>
                کوکی فایل متنی کوچکی است که مرورگر برای حفظ نشست ورود و ترجیحات شما نگه می‌دارد.
                علاوه بر کوکی، بوکزی برای ارائه تجربه سریع و آفلاین از فناوری‌های مدرن مرورگر شامل{' '}
                <code dir="ltr" className="rounded bg-muted px-1 py-0.5 text-xs">
                  localStorage
                </code>
                ،{' '}
                <code dir="ltr" className="rounded bg-muted px-1 py-0.5 text-xs">
                  IndexedDB
                </code>{' '}
                و Service Worker استفاده می‌کند تا محتوا مستقیم روی دستگاه شما بماند و هر بار دوباره
                دانلود نشود.
              </P>
            </>
          ),
        },
        {
          id: 'types',
          title: 'دسته‌بندی موارد استفاده‌شده در بوکزی',
          body: (
            <>
              <Ul>
                <Li>
                  <strong>ضروری و امنیتی:</strong> حفظ نشست ورود و جلوگیری از حملات CSRF. بدون این
                  موارد ورود به حساب کار نمی‌کند.
                </Li>
                <Li>
                  <strong>ترجیحات مطالعه:</strong> ذخیره تم روشن/تاریک، فونت، اندازه متن، فاصله خطوط
                  و تنظیمات کتاب‌خوان روی مرورگر شما.
                </Li>
                <Li>
                  <strong>کش آفلاین و عملکرد (PWA):</strong> نگهداری کتابخانه، صفحات کتاب‌های
                  مطالعه‌شده و صوت‌های پخش‌شده تا در قطعی اینترنت یا مترو هم بدون وقفه مطالعه کنید. با
                  وصل‌شدن مجدد اینترنت، داده‌های تازه به‌آرامی و بدون رفرش آزاردهنده دریافت می‌شوند.
                </Li>
              </Ul>
            </>
          ),
        },
        {
          id: 'specific-cookies',
          title: 'فهرست اصلی کوکی‌ها و کلیدهای حافظه محلی',
          body: (
            <>
              <P>جدول زیر مهم‌ترین موارد استفاده‌شده در بوکزی را نشان می‌دهد:</P>
              {/* Mobile cards */}
              <div className="space-y-2.5 sm:hidden">
                {STORAGE_ROWS.map((row) => (
                  <div
                    key={row.name}
                    className="rounded-xl border border-border/60 bg-background/60 p-3 text-xs"
                  >
                    <div className="mb-1.5 flex items-center justify-between gap-2">
                      <code
                        className="truncate rounded bg-muted px-1.5 py-0.5 font-mono text-[11px] font-semibold text-foreground"
                        dir="ltr"
                      >
                        {row.name}
                      </code>
                      <span className="shrink-0 rounded-full bg-cyan-500/10 px-2 py-0.5 text-[10px] font-semibold text-cyan-700 dark:text-cyan-300">
                        {row.type}
                      </span>
                    </div>
                    <p className="text-foreground/90">{row.purpose}</p>
                    <p className="mt-1 text-[11px] text-muted-foreground">
                      مدت نگهداری: {row.duration}
                    </p>
                  </div>
                ))}
              </div>
              {/* Desktop table */}
              <div className="hidden overflow-x-auto rounded-xl border border-border/60 sm:block">
                <table className="w-full text-xs">
                  <thead className="bg-muted/40 text-right">
                    <tr>
                      <th className="px-3 py-2.5 font-semibold">نام / کلید</th>
                      <th className="px-3 py-2.5 font-semibold">هدف</th>
                      <th className="px-3 py-2.5 font-semibold">مدت نگهداری</th>
                      <th className="px-3 py-2.5 font-semibold">دسته</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/40">
                    {STORAGE_ROWS.map((row) => (
                      <tr key={row.name}>
                        <td className="px-3 py-2.5 font-mono" dir="ltr">
                          {row.name}
                        </td>
                        <td className="px-3 py-2.5">{row.purpose}</td>
                        <td className="px-3 py-2.5">{row.duration}</td>
                        <td className="px-3 py-2.5">
                          <span className="whitespace-nowrap rounded-full bg-cyan-500/10 px-2 py-0.5 text-[11px] font-medium text-cyan-700 dark:text-cyan-300">
                            {row.type}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          ),
        },
        {
          id: 'third-party-and-ads',
          title: 'سرویس‌های شخص ثالث و وضعیت تبلیغات در فاز تجاری',
          body: (
            <>
              <P>
                هنگام ورود با حساب گوگل، گوگل ممکن است کوکی‌های احراز هویت و امنیتی خود را مطابق{' '}
                <a
                  href="https://policies.google.com/technologies/cookies"
                  target="_blank"
                  rel="noopener noreferrer"
                  dir="ltr"
                  className="font-medium text-gold-700 underline-offset-4 hover:underline dark:text-gold-300"
                >
                  سیاست کوکی گوگل
                </a>{' '}
                در مرورگر تنظیم کند.
              </P>
              <Callout>
                در نسخه فعلی بوکزی هیچ شبکه تبلیغاتی یا ردیاب شخص ثالث فعال نیست. مطابق مدل تجاری
                بوکزی، در فاز راه‌اندازی کامل نسخه رایگان ممکن است برای نمایش تبلیغات غیرمزاحم (بین
                فصل‌ها یا هر چند صفحه) از شبکه‌های داخلی مانند یکتانت یا تپسل استفاده شود؛ در این صورت
                پیش از فعال‌سازی، این فهرست و تاریخ به‌روزرسانی همین صفحه اصلاح و به کاربران
                اطلاع‌رسانی خواهد شد. نسخه اشتراک بوکزی پرو کاملاً بدون تبلیغات است.
              </Callout>
            </>
          ),
        },
        {
          id: 'managing',
          title: 'مدیریت و پاک‌کردن کوکی‌ها و حافظه آفلاین',
          body: (
            <>
              <Ul>
                <Li>
                  <strong>تنظیمات مرورگر:</strong> می‌توانید از بخش «Site Data» یا «Cookies & Cache»
                  مرورگر، داده‌های ذخیره‌شده بوکزی را مشاهده یا پاک کنید.
                </Li>
                <Li>
                  <strong>حالت ناشناس (Incognito):</strong> داده‌های محلی و کوکی‌ها پس از بستن پنجره
                  پاک می‌شوند.
                </Li>
              </Ul>
              <Callout tone="warning">
                پاک‌کردن حافظه سایت باعث حذف کش آفلاین کتاب‌ها، صوت‌ها و پیشرفت کاربر مهمان روی آن
                دستگاه می‌شود. اگر حساب گوگل داشته باشید، با ورود مجدد پیشرفت ابری شما بازیابی خواهد
                شد.
              </Callout>
            </>
          ),
        },
        {
          id: 'contact',
          title: 'تغییرات و تماس',
          body: (
            <>
              <P>
                این فهرست ممکن است با افزودن قابلیت‌های جدید به‌روزرسانی شود. اگر درباره کوکی‌ها یا
                ذخیره‌سازی آفلاین سوالی دارید، به{' '}
                <a
                  href={`mailto:${SITE.email}`}
                  dir="ltr"
                  className="font-medium text-gold-700 underline-offset-4 hover:underline dark:text-gold-300"
                >
                  {SITE.email}
                </a>{' '}
                ایمیل بزنید یا به{' '}
                <a
                  href="/privacy"
                  className="font-medium text-gold-700 underline-offset-4 hover:underline dark:text-gold-300"
                >
                  سیاست حریم خصوصی
                </a>{' '}
                مراجعه کنید.
              </P>
            </>
          ),
        },
      ]}
    />
  );
}
