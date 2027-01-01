'use server';

import { db } from '@/lib/db';
import { slugify } from '@/lib/utils';
import { revalidateBook, revalidateBlog } from '@/lib/revalidate';
import { getVerifiedAdminUser } from '@/lib/auth-session';
import { headers } from 'next/headers';
import {
  normalizePages,
  normalizeChapters,
  parseAnyJsonPayload,
  normalizeTextList,
} from './action-helpers';

/**
 * Assert caller is an authorized Admin or Owner.
 */
async function assertAdminPermission(): Promise<{ id: string; role: string }> {
  try {
    const { getPayloadClient } = await import('@/lib/payload');
    const payload = await getPayloadClient();
    const reqHeaders = await headers();
    const { user: payloadUser } = await payload.auth({ headers: reqHeaders });
    if (payloadUser) {
      return { id: String(payloadUser.id), role: payloadUser.role || 'admin' };
    }
  } catch {
    // continue
  }

  const nextAuthUser = await getVerifiedAdminUser();
  if (nextAuthUser) {
    return { id: nextAuthUser.id, role: nextAuthUser.role };
  }

  throw new Error('دسترسی غیرمجاز. تنها مدیران و مالک سیستم مجاز به انجام این عملیات هستند.');
}

/**
 * 1. Import Author from JSON
 */
export async function importAuthorAction(
  jsonString: string,
): Promise<{ success: boolean; log: string; authorId?: string | number }> {
  await assertAdminPermission();
  let log = '';
  const append = (msg: string) => {
    log += `[${new Date().toLocaleTimeString('fa-IR')}] ${msg}\n`;
  };

  try {
    const data = parseAnyJsonPayload(jsonString);
    if (!data.name) throw new Error('فیلد name برای نویسنده الزامی است.');

    const { getPayloadClient } = await import('@/lib/payload');
    const payload = await getPayloadClient();

    const authorSlug = data.slug?.trim() || slugify(data.name);
    append(`در حال بررسی نویسنده: "${data.name}" (${authorSlug})...`);

    const existing = await payload.find({
      collection: 'authors',
      where: {
        or: [{ name: { equals: data.name.trim() } }, { slug: { equals: authorSlug } }],
      },
      limit: 1,
    });

    const payloadData = {
      name: data.name.trim(),
      nameFa: data.nameFa?.trim() || data.name.trim(),
      slug: authorSlug,
      bio: data.bio?.trim() || '',
      bioFa: data.bioFa?.trim() || '',
      birthYear: data.birthYear ? Number(data.birthYear) : undefined,
      deathYear: data.deathYear ? Number(data.deathYear) : undefined,
      nationality: data.nationality?.trim() || '',
      nationalityFa: data.nationalityFa?.trim() || '',
      era: data.era || 'Modern',
      eraFa: data.eraFa?.trim() || '',
      notableWorks: normalizeTextList(data.notableWorks) || [],
      featured: Boolean(data.featured),
      biography: data.biography?.trim() || '',
      biographyFa: data.biographyFa?.trim() || '',
      tags: normalizeTextList(data.tags) || [],
      website: data.website?.trim() || '',
      wikipedia: data.wikipedia?.trim() || '',
    };

    let authorId: string | number;
    if (existing.docs.length > 0) {
      authorId = existing.docs[0].id;
      append(`نویسنده با شناسه ${authorId} یافت شد؛ در حال بروزرسانی اطلاعات...`);
      await payload.update({
        collection: 'authors',
        id: authorId,
        data: payloadData,
      });
      append(`اطلاعات نویسنده با موفقیت بروزرسانی شد.`);
    } else {
      append(`در حال ایجاد نویسنده جدید...`);
      const created = await payload.create({
        collection: 'authors',
        data: payloadData,
      });
      authorId = created.id;
      append(`نویسنده جدید با شناسه ${authorId} ایجاد شد.`);
    }

    return { success: true, log, authorId };
  } catch (err: any) {
    append(`خطا در ثبت نویسنده: ${err?.message || String(err)}`);
    return { success: false, log };
  }
}

/**
 * 2. Import Book Info from JSON
 */
export async function importBookInfoAction(
  jsonString: string,
): Promise<{ success: boolean; log: string; bookSlug?: string }> {
  await assertAdminPermission();
  let log = '';
  const append = (msg: string) => {
    log += `[${new Date().toLocaleTimeString('fa-IR')}] ${msg}\n`;
  };

  try {
    const data = parseAnyJsonPayload(jsonString);
    const bookTitle = (data.title || data.book?.title || '').trim();
    if (!bookTitle) throw new Error('فیلد title برای کتاب الزامی است.');

    const { getPayloadClient } = await import('@/lib/payload');
    const payload = await getPayloadClient();

    const rawSlug = data.slug?.trim() || data.book?.slug?.trim() || bookTitle;
    const bookSlug = slugify(rawSlug);
    append(`در حال پردازش مشخصات کتاب: "${bookTitle}" (${bookSlug})...`);

    // Resolve Author
    let authorId: string | number | undefined;
    const authorPayload = data.author || data.book?.author;
    if (authorPayload) {
      const authorRes = await importAuthorAction(
        JSON.stringify(typeof authorPayload === 'string' ? { name: authorPayload } : authorPayload),
      );
      authorId = authorRes.authorId;
      log += authorRes.log;
    }

    if (!authorId) {
      // Find default or first author
      const authors = await payload.find({ collection: 'authors', limit: 1 });
      if (authors.docs.length > 0) {
        authorId = authors.docs[0].id;
      } else {
        const created = await payload.create({
          collection: 'authors',
          data: { name: 'Unknown Author', nameFa: 'نویسنده ناشناس', slug: 'unknown-author' },
        });
        authorId = created.id;
      }
    }

    const rawLevel = data.level || data.book?.level || 'B1';
    const validLevel = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'].includes(rawLevel) ? rawLevel : 'B1';
    const genres = normalizeTextList(data.genres || data.book?.genres) || ['Classic'];

    const existing = await payload.find({
      collection: 'books',
      where: {
        or: [{ slug: { equals: bookSlug } }, { title: { equals: bookTitle } }],
      },
      limit: 1,
    });

    const explicitPageCount = Number(data.pageCount ?? data.book?.pageCount);
    const pageCount =
      Number.isFinite(explicitPageCount) && explicitPageCount > 0
        ? explicitPageCount
        : Array.isArray(data.pages)
          ? data.pages.length
          : (existing.docs[0]?.pageCount ?? 0);

    const rawIsPublished = data.isPublished ?? data.book?.isPublished;
    const rawIsPremium = data.isPremium ?? data.book?.isPremium;
    const rawAllowDownload = data.allowDownload ?? data.book?.allowDownload;

    const bookData = {
      title: bookTitle,
      slug: bookSlug,
      author: authorId,
      description: (data.description || data.book?.description || '').trim(),
      level: validLevel,
      genres,
      pageCount,
      publishedYear: Number(data.publishedYear || data.book?.publishedYear) || 1950,
      coverFrom: data.coverFrom || data.book?.coverFrom || '#3b2d1f',
      coverTo: data.coverTo || data.book?.coverTo || '#1a140e',
      coverAccent: data.coverAccent || data.book?.coverAccent || '#f4d35e',
      isPublished: rawIsPublished !== undefined ? Boolean(rawIsPublished) : true,
      isPremium: Boolean(rawIsPremium),
      allowDownload: rawAllowDownload !== undefined ? Boolean(rawAllowDownload) : true,
    };

    if (existing.docs.length > 0) {
      append(`کتاب در دیتابیس یافت شد؛ در حال بروزرسانی مشخصات...`);
      await payload.update({
        collection: 'books',
        id: existing.docs[0].id,
        data: bookData,
      });
      append(`مشخصات کتاب با موفقیت بروزرسانی شد.`);
    } else {
      append(`در حال ثبت کتاب جدید...`);
      await payload.create({
        collection: 'books',
        data: bookData,
      });
      append(`کتاب جدید با موفقیت در سیستم ثبت گردید.`);
    }

    revalidateBook(bookSlug);
    return { success: true, log, bookSlug };
  } catch (err: any) {
    append(`خطا در ثبت اطلاعات کتاب: ${err?.message || String(err)}`);
    return { success: false, log };
  }
}

/**
 * 3. Import Book Content (Chapters & Pages) from JSON
 */
export async function importBookContentAction(
  jsonString: string,
): Promise<{ success: boolean; log: string; bookSlug?: string }> {
  await assertAdminPermission();
  let log = '';
  const append = (msg: string) => {
    log += `[${new Date().toLocaleTimeString('fa-IR')}] ${msg}\n`;
  };

  try {
    const data = parseAnyJsonPayload(jsonString);
    const bookSlug = data.bookSlug?.trim() || data.slug?.trim() || data.book?.slug?.trim();
    if (!bookSlug) throw new Error('فیلد bookSlug برای شناسایی کتاب الزامی است.');

    const { getPayloadClient } = await import('@/lib/payload');
    const payload = await getPayloadClient();

    append(`در حال بارگذاری کتاب با شناسه "${bookSlug}"...`);
    const books = await payload.find({
      collection: 'books',
      where: { slug: { equals: bookSlug } },
      limit: 1,
    });

    if (books.docs.length === 0) {
      throw new Error(`کتاب با شناسه "${bookSlug}" یافت نشد. ابتدا مشخصات کتاب را ثبت کنید.`);
    }

    const bookDoc = books.docs[0];
    const rawChapters = data.chapters ?? data.book?.chapters;
    const chapters = normalizeChapters(rawChapters || []);
    const pages = normalizePages(data.pages || data.book?.pages || []);

    if (pages.length === 0) {
      throw new Error('حداقل یک صفحه معتبر در فیلد pages الزامی است.');
    }

    append(`تعداد ${chapters.length} فصل و ${pages.length} صفحه شناسایی شد.`);
    append(`در حال بروزرسانی محتوای کتاب در دیتابیس...`);

    const updateData: Record<string, any> = {
      pages,
      pageCount: pages.length,
    };
    if (chapters.length > 0 || rawChapters !== undefined) {
      updateData.chapters = chapters;
    }

    await payload.update({
      collection: 'books',
      id: bookDoc.id,
      data: updateData,
    });

    append(`محتوای دو زبانه و صفحات کتاب با موفقیت ذخیره شد.`);
    revalidateBook(bookSlug);
    return { success: true, log, bookSlug };
  } catch (err: any) {
    append(`خطا در ثبت صفحات کتاب: ${err?.message || String(err)}`);
    return { success: false, log };
  }
}

/**
 * 4. Import Full All-in-One Book Bundle from JSON
 */
export async function importFullBookBundleAction(
  jsonString: string,
): Promise<{ success: boolean; log: string; bookSlug?: string }> {
  await assertAdminPermission();
  let log = '';
  const append = (msg: string) => {
    log += `[${new Date().toLocaleTimeString('fa-IR')}] ${msg}\n`;
  };

  try {
    const data = parseAnyJsonPayload(jsonString);
    const bookTitle = (data.title || data.book?.title || '').trim();
    if (!bookTitle) throw new Error('فیلد title (یا book.title) اجباری است.');

    const { getPayloadClient } = await import('@/lib/payload');
    const payload = await getPayloadClient();

    const rawSlug = data.slug?.trim() || data.book?.slug?.trim() || bookTitle;
    const bookSlug = slugify(rawSlug);
    append(`شروع فرآیند ثبت بسته کامل کتاب: "${bookTitle}" (${bookSlug})`);

    // Step 1: Author
    const authorPayload = data.author || data.book?.author || { name: 'Unknown Author' };
    const authorRes = await importAuthorAction(
      JSON.stringify(typeof authorPayload === 'string' ? { name: authorPayload } : authorPayload),
    );
    log += authorRes.log;
    if (!authorRes.success || !authorRes.authorId) {
      throw new Error('ثبت نویسنده کتاب ناموفق بود؛ عملیات ایجاد کتاب متوقف شد.');
    }
    const authorId = authorRes.authorId;

    // Step 2: Book Info + Chapters + Pages
    const chapters = normalizeChapters(data.chapters || data.book?.chapters || []);
    const pages = normalizePages(data.pages || data.book?.pages || []);
    const pageCount =
      pages.length > 0 ? pages.length : Number(data.pageCount || data.book?.pageCount) || 0;

    const rawLevel = data.level || data.book?.level || 'B1';
    const validLevel = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'].includes(rawLevel) ? rawLevel : 'B1';
    const genres = normalizeTextList(data.genres || data.book?.genres) || ['Classic'];

    const bookData: Record<string, any> = {
      title: bookTitle,
      slug: bookSlug,
      author: authorId,
      description: (data.description || data.book?.description || '').trim(),
      level: validLevel,
      genres,
      pageCount,
      publishedYear: Number(data.publishedYear || data.book?.publishedYear) || 1950,
      coverFrom: data.coverFrom || data.book?.coverFrom || '#1e3a8a',
      coverTo: data.coverTo || data.book?.coverTo || '#0f172a',
      coverAccent: data.coverAccent || data.book?.coverAccent || '#f4d35e',
      isPublished: true,
      allowDownload: true,
      chapters,
      pages,
    };

    const coverImageUrl = String(data.coverImageUrl || data.book?.coverImageUrl || '').trim();
    const coverBlurhash = String(data.coverBlurhash || data.book?.coverBlurhash || '').trim();

    const existing = await payload.find({
      collection: 'books',
      where: {
        or: [{ slug: { equals: bookSlug } }, { title: { equals: bookTitle } }],
      },
      limit: 1,
    });

    if (existing.docs.length > 0) {
      append(`کتاب از پیش موجود بود؛ در حال بروزرسانی کامل...`);
      await payload.update({
        collection: 'books',
        id: existing.docs[0].id,
        data: bookData,
      });
      append(`بسته کامل کتاب با موفقیت بروزرسانی شد.`);
    } else {
      append(`در حال ایجاد کتاب جدید همراه با تمامی فصول و صفحات...`);
      await payload.create({
        collection: 'books',
        data: bookData,
      });
      append(`کتاب جدید به همراه تمامی محتوا با موفقیت ایجاد گردید.`);
    }

    // Persist direct cover URL + blurhash (e.g. extracted automatically from EPUB)
    if (coverImageUrl) {
      await db.book
        .updateMany({
          where: { slug: bookSlug },
          data: {
            coverImageUrl,
            ...(coverBlurhash ? { coverBlurhash } : {}),
          },
        })
        .catch((err) => {
          console.warn('[importFullBookBundleAction] coverImageUrl update skipped:', err);
        });
    }

    revalidateBook(bookSlug);
    return { success: true, log, bookSlug };
  } catch (err: any) {
    append(`خطا در ثبت پکیج کامل: ${err?.message || String(err)}`);
    return { success: false, log };
  }
}

/**
 * 5. Import Blog Post from JSON
 */
export async function importBlogPostAction(
  jsonString: string,
): Promise<{ success: boolean; log: string; slug?: string }> {
  await assertAdminPermission();
  let log = '';
  const append = (msg: string) => {
    log += `[${new Date().toLocaleTimeString('fa-IR')}] ${msg}\n`;
  };

  try {
    const data = parseAnyJsonPayload(jsonString);
    if (!data.title) throw new Error('فیلد title برای مقاله الزامی است.');

    const slug = data.slug?.trim() || slugify(data.title);
    const { getPayloadClient } = await import('@/lib/payload');
    const payload = await getPayloadClient();

    append(`در حال بررسی مقاله: "${data.title}" (${slug})...`);

    const existing = await payload.find({
      collection: 'blogPosts',
      where: { slug: { equals: slug } },
      limit: 1,
    });

    // Find a valid user to assign as author
    const users = await payload.find({ collection: 'users', limit: 1 });
    const authorId = users.docs.length > 0 ? users.docs[0].id : undefined;

    // Find related book if provided
    let relatedBookId: string | number | undefined;
    if (data.relatedBookSlug) {
      const b = await payload.find({
        collection: 'books',
        where: { slug: { equals: data.relatedBookSlug.trim() } },
        limit: 1,
      });
      if (b.docs.length > 0) relatedBookId = b.docs[0].id;
    }

    const blogTags = normalizeTextList(data.tags) || ['آموزش زبان'];
    const blogData: any = {
      title: data.title.trim(),
      slug,
      excerpt: data.excerpt?.trim() || '',
      tags: blogTags,
      publishedAt: new Date().toISOString(),
      _status: 'published',
    };

    if (authorId) blogData.author = authorId;
    if (relatedBookId) blogData.relatedBook = relatedBookId;

    if (existing.docs.length > 0) {
      append(`مقاله با شناسه ${existing.docs[0].id} یافت شد؛ در حال بروزرسانی...`);
      await payload.update({
        collection: 'blogPosts',
        id: existing.docs[0].id,
        data: blogData,
      });
      append(`مقاله با موفقیت بروزرسانی شد.`);
    } else {
      append(`در حال ایجاد مقاله جدید در وبلاگ...`);
      await payload.create({
        collection: 'blogPosts',
        data: blogData,
      });
      append(`مقاله جدید با موفقیت منتشر گردید.`);
    }

    // Resolve the matching Prisma User CUID by email (never coerce Payload numeric user.id into a Prisma User FK)
    let prismaAuthorId: string | undefined;
    const payloadAuthorEmail = users.docs[0]?.email;
    if (payloadAuthorEmail) {
      const matchedUser = await db.user.findUnique({
        where: { email: payloadAuthorEmail },
        select: { id: true },
      });
      prismaAuthorId = matchedUser?.id;
    }
    if (!prismaAuthorId) {
      const privilegedUser = await db.user.findFirst({
        where: { role: { in: ['OWNER', 'ADMIN'] } },
        select: { id: true },
      });
      prismaAuthorId = privilegedUser?.id;
    }
    if (!prismaAuthorId) {
      const firstUser = await db.user.findFirst({ select: { id: true } });
      prismaAuthorId = firstUser?.id;
    }

    if (prismaAuthorId) {
      await db.blogPost.upsert({
        where: { slug },
        update: {
          title: data.title.trim(),
          excerpt: data.excerpt?.trim() || '',
          content: data.content || '',
          tags: JSON.stringify(blogTags),
          published: true,
          publishedAt: new Date(),
          authorId: prismaAuthorId,
        },
        create: {
          slug,
          title: data.title.trim(),
          excerpt: data.excerpt?.trim() || '',
          content: data.content || '',
          tags: JSON.stringify(blogTags),
          published: true,
          publishedAt: new Date(),
          authorId: prismaAuthorId,
        },
      });
    }

    revalidateBlog(slug);
    return { success: true, log, slug };
  } catch (err: any) {
    append(`خطا در ثبت مقاله: ${err?.message || String(err)}`);
    return { success: false, log };
  }
}

/**
 * 6. Import Quotes from JSON
 */
export async function importQuoteAction(
  jsonString: string,
): Promise<{ success: boolean; log: string; count?: number }> {
  await assertAdminPermission();
  let log = '';
  const append = (msg: string) => {
    log += `[${new Date().toLocaleTimeString('fa-IR')}] ${msg}\n`;
  };

  try {
    const data = parseAnyJsonPayload(jsonString);
    const quoteList: any[] = Array.isArray(data)
      ? data
      : Array.isArray(data.quotes)
        ? data.quotes
        : [data];

    if (quoteList.length === 0)
      throw new Error('حداقل یک نقل‌قول در فایل JSON باید وجود داشته باشد.');

    const { getPayloadClient } = await import('@/lib/payload');
    const payload = await getPayloadClient();

    let importedCount = 0;

    for (const q of quoteList) {
      if (!q.text) continue;
      const qSlug = q.slug?.trim() || slugify(q.text.slice(0, 40));

      append(`در حال پردازش نقل‌قول: "${q.text.slice(0, 30)}..."`);

      let bookId: string | number | undefined;
      if (q.bookSlug) {
        const books = await payload.find({
          collection: 'books',
          where: { slug: { equals: q.bookSlug.trim() } },
          limit: 1,
        });
        if (books.docs.length > 0) bookId = books.docs[0].id;
      }

      const quoteData: any = {
        slug: qSlug,
        text: q.text.trim(),
        textFa: q.textFa?.trim() || '',
        bookSlug: q.bookSlug?.trim() || '',
        bookTitle: q.bookTitle?.trim() || '',
        bookAuthor: q.bookAuthor?.trim() || '',
        pageNumber: Number(q.pageNumber) || 1,
        themes: Array.isArray(q.themes) ? q.themes : ['حکمت'],
        length: ['کوتاه', 'متوسط', 'بلند'].includes(q.length) ? q.length : 'متوسط',
        isActive: true,
      };

      if (bookId) quoteData.book = bookId;

      const existing = await payload.find({
        collection: 'quotes',
        where: { slug: { equals: qSlug } },
        limit: 1,
      });

      if (existing.docs.length > 0) {
        await payload.update({
          collection: 'quotes',
          id: existing.docs[0].id,
          data: quoteData,
        });
      } else {
        await payload.create({
          collection: 'quotes',
          data: quoteData,
        });
      }
      importedCount++;
    }

    append(`تعداد ${importedCount} نقل‌قول با موفقیت ثبت/بروزرسانی شد.`);
    return { success: true, log, count: importedCount };
  } catch (err: any) {
    append(`خطا در ثبت نقل‌قول: ${err?.message || String(err)}`);
    return { success: false, log };
  }
}

/**
 * 7. Get Books list for editing in visual reader
 */
export async function getBookListForEditingAction() {
  await assertAdminPermission();
  try {
    const { getPayloadClient } = await import('@/lib/payload');
    const payload = await getPayloadClient();
    const books = await payload.find({
      collection: 'books',
      limit: 100,
      sort: '-createdAt',
    });
    return books.docs.map((b: any) => ({
      id: String(b.id),
      title: b.title,
      slug: b.slug,
      level: b.level,
      pageCount: b.pageCount || (b.pages?.length ?? 0),
      pagesLength: b.pages?.length ?? 0,
      authorName: typeof b.author === 'object' ? b.author?.nameFa || b.author?.name : 'نویسنده',
      isPublished: Boolean(b.isPublished),
    }));
  } catch (err) {
    console.error('Failed to get book list:', err);
    return [];
  }
}

/**
 * 8. Get Book Content (Chapters & Pages) for visual editing
 */
export async function getBookContentForEditingAction(bookSlug: string) {
  await assertAdminPermission();
  try {
    const { getPayloadClient } = await import('@/lib/payload');
    const payload = await getPayloadClient();
    const books = await payload.find({
      collection: 'books',
      where: { slug: { equals: bookSlug } },
      limit: 1,
      depth: 2,
    });

    if (books.docs.length === 0) return null;
    const b = books.docs[0] as any;
    return {
      id: String(b.id),
      title: b.title,
      slug: b.slug,
      level: b.level,
      description: b.description,
      chapters: (b.chapters || []).map((c: any) => ({
        title: c.title,
        titleFa: c.titleFa || '',
        slug: c.slug,
        order: c.order || 0,
        startPage: c.startPage || 1,
      })),
      pages: (b.pages || []).map((p: any, idx: number) => ({
        pageNumber: p.pageNumber || idx + 1,
        english: p.english || '',
        farsi: p.farsi || '',
        type: p.type || 'text',
        meta: p.meta || '',
      })),
    };
  } catch (err) {
    console.error('Failed to get book content for editing:', err);
    return null;
  }
}

/**
 * 9. Save Book Pages & Chapters from Visual Editor
 */
export async function saveBookPagesAction(
  bookSlug: string,
  chapters: any[],
  pages: any[],
  meta?: { title?: string; level?: string },
): Promise<{ success: boolean; message: string }> {
  await assertAdminPermission();
  try {
    const { getPayloadClient } = await import('@/lib/payload');
    const payload = await getPayloadClient();

    const books = await payload.find({
      collection: 'books',
      where: { slug: { equals: bookSlug } },
      limit: 1,
    });

    if (books.docs.length === 0) {
      throw new Error(`کتاب "${bookSlug}" یافت نشد.`);
    }

    const normChapters = normalizeChapters(chapters);
    const normPages = normalizePages(pages);

    const updatePayload: Record<string, any> = {
      chapters: normChapters,
      pages: normPages,
      pageCount: normPages.length,
    };
    if (meta?.title && typeof meta.title === 'string' && meta.title.trim()) {
      updatePayload.title = meta.title.trim();
    }
    if (meta?.level && ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'].includes(meta.level)) {
      updatePayload.level = meta.level;
    }

    const updatedDoc = await payload.update({
      collection: 'books',
      id: books.docs[0].id,
      data: updatePayload,
      depth: 1,
      context: { skipPrismaSync: true },
    });

    const { syncBookToPrisma } = await import('@/payload/sync');
    await syncBookToPrisma(updatedDoc, 'update', { throwOnError: true });

    revalidateBook(bookSlug);
    return {
      success: true,
      message: `تعداد ${normPages.length} صفحه با موفقیت در دیتابیس ذخیره و همگام‌سازی شد.`,
    };
  } catch (err: any) {
    return { success: false, message: err?.message || 'خطا در ذخیره‌سازی صفحات کتاب.' };
  }
}

/**
 * 10. Get Blog Posts list for visual editing
 */
export async function getBlogPostsForEditingAction() {
  await assertAdminPermission();
  try {
    const posts = await db.blogPost.findMany({
      select: {
        id: true,
        slug: true,
        title: true,
        excerpt: true,
        published: true,
        publishedAt: true,
        viewCount: true,
      },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
    return posts.map((p) => ({
      ...p,
      publishedAt: p.publishedAt ? p.publishedAt.toISOString() : null,
    }));
  } catch (err) {
    console.error('Failed to get blog posts list:', err);
    return [];
  }
}

/**
 * 11. Sync all Prisma books, authors, blog posts, and quotes to Payload CMS
 */
export async function syncPrismaToPayloadAction(): Promise<{
  success: boolean;
  message: string;
  log: string;
}> {
  await assertAdminPermission();
  let log = '';
  const append = (msg: string) => {
    log += `[${new Date().toLocaleTimeString('fa-IR')}] ${msg}\n`;
  };

  try {
    const { getPayloadClient } = await import('@/lib/payload');
    const payload = await getPayloadClient();

    append('شروع همگام‌سازی جامع محتوای سایت با پنل Payload CMS...');

    // 1. Sync Authors
    const authors = await db.author.findMany();
    const authorPayloadIdMap = new Map<string, string | number>();

    for (const author of authors) {
      const authorSlug = author.slug || slugify(author.name);
      const existing = await payload.find({
        collection: 'authors',
        where: {
          or: [{ slug: { equals: authorSlug } }, { name: { equals: author.name } }],
        },
        limit: 1,
      });

      const authorData = {
        name: author.name,
        nameFa: author.nameFa || author.name,
        slug: authorSlug,
        bio: author.bio || '',
        bioFa: author.bioFa || '',
        birthYear: author.birthYear || undefined,
        deathYear: author.deathYear || undefined,
        nationality: author.nationality || '',
        nationalityFa: author.nationalityFa || '',
        era: (['Augustan', 'Romantic', 'Victorian', 'Edwardian', 'Modern', 'Postmodern'].includes(
          author.era || '',
        )
          ? author.era
          : 'Modern') as any,
        eraFa: author.eraFa || '',
      };

      let payloadAuthorId: string | number;
      if (existing.docs.length > 0) {
        payloadAuthorId = existing.docs[0].id;
        await payload.update({
          collection: 'authors',
          id: payloadAuthorId,
          data: authorData,
        });
      } else {
        const created = await payload.create({
          collection: 'authors',
          data: authorData,
        });
        payloadAuthorId = created.id;
      }
      authorPayloadIdMap.set(author.id, payloadAuthorId);
      authorPayloadIdMap.set(authorSlug, payloadAuthorId);
    }
    append(`تعداد ${authors.length} نویسنده با موفقیت همگام‌سازی شد.`);

    // 2. Sync Books, Chapters & Pages
    const books = await db.book.findMany({
      include: {
        author: true,
        chapters: { orderBy: { order: 'asc' } },
        pages: { orderBy: { pageNumber: 'asc' } },
      },
    });

    for (const book of books) {
      const bookSlug = book.slug || slugify(book.title);
      const authorId =
        authorPayloadIdMap.get(book.authorId) ||
        authorPayloadIdMap.get(book.author?.slug || '') ||
        Array.from(authorPayloadIdMap.values())[0];

      let parsedGenres: string[] = ['Classic'];
      try {
        if (typeof book.genres === 'string') {
          const parsed = JSON.parse(book.genres);
          if (Array.isArray(parsed)) parsedGenres = parsed;
        }
      } catch {}

      const chapters = book.chapters.map((c) => ({
        title: c.title,
        titleFa: c.titleFa || '',
        slug: c.slug || slugify(c.title),
        order: c.order || 0,
        startPage: c.startPage || 1,
      }));

      const pages = book.pages.map((p) => ({
        pageNumber: p.pageNumber,
        english: p.english,
        farsi: p.farsi || '',
        type: ([
          'text',
          'heading',
          'image',
          'quote',
          'table',
          'list',
          'callout',
          'code',
          'footnote',
          'divider',
          'mixed',
        ].includes(p.type || '')
          ? p.type
          : 'text') as any,
        meta: p.meta || '{}',
      }));

      // Link the existing Payload media row for this cover (if any) so the
      // admin shows the same cover image as the public site.
      let coverImageId: string | number | undefined;
      if (book.coverImageUrl) {
        const coverFilename = decodeURIComponent(
          String(book.coverImageUrl).split('?')[0].split('/').pop() || '',
        );
        if (coverFilename) {
          const mediaRes = await payload.find({
            collection: 'media',
            where: { filename: { equals: coverFilename } },
            limit: 1,
          });
          if (mediaRes.docs.length > 0) coverImageId = mediaRes.docs[0].id;
        }
      }

      const bookData: any = {
        title: book.title,
        slug: bookSlug,
        author: authorId,
        ...(coverImageId ? { coverImage: coverImageId } : {}),
        description: book.description || '',
        level: ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'].includes(book.level) ? book.level : 'B1',
        genres: parsedGenres,
        pageCount: book.pageCount || pages.length,
        publishedYear: book.publishedYear || 1950,
        coverFrom: book.coverFrom || '#3b2d1f',
        coverTo: book.coverTo || '#1a140e',
        coverAccent: book.coverAccent || '#f4d35e',
        isPublished: book.isPublished !== false,
        allowDownload: book.allowDownload !== false,
        chapters,
        pages,
      };

      const existing = await payload.find({
        collection: 'books',
        where: {
          or: [{ slug: { equals: bookSlug } }, { title: { equals: book.title } }],
        },
        limit: 1,
      });

      if (existing.docs.length > 0) {
        await payload.update({
          collection: 'books',
          id: existing.docs[0].id,
          data: bookData,
        });
      } else {
        await payload.create({
          collection: 'books',
          data: bookData,
        });
      }
      revalidateBook(bookSlug);
    }
    append(`تعداد ${books.length} عنوان کتاب با تمام فصول و صفحات همگام‌سازی شد.`);

    // 3. Sync Blog Posts
    const posts = await db.blogPost.findMany();
    for (const post of posts) {
      const postSlug = post.slug || slugify(post.title);
      let parsedTags: string[] = ['آموزش زبان'];
      try {
        if (typeof post.tags === 'string') {
          const parsed = JSON.parse(post.tags);
          if (Array.isArray(parsed)) parsedTags = parsed;
        }
      } catch {}

      const postData: any = {
        title: post.title,
        slug: postSlug,
        excerpt: post.excerpt || '',
        tags: parsedTags,
        publishedAt: post.publishedAt ? post.publishedAt.toISOString() : new Date().toISOString(),
        _status: post.published ? 'published' : 'draft',
      };

      const existing = await payload.find({
        collection: 'blogPosts',
        where: { slug: { equals: postSlug } },
        limit: 1,
      });

      if (existing.docs.length > 0) {
        await payload.update({
          collection: 'blogPosts',
          id: existing.docs[0].id,
          data: postData,
        });
      } else {
        await payload.create({
          collection: 'blogPosts',
          data: postData,
        });
      }
      revalidateBlog(postSlug);
    }
    append(`تعداد ${posts.length} مقاله وبلاگ همگام‌سازی شد.`);

    append('عملیات همگام‌سازی کامل با موفقیت خاتمه یافت!');
    return {
      success: true,
      message: `همگام‌سازی موفق: ${books.length} کتاب، ${authors.length} نویسنده و ${posts.length} مقاله به پنل CMS متصل شدند.`,
      log,
    };
  } catch (err: any) {
    append(`خطا در همگام‌سازی: ${err?.message || String(err)}`);
    return {
      success: false,
      message: err?.message || 'خطا در عملیات همگام‌سازی.',
      log,
    };
  }
}

/**
 * 10. Get Mockup Books Mode Status (Default: false / off)
 */
export async function getMockupModeAction(): Promise<{ enabled: boolean; mockBooksCount: number }> {
  await assertAdminPermission();
  try {
    const publishedCount = await db.book.count({ where: { isPublished: true } });
    const totalCount = await db.book.count();
    return { enabled: publishedCount > 0, mockBooksCount: totalCount };
  } catch {
    return { enabled: false, mockBooksCount: 0 };
  }
}

/**
 * 11. Toggle Mockup Books Mode (Default: false)
 * When false, disables/hides all sample/mock books in both Prisma and Payload CMS.
 * When true, activates sample/mock books for testing.
 */
export async function toggleMockupModeAction(
  enabled: boolean,
): Promise<{ success: boolean; message: string; enabled: boolean }> {
  await assertAdminPermission();
  try {
    // 1. Update Prisma books
    await db.book.updateMany({
      data: { isPublished: enabled },
    });

    // 2. Update Payload CMS books if available
    try {
      const { getPayloadClient } = await import('@/lib/payload');
      const payload = await getPayloadClient();
      const payloadBooks = await payload.find({
        collection: 'books',
        limit: 250,
      });
      for (const b of payloadBooks.docs) {
        await payload.update({
          collection: 'books',
          id: b.id,
          data: { isPublished: enabled },
        });
      }
    } catch (payloadErr) {
      console.warn('Payload CMS sync warning during mockup toggle:', payloadErr);
    }

    // 3. Revalidate cache
    try {
      const { revalidatePath } = await import('next/cache');
      revalidatePath('/');
      revalidatePath('/books');
      revalidatePath('/admin');
    } catch {}

    return {
      success: true,
      message: enabled
        ? 'حالت داده‌های موکاپ فعال شد. کتاب‌های نمونه در سایت و پنل نمایش داده می‌شوند.'
        : 'حالت داده‌های موکاپ غیرفعال شد. کلیه کتاب‌های نمونه از دید کاربران و پنل مخفی شدند.',
      enabled,
    };
  } catch (err: any) {
    return {
      success: false,
      message: `خطا در تغییر وضعیت موکاپ: ${err?.message || String(err)}`,
      enabled: !enabled,
    };
  }
}

/**
 * 14. Parse EPUB File Action (Rich Block + Theme-Aware Media Extraction)
 * Accepts FormData with 'file' (.epub) and optional 'actualPageCount',
 * validates archive limits, extracts cover + diagrams/photos (converted to
 * transparent/WebP assets), TOC chapters, real & pseudo tables, lists,
 * quotes, callouts, footnotes, and captions above/below figures.
 */
export async function parseEpubFileAction(formData: FormData): Promise<{
  success: boolean;
  data?: any;
  message?: string;
}> {
  await assertAdminPermission();

  try {
    const file = formData.get('file') as File | null;
    if (!file) {
      throw new Error('فایل EPUB انتخاب نشده است.');
    }
    if (!file.name.toLowerCase().endsWith('.epub')) {
      throw new Error('فرمت فایل باید .epub باشد.');
    }

    const { parseEpubRichBuffer, MAX_EPUB_FILE_BYTES } = await import('@/lib/epub-parser');
    if (file.size > MAX_EPUB_FILE_BYTES) {
      throw new Error('حجم فایل EPUB نباید بیشتر از ۱۰۰ مگابایت باشد.');
    }

    const actualPageCountStr = formData.get('actualPageCount');
    let actualPageCount: number | undefined;
    if (actualPageCountStr) {
      const parsedCount = parseInt(actualPageCountStr.toString(), 10);
      if (!isNaN(parsedCount) && parsedCount > 0) {
        actualPageCount = parsedCount;
      }
    }

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    const parsed = await parseEpubRichBuffer(buffer, { targetPageCount: actualPageCount });

    // Persist optimized media assets safely under public/uploads/books/<slug>/
    const { mkdir, writeFile } = await import('fs/promises');
    const { join, basename } = await import('path');
    const safeSlug = parsed.slug.replace(/[^a-z0-9_-]/gi, '').slice(0, 80) || 'book';
    const mediaDir = join(/* turbopackIgnore: true */ process.cwd(), 'public', 'uploads', 'books', safeSlug);

    if (parsed.assets && parsed.assets.length > 0) {
      await mkdir(/* turbopackIgnore: true */ mediaDir, { recursive: true });
      for (const asset of parsed.assets) {
        const safeFile = basename(asset.filename);
        if (!safeFile) continue;
        await writeFile(join(/* turbopackIgnore: true */ mediaDir, safeFile), asset.processed.data);
      }

      // Run zero-reader-cost precomputed OCR once at upload time (Windows native OCR
      // locally, or tesseract.js on Linux/Docker/macOS) so diagrams are selectable text!
      const ocrUrlToDisk = new Map<string, string>();
      for (const asset of parsed.assets) {
        if (
          asset.processed.presentation !== 'cover' &&
          asset.processed.presentation !== 'logo' &&
          asset.processed.presentation !== 'divider'
        ) {
          ocrUrlToDisk.set(asset.url, join(mediaDir, basename(asset.filename)));
        }
      }
      if (ocrUrlToDisk.size > 0) {
        try {
          const { runAutoOcrBatch, deriveDiagramLabels } = await import('@/lib/ocr-extract');
          const ocrMap = await runAutoOcrBatch(Array.from(ocrUrlToDisk.values()));
          for (const p of parsed.pages) {
            if (!p.meta?.blocks) continue;
            p.meta.blocks = p.meta.blocks.map((blk) => {
              if (blk.type !== 'image') return blk;
              const disk = ocrUrlToDisk.get(blk.url);
              if (!disk) return blk;
              const lines = ocrMap.get(disk) || [];
              if (lines.length === 0) return blk;
              return {
                ...blk,
                ocrLines: lines,
                labels:
                  blk.labels && blk.labels.length > 0 ? blk.labels : deriveDiagramLabels(lines),
              };
            });
          }
        } catch (ocrErr) {
          console.warn('[parseEpubFileAction] OCR skipped gracefully:', ocrErr);
        }
      }
    }

    // Mirror extracted cover to public/covers/<slug>.webp for consistency
    if (parsed.cover && parsed.assets) {
      const coverAsset = parsed.assets.find((a) => a.url === parsed.cover?.url);
      if (coverAsset) {
        const coversDir = join(/* turbopackIgnore: true */ process.cwd(), 'public', 'covers');
        await mkdir(/* turbopackIgnore: true */ coversDir, { recursive: true });
        await writeFile(join(/* turbopackIgnore: true */ coversDir, `${safeSlug}.webp`), coverAsset.processed.data);
      }
    }

    // Strip binary buffers before returning across the Server Action boundary
    const serializable = {
      ...parsed,
      assets: (parsed.assets || []).map((a) => ({
        filename: a.filename,
        url: a.url,
        presentation: a.processed.presentation,
        width: a.processed.width,
        height: a.processed.height,
        isTransparent: a.processed.isTransparent,
        isMonochrome: a.processed.isMonochrome,
        sizeBytes: a.processed.sizeBytes,
      })),
    };

    const extras: string[] = [];
    if (parsed.stats.diagrams > 0) extras.push(`${parsed.stats.diagrams} نمودار`);
    if (parsed.stats.photos > 0) extras.push(`${parsed.stats.photos} تصویر`);
    if (parsed.stats.tables > 0) extras.push(`${parsed.stats.tables} جدول`);
    if (parsed.stats.footnotes > 0) extras.push(`${parsed.stats.footnotes} پانویس`);

    return {
      success: true,
      data: serializable,
      message: `فایل «${parsed.title}» با موفقیت تحلیل شد: ${parsed.chapters.length} فصل، ${parsed.totalPages} صفحه${extras.length ? ` (${extras.join('، ')})` : ''}.`,
    };
  } catch (err: any) {
    return {
      success: false,
      message: `خطا در استخراج فایل EPUB: ${err?.message || String(err)}`,
    };
  }
}

/**
 * 15. Admin-only on-demand AI translation for a single structured block
 * (works for both saved DB books and unsaved EPUB Studio drafts).
 */
export async function translateDraftBlockAction(
  block: unknown,
  context: { bookTitle?: string; level?: string } = {},
): Promise<{
  success: boolean;
  block?: any;
  warnings?: string[];
  message?: string;
}> {
  await assertAdminPermission();
  try {
    if (!block || typeof block !== 'object') {
      throw new Error('بلوک معتبری برای ترجمه ارسال نشد.');
    }
    const candidateBlock = block as import('@/lib/reader/types').ReaderBlock;
    if (candidateBlock.type === 'divider' || candidateBlock.type === 'code') {
      throw new Error('این نوع بلوک قابل ترجمه نیست.');
    }

    const { buildSingleBlockTranslatePrompt } = await import('@/payload/prompts/ai-prompts');
    const { aiChat } = await import('@/lib/ai');
    const { applyBlockPatches } = await import('@/lib/reader/page-meta');

    const { system, user } = buildSingleBlockTranslatePrompt(candidateBlock, context);
    const out = await aiChat(
      [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
      { temperature: 0.2 },
    );
    if (!out) {
      throw new Error('سرویس هوش مصنوعی پاسخی برنگرداند. تنظیمات سرور هوش مصنوعی را بررسی کنید.');
    }

    const cleaned = out
      .trim()
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim();
    const first = cleaned.indexOf('{');
    const last = cleaned.lastIndexOf('}');
    if (first === -1 || last === -1 || last <= first) {
      throw new Error('پاسخ دریافتی قالب JSON معتبر ندارد.');
    }

    const rawPatch = JSON.parse(cleaned.slice(first, last + 1)) as Record<string, unknown>;
    const nestedBlocks = rawPatch.blocks as Record<string, unknown> | undefined;
    const patch = (
      nestedBlocks && nestedBlocks[candidateBlock.id]
        ? nestedBlocks[candidateBlock.id]
        : rawPatch[candidateBlock.id] && typeof rawPatch[candidateBlock.id] === 'object'
          ? rawPatch[candidateBlock.id]
          : rawPatch
    ) as import('@/lib/reader/page-meta').BlockTranslationPatch;

    const merged = applyBlockPatches([candidateBlock], { [candidateBlock.id]: patch });
    return {
      success: true,
      block: merged.blocks[0],
      warnings: merged.warnings,
      message:
        merged.warnings.length > 0
          ? `ترجمه اعمال شد (${merged.warnings.length} هشدار بررسی شود).`
          : 'ترجمه هوشمند این بلوک با موفقیت انجام شد.',
    };
  } catch (err: any) {
    return {
      success: false,
      message: err?.message || 'ترجمه هوشمند این بلوک ناموفق بود.',
    };
  }
}
