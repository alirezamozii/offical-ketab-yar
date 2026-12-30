# راهنمای ترجمه عناصر غیرمتنی کتاب (OCR تصاویر، جدول، پانویس، لیست، کال‌اوت)

> این فایل فقط نقشه راه است؛ هیچ کدی را تغییر نمی‌دهد. هدف: روشن شدن اینکه «الان چه داریم»، «چه چیزی کم است» و «از کجا و به چه ترتیب باید کد بزنیم» تا ترجمه فارسی شامل تصاویر OCR شده، جدول‌ها، پانویس‌ها، لیست‌ها، کال‌اوت‌ها و دیاگرام‌ها هم بشود و دکمه ترجمه (مثل ترنسلیت) در همه حالت‌ها کار کند.

---

## ۱) خلاصه اجرایی

کدبیس از قبل **معماری بلوک‌های دوزبانه** را دارد و بخش زیادی از کار انجام شده است:

- هر صفحه کتاب می‌تواند در ستون `BookPage.meta` (JSON) یک آرایه `blocks` از نوع `ReaderBlock` داشته باشد: `paragraph`, `heading`, `image`, `table`, `list`, `quote`, `callout`, `code`, `footnote`, `divider`.
- هر بلوک فیلد فارسی جدا دارد (`farsi`, `captionFa`, `headersFa`, `rowsFa`, `itemsFa`, `titleFa`, ...).
- ریدر (`ReaderBlocksView`) تقریباً همه این بلوک‌ها را با پشتیبانی از دکمه زبان (EN/FA) و دکمه ترجمه (`showSubtitles`) رندر می‌کند.
- اکستراکتور OCR تصاویر از قبل موقع ایمپورت EPUB اجرا می‌شود و `ocrLines` + `labels` می‌سازد.
- استودیو EPUB (`EpubBatchStudio`) پرامپت ترجمه دسته‌ای می‌سازد، جواب AI را می‌گیرد و `blocks` جواب را با `mergeBlockTranslations` داخل `meta.blocks` merge می‌کند.

**اما حلقه‌های گمشده که باعث می‌شود کاربر «ترجمه عناصر غیرمتنی» را نبیند:**

1. **متن OCR داخل تصویر ترجمه نمی‌شود:** `OcrLineBox.fa` در تایپ هست ولی هیچ‌جا پر نمی‌شود؛ OCR به پرامپت AI فرستاده نمی‌شود؛ در ریدر فقط لایه نامرئی انتخاب متن انگلیسی رندر می‌شود و هیچ نمایش فارسی از متن داخل تصویر وجود ندارد.
2. **ادمین نمی‌تواند بلوک‌ها/OCR/جدول را ببیند یا ویرایش کند:** ادیتور کتاب (`WordBookEditor`) فقط دو textarea انگلیسی/فارسی دارد. `meta` نه در تایپ `BookPageItem` هست نه در UI. (خوشبختانه فعلاً با spread حفظ می‌شود، ولی شکننده است.)
3. **پرامپت AI ساختار دقیق خروجی بلوک‌ها را با مثال نشان نمی‌دهد** و OCR/alt را اصلاً نمی‌فرستد؛ پس مدل ممکن است برای جدول/OCR خروجی ناقص یا با کلید اشتباه بدهد.
4. **چند باگ کوچک رندر:** `creditFa` جدول در فوتر نمایش داده نمی‌شود، `alt` تصویر ترجمه ندارد، لایت‌باکس بزرگ‌نمایی ترجمه OCR/کپشن دوم را نشان نمی‌دهد، حالت ترجمه جمله‌به‌جمله (`translationMode: 'sentence'`) فقط روی پاراگراف‌های قدیمی کار می‌کند نه بلوک‌ها.
5. **دکمه ترجمه فقط ترجمه‌های ذخیره‌شده را نشان می‌دهد:** اگر فیلد فارسی خالی باشد، fallback انگلیسی است و ترجمه on-demand (AI) برای بلوک/صفحه وجود ندارد (فقط چت AI برای پاراگراف انتخابی).
6. **آمار و اعتبارسنجی استودیو:** درصد ترجمه فقط `farsi` صفحه را می‌شمارد نه بلوک‌ها؛ اگر AI کلید بلوک اشتباه بدهد، merge سکوت‌وار رد می‌شود و هشداری به ادمین داده نمی‌شود؛ Diff برای بلوک‌ها وجود ندارد (فقط متن صفحه).

---

## ۲) نقشه فعلی کد (کجا چه چیزی هست)

| موضوع                          | فایل                                                                                                            | نکته کلیدی                                                                                                                                                              |
| ------------------------------ | --------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| تایپ‌های بلوک و OCR             | `src/lib/reader/types.ts` (خط ۳۱–۱۸۶)                                                                           | `OcrLineBox.fa?` تعریف شده ولی استفاده نمی‌شود؛ `DiagramLabelPair`؛ انواع بلوک و فیلدهای Fa                                                                              |
| parse/merge/extract بلوک       | `src/lib/reader/page-meta.ts`                                                                                   | `parsePageMeta`, `mergeBlockTranslations` (خط ۹۷–۱۹۱), `extractTranslatableBlocks` (خط ۱۹۷–۲۶۸)                                                                         |
| پرامپت ترجمه دسته‌ای            | `src/payload/prompts/ai-prompts.ts` (خط ۷۳۹–~۹۵۰)                                                               | `EPUB_BATCH_TRANSLATE_PROMPT`, `buildEpubBatchAiPrompt`؛ دستور بلوک‌ها فقط یک جمله طولانی در خط ۸۲۲ است؛ OCR در ورودی نیست                                                |
| استودیو EPUB (ایمپورت + ترجمه) | `src/payload/components/EpubBatchStudio.tsx`                                                                    | `applyMerge` (خط ~۳۴۰–۴۰۰) تماس `mergeBlockTranslations`؛ پیش‌نمایش بلوک‌ها (خط ۱۲۴۷+) با `ReaderBlocksView`؛ `translationStats` (خط ۵۰۲) فقط `farsi` صفحه                |
| اکشن‌های ادیتور محتوا           | `src/payload/components/content-actions.ts`                                                                     | `getBookContentForEditingAction` / `saveBookPagesAction` (خط ۶۶۰–۷۵۴) `meta` را نگه می‌دارند؛ اجرای OCR موقع `parseEpubFileAction` (خط ۱۱۳۹–۱۱۷۴)                        |
| OCR                            | `src/lib/ocr-extract.ts`                                                                                        | خروجی خطوط + کلمات با مختصات ٪؛ `deriveDiagramLabels` (خط ۱۸۸–۲۰۴) از هر خط غیرعددی label می‌سازد                                                                        |
| پارسر EPUB → بلوک‌ها            | `src/lib/epub-parser.ts`                                                                                        | ساخت `image/table/callout/footnote/list` در meta.blocks؛ خروجی‌های بلوک از قبل `titleFa/captionFa/...` اختیاری دارند                                                     |
| ذخیره‌سازی                      | `Books.ts` pages.meta → `src/payload/sync.ts` (خط ۱۷۵–۲۸۵)                                                      | `meta` JSON عیناً در Payload و Prisma (`BookPage.meta`) کپی می‌شود؛ گم نمی‌شود                                                                                             |
| خواندن ریدر                    | `src/lib/data/index.ts` (خط ۴۴۰–۴۶۵)                                                                            | `parsePageMeta` و `normalizeItemType` → `page.meta.blocks`                                                                                                              |
| رندر ریدر                      | `src/components/reader/reader-blocks.tsx`                                                                       | `OcrTextLayer` (خط ۳۹۶–۴۴۹)، `FigureBlock` (۴۵۱–۸۸۳)، `TableBlockView` (۸۸۵–۱۱۱۵)، `ReaderBlocksView` (۱۱۱۷–۱۵۹۱)؛ `showSubtitles` و `prefs.language` همه‌جا استفاده شده |
| اتصال به متن ریدر              | `src/components/reader/reader-content.tsx` (خط ۲۰۵–۲۵۶)                                                         | اگر `meta.blocks` باشد `ReaderBlocksView`، وگرنه رندر قدیمی `page.items`                                                                                                |
| نوار ابزار ترجمه               | `src/components/reader/reader-toolbar.tsx` (خط ~۱۸۰–۲۳۰)                                                        | دکمه Language (EN/FA) + دکمه «ترجمه» که `showSubtitles` را toggle می‌کند (کلید میانبر T)                                                                                 |
| ترجمه آنی                      | `src/app/api/ai/translate/route.ts`, `src/lib/ai/index.ts` (`aiTranslate` خط ۳۱۴), `ai-chat-panel.tsx` (خط ۲۲۷) | فقط متن آزاد → فارسی، سقف ۱۰٬۰۰۰ کاراکتر، rate-limit + quota روزانه + کش درون‌حافظه                                                                                      |
| ادیتور ادمین کتاب              | `src/payload/components/WordBookEditor.tsx`                                                                     | `BookPageItem` (خط ۳۶–۴۲) بدون `meta`; `handleUpdatePage` (۱۴۱–۱۵۱)؛ ادیتور فقط english/farsi/type                                                                      |
| فیلد ادمین صفحه کتاب           | `src/payload/components/BookContentEditorField.tsx`                                                             | state فرم Payload را به `WordBookEditor` وصل می‌کند (`collectRows` همه پراپ‌ها از جمله `meta` را می‌آورد)                                                                  |
| تست‌ها                          | `src/lib/__tests__/epub-rich-pipeline.test.ts`, `json-payload-helpers.test.ts`, `content-studio.test.ts`        | فیکسچر خوب برای تست جدول/OCR/بلوک‌ها                                                                                                                                     |

> ⚠️ نکته مهم: سه کتاب فعلی دیتابیس (Atomic Habits، Harry Potter، Of Mice and Men) از seed متنی آمده‌اند و `meta = '{}'` دارند، پس بلوکی ندارند. این قابلیت عملاً برای کتاب‌های ایمپورت‌شده از EPUB (استودیو EPUB) فعال است و برای تست باید یک EPUB غنی ایمپورت شود یا از تست‌های `epub-rich-pipeline.test.ts` استفاده شود.

---

## ۳) رفتار مطلوب (چه چیزی می‌خواهیم)

اصل طراحی: **«هر چیزی که خواندنی است باید ترجمه‌پذیر باشد؛ دکمه ترجمه فقط زبانی که کاربر می‌خواهد را برجسته می‌کند و هرگز چیدمان را خراب نمی‌کند.»**

### ۳-۱) حالت‌های نمایش (با `prefs.language` و `prefs.showSubtitles`)

| زبان اصلی | دکمه ترجمه (showSubtitles) | متن پاراگراف/عنوان       | کپشن/عنوان تصویر و جدول  | OCR داخل تصویر                  | پانویس/لیست/کال‌اوت       |
| --------- | -------------------------- | ------------------------ | ------------------------ | ------------------------------- | ------------------------ |
| English   | خاموش                      | English                  | English                  | فقط انتخاب متن انگلیسی (نامرئی) | English                  |
| English   | روشن                       | English + فارسی زیرش     | English + فارسی زیرش     | English + بخش «متن فارسی تصویر» | English + فارسی زیرش     |
| Farsi     | خاموش                      | فارسی (fallback انگلیسی) | فارسی (fallback انگلیسی) | فارسی (fallback نمایش انگلیسی)  | فارسی (fallback انگلیسی) |
| Farsi     | روشن                       | فارسی + انگلیسی          | فارسی + انگلیسی          | فارسی + انگلیسی                 | فارسی + انگلیسی          |

### ۳-۲) نمایش OCR فارسی (مهم‌ترین بخش گمشده)

متن فارسی را **روی خود تصویر** به صورت کلمه‌به‌کلمه نگذارید (چون مختصات OCR برای فونت لاتین است، RTL طول کلمه/جهت را عوض می‌کند و متن فارسی روی تصویر ناخوانا/خراب می‌شود). پیشنهاد:

1. زیر تصویر (یا داخل همان `<figure>` بعد از figcaption) یک بخش جمع‌شو بگذارید: **«متن داخل تصویر»**؛
2. به ازای هر `line` در `ocrLines`، خط انگلیسی و (اگر `line.fa` داشت) خط فارسی را با `dir="rtl"` نشان دهید؛
3. وقتی `showSubtitles` روشن است یا زبان فارسی است، این بخش به صورت پیش‌فرض باز باشد؛ در غیر این صورت بسته و با یک دکمه «نمایش متن تصویر»؛
4. لایه نامرئی `OcrTextLayer` را همیشه نگه دارید تا انتخاب متن، دیکشنری و کپی کار کند (در حالت فارسی می‌توان `line.fa` را به عنوان `title`/tooltip هر کلمه یا هر خط نمایش داد)؛
5. در لایت‌باکس بزرگ‌نمایی هم همان بخش «متن تصویر» و کپشن فارسی را نشان دهید (الان فقط `capPrimary` نمایش داده می‌شود و `line.fa` جایی نمونه ندارد).

بهبود اختیاری فاز بعد: با hover روی هر خط در لیست، مستطیل دور همان `line` روی تصویر هایلایت شود (از `x,y,w,h` خود `line` استفاده کنید — در تایپ `OcrLineBox` هست).

### ۳-۳) جدول‌ها

- `headersFa` و `rowsFa` و `sections[].headingFa/itemsFa` در `TableBlockView` با `showSubtitles` و تغییر زبان درست کار می‌کنند؛ فقط:
  - باگ: فوتر جدول (خط ~۱۰۹۸–۱۱۱۱) `block.creditEn` را بی‌قید نمایش می‌دهد و `creditFa` را اصلاً ندارد → مثل کپشن، اولویت با زبان و زیرنویس با toggle اصلاح شود.
  - پرامپت باید صریح بگوید: تعداد ردیف/ستون `rowsFa` باید **دقیقاً** برابر `rowsEn` باشد، سلول خالی خالی بماند، اعداد/واحدها (مثل `%`, `kg`, `1:2`) تغییر نکنند، سلول‌های چندخطی حفظ شوند.
  - merge فعلی فقط وقتی `rowsFa` آرایه غیرخالی باشد اعمال می‌کند؛ بهتر است اعتبارسنجی طول‌ها در `mergeBlockTranslations` انجام شود و در صورت عدم تطابق هشدار برگردد نه merge خاموش.

### ۳-۴) پانویس‌ها، لیست‌ها، کال‌اوت‌ها، نقل‌قول‌ها

- این‌ها در `ReaderBlocksView` از قبل `farsi`/`itemsFa`/`attributionFa` را با toggle نشان می‌دهند → از نظر UI تقریباً آماده‌اند.
- فقط پرامپت و merge و اعتبارسنجی/ویرایش در ادمین لازم دارد.
- `footnote.label` معمولاً عدد/نشانه است و ترجمه نمی‌شود؛ فقط `english` → `farsi`.

### ۳-۵) متن جایگزین تصویر (alt)

- برای دسترس‌پذیری و SEO بهتر است `altFa?: string` به بلوک image اضافه شود؛ در ریدر `alt={isFaPrimary ? block.altFa || block.alt : block.alt}`؛ در پرامپت جزو فیلدهای قابل ترجمه باشد (اگر `alt` معنادار است). اگر فعلاً نمی‌خواهید مدل را شلوغ کنید، حداقل fallback `alt` از `capPrimary` است.

---

## ۴) تغییرات لازم در مدل داده (کم‌حجم و سازگار با عقب)

هیچ migration دیتابیس لازم نیست چون همه‌چیز داخل JSON ستون `meta` است.

### ۴-۱) `src/lib/reader/types.ts`

- `OcrLineBox` از قبل `fa?: string` دارد → همین کافی است (ترجمه در سطح خط، نه کلمه).
- اختیاری: `altFa?: string` در بلوک image؛ `ocrLinesFa?: string[]` در تایپ patch (نه در خود بلوک؛ در بلوک همان `fa` روی خطوط ذخیره می‌شود).

### ۴-۲) `src/lib/reader/page-meta.ts`

1. در `BlockTranslationPatch`:

   ```ts
   ocrLinesFa?: string[];
   altFa?: string;
   ```
2. در `mergeBlockTranslations` → `case 'image'`:

   ```ts
   ...(Array.isArray(patch.ocrLinesFa) && block.ocrLines
     ? { ocrLines: block.ocrLines.map((ln, i) => patch.ocrLinesFa![i]?.trim() ? { ...ln, fa: patch.ocrLinesFa![i].trim() } : ln) }
     : {}),
   ```

   (بهتر است طول آرایه چک شود و در صورت عدم تطابق، خطوط موجود حفظ شوند.)
3. در `extractTranslatableBlocks` → بلوک image:

   ```ts
   ...(b.ocrLines?.length ? { ocrText: b.ocrLines.map((l) => l.text) } : {}),
   ...(b.alt ? { alt: b.alt } : {}),
   ```

   توجه: `image` فعلاً وقتی به خروجی اضافه می‌شود که کپشن/عنوان/لیبل داشته باشد؛ شرط را طوری تغییر دهید که **OCR هم** باعث ورود بلوک شود:

   ```ts
   if (b.figureLabel || b.titleEn || ... || b.labels?.length || b.ocrLines?.length) { ... }
   ```
4. پیشنهاد: یک تابع `applyBlockPatches(blocks, patches)` برگرداننده `{ blocks, warnings: string[] }` بسازید تا استودیو بتواند بلوک‌های ناشناس/طول ناهمخوان را به ادمین گزارش دهد (فعلاً `mergeBlockTranslations` فقط `blocks` برمی‌گرداند و خطاها گم می‌شوند).

### ۴-۳) ساخت لیبل‌های راهنما از OCR

- الان `deriveDiagramLabels` همه خطوط غیرعددی را label می‌کند (حتی جمله‌های بلند)؛ و `extractTranslatableBlocks` فقط `b.labels` را می‌فرستد (نه `ocrLines`).
- بعد از ترجمه `ocrLinesFa`، لیبل‌های `labels` را هم می‌توان از روی خطوط OCR پر کرد:
  - یا موقع merge: هر `label` که `en` آن دقیقاً متن یک خط OCR است، `fa` همان خط را بگیرد (fallback ارزان).
  - یا در پرامپت `labels` (en) و `ocrText` هر دو فرستاده شود و مدل `labels: [{en, fa}]` برگرداند؛ اما بهتر است لیبل‌های تکراری حذف و فقط عبارت‌های کوتاه (مثلاً < ۴۰ کاراکتر یا ≤ ۶ کلمه) به‌عنوان label در نظر گرفته شوند تا راهنمای اصطلاحات شلوغ نشود.

---

## ۵) پرامپت AI (کجا و چطور عوض شود)

مرکز ثقل تغییرات پرامپت: `src/payload/prompts/ai-prompts.ts` → `buildEpubBatchAiPrompt`.

### ۵-۱) ورودی پرامپت

- در `hasRichBlocks` بلوک‌های دارای OCR را هم حساب کنید (`image` همیشه یا اگر `ocrLines` دارد).
- payload هر بلوک الان از `extractTranslatableBlocks` ساخته می‌شود؛ با تغییر بند ۴-۲، `ocrText` (آرایه رشته‌ای خطوط به ترتیب) و `alt` خودبه‌خود وارد می‌شود.
- برای `image`ی که فقط OCR دارد (کپشن ندارد) هم باید در خروجی `blocks` ظاهر شود.

### ۵-۲) متن دستور (جایگزین جمله تک‌خطی خط ۸۲۲)

بهتر است به‌جای یک جمله طولانی، یک بلوک دستور + **نمونه JSON دقیق** بدهید:

```
If a page includes a "blocks" array, return for that page a "blocks" object keyed by the EXACT block "id".
Each block value must contain ONLY its Persian fields, matching its type:
- paragraph/heading: { "fa": "..." }
- quote: { "fa": "...", "attributionFa": "..." }
- image: { "figureLabelFa": "...", "titleFa": "...", "sideLabelsFa": ["...","..."], "captionFa": "...", "creditFa": "...", "altFa": "...", "labels": [{"en":"...","fa":"..."}], "ocrLinesFa": ["...", "..."] }
- table: { "tableLabelFa": "...", "titleFa": "...", "captionFa": "...", "creditFa": "...", "headersFa": [...], "rowsFa": [[...]], "sectionsFa": [{"headingFa":"...","itemsFa":[...]}] }
- list/callout: { "titleFa": "...", "itemsFa": [...] }
- footnote: { "fa": "..." }
STRICT RULES for blocks:
1. Never invent, skip or alter block ids; omit fields that have no source text.
2. rowsFa MUST have the exact same row/column counts as rowsEn; headersFa same length as headersEn; sectionsFa same length/order as sections; itemsFa same length as itemsEn; ocrLinesFa same length and order as ocrText.
3. Empty cells stay empty. Do NOT translate numbers, units, symbols, equations, IDs, URLs, or code.
4. Translate image-embedded OCR text line by line into natural Persian; keep proper nouns consistent with the book.
5. cntl: return nothing for blocks with no translatable text (e.g. code/divider).
Example for one page:
{ "pageNumber": 12, "fa": "...", "blocks": {
  "b_img_7": { "captionFa": "شکل ۲: ...", "ocrLinesFa": ["...","..."], "labels": [{ "en": "CUE", "fa": "نشانه" }] },
  "b_tbl_3": { "titleFa": "...", "headersFa": ["..."], "rowsFa": [["..."]] },
  "b_fn_1": { "fa": "..." }
} }
```

نکات مهم دیگر در پرامپت:

- در `SHARED_TRANSLATION_MASTERCLASS_CHARTER` یا ابتدای systemPrompt اضافه شود که «کتاب فقط متن پاراگراف نیست؛ کپشن تصویر، سلول جدول، برچسب نمودار، متن داخل تصویر (OCR) و پانویس هم بخشی از کتاب‌اند و باید کامل و دقیق ترجمه شوند».
- برای `labels[].en` دستور دهید عیناً انگلیسی برگردد تا تطبیق merge سخت‌گیرانه ممکن باشد.
- اگر کتاب‌های قبلی پرامپت را دستی کپی کرده‌اند، توجه کنید پرامپت قدیمی بدون این دستورها OCR را ترجمه نمی‌کند؛ استفاده از استودیو یا پرامپت نسخه جدید لازم است.
- در صورت نیاز، `sampleJson` پرامپت `EPUB_BATCH_TRANSLATE_PROMPT` هم یک نمونه با کلید `blocks` داشته باشد تا مدل الگو بگیرد.

---

## ۶) رندر ریدر (UI)

### ۶-۱) `reader-blocks.tsx` → `OcrTextLayer`

- امضای کامپوننت را گسترش دهید (یا propهای `showFa`, `faVisible`): یک `OcrTextLayer` نامرئی (همیشه) + رندر جداگانه لیست ترجمه‌ها در `FigureBlock` با استفاده از `block.ocrLines[i].fa`.
- اسنیپت نمایش لیست (در `FigureBlock` زیر caption):

```tsx
const ocrTranslated = block.ocrLines?.some((l) => l.fa?.trim());
const showOcrPanel = prefs.language === 'farsi' || prefs.showSubtitles;
// ...
{
  (block.ocrLines?.length || 0) > 0 && showOcrPanel && (
    <details
      open={prefs.language === 'farsi' || prefs.showSubtitles}
      className="w-full rounded-xl border p-2.5"
      dir="rtl"
      style={{ borderColor: s.border }}
    >
      <summary className="cursor-pointer text-[11px] font-bold" style={{ color: accent }}>
        متن داخل تصویر
      </summary>
      <ul className="mt-2 space-y-1">
        {block.ocrLines!.map((ln, i) => (
          <li key={i} className="text-[0.78em] leading-relaxed">
            {prefs.language === 'farsi' ? (
              <>
                <p>{ln.fa || ln.text}</p>
                {prefs.showSubtitles && ln.fa && (
                  <p dir="ltr" className="opacity-65">
                    {ln.text}
                  </p>
                )}
              </>
            ) : (
              <>
                <p dir="ltr">{ln.text}</p>
                {prefs.showSubtitles && ln.fa && (
                  <p className="opacity-75" style={{ color: s.muted }}>
                    {ln.fa}
                  </p>
                )}
              </>
            )}
          </li>
        ))}
      </ul>
    </details>
  );
}
```

- در لایت‌باکس بزرگ‌نمایی (خط ~۸۶۵–۸۷۵) هم همین لیست را اضافه کنید و کپشن را با `capSecondary` (وقتی `showSubtitles` روشن است) نشان دهید.
- `labels` فعلاً فقط وقتی `block.labels` وجود دارد نمایش داده می‌شود و از `showSubtitles` تبعیت نمی‌کند (فقط اگر `fa` موجود باشد نمایش می‌دهد) — این رفتار خوب است؛ ولی اگر `labels[].fa` از OCR پر شود خودبه‌خود فارسی نمایش داده می‌شود.
- در `<img alt={...}>` از `isFaPrimary` و `altFa` استفاده کنید.
- برای OCR: `prefs.language === 'farsi'` و نبود `fa` → fallback به متن انگلیسی (مثل بقیه بلوک‌ها).

### ۶-۲) `TableBlockView`

- فوتر (خط ~۱۰۹۸): `{(capPrimary || block.creditEn || block.creditFa) && ...}` و برای credit همان الگوی primary/secondary (فارسی فقط در صورت وجود و با toggle)؛ الان `block.creditEn` بدون توجه به زبان و بدون `creditFa` نمایش داده می‌شود.
- اطمینان از `dir={primaryDir}` روی سلول‌ها برای فارسی (الان `dir={secondaryDir}` روی sub هست؛ خود `<td>` ارثی از `div dir={primaryDir}` می‌گیرد، خوب است).
- در حالت `sections` امنیت طول آرایه‌ها را رعایت کنید (`sec.itemsFa?.[i]`).

### ۶-۳) `ReaderContent` / حالت جمله‌به‌جمله

- `translationMode === 'sentence'` در `reader-page-view.tsx` (خط ۴۲۸) برای پاراگراف‌های قدیمی پیاده شده؛ `ReaderBlocksView` این prop را نمی‌گیرد. اگر می‌خواهید در کتاب‌های بلوکی هم ترجمه جمله‌به‌جمله داشته باشید، باید `sentence-aligner` روی `block.english`/`block.farsi` در بلوک‌های `paragraph/heading` اعمال شود (فاز اختیاری، چون اینترلیو کردن بلوک‌های پیچیده مثل جدول معنی ندارد). حداقل در UI تنظیمات، وقتی کتاب بلوکی است، این گزینه را غیرفعال یا توضیح دهید.

### ۶-۴) نوار ابزار و «دکمه ترجمه»

- الان دکمه `Type` با label «ترجمه» همان `showSubtitles` است و دکمه EN/FA زبان اصلی را عوض می‌کند؛ این دو با هم رفتار «Google Translate» را می‌دهند، **به شرطی که ترجمه‌ها موجود باشند**.
- پیشنهاد UX:
  - اگر `showSubtitles` روشن است و برای بلوک/پاراگرافی ترجمه موجود نیست، به جای سکوت یک آیکن/دکمه کوچک «ترجمه با هوش مصنوعی» کنار همان بلوک (یا بنر بالای صفحه برای صفحه فعلی) نمایش دهید.
  - در صورت پیاده‌سازی on-demand (بخش ۸)، نتیجه را موقتاً (session/localStorage) کش کنید و برای ادمین/مالک امکان ذخیره دائمی در `meta` بدهید.

---

## ۷) پنل ادمین (دیدن و ویرایش همه‌چیز)

### ۷-۱) وضعیت فعلی

- در `/admin/collections/books/:id` و استودیو، `WordBookEditor` فقط سه فیلد هر صفحه را می‌بیند: `english`, `farsi`, `type` (type هم فقط خوانده می‌شود؟ در UI bait select نیست مگر...). `meta` در `BookPageItem` تعریف نشده و هیچ UI برای `blocks` وجود ندارد.
- در `BookContentEditorField.collectRows` تمام پراپ‌های فرم از جمله `meta` جمع می‌شوند و `WordBookEditor` با spread در `handleUpdatePage` آن را حفظ می‌کند؛ اما مسیرهایی مثل `handleAddPage`, splitter, reindexing که شیء جدید می‌سازند ممکن است `meta` نداشته باشند و آینده‌دار نیست.
- `saveBookPagesAction` از `normalizePages` استفاده می‌کند که `meta` را حفظ می‌کند (خوب).
- پیش‌نمایش داخل `WordBookEditor` (مودال preview) و «پیش‌نمایش در کتاب‌خوان» متن ساده نشان می‌دهد؛ در `EpubBatchStudio` پیش‌نمایش از `ReaderBlocksView` استفاده می‌کند که کامل است.

### ۷-۲) تغییرات پیشنهادی (به ترتیب اولویت)

1. **تایپ:** در `BookPageItem` فیلد `meta?: string` اضافه شود؛ همه سازنده‌های صفحه `...currentPage` را حفظ کنند (یا helper `withMeta`).
2. **پنل «بلوک‌های ساختاریافته» برای صفحه جاری** در `WordBookEditor`:
   - `meta` را parse کنید (`parsePageMeta` از `@/lib/reader/page-meta`).
   - زیر textareaها، برای هر بلوک یک کارت/آکاردئون با بج نوع بلوک نمایش دهید:
     - `image`: تامبنیل تصویر + فیلدهای `figureLabelFa`, `titleFa`, `captionFa`, `creditFa`, `sideLabelsFa` + بخش **OCR** که هر خط `text` (readonly) و اینپوت `fa` دارد + دکمه «ترجمه خودکار این بلوک با AI».
     - `table`: حداقل `titleFa`/`captionFa`/`headersFa` و یک گرید/textarea برای `rowsFa` (می‌توانید JSON یا CSV ساده بدهید) و `creditFa`.
     - `list`/`callout`: `titleFa` + `itemsFa`.
     - `footnote`: `english` (readonly) + `farsi`.
     - `paragraph/heading/quote`: فیلد `farsi` (همان که در بلوک هست، نه فقط صفحه).
   - هر تغییر را روی کل `meta` (JSON.stringify) برگردانید و `handleUpdatePage('meta', nextMeta)` یا مشابه آن صدا بزنید تا از طریق همان state فرم Payload ذخیره شود (در هر دو مسیر ادمین و استودیو).
   - گزینه fallback سریع: یک textarea «JSON متای صفحه» با دکمه اعتبارسنجی (parse + schema سبک) برای ویرایش دستی، تا فاز اول بدون ساختن همه فیلدها کاربردی باشد.
3. **پیش‌نمایش بلوکی** داخل WordBookEditor: اگر `meta.blocks` وجود دارد، در مودال پیش‌نمایش از `ReaderBlocksView` استفاده کنید (مثل EpubBatchStudio) تا ادمین نتیجه ترجمه را بلافاصله ببیند. (احتیاط: `ReaderBlocksView` به `prefs` و `ReadingPreferences` نیاز دارد؛ می‌توانید پریست ثابت شبیه پیش‌نمایش استودیو بسازید.)
4. **دکمه ترجمه با AI در ادمین:** یک Server Action جدید (مثلاً `translateBookPageBlocksAction(bookSlug, pageNumber)`) که:
   - صفحه را از Payload/Prisma می‌خواند، `buildEpubBatchAiPrompt([صفحه], ...)` را با یک AI call واقعی (مثل `aiChat` در `src/lib/ai/index.ts`) اجرا می‌کند، `blocks` را اعتبارسنجی و merge می‌کند و `meta` را به‌روز می‌کند؛
   - یا اگر نمی‌خواهید ادمین مستقیم هزینه AI بدهد، فقط پرامپت یک صفحه را کپی/دانلود کنید (الان استودیو همین کار را می‌کند؛ اضافه کردن دکمه در ادمین هم مفید است).
5. **استودیو:** بعد از merge، تعداد بلوک‌های ترجمه‌شده/کل را در آمار (`translationStats`) اضافه کنید و اگر `warnings` از `applyBlockPatches` داشتید نمایش دهید. Diff کانفلیکت برای `blocks` (مثل `farsi`) اختیاری است.

---

## ۸) ترجمه on-demand (اختیاری/فاز بعد)

اگر می‌خواهید کاربر با یک کلیک روی «ترجمه» متن OCR/جدول/پانویسِ ترجمه‌نشده را همان لحظه ببیند:

1. **Endpoint جدید** مثلاً `POST /api/ai/translate-block`:
   - ورودی: `{ bookSlug, pageNumber, blockId }` (نه متن آزاد از کلاینت؛ سرور خودش بلوک را از دیتابیس می‌خواند تا امن باشد و با نسخه ذخیره‌شده سازگار بماند).
   - خروجی: patch معتبر مثلاً `{ patch: BlockTranslationPatch }` یا `{ ocrLinesFa, captionFa, ... }`.
   - محدودیت‌ها: همان `aiRateLimit` + `consumeDailyAiQuota` + کش با کلید هش `bookSlug:page:blockId` و TTL (می‌توانید از `makeAiCacheKey`/`getAiCache` در `src/lib/ai/quota.ts` استفاده کنید).
   - پرامپت: یک نسخه کوچک و اختصاصی از پرامپت بلوک (فقط همان بلوک، با `extractTranslatableBlocks([block])`) تا توکن کم مصرف شود. خروجی را با `applyBlockPatches` اعتبارسنجی کنید.
2. **ذخیره‌سازی:** برای کاربران عادی فقط در حافظه مرورگر (session/localStorage) یا state ریدر نگه دارید تا هزینه AI هر بار تکرار نشود؛ برای ادمین/مالک (یا اگر می‌خواهید دائمی شود) یک مسیر `saveTranslatedBlockAction` در سمت سرور بنویسید که `meta` را در Payload به‌روز کند (از همان مکانیزم `payload.update` + `syncBookToPrisma`).
3. **UI:** در `FigureBlock`/`TableBlockView` وقتی فیلد `fa` خالی است و کاربر ترجمه را روشن کرده، یک دکمه کوچک «ترجمه فارسی» نمایش دهید؛ پس از کلیک، لودینگ و سپس جایگزینی متن. بهتر است در نسخه اول فقط برای OCR تصاویر فعال شود (بیشترین ارزش).
4. **جایگزین کم‌ریسک‌تر:** همه بلوک‌ها را از قبل با پرامپت دسته‌ای ترجمه و ذخیره کنید (همان که الان بخشی‌اش هست) و on-demand را فقط برای موارد جامانده نگه دارید. این با فلسفه فعلی «OCR و ترجمه یک‌بار در ایمپورت، بدون هزینه در زمان مطالعه» هم‌راستاست.

---

## ۹) جریان کامل پیشنهادی از ایمپورت تا ریدر

1. ادمین EPUB را در استودیو آپلود می‌کند → `parseEpubFileAction` بلوک‌های غنی (تصویر/جدول/پانویس/...) و `meta.blocks` را می‌سازد.
2. روی دیسک ذخیره و `runAutoOcrBatch` اجرا می‌شود → `ocrLines` + `labels` به بلوک‌های تصویری اضافه می‌شود.
3. ادمین پرامپت دسته‌ای را از `buildEpubBatchAiPrompt` می‌گیرد (که الان شامل `ocrText`, `labels`, جدول، پانویس و نمونه خروجی دقیق است).
4. خروجی JSON مدل را در استودیو paste می‌کند → `applyMerge` → `applyBlockPatches`:
   - `mergeBlockTranslations` فیلدهای فارسی بلوک‌ها + `ocrLinesFa` + `altFa` + `labels` را merge می‌کند؛
   - هشدارهای ساختاری (id ناشناس، طول ناهمخوان ردیف/OCR) جمع و به ادمین نمایش داده می‌شود.
5. ذخیره در Payload → `syncBookToPrisma` (خط ۱۷۵–۲۸۵) `meta` را عیناً در Prisma می‌نویسد.
6. ریدر کتاب را می‌خواند (`getReaderBook` → `parsePageMeta`) → `ReaderBlocksView`:
   - پاراگراف/عنوان/نقل‌قول/لیست/کال‌اوت: `english/farsi` + `showSubtitles`
   - تصویر: کپشن/عنوان/برچسب/OCR فارسی (پنل «متن داخل تصویر») + لایه انتخاب متن انگلیسی + لیبل‌های راهنما
   - جدول: `headersFa/rowsFa/sectionsFa` + کپشن/عنوان/اعتبار فارسی
   - پانویس: `farsi`
   - همه با دکمه‌های EN/FA و «ترجمه» کار می‌کنند.

---

## ۱۰) تیکه‌کدهای کلیدی (خلاصه برای پیاده‌سازی)

### الف) `src/lib/reader/page-meta.ts`

```ts
// 1) patch type
ocrLinesFa?: string[];
altFa?: string;

// 2) merge (case 'image')
...(Array.isArray(patch.ocrLinesFa) && block.ocrLines
  ? {
      ocrLines: block.ocrLines.map((ln, i) =>
        patch.ocrLinesFa![i]?.trim() ? { ...ln, fa: patch.ocrLinesFa![i].trim() } : ln,
      ),
    }
  : {}),
...(patch.altFa?.trim() ? { altFa: patch.altFa.trim() } : {}),

// 3) extractTranslatableBlocks image condition + payload
if (
  b.figureLabel || b.titleEn || b.sideLabelsEn?.length || b.captionEn ||
  b.creditEn || b.labels?.length || b.ocrLines?.length
) {
  out.push({
    id: b.id,
    type: 'image',
    ...(b.figureLabel ? { figureLabel: b.figureLabel } : {}),
    ...(b.titleEn ? { titleEn: b.titleEn } : {}),
    ...(b.sideLabelsEn?.length ? { sideLabelsEn: b.sideLabelsEn } : {}),
    ...(b.captionEn ? { captionEn: b.captionEn } : {}),
    ...(b.creditEn ? { creditEn: b.creditEn } : {}),
    ...(b.labels?.length ? { labels: b.labels.map((l) => l.en) } : {}),
    ...(b.ocrLines?.length ? { ocrText: b.ocrLines.map((l) => l.text) } : {}),
  });
}
```

### ب) `src/payload/prompts/ai-prompts.ts`

- در `hasRichBlocks` بلوک image را همیشه (یا وقتی OCR دارد) حساب کنید.
- متن `richBlockInstruction` را با دستور ساختاریافته + نمونه JSON بخش ۵-۲ جایگزین کنید (مهم‌ترین تغییر پرامپت: `ocrLinesFa` با طول برابر `ocrText`، `rowsFa` با ابعاد برابر، و ممنوعیت تغییر id).

### ج) `src/components/reader/reader-blocks.tsx`

- باگ `TableBlockView` فوتر (خط ~۱۰۹۸): افزودن `creditFa` و رعایت زبان/زیرنویس.
- `FigureBlock`: پنل «متن داخل تصویر» با `block.ocrLines[i].fa` (اسنیپت بخش ۶-۱)، نمایش در لایت‌باکس، `alt` دوزبانه.
- (اختیاری) highlight خط OCR روی تصویر با hover؛ و برچسب راهنما (`labels`) می‌تواند از `showSubtitles`/زبان هم تبعیت کند (فعلاً همیشه هر دو زبان را نشان می‌دهد که اشکالی ندارد).

### د) `src/payload/components/WordBookEditor.tsx`

```ts
interface BookPageItem {
  pageNumber: number
  english: string
  farsi: string
  type?: ...
  meta?: string   // ← اضافه شود
}
```

- همه جا که صفحه جدید می‌سازید `meta` را از `currentPage` کپی کنید (یا حداقل `meta: currentPage.meta`).
- بخش ویرایش بلوک‌ها طبق بخش ۷-۲ (شروع با نمایش + ویرایش فیلدهای فارسی + OCR؛ JSON fallback).

### هـ) `src/payload/components/EpubBatchStudio.tsx`

- در `applyMerge` بعد از merge، هشدارهای `applyBlockPatches` را جمع کنید (`statusMessage` یا مودال).
- `translationStats`: `translated` را بر اساس «همه صفحات با `farsi` یا همه بلوک‌های دارای متن فارسی» یا نمایش جداگانه «صفحات ترجمه‌شده / بلوک‌های ترجمه‌شده» حساب کنید.

### و) تست‌ها

- به `src/lib/__tests__/epub-rich-pipeline.test.ts` یا تست جدید `page-meta` اضافه کنید:
  - merge `ocrLinesFa` درست `fa` را روی خطوط می‌گذارد؛ طول کمتر/بیشتر خطا نمی‌دهد و داده را خراب نمی‌کند.
  - merge `headersFa/rowsFa` نامساوی هشدار می‌دهد.
  - `extractTranslatableBlocks` برای تصویرِ فقط-OCR، `ocrText` را برمی‌گرداند.
  - `normalizePages` و `syncBookToPrisma` (منطق meta) `meta.blocks` را حفظ می‌کنند.
- چک دستی: یک EPUB دارای نمودار/جدول/پانویس ایمپورت کنید، OCR را ببینید، پرامپت را با AI ترجمه کنید، JSON را merge کنید، در ادمین و ریدر با حالت‌های زبان/ترجمه تست کنید.

---

## ۱۱) اولویت پیشنهادی (ترتیب کار)

**فاز ۱ — ضروری (کمترین تغییر، بیشترین نتیجه):**

1. اکستند کردن `mergeBlockTranslations` + `extractTranslatableBlocks` برای `ocrLinesFa` و `altFa` و شرط OCR در بلوک تصویر.
2. اصلاح پرامپت بلوک‌ها (نمونه JSON + قوانین ابعاد/OCR).
3. پنل «متن داخل تصویر» در `FigureBlock` + لایت‌باکس + رفع باگ `creditFa` جدول + alt دوزبانه.
4. افزودن `meta` به تایپ `BookPageItem` و تضمین حفظ آن در همه مسیرهای WordBookEditor.

**فاز ۲ — ادمین کامل:**
5. بخش نمایش/ویرایش بلوک‌ها و OCR در `WordBookEditor` (اول read-only + ویرایش فیلدهای فارسی، بعد JSON fallback).
6. پیش‌نمایش `ReaderBlocksView` در مودال پیش‌نمایش ادمین.
7. اعتبارسنجی و هشدار merge در استودیو + آمار بلوک‌ها.

**فاز ۳ — اختیاری/هوشمند:**
8. ترجمه on-demand بلوک/OCR با endpoint امن + کش + quota (یا دکمه «ترجمه با AI» فقط برای ادمین).
9. هایلایت تعاملی خطوط OCR روی تصویر، پشتیبانی `translationMode: 'sentence'` برای بلوک‌های متنی، بهبود `deriveDiagramLabels` (فقط عبارات کوتاه).

---

## ۱۲) نکات ریز که موقع کد زدن فراموش نشود

- هرگز `meta` را در مسیرهای ذخیره/ویرایش/ایمپورت بازسازی نکنید بدون کپی از `meta` قبلی؛ JSON.parse/stringify امن انجام دهید و در خطا `{}` بگذارید (`serializePageMeta` موجود است).
- زبان فارسی را روی تصویر OCR overlay نکنید؛ فقط لیست/پنل/تولتیپ با `dir="rtl"`. اعداد و واحدها را ترجمه نکنید.
- `labels[].en` باید عیناً انگلیسی بماند تا merge و نمایش «en ← fa» درست کار کند.
- بلوک‌های `code` و `divider` و تصاویر `logo`/`divider` ترجمه لازم ندارند (این در `extractTranslatableBlocks` لحاظ شده؛ برای image شرط OCR را اضافه کنید ولی logo/divider را همچنان skip کنید).
- `reader-blocks.tsx` از memo استفاده می‌کند و `prefs` prop دارد؛ کامپوننت‌های جدید را با propهای `prefs`/`accent`/`s` هماهنگ نگه دارید.
- در استودیو، `content-actions.ts` مسیر `saveBookPagesAction` از `normalizePages` استفاده می‌کند که `meta` رشته‌ای را حفظ می‌کند؛ در مسیر ادمین Payload هم `Books.ts` فیلد `meta` متنی دارد و `sync.ts` آن را کپی می‌کند؛ پس نیازی به تغییر schema دیتابیس نیست.
- اگر کتابی `meta.blocks` ندارد (مثل سه کتاب فعلی)، همه‌چیز باید مثل قبل با `page.items` کار کند؛ پس همه تغییرات را با fallback سازگار نگه دارید.
- برای AI روی خود اپ (بدون paste دستی)، از `aiChat` در `src/lib/ai/index.ts` و الگوی quota/cache در `src/app/api/ai/translate/route.ts` استفاده کنید و حتماً خروجی مدل را validate کنید (id بلوک‌ها ممکن است توسط مدل دستکاری شود).
