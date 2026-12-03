/**
 * sentry.server.config.ts
 * ---------------------------------------------------------------
 * Sentry Node.js (server runtime) initialisation.
 *
 * Loaded from `src/instrumentation.ts` ONLY when `process.env.NEXT_RUNTIME === 'nodejs'`.
 * Next.js evaluates the instrumentation hook ONCE at boot, before any
 * request is served — so this is the right place to install server-side
 * error monitoring.
 *
 * Configuration mirrors the client side:
 *  • DSN from `SENTRY_DSN` (server-side env var, NOT exposed to the browser).
 *  • Disabled in dev unless explicitly enabled.
 *  • `tracesSampleRate: 0.1` for production performance sampling.
 *  • `beforeSend` scrubs PII (emails, IPs, cookies, auth headers) from
 *    outbound events so the deployment stays GDPR-compliant by default.
 *
 * Owner: Tests + Monitoring (R2-I).
 */
import * as Sentry from '@sentry/nextjs'
import { scrubSentryEvent } from './src/lib/sentry-scrub'

const SENTRY_DSN = process.env.SENTRY_DSN
const isProd = process.env.NODE_ENV === 'production'
const explicitlyEnabled = process.env.SENTRY_ENABLED === '1'

Sentry.init({
  dsn: SENTRY_DSN,
  enabled: isProd || explicitlyEnabled,
  environment: process.env.NODE_ENV ?? 'production',

  tracesSampleRate: isProd ? 0.1 : 1.0,

  // Server-side: capture 100 % of errors (volume is low; we want full coverage).
  // Keep performance traces at 10 %.
  beforeSend(event) {
    return scrubSentryEvent(event)
  },

  ignoreErrors: [
    'ResizeObserver loop completed with undelivered notifications',
    'Network request failed',
  ],
})
