# نقشه فنی تجاری‌سازی و معماری آفلاین بوکزی (Bookzi)

این سند نقشه راه دقیق برای تطبیق کامل کدهای بوکزی با سند تجاری (Pitch Deck) و آماده‌سازی پروژه برای فازهای بعدی (پرداخت، تبلیغات، اجتماع کاربران و آفلاین کامل) است.

---

## ۱. اصلاحاتی که همین الان در کد انجام شده‌اند

- **آداپتور مستقل از ارائه‌دهنده هوش مصنوعی ([`src/lib/ai/index.ts`](../src/lib/ai/index.ts)):**
  - پشتیبانی مستقیم از APIهای سازگار با OpenAI از طریق متغیرهای محیطی:
    - `AI_PROVIDER` (`auto` | `openai-compatible` | `z-ai`)
    - `AI_BASE_URL` / `OPENAI_BASE_URL` (مناسب لیارا، آوال‌ای‌آی، DeepSeek، Qwen، OpenAI و سرورهای محلی vLLM/Ollama)
    - `AI_API_KEY` / `OPENAI_API_KEY`
    - `AI_MODEL` / `OPENAI_MODEL`
  - Fallback خودکار به `z-ai-web-dev-sdk` در صورت تنظیم‌نشدن کلید.
- **سهمیه روزانه و کش پاسخ‌های AI ([`src/lib/ai/quota.ts`](../src/lib/ai/quota.ts)):**
  - محدودیت روزانه قابل تنظیم برای مهمان / کاربر عادی / پرو (`AI_DAILY_LIMIT_ANON`, `AI_DAILY_LIMIT_AUTH`, `AI_DAILY_LIMIT_PRO`).
  - کش ۲۴ ساعته برای درخواست‌های تکراری `/api/ai/summarize` و `/api/ai/translate` جهت کاهش هزینه API.
  - برگرداندن هدرهای `X-AI-Quota-Limit`، `X-AI-Quota-Remaining` و `X-AI-Cache`.
- **هم‌راستاسازی تقویم شمسی لیدربورد ([`src/app/api/leaderboard/route.ts`](../src/app/api/leaderboard/route.ts)):**
  - شروع هفته (`weekly`) از **شنبه**، شروع ماه (`monthly`) از ابتدای ماه شمسی و شروع سال (`yearly`) از **فروردین ۱**.
- **سقف روزانه ضدتقلب XP بازی لغت ([`src/app/api/xp/route.ts`](../src/app/api/xp/route.ts)):**
  - سقف روزانه `600 XP` برای `vocabGameXP` به ازای هر کاربر/مهمان.
- **بهبود بازی‌های لغت:**
  - [`vocab-game-client.tsx`](../src/components/vocabulary/vocab-game-client.tsx): تفکیک کلید ذخیره تنظیمات (`gameMode: 'quiz'`).
  - [`sentence-game-client.tsx`](../src/components/vocabulary/sentence-game-client.tsx): شفاف‌سازی راهنمای فارسی با نمایش کلمه کلیدی جمله.
- **سئو داینامیک کتاب‌های پرو ([`src/app/(frontend)/books/[slug]/page.tsx`](../src/app/(frontend)/books/[slug]/page.tsx)):**
  - تفکیک متادیتای کتاب‌های `isPremium` از کتاب‌های رایگان.
- **ارتقای واقعی PWA و حالت آفلاین:**
  - ماژول جدید [`src/lib/offline-cache.ts`](../src/lib/offline-cache.ts) مبتنی بر `IndexedDB` (`idb-keyval`).
  - ذخیره خودکار کاتالوگ `/library` و فیلتر/جست‌وجوی محلی هنگام قطعی اینترنت در [`library-client.tsx`](../src/components/library/library-client.tsx).
  - ذخیره واقعی صفحات کتاب دانلودشده در IndexedDB هنگام prefetch در [`book-prefetcher.ts`](../src/lib/book-prefetcher.ts).
  - ذخیره و پخش **آفلاین صوت‌های `POST /api/tts`** در IndexedDB داخل [`use-tts.ts`](../src/hooks/use-tts.ts) (جبران محدودیت Cache API روی درخواست‌های POST).
  - گرم‌سازی خودکار مسیرهای کلیدی (`/library`, `/vocabulary`, `/collections`, `/quotes`, `/api/books`) در پس‌زمینه توسط [`register-sw.tsx`](../src/components/pwa/register-sw.tsx).

---

## ۲. طرح آماده برای فاز ۱ تجاری‌سازی (اشتراک پرو، پرداخت و تبلیغات)

### ۲.۱ مدل‌های Prisma پیشنهادی برای افزودن به `prisma/schema.prisma`

```prisma
model Subscription {
  id          String   @id @default(cuid())
  userId      String
  user        User     @relation(fields: [userId], references: [id], onDelete: Cascade)
  plan        String   // trial_7d | monthly | quarterly | yearly
  status      String   @default("active") // active | expired | cancelled
  startsAt    DateTime @default(now())
  expiresAt   DateTime
  createdAt   DateTime @default(now())
  updatedAt   DateTime @updatedAt

  @@index([userId, status, expiresAt])
}

model Payment {
  id          String   @id @default(cuid())
  userId      String
  user        User     @relation(fields: [userId], references: [id], onDelete: Cascade)
  plan        String   // trial_7d | monthly | quarterly | yearly
  amountToman Int
  gateway     String   @default("zarinpal")
  authority   String?  @unique
  refId       String?
  status      String   @default("pending") // pending | paid | failed
  createdAt   DateTime @default(now())
  verifiedAt  DateTime?

  @@index([userId, status])
}
```

### ۲.۲ توسعه مدل `Collection` برای پلی‌لیست عمومی مدرسان (فاز ۲)

```prisma
// Add to model Collection:
isPublic    Boolean  @default(false)
shareSlug   String?  @unique
```

### ۲.۳ به‌روزرسانی CSP برای تبلیغات (یکتانت / تپسل)
در [`next.config.ts`](../next.config.ts) هنگام فعال‌سازی شبکه‌های تبلیغاتی، دامنه‌های رسمی یکتانت/تپسل را به `script-src`، `img-src` و `connect-src` اضافه کنید تا مرورگر اسکریپت تبلیغات را بلاک نکند.

### ۲.۴ میزبانی صوت (TTS) در محیط Production
- **حالت VPS / Docker:** تنظیم `PYTHON_PATH` و نصب `edge-tts` در کانتینر (پشتیبانی کامل از `POST /api/tts` زنده).
- **حالت Vercel Serverless:** تولید پیش‌هنگام MP3 + JSON `wordBoundaries` برای کتاب‌های دمو و قرار دادن روی فضای ابری (آروان / S3) تا بدون وابستگی به Python در سرورلس اجرا شود.

---

## ۳. چک‌لیست قبل از ارائه دمو به سرمایه‌گذار
- [ ] حذف یا `isPublished: false` کردن کتاب تستی `qa-test-book`.
- [ ] تنظیم متغیرهای `AI_BASE_URL`, `AI_API_KEY`, `AI_MODEL` روی سرور دمو.
- [ ] اجرای `npm run build` و تست PWA در حالت آفلاین (قطع اینترنت بعد از یک بار بازکردن `/library` و یک کتاب).
- [ ] بازنگری جمله‌بندی ۳ بخش در سند تجاری: دیکشنری (هیبرید + بانک ۵۰k)، استودیوی EPUB (پرامپت دسته‌ای + کنترل تعارض)، یادآور ۸ شب (اعلان مرورگر).
