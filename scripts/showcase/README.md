# سیستم ضبط ویدیوهای شوکیس بوکزی (Bookzi Showcase Studio)

یک سیستم قابل استفاده مجدد برای گرفتن ویدیوهای تبلیغاتی `1920×1080` (`30fps`) مستقیم از روی برنامه واقعی بوکزی — همراه با:
- نشانگر مشکی گرد اختصاصی بوکزی (با سایه و گلوی بسیار نرم)
- فونت اصلی `Vazirmatn[wght].woff2` و پالت گرم کاغذی/سپیا/طلایی (`#f5f2ed`، `#120f0c`، `#b8956a`)
- حذف کامل آرم `N` مربوط به Next.js dev
- صدای نرم و گرم (کلیک‌های با پیچ متفاوت، ووش ملایم، چایم تغییر تم و بستر صوتی آرام)

## اجرا (در حالی که `localhost:3000` روشن است)

```bash
node scripts/showcase/run.mjs 01-showcase
```

خروجی در پوشه زیر ذخیره می‌شود:
- `artifacts/showcase/01-showcase.mp4`
- `artifacts/showcase/01-showcase-thumb.png`

## اضافه کردن ویدیوی جدید

یک فایل جدید داخل `scripts/showcase/videos/` بسازید (مثلاً `02-reader.mjs`) و با همان دستور بالا اجرا کنید:

```bash
node scripts/showcase/run.mjs 02-reader
```
