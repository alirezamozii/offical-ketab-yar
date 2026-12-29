/**
 * src/payload.config.ts
 * ---------------------------------------------------------------
 * Payload CMS configuration — Hybrid architecture.
 *
 * Prisma owns user data (auth, sessions, stats, reading progress).
 * Payload owns content data (books, authors, blog posts, quotes).
 *
 * Both Prisma and Payload share the same Postgres database via
 * DATABASE_URL. Payload uses @payloadcms/db-postgres adapter.
 *
 * Owner: Phase 2 R-PL.1
 * ---------------------------------------------------------------
 */

import crypto from 'node:crypto';
import { buildConfig } from 'payload';
import { lexicalEditor } from '@payloadcms/richtext-lexical';
import { postgresAdapter } from '@payloadcms/db-postgres';
import { en } from '@payloadcms/translations/languages/en';
import { fa } from '@payloadcms/translations/languages/fa';
import sharp from 'sharp';
import { booksCollection } from './collections/Books';
import { authorsCollection } from './collections/Authors';
import { blogPostsCollection } from './collections/BlogPosts';
import { quotesCollection } from './collections/Quotes';
import { mediaCollection } from './collections/Media';
import { UsersCollection } from './collections/Users';

function resolvePayloadSecret(): string {
  const configured = process.env.PAYLOAD_SECRET || process.env.NEXTAUTH_SECRET;
  if (configured && configured.length >= 16) {
    return configured;
  }
  const isBuildPhase = process.env.NEXT_PHASE === 'phase-production-build';
  if (process.env.NODE_ENV === 'production' && !isBuildPhase && process.env.DATABASE_URL) {
    console.warn(
      '[Payload] PAYLOAD_SECRET is not set; using an ephemeral secret. Set PAYLOAD_SECRET (min 16 chars) for persistent sessions.',
    );
  }
  // Ephemeral random secret when PAYLOAD_SECRET is not configured
  return crypto.randomBytes(32).toString('hex');
}

const payloadSecret = resolvePayloadSecret();

export default buildConfig({
  sharp,
  // Admin panel — mounted at /admin (Payload's default)
  admin: {
    user: UsersCollection.slug,
    meta: {
      titleSuffix: '· مدیریت بوکزی',
    },
    components: {
      views: {
        dashboard: {
          Component: '@/payload/components/Dashboard#Dashboard',
        },
      },
      afterNavLinks: ['@/payload/components/QuickPanelNavLinks#QuickPanelNavLinks'],
    },
    disable: false,
    livePreview: {
      breakpoints: [
        { label: 'موبایل', name: 'mobile', width: 375, height: 812 },
        { label: 'دسکتاپ', name: 'desktop', width: 1440, height: 900 },
      ],
    },
  },

  i18n: {
    fallbackLanguage: 'fa',
    supportedLanguages: {
      fa,
      en,
    },
  },

  // Collections — content types managed by Payload in logical workflow order
  collections: [
    authorsCollection,
    booksCollection,
    blogPostsCollection,
    quotesCollection,
    mediaCollection,
    UsersCollection,
  ],

  // Database — PostgreSQL shared with Prisma, isolated in the `payload` schema
  db: postgresAdapter({
    pool: {
      connectionString: process.env.DATABASE_URL,
    },
    schemaName: 'payload',
    push: process.env.PAYLOAD_DB_PUSH !== 'false',
  }),

  // Rich text editor — Lexical (Payload's default)
  editor: lexicalEditor(),

  // Secret — used for Payload's internal JWT auth
  secret: payloadSecret,

  onInit: async (payload) => {
    try {
      const adminEmail = (process.env.OWNER_EMAIL || '').trim();
      const adminPass = process.env.ADMIN_BOOTSTRAP_PASSWORD || '';

      if (!adminEmail || !adminPass) {
        return;
      }

      const users = await payload.find({
        collection: 'users',
        where: {
          email: {
            equals: adminEmail,
          },
        },
      });
      if (users.totalDocs === 0) {
        await payload.create({
          collection: 'users',
          data: {
            email: adminEmail,
            password: adminPass,
            name: process.env.OWNER_NAME || 'Owner',
            role: 'owner',
          },
        });
        payload.logger.info(`[Payload onInit] Successfully created owner account: ${adminEmail}`);
      } else {
        const user = users.docs[0];
        await payload.update({
          collection: 'users',
          id: user.id,
          data: {
            password: adminPass,
            role: 'owner',
          },
        });
        payload.logger.info(`[Payload onInit] Verified/updated owner credentials: ${adminEmail}`);
      }
    } catch (err) {
      payload.logger.error(`[Payload onInit Error] Could not bootstrap admin: ${err}`);
    }
  },

  // Typescript — generate types automatically
  typescript: {
    outputFile: 'src/payload-types.ts',
  },
});
