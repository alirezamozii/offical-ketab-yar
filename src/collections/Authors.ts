/**
 * src/collections/Authors.ts
 * ---------------------------------------------------------------
 * Payload collection for authors with full Persian localization
 * and automated slug generation.
 * ---------------------------------------------------------------
 */

import type { CollectionConfig } from 'payload'
import { slugify } from '../lib/utils'
import { canDeleteContent } from '../payload/access'

export const authorsCollection: CollectionConfig = {
  slug: 'authors',
  // Deleting moves an author to the Archive (trash) instead of erasing it.
  trash: true,
  labels: {
    singular: 'نویسنده',
    plural: 'نویسندگان',
  },
  admin: {
    useAsTitle: 'name',
    defaultColumns: ['name', 'nameFa', 'era', 'featured'],
    group: 'محتوای کتابخانه',
    description: 'مدیریت مشخصات، زندگی‌نامه و آثار نویسندگان',
  },
  access: {
    read: () => true,
    create: ({ req: { user } }) => Boolean(user),
    update: ({ req: { user } }) => Boolean(user),
    delete: ({ req: { user } }) => canDeleteContent(user),
  },
  fields: [
    {
      name: 'name',
      label: 'نام انگلیسی نویسنده',
      type: 'text',
      required: true,
      admin: { description: 'نام رسمی و لاتین نویسنده (مانند: Jane Austen)' },
    },
    {
      name: 'nameFa',
      label: 'نام فارسی نویسنده',
      type: 'text',
      admin: { description: 'نام نویسنده با خط فارسی (مانند: جین آستین)' },
    },
    {
      name: 'slug',
      label: 'شناسه یکتا (Slug)',
      type: 'text',
      unique: true,
      admin: {
        position: 'sidebar',
        description: 'شناسه در URL (در صورت خالی گذاشتن، خودکار از نام تولید می‌شود)',
      },
    },
    {
      name: 'bio',
      label: 'بیوگرافی کوتاه انگلیسی',
      type: 'textarea',
      admin: { description: 'خلاصه معرفی نویسنده به زبان انگلیسی' },
    },
    {
      name: 'bioFa',
      label: 'بیوگرافی کوتاه فارسی',
      type: 'textarea',
      admin: { description: 'خلاصه معرفی نویسنده به زبان فارسی' },
    },
    {
      name: 'photo',
      label: 'تصویر پرتره نویسنده',
      type: 'upload',
      relationTo: 'media',
    },
    {
      name: 'birthYear',
      label: 'سال تولد (میلادی)',
      type: 'number',
      admin: { position: 'sidebar', description: 'مثال: 1812' },
    },
    {
      name: 'deathYear',
      label: 'سال وفات (میلادی)',
      type: 'number',
      admin: { position: 'sidebar', description: 'مثال: 1870 (برای نویسندگان در قید حیات خالی بگذارید)' },
    },
    {
      name: 'nationality',
      label: 'ملیت به انگلیسی',
      type: 'text',
      admin: { description: 'مثال: British, American, French' },
    },
    {
      name: 'nationalityFa',
      label: 'ملیت به فارسی',
      type: 'text',
      admin: { description: 'مثال: بریتانیایی، آمریکایی، فرانسوی' },
    },
    {
      name: 'era',
      label: 'دوره ادبی (Era)',
      type: 'select',
      defaultValue: 'Modern',
      options: [
        { label: 'دوران آگوستین (Augustan)', value: 'Augustan' },
        { label: 'دوران رمانتیک (Romantic)', value: 'Romantic' },
        { label: 'دوران ویکتوریایی (Victorian)', value: 'Victorian' },
        { label: 'دوران ادواردی (Edwardian)', value: 'Edwardian' },
        { label: 'دوران مدرن (Modern)', value: 'Modern' },
        { label: 'دوران پسا‌مدرن (Postmodern)', value: 'Postmodern' },
      ],
      admin: { position: 'sidebar' },
    },
    {
      name: 'eraFa',
      label: 'نام فارسی دوره ادبی',
      type: 'text',
      admin: { description: 'مثال: عصر ویکتوریا، قرن بیستم' },
    },
    {
      name: 'notableWorks',
      label: 'آثار برجسته (عناوین انگلیسی)',
      type: 'text',
      hasMany: true,
      admin: { description: 'عناوین مهم‌ترین آثار نویسنده (با فشردن Enter جدا کنید)' },
    },
    {
      name: 'featured',
      label: 'نویسنده برگزیده (نمایش در ویترین)',
      type: 'checkbox',
      defaultValue: false,
      admin: { position: 'sidebar' },
    },
    {
      name: 'biography',
      label: 'زندگی‌نامه کامل انگلیسی',
      type: 'textarea',
      admin: { description: 'متن تفصیلی زندگی‌نامه به زبان انگلیسی (پشتیبانی از Markdown)' },
    },
    {
      name: 'biographyFa',
      label: 'زندگی‌نامه کامل فارسی',
      type: 'textarea',
      admin: { description: 'متن تفصیلی زندگی‌نامه به زبان فارسی (پشتیبانی از Markdown)' },
    },
    {
      name: 'tags',
      label: 'برچسب‌های سبک و موضوع',
      type: 'text',
      hasMany: true,
      admin: { description: 'مانند: رمان کلاسیک، ادبیات داستانی، طنز اجتماعی' },
    },
    {
      name: 'website',
      label: 'آدرس وب‌سایت رسمی',
      type: 'text',
      admin: { description: 'اختیاری (مثال: https://author-website.com)' },
    },
    {
      name: 'wikipedia',
      label: 'لینک صفحه ویکی‌پدیا',
      type: 'text',
      admin: { description: 'اختیاری (مثال: https://en.wikipedia.org/wiki/...)' },
    },
  ],
  hooks: {
    beforeValidate: [
      ({ data }) => {
        if (data && (!data.slug || typeof data.slug !== 'string' || data.slug.trim() === '')) {
          const source = data.name || data.nameFa || 'author'
          data.slug = slugify(source)
        }
        return data
      },
    ],
    afterChange: [
      async ({ doc, operation, req }) => {
        const { archiveBooksByAuthor, syncAuthorToPrisma } = await import('../payload/sync')
        // When an author is moved to the archive, archive their active books too
        // so nothing stays visible on the site referencing a hidden author.
        if (doc.deletedAt) {
          await archiveBooksByAuthor(doc, req)
        }
        await syncAuthorToPrisma(doc, operation)
        return doc
      },
    ],
    beforeDelete: [
      async ({ id, req }) => {
        // Books.author is required, so the database FK (ON DELETE SET NULL)
        // cannot null it out. Block deletion with a clear message instead of
        // surfacing a raw constraint error.
        const { totalDocs } = await req.payload.count({
          collection: 'books',
          where: { author: { equals: id } },
          req,
        })
        if (totalDocs > 0) {
          throw new Error(
            `این نویسنده به ${totalDocs} کتاب متصل است. برای حذف نویسنده، ابتدا کتاب‌های او را حذف یا به نویسنده دیگری منتقل کنید.`,
          )
        }
      },
    ],
    afterDelete: [
      async ({ id, doc }) => {
        const { deleteAuthorFromPrisma } = await import('../payload/sync')
        await deleteAuthorFromPrisma({
          id,
          slug: (doc as { slug?: string } | undefined)?.slug,
          name: (doc as { name?: string } | undefined)?.name,
        })
      },
    ],
  },
}
