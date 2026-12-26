import { safeJsonLd } from '@/lib/json-ld';
import { SITE } from '@/lib/site';
import {
  BookOpen,
  Bot,
  ChevronDown,
  CreditCard,
  Gamepad2,
  HelpCircle,
  LifeBuoy,
  Rocket,
  ShieldCheck,
  WifiOff,
} from 'lucide-react';
import Link from 'next/link';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'سوالات متداول و راهنما',
  description:
    'پاسخ کامل سوال‌های رایج درباره بوکزی: شروع بدون ثبت‌نام، مطالعه دوزبانه و زیرنویس فارسی، صوت طبیعی ۴ گوینده، دیکشنری یک‌کلیکی، هوش مصنوعی صفحه، ۶ بازی لغت و لایتنر، حالت آفلاین (PWA)، اشتراک بوکزی پرو و سیاست کپی‌رایت.',
  keywords: [
    'سوالات متداول بوکزی',
    'راهنمای بوکزی',
    'نحوه استفاده از بوکزی',
    'بوکزی چیست',
    'قیمت اشتراک بوکزی پرو',
    'مطالعه آفلاین بوکزی',
    'دیکشنری هوشمند',
    'لایتنر و بازی لغت',
    'هوش مصنوعی کتاب',
    'FAQ bookzi',
  ],
  alternates: { canonical: `${SITE.url}/help` },
  openGraph: {
    type: 'website',
    locale: 'fa_IR',
    url: `${SITE.url}/help`,
    title: 'سوالات متداول و راهنمای بوکزی',
    description:
      'هر آنچه درباره مطالعه دوزبانه، صوت طبیعی، بازی‌های مرور لغت، هوش مصنوعی، آفلاین، اشتراک پرو و کپی‌رایت در بوکزی باید بدانید.',
    siteName: 'بوکزی',
    images: [
      {
        url: '/api/og?title=FAQ&subtitle=Frequently%20asked%20questions',
        width: 1200,
        height: 630,
        alt: 'سوالات متداول بوکزی',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'سوالات متداول و راهنمای بوکزی',
    description:
      'پاسخ سوال‌های رایج درباره مطالعه دوزبانه، آفلاین، هوش مصنوعی، واژگان و اشتراک در بوکزی.',
    images: ['/api/og?title=FAQ&subtitle=Frequently%20asked%20questions'],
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

interface FaqItem {
  q: string;
  a: string;
}

interface FaqGroup {
  id: string;
  title: string;
  subtitle: string;
  icon: typeof HelpCircle;
  items: FaqItem[];
}

const FAQ_GROUPS: FaqGroup[] = [
  {
    id: 'getting-started',
    title: 'معرفی و شروع سریع',
    subtitle: 'بوکزی دقیقاً چیست و چطور در ۲ ثانیه شروع کنیم؟',
    icon: Rocket,
    items: [
      {
        q: 'بوکزی (Bookzi) دقیقاً چیست؟',
        a: 'بوکزی یک پلتفرم تحت وب برای خواندن کتاب‌های انگلیسی با زیرنویس فارسی اختیاری است که بدون نیاز به نصب هیچ اپلیکیشنی روی گوشی و کامپیوتر کار می‌کند. تمام ابزارهای مطالعه در یک صفحه زنده جمع شده‌اند: ترجمه پاراگراف‌به‌پاراگراف قابل خاموش‌کردن، دیکشنری و تلفظ فوری با یک کلیک، صوت طبیعی هماهنگ با متن، هایلایت و مطالعه آفلاین، دستیار هوش مصنوعی مسلط به همان صفحه، لایتنر ۷ جعبه، ۶ بازی تعاملی لغت، جدول رتبه‌بندی، آمار شمسی و استودیوی ساخت کارت نقل‌قول.',
      },
      {
        q: 'آیا برای شروع مطالعه باید ثبت‌نام کنم یا اپلیکیشن نصب کنم؟',
        a: 'خیر. می‌توانید مستقیم وارد کتابخانه شوید، کتاب نمونه را باز کنید و در ۲ ثانیه مطالعه را شروع کنید — بدون فرم ثبت‌نام اجباری و بدون نیاز به دانلود از اپ‌استور یا کافه‌بازار. پیشرفت مطالعه، هایلایت‌ها و واژگان شما به‌صورت محلی روی مرورگر ذخیره می‌شوند و اگر بعداً با حساب گوگل وارد شوید، داده‌هایتان خودکار به حسابتان منتقل و همگام‌سازی می‌شوند.',
      },
      {
        q: 'چرا بوکزی تحت وب طراحی شده و نسخه مارکت‌های اندرویدی ندارد؟',
        a: 'نسخه وب سه مزیت مهم دارد: ورود یک‌کلیکی بدون افت کاربر در مرحله نصب، پوشش هم‌زمان آیفون (iOS)، اندروید و لپ‌تاپ با قابلیت نصب به‌عنوان وب‌اپ (PWA)، و حذف کمیسیون ۱۵ تا ۳۰ درصدی مارکت‌های اندرویدی تا قیمت اشتراک اقتصادی باقی بماند. در نقشه راه فاز رشد، نسخه سبک اندرویدی نیز برنامه‌ریزی شده است.',
      },
      {
        q: 'بوکزی برای چه سطحی از زبان انگلیسی مناسب است؟',
        a: 'کتاب‌ها بر پایه استاندارد A1 تا C2 سطح‌بندی می‌شوند تا هم زبان‌آموزان سطح پایه و متوسط (با کمک زیرنویس فارسی، معنی یک‌کلیکی و بازی‌های مرور لغت) و هم کتاب‌خوان‌های مسلط (با خاموش‌کردن زیرنویس، تم‌های مطالعه، یادداشت‌برداری و صوت طبیعی) تجربه‌ای روان و بدون اصطکاک داشته باشند.',
      },
    ],
  },
  {
    id: 'reading-tools',
    title: 'کتاب‌خوان دوزبانه، صوت و هایلایت',
    subtitle: 'امکانات داخل صفحه مطالعه و شخصی‌سازی ظاهر',
    icon: BookOpen,
    items: [
      {
        q: 'چطور زیرنویس فارسی را خاموش یا روشن کنم؟',
        a: 'در محیط کتاب‌خوان می‌توانید زیرنویس فارسی هر پاراگراف را به‌صورت آنی خاموش یا روشن کنید. همچنین با قرار دادن نشانگر روی هر جمله، معادل دقیق آن در زبان مقابل برجسته می‌شود تا ارتباط جملات انگلیسی و فارسی بدون جابه‌جایی میان چند اپ کاملاً شفاف باشد.',
      },
      {
        q: 'چطور معنی و تلفظ یک کلمه را وسط متن ببینم؟',
        a: 'کافی است روی هر کلمه انگلیسی کلیک یا لمس کنید تا معنی فارسی بر اساس نقش کلمه، تلفظ صوتی، سطح سختی (A1 تا C2)، مترادف‌ها و مثال همان‌جا باز شود. دیکشنری داخلی بوکزی به بانک نزدیک به ۵۰ هزار لغت تکیه دارد تا حتی با اینترنت ضعیف یا آفلاین هم سریع پاسخ دهد.',
      },
      {
        q: 'پخش صوت طبیعی چطور کار می‌کند؟',
        a: 'بوکزی از ۴ گوینده طبیعی فارسی و انگلیسی (زن و مرد) با سرعت قابل تنظیم (از ۰.۲۵ تا ۲ برابر) استفاده می‌کند و هم‌زمان با خوانده‌شدن هر کلمه، آن کلمه روی متن رنگی می‌شود. صوت‌های شنیده‌شده برای پخش دوباره سریع‌تر و مطالعه آفلاین روی دستگاه شما کش می‌شوند.',
      },
      {
        q: 'چند تم رنگی، فونت و رنگ هایلایت وجود دارد؟',
        a: 'محیط کتاب‌خوان شامل ۴ تم رنگی (روز، سپیا، شب و کنتراست بالا)، ۳ خانواده فونت، تنظیم اندازه متن، فاصله خطوط، پهنای ستون و تایمر نشست مطالعه است. همچنین می‌توانید جملات منتخب را با ۶ رنگ هایلایت (زرد، نارنجی، طلایی، سبز، صورتی و آبی) نشانه بزنید و یادداشت بنویسید.',
      },
    ],
  },
  {
    id: 'ai-and-offline',
    title: 'هوش مصنوعی و مطالعه آفلاین (PWA)',
    subtitle: 'کارکرد هوشمند بدون خروج از صفحه و مطالعه بی‌وقفه بی‌اینترنت',
    icon: Bot,
    items: [
      {
        q: 'دستیار هوش مصنوعی بوکزی با چت‌بات‌های عادی چه فرقی دارد؟',
        a: 'دستیار بوکزی دقیقاً متن همان صفحه کتابی را که می‌خوانید می‌بیند. بدون نیاز به کپی‌کردن متن، می‌توانید درباره گرامر و اصطلاحات همان جمله به فارسی بپرسید، صرفاً بر اساس همان صفحه سوال داستانی مطرح کنید، صفحه را در ۲ تا ۳ جمله خلاصه بگیرید یا ۵ لغت سخت صفحه را استخراج کنید.',
      },
      {
        q: 'آیا استفاده از هوش مصنوعی محدودیت دارد؟',
        a: 'برای کنترل پایدار هزینه‌ها و جلوگیری از سوءاستفاده، درخواست‌های هوش مصنوعی دارای سهمیه مصرف منصفانه روزانه هستند و پاسخ‌های پرتکرار (مثل خلاصه و ترجمه) به‌صورت کوتاه‌مدت کش می‌شوند تا سریع‌تر نمایش داده شوند. به یاد داشته باشید خروجی هوش مصنوعی برای کمک به درک مطلب است و نباید جایگزین منابع تخصصی یا ترجمه رسمی شود.',
      },
      {
        q: 'چطور از بوکزی به‌صورت آفلاین استفاده کنم؟',
        a: 'بوکزی به فناوری وب‌اپ پیشرو (PWA) مجهز است؛ هم با نصب روی صفحه اصلی گوشی/کامپیوتر و هم در مرورگر عادی، صفحات اصلی سایت، کاتالوگ کتابخانه، کتاب‌هایی که باز کرده‌اید و بخش صوت‌های پخش‌شده به‌صورت خودکار روی دستگاه شما ذخیره می‌شوند. هنگام قطع اینترنت می‌توانید مطالعه را ادامه دهید و به محض وصل‌شدن اینترنت، اطلاعات جدید به‌آرامی و بدون رفرش آزاردهنده صفحه به‌روزرسانی می‌شوند.',
      },
      {
        q: 'اگر کش مرورگر یا حافظه سایت را پاک کنم چه اتفاقی می‌افتد؟',
        a: 'فایل‌های آفلاین، تنظیمات ظاهری و پیشرفت کاربران مهمان داخل localStorage و IndexedDB همان دستگاه نگهداری می‌شوند؛ بنابراین با پاک‌کردن داده‌های سایت در مرورگر، این اطلاعات پاک می‌شوند. برای محافظت همیشگی از پیشرفت، هایلایت‌ها و واژگان، پیشنهاد می‌کنیم با حساب گوگل وارد شوید.',
      },
    ],
  },
  {
    id: 'vocab-and-gamification',
    title: 'واژگان، ۶ بازی تعاملی و عادت‌سازی',
    subtitle: 'از ذخیره لغت تا تثبیت در حافظه بلندمدت',
    icon: Gamepad2,
    items: [
      {
        q: 'سیستم لایتنر ۷ جعبه مهربان چطور کار می‌کند؟',
        a: 'هر کلمه‌ای که ذخیره کنید وارد صف مرور روزانه (تا ۲۰ لغت در روز) و ۷ جعبه زمان‌بندی‌شده (از ۱۰ دقیقه تا ۲ هفته) می‌شود. ویژگی «مهربان» این سیستم یعنی اگر پاسخی را اشتباه بدهید، لغت به‌جای برگشت به خانه اول فقط یک جعبه عقب می‌رود تا انگیزه‌تان حفظ شود.',
      },
      {
        q: '۶ بازی تعاملی لغت بوکزی کدام‌ها هستند؟',
        a: 'لغاتی که خودتان از دل کتاب‌ها ذخیره کرده‌اید در ۶ قالب کوتاه تمرین می‌شوند: ۱) مرور هوشمند (لایتنر/فلش‌کارت)، ۲) کوئیز چهارگزینه‌ای، ۳) بازی شنیداری با صدای گوینده طبیعی، ۴) تطبیق سریع، ۵) جمله‌سازی در متن، و ۶) بازی املا با نمایش دقیق حروف درست و غلط.',
      },
      {
        q: 'سیستم امتیاز (XP)، استریک، لیدربورد و تیپ شخصیتی چطور عمل می‌کند؟',
        a: 'با مطالعه و بازی امتیاز XP (همراه با سیستم ضدتقلب، جلوگیری از اسکیپ فصل‌ها، زمان مطالعه فعال و کاهش تدریجی بازدهی روزانه مشابه بازی‌های RPG) می‌گیرید، از سطح ۱ تا ۹۹ با ۱۰ لقب فارسی رشد می‌کنید و با مطالعه متوالی روزانه، ضریب امتیاز مطالعه‌تان تا ۳۵٪ افزایش می‌یابد. رسیدن به سطح ۹۹ نیازمند حدود یک سال مطالعه منظم و روزانه است. همچنین هر روز ۳ چالش مشترک، جدول رتبه‌بندی ۵ دوره‌ای (روزانه، هفتگی با شروع از شنبه، ماهانه، سالانه و کل زمان)، ۲۲ نشان در ۴ سطح کمیابی، جشن اتمام کتاب و گزارش آمار شمسی با ۶ تیپ شخصیتی مطالعه در اختیارتان است.',
      },
      {
        q: 'استودیوی کارت نقل‌قول (کوت) و قفسه‌های کتاب چیست؟',
        a: 'در استودیوی کوت می‌توانید جملات محبوب کتاب را در ۲ کلیک به تصویر دوزبانه یا تک‌زبانه (با ۶ طرح کاغذی، ۴ ابعاد آماده استوری/پست/بنر تلگرام و ۶ رنگ هایلایت) تبدیل و به اشتراک بگذارید. همچنین می‌توانید کتاب‌ها را در قفسه‌ها و پلی‌لیست‌های موضوعی شخصی با رنگ و آیکون دلخواه دسته‌بندی کنید.',
      },
    ],
  },
  {
    id: 'pricing-and-plans',
    title: 'نسخه رایگان، اشتراک بوکزی پرو و قیمت‌ها',
    subtitle: 'شفافیت کامل درباره وضعیت فعلی نسخه دمو و مدل تجاری',
    icon: CreditCard,
    items: [
      {
        q: 'آیا استفاده از بوکزی هم‌اکنون رایگان است؟',
        a: 'در نسخه فعلی (فاز پیش‌راه‌اندازی و دمو)، دسترسی به کتابخانه نمونه، کتاب‌خوان دوزبانه، دیکشنری، هایلایت، دفترچه واژگان، بازی‌ها و ابزارهای پایه بدون پرداخت هزینه و بدون ثبت‌نام اجباری فعال است. درگاه پرداخت ریالی و تبلیغات هنوز روی نسخه فعلی فعال نشده‌اند.',
      },
      {
        q: 'در فاز تجاری کامل، تفاوت نسخه رایگان و اشتراک بوکزی پرو چیست؟',
        a: 'مدل تجاری بوکزی دوگانه است: نسخه رایگان (با تبلیغات غیرمزاحم فقط در نقاط توقف طبیعی بین فصل‌ها، نه وسط خواندن) دسترسی نامحدود به کتاب‌های منتخب، زیرنویس و دیکشنری یک‌کلیکی به همراه سهمیه محدود روزانه صوت و بازی‌های پایه را می‌دهد. اشتراک واحد بوکزی پرو (Bookzi Pro) تمام تبلیغات را حذف می‌کند و دسترسی نامحدود به کل کتابخانه، صوت طبیعی نامحدود، دانلود و مطالعه کامل آفلاین، ذخیره نامحدود لغت، هر ۶ بازی و سهمیه بالای هوش مصنوعی متصل به صفحه را باز می‌کند.',
      },
      {
        q: 'تعرفه‌های برنامه‌ریزی‌شده اشتراک بوکزی پرو برای فاز لانچ چقدر است؟',
        a: 'طبق سند بوکزی (ویژه کاتالوگ اولیه ۲۰ تا ۵۰ عنوان و قابل بازنگری پس از عبور کتابخانه از ۱۵۰ عنوان)، تعرفه‌های فاز لانچ عبارت‌اند از: اشتراک ۷ روزه (تست کامل): ۴۷,۰۰۰ تومان · اشتراک ۱ ماهه: ۱۰۷,۰۰۰ تومان · اشتراک ۳ ماهه (پیشنهاد اصلی): ۲۶۷,۰۰۰ تومان (معادل ۸۹,۰۰۰ تومان/ماه) · اشتراک ۱ ساله: ۷۷۷,۰۰۰ تومان (معادل حدود ۶۴,۷۵۰ تومان/ماه). پرداخت در فاز تجاری از طریق درگاه مستقیم ریالی تحت وب (بدون کمیسیون اپ‌استورها) انجام خواهد شد.',
      },
      {
        q: 'آیا کتابخانه فعلی فقط شامل کتاب نمونه است؟',
        a: 'نسخه فعلی برای نمایش زنده عملکرد پلتفرم با کتاب نمونه فعال است. مطابق نقشه راه بوکزی، پیش از آغاز جذب عمومی حداقل ۲۰ عنوان کامل در ژانرها و سطوح مختلف، تا پایان فاز اول ۵۰ عنوان و در فاز رشد ۱۵۰ عنوان کتاب دوزبانه به کتابخانه افزوده می‌شود.',
      },
    ],
  },
  {
    id: 'legal-and-privacy',
    title: 'کپی‌رایت، حریم خصوصی و حساب کاربری',
    subtitle: 'منبع کتاب‌ها، امنیت داده و نحوه حذف یا خروجی گرفتن از اطلاعات',
    icon: ShieldCheck,
    items: [
      {
        q: 'کتاب‌ها و ترجمه‌های فارسی بوکزی از کجا تأمین می‌شوند؟',
        a: 'بوکزی از هیچ ترجمه چاپیِ متعلق به ناشران یا مترجمان ایرانی استفاده نمی‌کند و به قانون حمایت از حقوق مؤلفان و مصنفان و هنرمندان ایران احترام کامل می‌گذارد. متن اصلی آثار کلاسیک از منابع مالکیت عمومی (Public Domain) و آثار زبان اصلی خارجی در چارچوب حقوقی ایران تأمین می‌شوند و ترجمه فارسی آن‌ها به‌صورت اختصاصی توسط بوکزی (پیش‌نویس هوش مصنوعی + بازبینی و ویرایش) تولید می‌شود. اگر صاحب اثر یا ناشر داخلی هستید و موردی مشاهده کردید، لطفاً از صفحه DMCA و کپی‌رایت گزارش دهید.',
      },
      {
        q: 'چطور می‌توانم از داده‌هایم خروجی بگیرم یا حسابم را حذف کنم؟',
        a: 'اطلاعات شخصی، هایلایت‌ها و واژگان شما هرگز به اشخاص ثالث فروخته نمی‌شود. در هر زمان می‌توانید از بخش تنظیمات حساب کاربری خروجی داده‌ها را دریافت کنید یا درخواست حذف کامل حساب و اطلاعات شناسه‌دار را از طریق تنظیمات یا ایمیل پشتیبانی ثبت نمایید. جزئیات کامل در صفحه حریم خصوصی آمده است.',
      },
    ],
  },
];

const ALL_FAQS: FaqItem[] = FAQ_GROUPS.flatMap((g) => g.items);

// FAQ structured data — every Q/A pair for Google rich FAQ snippets.
const faqLd = {
  '@context': 'https://schema.org',
  '@type': 'FAQPage',
  '@id': `${SITE.url}/help#faq`,
  mainEntity: ALL_FAQS.map((f) => ({
    '@type': 'Question',
    name: f.q,
    acceptedAnswer: {
      '@type': 'Answer',
      text: f.a,
    },
  })),
};

export default function HelpPage() {
  return (
    <>
      <script
        id="help-faq-ld"
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd(faqLd) }}
      />
      <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6 sm:py-14">
        <header className="mb-8 space-y-3 text-center sm:mb-10">
          <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-gold-500/15 text-gold-600 ring-1 ring-gold-500/25 dark:text-gold-400">
            <HelpCircle className="h-7 w-7" />
          </span>
          <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">
            سوالات متداول و راهنمای بوکزی
          </h1>
          <p className="mx-auto max-w-2xl text-sm leading-relaxed text-muted-foreground sm:text-base">
            پاسخ شفاف و دقیق به رایج‌ترین پرسش‌ها درباره مطالعه دوزبانه، صوت طبیعی، هوش مصنوعی، حالت
            آفلاین، اشتراک بوکزی پرو و سیاست کپی‌رایت.
          </p>
        </header>

        {/* Quick category pills */}
        <nav
          aria-label="دسته‌بندی سوالات متداول"
          className="mb-8 flex flex-wrap items-center justify-center gap-2"
        >
          {FAQ_GROUPS.map((group) => {
            const Icon = group.icon;
            return (
              <a
                key={group.id}
                href={`#${group.id}`}
                className="inline-flex items-center gap-1.5 rounded-full border border-border/70 bg-card px-3 py-1.5 text-xs font-semibold text-foreground transition-colors hover:border-gold-500/50 hover:bg-gold-500/10"
              >
                <Icon className="h-3.5 w-3.5 text-gold-600 dark:text-gold-400" aria-hidden="true" />
                <span>{group.title}</span>
              </a>
            );
          })}
        </nav>

        {/* Grouped FAQs */}
        <div className="space-y-8 sm:space-y-10">
          {FAQ_GROUPS.map((group) => {
            const Icon = group.icon;
            return (
              <section
                key={group.id}
                id={group.id}
                aria-labelledby={`${group.id}-heading`}
                className="scroll-mt-24 space-y-3"
              >
                <div className="flex items-center gap-3 pb-1">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gold-500/15 text-gold-700 ring-1 ring-gold-500/20 dark:text-gold-300">
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <h2
                      id={`${group.id}-heading`}
                      className="text-lg font-extrabold text-foreground sm:text-xl"
                    >
                      {group.title}
                    </h2>
                    <p className="text-xs text-muted-foreground sm:text-sm">{group.subtitle}</p>
                  </div>
                </div>

                <div className="space-y-2.5">
                  {group.items.map((f) => (
                    <details
                      key={f.q}
                      className="group rounded-2xl border border-border/60 bg-card px-4 shadow-sm transition-colors open:border-gold-500/40"
                    >
                      <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-4 text-right text-sm font-bold text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:text-[15px] [&::-webkit-details-marker]:hidden">
                        <span>{f.q}</span>
                        <ChevronDown
                          aria-hidden="true"
                          className="h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-200 group-open:rotate-180 group-open:text-gold-600 dark:group-open:text-gold-400"
                        />
                      </summary>
                      <p className="border-t border-border/40 pb-4 pt-3 text-xs leading-7 text-muted-foreground sm:text-sm">
                        {f.a}
                      </p>
                    </details>
                  ))}
                </div>
              </section>
            );
          })}
        </div>

        {/* Helpful links & Support CTA */}
        <div className="mt-10 rounded-3xl border border-gold-400/30 bg-gradient-to-br from-gold-500/10 via-card to-card p-6 text-center shadow-sm sm:mt-12 sm:p-8">
          <WifiOff
            className="mx-auto mb-2.5 h-6 w-6 text-gold-600 dark:text-gold-400"
            aria-hidden="true"
          />
          <h2 className="text-lg font-extrabold text-foreground sm:text-xl">
            پاسخ سوال‌تان را پیدا نکردید؟
          </h2>
          <p className="mx-auto mt-1.5 max-w-lg text-xs leading-relaxed text-muted-foreground sm:text-sm">
            تیم بوکزی معمولاً ظرف ۲۴ ساعت کاری پاسخ می‌دهد. همچنین می‌توانید اسناد شفافیت حقوقی و معرفی
            کامل پروژه را در لینک‌های زیر ببینید.
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
            <Link
              href="/support"
              className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-primary px-5 text-sm font-bold text-primary-foreground shadow-sm transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <LifeBuoy className="h-4 w-4" aria-hidden="true" />
              <span>تماس با پشتیبانی</span>
            </Link>
            <Link
              href="/about"
              className="inline-flex h-10 items-center justify-center rounded-xl border border-border/70 bg-background px-4 text-xs font-semibold text-foreground transition-colors hover:border-gold-500/50 hover:bg-gold-500/10"
            >
              درباره بوکزی
            </Link>
            <Link
              href="/dmca"
              className="inline-flex h-10 items-center justify-center rounded-xl border border-border/70 bg-background px-4 text-xs font-semibold text-foreground transition-colors hover:border-gold-500/50 hover:bg-gold-500/10"
            >
              DMCA و کپی‌رایت
            </Link>
            <Link
              href="/terms"
              className="inline-flex h-10 items-center justify-center rounded-xl border border-border/70 bg-background px-4 text-xs font-semibold text-foreground transition-colors hover:border-gold-500/50 hover:bg-gold-500/10"
            >
              شرایط استفاده
            </Link>
            <Link
              href="/privacy"
              className="inline-flex h-10 items-center justify-center rounded-xl border border-border/70 bg-background px-4 text-xs font-semibold text-foreground transition-colors hover:border-gold-500/50 hover:bg-gold-500/10"
            >
              حریم خصوصی
            </Link>
          </div>
        </div>
      </div>
    </>
  );
}
