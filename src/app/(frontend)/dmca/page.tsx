import { SITE } from '@/lib/site';
import { Clock, Copyright, FileWarning, Globe, Mail, ShieldCheck } from 'lucide-react';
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
  title: 'DMCA، کپی‌رایت و حقوق مؤلفان',
  description:
    'سیاست شفاف کپی‌رایت بوکزی: تفکیک متون مالکیت عمومی، آثار زبان اصلی خارجی در چارچوب حقوقی ایران، ترجمه اختصاصی بدون کپی از ناشران ایرانی و روال سریع رسیدگی به درخواست‌های حذف (DMCA و حقوق مؤلفان داخلی).',
  keywords: [
    'DMCA بوکزی',
    'کپی‌رایت بوکزی',
    'حقوق مؤلفان و ناشران ایرانی',
    'مالکیت عمومی',
    'public domain',
    'درخواست حذف محتوا',
    'takedown notice',
  ],
  alternates: { canonical: `${SITE.url}/dmca` },
  openGraph: {
    type: 'article',
    locale: 'fa_IR',
    url: `${SITE.url}/dmca`,
    title: 'DMCA، کپی‌رایت و حقوق مؤلفان — بوکزی',
    description:
      'سیاست تأمین محتوا، احترام به ناشران و مترجمان ایرانی، تفکیک کاتالوگ بین‌المللی و روال رسیدگی به درخواست‌های حذف محتوا در بوکزی.',
    siteName: 'بوکزی',
    images: [
      {
        url: '/api/og?title=DMCA%20Policy&subtitle=Bookzi',
        width: 1200,
        height: 630,
        alt: 'سیاست DMCA و کپی‌رایت بوکزی',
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

export default function DmcaPage() {
  return (
    <LegalPageShell
      icon={Copyright}
      eyebrow="حقوق مالکیت فکری و ناشران"
      accent="rose"
      currentPath="/dmca"
      title="DMCA، کپی‌رایت و حقوق مؤلفان"
      subtitle="این صفحه شفاف توضیح می‌دهد متون و ترجمه‌های بوکزی چگونه تهیه می‌شوند، چه تعهدی نسبت به ناشران و مترجمان ایرانی داریم و روال ثبت درخواست حذف محتوا چیست."
      lastUpdated="۴ دی ۱۴۰۵"
      footerCta={<ContactLine email={SITE.email} />}
      highlights={
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="rounded-2xl border border-rose-500/20 bg-rose-500/5 p-4">
            <div className="mb-1.5 flex items-center gap-2 text-xs font-bold text-rose-700 dark:text-rose-300">
              <Clock className="h-4 w-4 shrink-0" />
              بررسی سریع گزارش‌ها
            </div>
            <p className="text-xs leading-relaxed text-muted-foreground">
              بررسی اولیه درخواست‌های معتبر حقوق مؤلفان و DMCA ظرف حداکثر ۴۸ ساعت کاری.
            </p>
          </div>
          <div className="rounded-2xl border border-amber-500/20 bg-amber-500/5 p-4">
            <div className="mb-1.5 flex items-center gap-2 text-xs font-bold text-amber-700 dark:text-amber-300">
              <ShieldCheck className="h-4 w-4 shrink-0" />
              بدون کپی از ناشران ایرانی
            </div>
            <p className="text-xs leading-relaxed text-muted-foreground">
              هیچ ترجمه چاپیِ متعلق به ناشران یا مترجمان ایرانی در بوکزی کپی یا عرضه نمی‌شود.
            </p>
          </div>
          <div className="rounded-2xl border border-border/60 bg-card p-4">
            <div className="mb-1.5 flex items-center gap-2 text-xs font-bold text-foreground">
              <Mail className="h-4 w-4 shrink-0 text-rose-500" />
              ارسال مستقیم درخواست
            </div>
            <a
              href={`mailto:${SITE.email}?subject=DMCA%20%2F%20Copyright%20Notice`}
              dir="ltr"
              className="block truncate text-xs font-medium text-rose-600 underline-offset-4 hover:underline dark:text-rose-400"
            >
              {SITE.email}
            </a>
          </div>
        </div>
      }
      sections={[
        {
          id: 'commitment',
          title: 'تعهد ما به شفافیت و حقوق پدیدآورندگان',
          body: (
            <>
              <P>
                بوکزی به حقوق قانونی نویسندگان، مترجمان، ناشران داخلی و صاحبان مالکیت فکری احترام
                می‌گذارد و تلاش می‌کند چارچوب تأمین محتوای خود را کاملاً شفاف، مسئولانه و منطبق با
                قوانین جمهوری اسلامی ایران ارائه دهد.
              </P>
              <Callout>
                اگر ناشر، مترجم، نویسنده یا نماینده قانونی یک اثر هستید و معتقدید محتوایی در بوکزی
                حقوق شما را نقض کرده است، لطفاً طبق روال این صفحه اطلاع دهید. تمامی گزارش‌های مستند و
                معتبر با اولویت بررسی می‌شوند.
              </Callout>
            </>
          ),
        },
        {
          id: 'content-sourcing',
          title: 'مدل تأمین محتوا و وضعیت حقوقی کتاب‌ها',
          body: (
            <>
              <P>برای شفافیت کامل، محتوای کتابخانه بوکزی در سه دسته مشخص مدیریت می‌شود:</P>
              <Ul>
                <Li>
                  <strong>آثار کلاسیک و مالکیت عمومی (Public Domain):</strong> آثاری که مدت حمایت
                  قانونی آن‌ها به پایان رسیده است (برای مثال در ایالات متحده آثار پیش از ۱۹۲۹ با
                  به‌روزرسانی سالانه، در اتحادیه اروپا عموماً ۷۰ سال پس از مرگ نویسنده و در ایران ۳۰
                  سال پس از مرگ پدیدآورنده طبق قانون حمایت حقوق مؤلفان و مصنفان و هنرمندان).
                </Li>
                <Li>
                  <strong>متن اصلی آثار زبان خارجی در داخل ایران:</strong> با توجه به عدم عضویت
                  ایران در کنوانسیون‌های بین‌المللی کپی‌رایت، ارائه متن اصلی زبان انگلیسی برخی کتاب‌های
                  خارجی در چارچوب حقوقی داخل ایران انجام می‌شود و تمام عناوین پیش از انتشار از نظر
                  ضوابط نشر داخلی پالایش می‌گردند.
                </Li>
                <Li>
                  <strong>ترجمه اختصاصی و ابزارهای آموزشی بوکزی:</strong> ترجمه‌های فارسی بوکزی
                  پاراگراف‌به‌پاراگراف و به‌صورت اختصاصی در استودیوی داخلی بوکزی (پیش‌نویس هوش مصنوعی
                  همراه با بازبینی و ویرایش) تولید و خط‌به‌خط با متن انگلیسی جفت می‌شوند. خلاصه‌ها،
                  داده‌های دیکشنری، فایل‌های صوتی، طراحی و ابزارهای مطالعه نیز محتوای اختصاصی بوکزی
                  هستند.
                </Li>
              </Ul>
              <Callout tone="warning">
                تضمین مهم نسبت به ناشران و مترجمان ایرانی: بوکزی از هیچ ترجمه چاپی یا دیجیتال متعلق
                به ناشران و مترجمان داخلی (که مشمول قانون حمایت از مؤلفان و مصنفان و هنرمندان ایران
                هستند) کپی‌برداری نمی‌کند.
              </Callout>
            </>
          ),
        },
        {
          id: 'international-separation',
          title: 'پالایش محتوا و تفکیک کاتالوگ بین‌المللی',
          body: (
            <>
              <P>
                <Globe className="me-1 inline h-4 w-4 text-rose-600 dark:text-rose-400" />
                بوکزی در حال حاضر برای کاربران فارسی‌زبان داخل ایران طراحی شده است. در صورت توسعه
                بین‌المللی و عرضه خدمات به کاربران خارج از ایران در آینده، کاتالوگ بازار خارج به‌طور
                کامل از کاتالوگ داخلی تفکیک خواهد شد و در نسخه بین‌المللی صرفاً آثاری عرضه می‌شوند که
                یا در مالکیت عمومی آن حوزه قضایی باشند یا مجوز رسمی انتشار داشته باشند.
              </P>
              <P>
                همچنین اگر در آینده قابلیت مشارکت کامیونیتی در ویرایش ترجمه‌ها فعال شود، پیش‌نویس
                استاندارد بوکزی مبنا خواهد بود و سازوکار گزارش تخلف برای جلوگیری از ورود هرگونه
                ترجمه کپی‌شده برقرار خواهد شد.
              </P>
            </>
          ),
        },
        {
          id: 'filing-notice',
          title: 'نحوه ارسال درخواست حذف (DMCA و حقوق مؤلفان داخلی)',
          body: (
            <>
              <P>
                برای ثبت درخواست حذف محتوای نقض‌کننده کپی‌رایت یا گزارش استفاده ناخواسته از یک ترجمه
                فارسی، لطفاً ایمیلی با موضوع <strong dir="ltr">DMCA / Copyright Request</strong> به
                آدرس{' '}
                <a
                  href={`mailto:${SITE.email}?subject=DMCA%20%2F%20Copyright%20Notice`}
                  dir="ltr"
                  className="font-medium text-gold-700 underline-offset-4 hover:underline dark:text-gold-300"
                >
                  {SITE.email}
                </a>{' '}
                ارسال کنید که شامل موارد زیر باشد:
              </P>
              <Ul>
                <Li>
                  <strong>شناسایی دقیق اثر:</strong> نام کتاب یا ترجمه، نام نویسنده/مترجم/ناشر و
                  لینک دقیق (URL) صفحه مورد نظر در بوکزی.
                </Li>
                <Li>
                  <strong>مستندات مالکیت یا دلیل نقض:</strong> توضیح کوتاه به همراه شواهد قابل بررسی
                  (مانند مشخصات چاپ، ثبت اثر یا نمونه‌های تطبیق ترجمه در صورت شکایت مترجم/ناشر
                  داخلی).
                </Li>
                <Li>
                  <strong>اطلاعات تماس معتبر:</strong> نام کامل، سمت (صاحب اثر یا نماینده قانونی)،
                  ایمیل و در صورت تمایل شماره تماس.
                </Li>
                <Li>
                  <strong>بیانیه حسن نیت:</strong> تأیید اینکه با حسن نیت معتقدید استفاده از محتوای
                  مورد شکایت بدون مجوز مالک حقوق یا قانون انجام شده است.
                </Li>
                <Li>
                  <strong>بیانیه درستی و امضا:</strong> تأیید صحت اطلاعات فوق و درج نام کامل به‌عنوان
                  امضای الکترونیکی.
                </Li>
              </Ul>
              <Callout tone="warning">
                گزارش‌های ناقص یا بدون لینک مشخص ممکن است باعث طولانی‌شدن زمان بررسی شوند. همچنین لطفاً
                توجه داشته باشید که ارسال عمدی ادعای نادرست می‌تواند تبعات قانونی به همراه داشته
                باشد.
              </Callout>
            </>
          ),
        },
        {
          id: 'process',
          title: 'روال و زمان‌بندی رسیدگی',
          body: (
            <>
              <P>پس از دریافت درخواست معتبر، مراحل زیر طی می‌شود:</P>
              <Ul>
                <Li>
                  ظرف حداکثر <strong>۴۸ ساعت کاری</strong> رسیدگی اولیه انجام و در صورت احراز شواهد
                  اولیه (به‌ویژه در گزارش‌های مربوط به ترجمه‌های ناشران داخلی)، محتوای مورد شکایت موقتاً
                  از دسترس خارج می‌شود.
                </Li>
                <Li>
                  تصمیم نهایی و نتیجه بررسی معمولاً ظرف <strong>۷ روز کاری</strong> به‌صورت کتبی به
                  ایمیل شما اعلام می‌شود.
                </Li>
                <Li>
                  اگر محتوای مورد شکایت در حوزه مالکیت عمومی یا مشمول مجوز معتبر باشد، دلیل رد
                  درخواست به‌صورت شفاف توضیح داده خواهد شد.
                </Li>
                <Li>
                  در موارد ابهام یا اختلاف فنی، ممکن است برای تطبیق دقیق‌تر مستندات تکمیلی درخواست
                  شود.
                </Li>
              </Ul>
            </>
          ),
        },
        {
          id: 'counter-notice',
          title: 'اعتراض به حذف محتوا (Counter-Notification)',
          body: (
            <>
              <P>
                اگر محتوایی (از جمله نظر، فهرست یا ترجمه مشارکتی) به اشتباه یا بر اثر تشخیص نادرست
                حذف شده باشد، می‌توانید پاسخ اعتراضی (Counter-Notification) ارسال کنید که شامل موارد
                زیر باشد:
              </P>
              <Ul>
                <Li>مشخصات و لینک (URL) محتوای حذف‌شده.</Li>
                <Li>توضیح مستند و بیانیه حسن نیت مبنی بر اینکه حذف ناشی از اشتباه بوده است.</Li>
                <Li>اطلاعات تماس معتبر، پذیرش رسیدگی قانونی و امضای الکترونیکی.</Li>
              </Ul>
              <P>
                پس از بررسی اعتراض معتبر، محتوا در بازه ۱۰ تا ۱۴ روز کاری بازبینی و در صورت نبود منع
                قانونی یا اقدام قضایی جدید، ممکن است دوباره منتشر شود.
              </P>
            </>
          ),
        },
        {
          id: 'repeat-infringers',
          title: 'سیاست تخلفات تکراری',
          body: (
            <P>
              کاربرانی که در بخش‌های مشارکتی یا نظرات بوکزی به‌طور مکرر اقدام به بارگذاری محتوای
              نقض‌کننده حقوق ناشران، مترجمان یا سایر پدیدآورندگان کنند، ممکن است پس از اخطار یا در
              موارد جدی بدون اطلاع قبلی، دسترسی‌شان محدود یا حسابشان تعلیق شود.
            </P>
          ),
        },
        {
          id: 'copyright-agent',
          title: 'ارتباط با واحد کپی‌رایت و پشتیبانی حقوقی',
          body: (
            <>
              <P>
                تمامی مکاتبات مربوط به کپی‌رایت، حقوق مؤلفان داخلی و درخواست‌های DMCA از طریق آدرس‌های
                زیر پیگیری می‌شوند:
              </P>
              <Ul>
                <Li>
                  ایمیل واحد کپی‌رایت:{' '}
                  <a
                    href={`mailto:${SITE.email}?subject=DMCA%20%2F%20Copyright%20Notice`}
                    dir="ltr"
                    className="font-medium text-gold-700 underline-offset-4 hover:underline dark:text-gold-300"
                  >
                    {SITE.email}
                  </a>
                </Li>
                <Li>
                  فرم ارتباط و پشتیبانی:{' '}
                  <a
                    href="/support"
                    className="font-medium text-gold-700 underline-offset-4 hover:underline dark:text-gold-300"
                  >
                    /support
                  </a>
                </Li>
              </Ul>
              <Callout tone="warning">
                <div className="flex items-start gap-2">
                  <FileWarning className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>
                    پیش از ارسال درخواست، لطفاً مطمئن شوید لینک صفحه و مستندات مالکیت به‌درستی درج
                    شده‌اند تا امکان رسیدگی دقیق و سریع فراهم باشد.
                  </span>
                </div>
              </Callout>
            </>
          ),
        },
      ]}
    />
  );
}
