import { BookOfTheDay } from '@/components/home/book-of-the-day';
import { safeJsonLd } from '@/lib/json-ld';
import { getQuoteOfTheDayFromDB } from '@/lib/cms';
import { CTASection } from '@/components/home/cta-section';
import { FaqSection, type FaqItem } from '@/components/home/faq-section';
import { GenresStrip } from '@/components/home/genres-strip';
import { HeroSection } from '@/components/home/hero-section';
import { QuoteOfTheDay } from '@/components/home/quote-of-the-day';
import { SectionDivider } from '@/components/home/section-divider';
import { StatsBar } from '@/components/home/stats-bar';
import { TestimonialsSection } from '@/components/home/testimonials-section';
import { SiteFooter } from '@/components/layout/site-footer';
import { ContinueReadingLoader } from '@/components/home/continue-reading-loader';
import dynamic from 'next/dynamic';

const HomePrefetcher = dynamic(() =>
  import('@/components/home/home-prefetcher').then((m) => m.HomePrefetcher),
);
import { MostReadBooks, RecentlyAddedBooks } from '@/components/home/book-sections';
import { getBookBySlug, getCatalogStats, getMostReadBooks, getRecentlyAddedBooks } from '@/lib/data';
import type { Metadata } from 'next';
import { SITE } from '@/lib/site';

export const revalidate = 60; // ISR — instant CMS updates via revalidatePath in src/lib/revalidate.ts

const SITE_URL = SITE.url;

export const metadata: Metadata = {
  title: { absolute: 'بوکزی | زیست‌بومِ کتاب‌های دوزبانه' },
  description:
    'بوکزی؛ زیست‌بومِ کتاب‌های دوزبانه. کتاب‌های انگلیسی را با ترجمه موازی فارسی، دیکشنری در لحظه، واژگان‌ساز و هوش مصنوعی بخوانید.',
  keywords: [
    'بوکزی',
    'Bookzi',
    'زیست‌بوم کتاب‌های دوزبانه',
    'کتاب انگلیسی',
    'مطالعه دوزبانه',
    'یادگیری زبان انگلیسی',
    'کتاب رایگان',
    'کتاب دوزبانه',
    'هوش مصنوعی',
    'دیکشنری هوشمند',
    'کتاب انگلیسی با ترجمه',
    'ترجمه فارسی کتاب',
    'bilingual English Persian books',
    'learn English with books',
  ],
  alternates: { canonical: SITE_URL },
  openGraph: {
    type: 'website',
    locale: 'fa_IR',
    url: SITE_URL,
    siteName: 'بوکزی',
    title: 'بوکزی — زیست‌بومِ کتاب‌های دوزبانه',
    description:
      'کتاب‌های انگلیسی را با ترجمه پاراگراف‌به‌پاراگراف، دیکشنری هوشمند، واژگان‌ساز و استودیوی کوت بخوانید.',
    images: [
      {
        url: '/api/og?title=Bookzi&subtitle=Bilingual%20English%20books%20ecosystem',
        width: 1200,
        height: 630,
        alt: 'بوکزی — زیست‌بومِ کتاب‌های دوزبانه',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'بوکزی — زیست‌بومِ کتاب‌های دوزبانه',
    description: 'مطالعه هوشمند رمان‌های انگلیسی با ترجمه موازی و هوش مصنوعی در بوکزی',
    images: ['/api/og?title=Bookzi&subtitle=Bilingual%20English%20books%20ecosystem'],
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      'max-image-preview': 'large',
      'max-snippet': -1,
      'max-video-preview': -1,
    },
  },
};

export default async function HomePage() {
  const [recent, mostRead, stats, quoteOfTheDay] = await Promise.all([
    getRecentlyAddedBooks(6),
    getMostReadBooks(6),
    getCatalogStats(),
    getQuoteOfTheDayFromDB(),
  ]);
  const quoteBook = quoteOfTheDay
    ? (await getBookBySlug(quoteOfTheDay.bookSlug).catch(() => null)) ??
      [...recent, ...mostRead].find(
        (b) =>
          b.slug === quoteOfTheDay.bookSlug ||
          quoteOfTheDay.bookSlug.startsWith(b.slug) ||
          b.slug.startsWith(quoteOfTheDay.bookSlug) ||
          b.title.toLowerCase().replace(/[^a-z0-9]/g, '') ===
            quoteOfTheDay.bookTitle.toLowerCase().replace(/[^a-z0-9]/g, ''),
      ) ??
      null
    : null;

  const prefetchBooks = mostRead.slice(0, 3).map((b) => ({
    slug: b.slug,
    title: b.title,
    pageCount: b.pageCount,
  }));

  // Real catalog totals from cached database aggregate
  const booksCount = stats.booksCount;
  const pagesCount = stats.pagesCount;
  const totalReads = stats.totalReads;
  const totalMinutes = stats.totalMinutes;

  // --- Structured data: WebPage ----------------------------------------------
  const webPageLd = {
    '@context': 'https://schema.org',
    '@type': 'WebPage',
    '@id': `${SITE_URL}/#webpage`,
    url: SITE_URL,
    name: 'بوکزی — زیست‌بومِ کتاب‌های دوزبانه',
    description:
      'بوکزی؛ زیست‌بومِ کتاب‌های دوزبانه. مطالعه هوشمند رمان‌های انگلیسی با ترجمه موازی، دیکشنری در لحظه، واژگان‌ساز و استودیوی کوت.',
    inLanguage: 'fa-IR',
    isPartOf: { '@id': `${SITE_URL}/#website` },
    about: { '@id': `${SITE_URL}/#organization` },
  };

  // --- FAQ items (shared between JSON-LD + visible FaqSection) ---------------
  // Single source of truth so the SEO schema and the visible accordion
  // never drift apart. `allBooks.length` is interpolated at render time.
  const faqItems: FaqItem[] = [
    {
      question: 'آیا بوکزی رایگان است؟',
      answer:
        'در نسخه فعلی (فاز دمو)، دسترسی به کتابخانه نمونه، کتاب‌خوان دوزبانه، دیکشنری، ذخیره واژگان، بازی‌ها و کوت‌ها بدون پرداخت فعال است. در فاز تجاری، بوکزی مدل دوگانه خواهد داشت: نسخه رایگان (با تبلیغات غیرمزاحم فقط بین فصل‌ها) و اشتراک واحد بوکزی پرو (کاملاً بدون تبلیغ با دسترسی نامحدود به کل کتابخانه، صوت، آفلاین کامل و هوش مصنوعی صفحه).',
    },
    {
      question: 'چگونه با بوکزی زبان انگلیسی یاد بگیرم؟',
      answer:
        'با مطالعه دوزبانه پاراگراف‌به‌پاراگراف (با امکان خاموش/روشن‌کردن زیرنویس فارسی)، کلیک روی هر کلمه برای معنی و تلفظ، گوش‌دادن به ۴ گوینده طبیعی هماهنگ با متن، ذخیره در لایتنر ۷ جعبه مهربان و تمرین با ۶ بازی تعاملی لغت.',
    },
    {
      question: 'آیا می‌توانم از بوکزی به‌صورت آفلاین استفاده کنم؟',
      answer:
        'بله! بوکزی یک وب‌اپلیکیشن پیشرو (PWA) است که هم با نصب روی گوشی/کامپیوتر و هم در مرورگر عادی، کاتالوگ کتابخانه، صفحات کتاب‌های بازشده و صوت‌های پخش‌شده را روی دستگاه کش می‌کند تا هنگام قطع اینترنت هم مطالعه بدون وقفه ادامه پیدا کند.',
    },
    {
      question: 'چه کتاب‌هایی در بوکزی موجود است و برای چه سطوحی مناسب است؟',
      answer:
        'نسخه فعلی با کتاب نمونه برای تست زنده امکانات فعال است و مطابق نقشه راه، پیش از آغاز جذب عمومی حداقل ۲۰ عنوان کامل (و در ادامه ۵۰ تا ۱۵۰ عنوان) در ژانرهای رمان، روانشناسی و کسب‌وکار در سطوح A1 تا C2 اضافه خواهد شد.',
    },
    {
      question: 'هوش مصنوعی در بوکزی چطور کار می‌کند؟',
      answer:
        'دستیار هوش مصنوعی دقیقاً متن همان صفحه کتابی را که می‌خوانید می‌بیند؛ بدون نیاز به کپی‌کردن، گرامر و اصطلاحات همان جمله را به فارسی توضیح می‌دهد، صفحه را در ۲ تا ۳ جمله خلاصه می‌کند و ۵ لغت سخت صفحه را استخراج می‌کند.',
    },
    {
      question: 'اشتراک بوکزی پرو چقدر است؟',
      answer:
        'تعرفه‌های فاز لانچ (قابل مشاهده در صفحه بوکزی پرو) شامل پلن ۷ روزه ۴۷,۰۰۰ تومان، ۱ ماهه ۱۰۷,۰۰۰ تومان، ۳ ماهه ۲۶۷,۰۰۰ تومان (معادل ۸۹,۰۰۰ تومان/ماه) و ۱ ساله ۷۷۷,۰۰۰ تومان (حدود ۶۴,۷۵۰ تومان/ماه) است.',
    },
    {
      question: 'آیا می‌توانم از بوکزی روی گوشی بدون نصب اپ استفاده کنم؟',
      answer:
        'بله، بوکزی کاملاً تحت وب و ریسپانسیو است؛ بدون دانلود از مارکت‌ها و بدون ثبت‌نام اجباری روی آیفون، اندروید و دسکتاپ باز می‌شود و در صورت تمایل می‌توانید آن را روی صفحه اصلی نصب کنید.',
    },
    {
      question: 'استودیو کوت بوکزی چیست؟',
      answer:
        'در بوکزی می‌توانید هر جمله یا هایلایت جذاب از کتاب‌ها را در ۲ کلیک به کارت‌های دوزبانه یا تک‌زبانه با ۶ طرح کاغذی، ۴ ابعاد آماده (استوری، پست، بنر تلگرام) و ۶ رنگ هایلایت تبدیل و دانلود کنید.',
    },
  ];

  // --- Structured data: FAQPage (derived from the shared faqItems array) ------
  const faqLd = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    '@id': `${SITE_URL}/#faq`,
    mainEntity: faqItems.map((item) => ({
      '@type': 'Question',
      name: item.question,
      acceptedAnswer: {
        '@type': 'Answer',
        text: item.answer,
      },
    })),
  };

  // --- Structured data: ItemList (featured books on the page) -----------------
  const itemListLd = {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    '@id': `${SITE_URL}/#booklist`,
    name: 'کتاب‌های محبوب بوکزی',
    description: `فهرست کتاب‌های پرمطالعه انگلیسی دوزبانه در بوکزی — مطالعه رایگان با ترجمه فارسی، دیکشنری هوشمند و هوش مصنوعی.`,
    numberOfItems: mostRead.length,
    itemListElement: mostRead.map((b, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      item: {
        '@type': 'Book',
        '@id': `${SITE_URL}/books/${b.slug}#book`,
        name: b.title,
        url: `${SITE_URL}/books/${b.slug}`,
        author: { '@type': 'Person', name: b.author },
        inLanguage: ['en', 'fa'],
        bookEdition: 'Bilingual',
        bookFormat: 'https://schema.org/EBook',
        genre: b.genres,
        ...(b.reviewCount > 0 && b.rating >= 1
          ? {
              aggregateRating: {
                '@type': 'AggregateRating',
                ratingValue: b.rating,
                bestRating: 5,
                worstRating: 1,
                ratingCount: b.reviewCount,
              },
            }
          : {}),
        offers: {
          '@type': 'Offer',
          price: '0',
          priceCurrency: 'IRR',
          availability: 'https://schema.org/InStock',
        },
      },
    })),
  };

  return (
    <>
      <HeroSection booksCount={booksCount} />
      <StatsBar
        booksCount={booksCount}
        pagesCount={pagesCount}
        totalReads={totalReads}
        totalMinutes={totalMinutes}
      />

      <ContinueReadingLoader />
      <SectionDivider />

      {/* Book of the Day — daily curated recommendation */}
      <BookOfTheDay />
      <SectionDivider />

      {/* Per user feedback: moved "Most Read" up — right after Continue
          Reading so the user sees popular books immediately after their
          in-progress book. */}
      <MostReadBooks books={mostRead} />
      <SectionDivider />

      <RecentlyAddedBooks books={recent} />
      <SectionDivider />

      <GenresStrip />
      <SectionDivider />

      {/* Quote of the Day — deterministic daily literary quote with book link */}
      <QuoteOfTheDay quote={quoteOfTheDay} book={quoteBook} />
      <SectionDivider />

      <TestimonialsSection />
      <SectionDivider />

      {/* Visible FAQ accordion — the JSON-LD FAQPage schema has always
          existed for SEO, but the content was invisible to users. This
          section surfaces those 8 Q&As in an accessible accordion. */}
      <FaqSection items={faqItems} />
      <SectionDivider />

      <CTASection />
      <HomePrefetcher books={prefetchBooks} />
      <SiteFooter />

      <script
        id="home-webpage-ld"
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd(webPageLd) }}
      />
      <script
        id="home-faq-ld"
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd(faqLd) }}
      />
      <script
        id="home-itemlist-ld"
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd(itemListLd) }}
      />
    </>
  );
}
