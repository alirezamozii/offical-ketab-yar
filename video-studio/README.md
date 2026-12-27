# استودیو ویدیوی بوکزی (Bookzi Video Studio v2.0)

سیستم خودکار و قابل استفاده مجدد برای تولید **تریلر ۹۰ ثانیه‌ای** و **۱۴ کلیپ کوتاه قابلیت‌ها** با کیفیت سینمایی `1920×1080` (`30fps`، H.264، صدای مسترشده `48kHz` استریو) — ترکیب ریتم پرانرژی **LangEase (120 BPM)**، گرما و طراحی صدای ارگانیک **Addx Studio** و تایپوگرافی دقیق فارسی **بوکزی** (`Vazirmatn[wght].woff2` و پالت گرم کاغذی/سپیا/طلایی `src/app/globals.css`).

## اجرا

```bash
# رندر تریلر اصلی ۹۰ ثانیه‌ای (از پلیت‌های کش‌شده یا ضبط خودکار از localhost:3000)
node video-studio/run.mjs 01-trailer-90s

# ضبط مجدد همه صفحات تازه از برنامه روی localhost:3000 و رندر تریلر
node video-studio/run.mjs 01-trailer-90s --recapture

# نمایش نقشه ۶ پرده تریلر و لیست هر ۱۴ کلیپ
node video-studio/run.mjs manifest

# تولید یک یا همه ۱۴ کلیپ قابلیت‌های پروپوزال
node video-studio/run.mjs feat-02-bilingual-reader
node video-studio/run.mjs all-features
```

## استفاده از آهنگ دلخواه (مثلاً ترک دانلودشده از LangEase)

کافی است فایل صوتی خود را با این نام قرار دهید:

```
video-studio/assets/music/trailer-beat.mp3
```

سیستم هنگام رندر به‌صورت خودکار آن را با افکت‌های ارگانیک (کلیک‌های پیچ‌متغیر، تایپ نرم، ووش، پاپ، چایم تغییر تم و دینگ بازی) میکس و لیمیتر می‌کند.

## خروجی‌ها

تمام ویدیوها (`*.mp4`) و تامبنیل‌های اوج (`*-thumb.webp` و `*-thumb.png`) در **`video-studio/output/`** ذخیره می‌شوند.
