/**
 * sentry.edge.config.ts
 * ---------------------------------------------------------------
 * Sentry Edge-runtime initialisation.
 *
 * Loaded from `src/instrumentation.ts` ONLY when `process.env.NEXT_RUNTIME === 'edge'`
 * (i.e. middleware + any route handler with `export const runtime = 'edge'`).
 *
 * The Edge runtime uses the same browser-style Sentry SDK as the client
 * (because it's V8 isolates, not Node), so the configuration mirrors the
 * client config — but reads the SERVER-side `SENTRY_DSN` env var (Edge
 * runtime has access to server-only env vars, unlike the browser).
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

  beforeSend(event) {
    return scrubSentryEvent(event)
  },

  ignoreErrors: [
    'ResizeObserver loop completed with undelivered notifications',
    'Network request failed',
  ],
})
