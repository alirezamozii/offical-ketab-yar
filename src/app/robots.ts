import type { MetadataRoute } from 'next'
import { SITE } from '@/lib/site'

/**
 * robots.txt for Bookzi.
 *
 * Policy:
 *  - Allow public catalog, authors, quotes, blog, and reader routes by default.
 *  - Disallow private, per-user, auth, search, admin, and API routes.
 *  - Declare canonical host and dynamic /sitemap.xml.
 */

const SITE_URL = SITE.url

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: '*',
      allow: '/',
      disallow: [
        '/admin',
        '/admin/',
        '/api/',
        '/auth/',
        '/dashboard',
        '/profile',
        '/vocabulary',
        '/vocabulary/',
        '/search',
        '/onboarding',
        '/settings',
        '/goals',
        '/stats',
        '/achievements',
        '/collections',
      ],
    },
    sitemap: `${SITE_URL}/sitemap.xml`,
    host: SITE_URL,
  }
}
