# استودیو ویدیوی بوکزی (Bookzi Video Studio v3.0)

سیستم کامل و ماژولار موشن‌گرافیک، کراپ المان‌های واقعی UI، تدوین مبتنی بر ریتم (`120/126 BPM`) و مسترینگ صوتی استریو (`48kHz`) — طراحی‌شده برای **اجرای سریع روی کامپیوتر خودتان** (بدون سنگین‌کردن `package.json` پروژه اصلی).

## ۱) چک سیستم روی کامپیوتر خودت

```bash
node video-studio/run.mjs doctor
```

چک می‌کند که Node، Chrome/Chromium، FFmpeg، Python 3، فونت `Vazirmatn` و فایل‌های برند آماده باشند.

## ۲) ضبط صفحات و برش خودکار المان‌های واقعی UI

ابتدا برنامه را لوکال بالا بیاور (`npm run dev`)، سپس:

```bash
# ضبط پلیت‌های ۱۰۸۰p + استخراج خودکار برش‌های PNG از کارت‌ها و دکمه‌ها
node video-studio/run.mjs capture --elements

# فقط صفحات مشخص (یا رد کردن یک صفحه کند)
node video-studio/run.mjs capture --only=library-dark,quotes-dark
node video-studio/run.mjs capture --skip=reader-light,reader-dark --elements
```

خروجی‌ها:
- پلیت‌ها: `video-studio/.plates/*.jpg`
- مختصات دقیق المان‌ها: `video-studio/.plates/elements.json`
- برش‌های مستقل PNG: `video-studio/.elements/*.png`

## ۳) باز کردن استودیوی پیش‌نمایش و ابزار کراپ (شبیه Remotion Studio)

```bash
node video-studio/run.mjs preview
```

آدرس `http://localhost:4173` را باز کن:
- اسکراب تایم‌لاین ۹۰ ثانیه‌ای و مشاهده ۶ پرده + ۱۴ کلیپ قابلیت‌ها
- تغییر نسبت تصویر (`16:9`، `9:16`، `1:1`، `4:5`)، خطوط کادربندی و حاشیه امن
- **کشیدن روی تصویر با موس برای گرفتن کد آماده `cropPlateRegion({ rect })` و `focusOnRect(rect)`**
- پیش‌شنوایی افکت‌های صوتی (کلیک چوبی، تایپ نرم، ورق‌زدن کتاب، چایم تغییر تم، دینگ بازی، بیت‌دراپ)

## ۴) رندر تریلر و ۱۴ کلیپ با هر کیفیت و ابعادی

```bash
# پیش‌نمایش سریع (720p · 24fps)
node video-studio/run.mjs render 01-trailer-90s --quality=draft

# مستر اصلی یوتیوب / لندینگ (1080p · 30fps)
node video-studio/run.mjs render 01-trailer-90s --aspect=16:9 --quality=hd

# رندر عمودی برای ریلز / استوری + استخراج استم‌های مجزای صدا
node video-studio/run.mjs render 01-trailer-90s --aspect=9:16 --quality=master --mood=kinetic --stems

# رندر فوق‌وضوح 4K
node video-studio/run.mjs render 01-trailer-90s --quality=4k

# رندر فقط یک پرده (مثلاً پرده ۳) یا بازه ثانیه دلخواه برای ادیت سریع
node video-studio/run.mjs render 01-trailer-90s --act=3
node video-studio/run.mjs render 01-trailer-90s --from=25 --to=45

# رندر تکی یا دسته‌ای ۱۴ کلیپ قابلیت‌ها
node video-studio/run.mjs render feat-02-bilingual-reader
node video-studio/run.mjs render all-features

# تغییر مود موزیک / خروجی استم صدا بدون رندر دوباره تصویر!
node video-studio/run.mjs audio 01-trailer-90s --mood=ambient --stems
```

## ۵) استفاده از موسیقی دلخواه

فایل موسیقی خود را اینجا قرار بده:

```text
video-studio/assets/music/trailer-beat.mp3
```

هنگام رندر به‌صورت خودکار با ۱۵ افکت صوتی ارگانیک بوکزی (`click`، `type`، `pop`، `success`، `theme`، `ai`، `whoosh`، `whoosh_deep`، `riser`، `impact`، `page_flip`، `shutter`، `heartbeat`) میکس و لیمیتر می‌شود.

## ساختار ماژولار (`video-studio/`)

- `config/`: توکن‌های برند (`brand.mjs`)، فیکسچرهای فارسی (`mock-data.mjs`)، پریست‌های ابعاد/کیفیت/صدا (`presets.mjs`) و سناریو (`scenes.manifest.mjs`)
- `core/`: موتور فیزیک فنری و موس (`motion.mjs`)، تایم‌لاین و گرید بیت (`timeline.mjs`)، دوربین سه‌بعدی (`camera.mjs`)، ۱۴ ترنزیشن GPU (`transitions.mjs`)، تایپوگرافی حرکتی فارسی (`typography.mjs`)، کراپ و ماک‌آپ UI (`elements.mjs`) و صف افکت‌های صوتی (`audio-cues.mjs`)
- `capture/extract.mjs`: ضبط پلیت و برش واقعی المان‌های DOM
- `preview/`: پنل پیش‌نمایش و ابزار مختصات‌یاب/کراپ تحت مرورگر
- `sfx.py`: موتور طراحی صدا و مسترینگ استریو ۴۸kHz + خروجی استم WAV
- `videos/`: تریلر ۹۰ ثانیه‌ای + ۱۴ کلیپ اختصاصی قابلیت‌ها
- `tests/core.test.mjs`: تست‌های واحد خودکار هسته (`node --test video-studio/tests/core.test.mjs`)
