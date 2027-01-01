import { db, isDbOffline } from '../lib/db';
import { slugify } from '../lib/utils';
import { parseGenres } from '../lib/books-query';
import { lexicalToMarkdown } from '../lib/lexical-to-markdown';
import {
  revalidateAuthor,
  revalidateBlog,
  revalidateBook,
  revalidateQuotes,
} from '../lib/revalidate';

/**
 * Syncs an Author document from Payload CMS to Prisma's Author table.
 */
export function mapAuthorPayloadToPrisma(doc: any) {
  const photoUrl = doc.photo && typeof doc.photo === 'object' ? doc.photo.url || '' : '';
  const photoBlurhash = doc.photo && typeof doc.photo === 'object' ? doc.photo.blurhash || '' : '';

  return {
    slug: doc.slug?.trim() || String(doc.id || `author-${Date.now()}`),
    name: doc.name?.trim() || 'نویسنده بدون نام',
    nameFa: doc.nameFa || '',
    bio: doc.bio || '',
    bioFa: doc.bioFa || '',
    photoUrl,
    photoBlurhash,
    birthYear: doc.birthYear ? Number(doc.birthYear) : null,
    deathYear: doc.deathYear ? Number(doc.deathYear) : null,
    nationality: doc.nationality || '',
    nationalityFa: doc.nationalityFa || '',
    flagEmoji: doc.flagEmoji || '',
    era: doc.era || '',
    eraFa: doc.eraFa || '',
    notableWorks: JSON.stringify(doc.notableWorks || []),
    biography: doc.biography || '',
    biographyFa: doc.biographyFa || '',
    tags: JSON.stringify(doc.tags || []),
    website: doc.website || '',
    wikipedia: doc.wikipedia || '',
    featured: !!doc.featured,
  };
}

/**
 * Syncs an Author document from Payload CMS to Prisma's Author table.
 */
export async function syncAuthorToPrisma(doc: any, operation: 'create' | 'update') {
  if (isDbOffline()) return;
  try {
    // Archived (trashed) docs must disappear from the public Prisma-backed site.
    if (doc?.deletedAt) {
      await deleteAuthorFromPrisma({ id: doc.id, slug: doc.slug, name: doc.name });
      return;
    }
    if (!doc.name && !doc.slug) {
      console.log(`[Sync] Author ID ${doc.id} is empty; skipping Prisma sync until named.`);
      return;
    }

    const data = mapAuthorPayloadToPrisma(doc);
    const existing = await db.author.findFirst({
      where: {
        OR: [{ slug: data.slug }, { name: data.name }],
      },
    });

    if (existing) {
      await db.author.update({
        where: { id: existing.id },
        data,
      });
    } else {
      await db.author.create({
        data,
      });
    }
    console.log(`[Sync] Author ${data.slug} synced to Prisma successfully (${operation}).`);
    revalidateAuthor(existing?.slug, data.slug);
  } catch (err) {
    console.error(`[Sync Error] Failed to sync Author ${doc.slug || doc.id} to Prisma:`, err);
  }
}

/**
 * Deletes an Author in Prisma when deleted in Payload.
 */
export async function deleteAuthorFromPrisma(
  input:
    | string
    | number
    | {
        id?: string | number;
        slug?: string;
        name?: string;
      },
) {
  if (isDbOffline()) return;
  const id = typeof input === 'object' ? String(input.id ?? '') : String(input);
  const slug = typeof input === 'object' ? input.slug?.trim() : undefined;
  const name = typeof input === 'object' ? input.name?.trim() : undefined;
  try {
    const orFilters: Array<{ id?: string; slug?: string; name?: string }> = [];
    if (id) {
      orFilters.push({ id }, { slug: id });
    }
    if (slug) {
      orFilters.push({ slug });
    }
    if (name) {
      orFilters.push({ name });
    }

    const existing =
      orFilters.length > 0
        ? await db.author.findFirst({
            where: { OR: orFilters },
          })
        : null;
    if (!existing) return;

    // Prisma Book.authorId is NOT NULL with Restrict on delete.
    // Keep the Prisma author when books still reference it.
    const bookCount = await db.book.count({ where: { authorId: existing.id } });
    if (bookCount > 0) {
      console.warn(
        `[Sync] Skipped deleting Prisma author ${existing.slug}: ${bookCount} book(s) still reference it.`,
      );
      return;
    }

    await db.author.delete({ where: { id: existing.id } });
    console.log(`[Sync] Author ${existing.slug} deleted from Prisma.`);
    revalidateAuthor(existing.slug);
  } catch (err) {
    console.error(`[Sync Error] Failed to delete Author ID ${id} from Prisma:`, err);
  }
}

export function mapBookPayloadToPrisma(doc: any, authorId: string) {
  const coverImageDoc =
    doc.coverImage && typeof doc.coverImage === 'object' ? doc.coverImage : null;
  const cleanGenres = parseGenres(doc.genres);
  return {
    slug: doc.slug?.trim() || String(doc.id || `book-${Date.now()}`),
    title: doc.title?.trim() || 'کتاب بدون عنوان',
    authorId,
    description: doc.description || '',
    coverFrom: doc.coverFrom || '#b8956a',
    coverTo: doc.coverTo || '#6d523a',
    coverAccent: doc.coverAccent || '#f4d35e',
    coverImageUrl:
      coverImageDoc?.url || (typeof doc.coverImageUrl === 'string' ? doc.coverImageUrl : ''),
    coverBlurhash:
      coverImageDoc?.blurhash || (typeof doc.coverBlurhash === 'string' ? doc.coverBlurhash : ''),
    genres: JSON.stringify(cleanGenres),
    level: doc.level || 'B1',
    language: doc.language || 'en',
    rating: Number(doc.rating) || 0,
    reviewCount: Number(doc.reviewCount) || 0,
    viewCount: Number(doc.viewCount) || 0,
    pageCount: Number(doc.pageCount) || (Array.isArray(doc.pages) ? doc.pages.length : 0),
    isPremium: !!doc.isPremium,
    isPublished: doc.isPublished !== false,
    publishedYear: doc.publishedYear ? Number(doc.publishedYear) : 1900,
    allowDownload: doc.allowDownload !== false,
  };
}

/**
 * Syncs a Book document from Payload CMS to Prisma's Book table (including Chapters and BookPages).
 */
export async function syncBookToPrisma(
  doc: any,
  operation: 'create' | 'update',
  options?: { throwOnError?: boolean },
) {
  if (isDbOffline()) return;
  try {
    // Archived (trashed) docs must disappear from the public Prisma-backed site.
    if (doc?.deletedAt) {
      await deleteBookFromPrisma({ id: doc.id, slug: doc.slug, title: doc.title });
      return;
    }
    if (!doc.title && !doc.slug) {
      console.log(`[Sync] Book ID ${doc.id} is empty; skipping Prisma sync until populated.`);
      return;
    }

    const authorPayloadId =
      typeof doc.author === 'object' && doc.author
        ? String(doc.author.id)
        : String(doc.author || '');
    const authorPayloadSlug = typeof doc.author === 'object' && doc.author ? doc.author.slug : '';
    const authorPayloadName = typeof doc.author === 'object' && doc.author ? doc.author.name : '';

    const authorOrFilters = [
      ...(authorPayloadId ? [{ id: authorPayloadId }] : []),
      ...(authorPayloadSlug ? [{ slug: authorPayloadSlug }] : []),
      ...(authorPayloadName ? [{ name: authorPayloadName }] : []),
    ];

    let prismaAuthor =
      authorOrFilters.length > 0
        ? await db.author.findFirst({ where: { OR: authorOrFilters } })
        : null;

    if (!prismaAuthor) {
      prismaAuthor = await db.author.findFirst();
      if (!prismaAuthor) {
        prismaAuthor = await db.author.create({
          data: {
            slug: 'editorial-team',
            name: 'Editorial Team',
            nameFa: 'تیم تحریریه',
          },
        });
      }
    }

    const data = mapBookPayloadToPrisma(doc, prismaAuthor.id);

    const existingBook = await db.book.findFirst({
      where: {
        OR: [{ slug: data.slug }, { title: data.title }],
      },
      select: { id: true, slug: true },
    });

    // Deduplicate page numbers defensively so createMany never fails on a duplicate constraint
    const seenPages = new Set<number>();
    const normalizedPages: Array<{
      pageNumber: number;
      english: string;
      farsi: string;
      type: string;
      meta: string;
    }> = (Array.isArray(doc.pages) ? (doc.pages as Record<string, unknown>[]) : [])
      .filter((p) => Boolean(p && typeof p === 'object'))
      .map((p, idx: number) => {
        const parsedNum = Number(p.pageNumber);
        const pageNumber =
          Number.isFinite(parsedNum) && parsedNum > 0 ? Math.floor(parsedNum) : idx + 1;
        return {
          pageNumber,
          english: String(p.english ?? ''),
          farsi: String(p.farsi ?? ''),
          type: String(p.type || 'text'),
          meta: typeof p.meta === 'string' ? p.meta : JSON.stringify(p.meta || {}),
        };
      })
      .filter((p) => {
        if (seenPages.has(p.pageNumber)) return false;
        seenPages.add(p.pageNumber);
        return true;
      });

    const normalizedChapters: Array<{
      title: string;
      titleFa: string;
      slug: string;
      order: number;
      startPage: number;
    }> = (Array.isArray(doc.chapters) ? (doc.chapters as Record<string, unknown>[]) : [])
      .filter((c) => Boolean(c && typeof c === 'object' && c.title))
      .map((c, idx: number) => ({
        title: String(c.title),
        titleFa: String(c.titleFa ?? ''),
        slug: String(c.slug || slugify(String(c.title)) || `chapter-${idx + 1}`),
        order: Number.isFinite(Number(c.order)) ? Number(c.order) : idx,
        startPage:
          Number.isFinite(Number(c.startPage)) && Number(c.startPage) > 0 ? Number(c.startPage) : 1,
      }));

    // Atomic transaction with diffed writes (preserves existing row IDs, only writes
    // added/changed rows, and avoids Prisma's 5s default timeout on large books).
    await db.$transaction(
      async (tx) => {
        let targetBookId: string;
        if (existingBook) {
          const updated = await tx.book.update({
            where: { id: existingBook.id },
            data,
          });
          targetBookId = updated.id;
        } else {
          const created = await tx.book.create({
            data,
          });
          targetBookId = created.id;
        }

        const chapterSlugs = normalizedChapters.map((c) => c.slug);
        await tx.chapter.deleteMany({
          where: {
            bookId: targetBookId,
            ...(chapterSlugs.length > 0 ? { slug: { notIn: chapterSlugs } } : {}),
          },
        });
        const existingChapters = await tx.chapter.findMany({
          where: { bookId: targetBookId },
          select: { slug: true, title: true, titleFa: true, order: true, startPage: true },
        });
        const existingChapterBySlug = new Map(existingChapters.map((c) => [c.slug, c]));
        const chaptersToCreate: Array<{
          bookId: string;
          title: string;
          titleFa: string;
          slug: string;
          order: number;
          startPage: number;
        }> = [];
        for (const c of normalizedChapters) {
          const prev = existingChapterBySlug.get(c.slug);
          if (!prev) {
            chaptersToCreate.push({ ...c, bookId: targetBookId });
            continue;
          }
          if (
            prev.title !== c.title ||
            prev.titleFa !== c.titleFa ||
            prev.order !== c.order ||
            prev.startPage !== c.startPage
          ) {
            await tx.chapter.update({
              where: { bookId_slug: { bookId: targetBookId, slug: c.slug } },
              data: {
                title: c.title,
                titleFa: c.titleFa,
                order: c.order,
                startPage: c.startPage,
              },
            });
          }
        }
        if (chaptersToCreate.length > 0) {
          await tx.chapter.createMany({ data: chaptersToCreate, skipDuplicates: true });
        }

        const pageNumbers = normalizedPages.map((p) => p.pageNumber);
        await tx.bookPage.deleteMany({
          where: {
            bookId: targetBookId,
            ...(pageNumbers.length > 0 ? { pageNumber: { notIn: pageNumbers } } : {}),
          },
        });
        const existingPages = await tx.bookPage.findMany({
          where: { bookId: targetBookId },
          select: { pageNumber: true, english: true, farsi: true, type: true, meta: true },
        });
        const existingPageByNum = new Map(existingPages.map((p) => [p.pageNumber, p]));
        const pagesToCreate: Array<{
          bookId: string;
          pageNumber: number;
          english: string;
          farsi: string;
          type: string;
          meta: string;
        }> = [];
        for (const p of normalizedPages) {
          const prev = existingPageByNum.get(p.pageNumber);
          if (!prev) {
            pagesToCreate.push({ ...p, bookId: targetBookId });
            continue;
          }
          if (
            prev.english !== p.english ||
            prev.farsi !== p.farsi ||
            prev.type !== p.type ||
            prev.meta !== p.meta
          ) {
            await tx.bookPage.update({
              where: { bookId_pageNumber: { bookId: targetBookId, pageNumber: p.pageNumber } },
              data: {
                english: p.english,
                farsi: p.farsi,
                type: p.type,
                meta: p.meta,
              },
            });
          }
        }
        if (pagesToCreate.length > 0) {
          await tx.bookPage.createMany({ data: pagesToCreate, skipDuplicates: true });
        }
      },
      { maxWait: 10_000, timeout: 60_000 },
    );

    console.log(`[Sync] Book ${data.slug} synced to Prisma successfully (${operation}).`);
    revalidateBook(data.slug, prismaAuthor.slug);
    if (existingBook && existingBook.slug !== data.slug) {
      revalidateBook(existingBook.slug);
    }
  } catch (err) {
    console.error(`[Sync Error] Failed to sync Book ${doc.slug || doc.id} to Prisma:`, err);
    if (options?.throwOnError) {
      throw err;
    }
  }
}

/**
 * Deletes a Book in Prisma when deleted in Payload.
 */
export async function deleteBookFromPrisma(
  input:
    | string
    | number
    | {
        id?: string | number;
        slug?: string;
        title?: string;
      },
) {
  if (isDbOffline()) return;
  const id = typeof input === 'object' ? String(input.id ?? '') : String(input);
  const slug = typeof input === 'object' ? input.slug?.trim() : undefined;
  const title = typeof input === 'object' ? input.title?.trim() : undefined;
  try {
    const orFilters: Array<{ id?: string; slug?: string; title?: string }> = [];
    if (id) orFilters.push({ id }, { slug: id });
    if (slug) orFilters.push({ slug });
    if (title) orFilters.push({ title });
    if (orFilters.length === 0) return;

    const existing = await db.book.findFirst({
      where: { OR: orFilters },
      include: { author: { select: { slug: true } } },
    });
    if (existing) {
      await db.book.delete({
        where: { id: existing.id },
      });
      console.log(`[Sync] Book ${existing.slug} deleted from Prisma.`);
      revalidateBook(existing.slug, existing.author?.slug);
    } else {
      console.warn(
        `[Sync] Book not found in Prisma for delete (payload id=${id}, slug=${slug || 'n/a'}).`,
      );
    }
  } catch (err) {
    console.error(`[Sync Error] Failed to delete Book ID ${id} from Prisma:`, err);
  }
}

async function resolveBlogAuthorId(doc: any): Promise<string> {
  const authorDoc = doc.author && typeof doc.author === 'object' ? doc.author : null;

  if (authorDoc?.email) {
    const userRow = await db.user.findUnique({
      where: { email: authorDoc.email },
      select: { id: true },
    });
    if (userRow) return userRow.id;
  } else if (typeof doc.author === 'string' && doc.author) {
    const userById = await db.user.findUnique({
      where: { id: doc.author },
      select: { id: true },
    });
    if (userById) return userById.id;
  }

  const defaultUser = await db.user.findFirst({
    where: { role: { in: ['OWNER', 'ADMIN'] } },
    select: { id: true },
  });
  if (defaultUser) return defaultUser.id;

  const anyUser = await db.user.findFirst({ select: { id: true } });
  if (anyUser) return anyUser.id;

  const editorial = await db.user.create({
    data: {
      email: 'editorial@bookzi.ir',
      name: 'Bookzi Editorial',
      role: 'ADMIN',
    },
    select: { id: true },
  });
  return editorial.id;
}

export function extractBlogContent(doc: any): string {
  if (doc.content && typeof doc.content === 'object' && doc.content.root) {
    return lexicalToMarkdown(doc.content);
  }
  return lexicalToMarkdown(String(doc.content || ''));
}

export function mapBlogPostPayloadToPrisma(doc: any, authorId: string, textContent: string) {
  const coverDoc = doc.cover && typeof doc.cover === 'object' ? doc.cover : null;
  const slug = doc.slug?.trim() || String(doc.id || `post-${Date.now()}`);
  const title = doc.title?.trim() || 'پیش‌نویس بدون عنوان';

  return {
    slug,
    title,
    excerpt: doc.excerpt || '',
    content: textContent || '',
    coverUrl: coverDoc?.url || '',
    coverBlurhash: coverDoc?.blurhash || '',
    tags: JSON.stringify(Array.isArray(doc.tags) ? doc.tags : []),
    authorId,
    published: doc._status === 'published' || doc.published === true,
    publishedAt: doc.publishedAt ? new Date(doc.publishedAt) : null,
    viewCount: Number(doc.viewCount) || 0,
  };
}

/**
 * Syncs a BlogPost document from Payload CMS to Prisma's BlogPost table.
 */
export async function syncBlogPostToPrisma(doc: any, operation: 'create' | 'update') {
  if (isDbOffline()) return;
  try {
    // Archived (trashed) docs must disappear from the public Prisma-backed site.
    if (doc?.deletedAt) {
      await deleteBlogPostFromPrisma(doc.id);
      return;
    }
    if (!doc.title && !doc.slug) {
      console.log(
        `[Sync] BlogPost ID ${doc.id} has no title/slug yet; skipping Prisma sync until populated.`,
      );
      return;
    }

    const prismaAuthorId = await resolveBlogAuthorId(doc);
    if (!prismaAuthorId) {
      console.error(
        `[Sync Error] No user available in Prisma to assign as author of BlogPost ${doc.slug || doc.id}.`,
      );
      return;
    }

    const textContent = extractBlogContent(doc);
    const data = mapBlogPostPayloadToPrisma(doc, prismaAuthorId, textContent);

    await db.blogPost.upsert({
      where: { id: String(doc.id) },
      update: data,
      create: {
        id: String(doc.id),
        ...data,
      },
    });
    console.log(`[Sync] BlogPost ${data.slug} synced to Prisma successfully (${operation}).`);
    revalidateBlog(data.slug);
  } catch (err) {
    console.error(`[Sync Error] Failed to sync BlogPost ${doc.slug || doc.id} to Prisma:`, err);
  }
}

/**
 * Deletes a BlogPost in Prisma when deleted in Payload.
 */
export async function deleteBlogPostFromPrisma(id: string | number) {
  if (isDbOffline()) return;
  try {
    const existing = await db.blogPost.findUnique({
      where: { id: String(id) },
      select: { slug: true },
    });
    if (!existing) return;
    await db.blogPost.deleteMany({ where: { id: String(id) } });
    console.log(`[Sync] BlogPost ID ${id} deleted from Prisma.`);
    revalidateBlog(existing.slug);
  } catch (err) {
    console.error(`[Sync Error] Failed to delete BlogPost ID ${id} from Prisma:`, err);
  }
}

/**
 * Syncs a Quote document from Payload CMS to Prisma's Quote table.
 */
export async function syncQuoteToPrisma(doc: any, operation: 'create' | 'update') {
  if (isDbOffline()) return;
  try {
    // Archived (trashed) docs must disappear from the public Prisma-backed site.
    if (doc?.deletedAt) {
      await deleteQuoteFromPrisma(doc.id);
      return;
    }
    if (!doc.text && !doc.slug) {
      console.log(`[Sync] Quote ID ${doc.id} is empty; skipping Prisma sync until populated.`);
      return;
    }

    const data = {
      slug: doc.slug?.trim() || String(doc.id || `quote-${Date.now()}`),
      text: doc.text?.trim() || '',
      textFa: doc.textFa || '',
      bookSlug: doc.bookSlug || '',
      bookTitle: doc.bookTitle || '',
      bookAuthor: doc.bookAuthor || '',
      pageNumber: Number(doc.pageNumber) || 1,
      themes: JSON.stringify(doc.themes || []),
      length: doc.length || 'متوسط',
      displayOrder: Number(doc.displayOrder) || 0,
      isActive: doc.isActive !== false,
    };

    await db.quote.upsert({
      where: { id: String(doc.id) },
      update: data,
      create: {
        id: String(doc.id),
        ...data,
      },
    });
    console.log(`[Sync] Quote ${data.slug} synced to Prisma successfully (${operation}).`);
    revalidateQuotes();
  } catch (err) {
    console.error(`[Sync Error] Failed to sync Quote ${doc.slug || doc.id} to Prisma:`, err);
  }
}

/**
 * Deletes a Quote in Prisma when deleted in Payload.
 */
export async function deleteQuoteFromPrisma(id: string | number) {
  if (isDbOffline()) return;
  try {
    const existing = await db.quote.findUnique({
      where: { id: String(id) },
      select: { id: true },
    });
    if (!existing) return;
    await db.quote.deleteMany({ where: { id: String(id) } });
    console.log(`[Sync] Quote ID ${id} deleted from Prisma.`);
    revalidateQuotes();
  } catch (err) {
    console.error(`[Sync Error] Failed to delete Quote ID ${id} from Prisma:`, err);
  }
}

/**
 * Archives all active (non-trashed) books of a trashed author so they vanish
 * from the public site together with the author.
 */
export async function archiveBooksByAuthor(authorDoc: any, req?: any) {
  try {
    const authorId = authorDoc?.id;
    if (!authorId || !authorDoc?.deletedAt) return;
    if (!req?.payload) return;
    const { docs } = await req.payload.find({
      collection: 'books',
      where: { author: { equals: authorId } },
      limit: 500,
      depth: 0,
      req,
    });
    for (const book of docs) {
      if (!book || (book as any).deletedAt) continue;
      await req.payload.update({
        collection: 'books',
        id: book.id,
        data: { deletedAt: authorDoc.deletedAt },
        depth: 0,
        req,
        overrideAccess: true,
      });
    }
  } catch (err) {
    console.error('[Sync Error] Failed to archive books for author:', err);
  }
}
