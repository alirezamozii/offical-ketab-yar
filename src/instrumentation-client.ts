/**
 * src/instrumentation-client.ts
 * ---------------------------------------------------------------
 * Next.js client-side instrumentation hook — runs in the browser
 * before React hydration begins.
 *
 * This replaces the deprecated `sentry.client.config.ts` file per Next.js 15+ / 16
 * and `@sentry/nextjs` Turbopack compatibility:
 * https://nextjs.org/docs/app/api-reference/file-conventions/instrumentation-client
 *
 * Configuration highlights:
 *  • DSN comes from `NEXT_PUBLIC_SENTRY_DSN` (public, safe to expose — it
 *    only authorises sending events to your Sentry project).
 *  • Disabled entirely in dev (`NODE_ENV === 'development'`) so local
 *    exceptions don't pollute the Sentry project. Override with
 *    `NEXT_PUBLIC_SENTRY_ENABLED=1` if you need to test Sentry locally.
 *  • `tracesSampleRate: 0.1` in production — captures 10 % of performance
 *    transactions. Tune per-project; 10 % is a sensible default for a
 *    medium-traffic reader app.
 *  • `beforeSend` scrubs PII from event payloads:
 *      - email addresses (in any string field, request URL, breadcrumb)
 *      - IP addresses (in request headers + the `request.headers` bag)
 *      - user.email / user.ip_address are stripped before upload
 *    This keeps the deployment GDPR-friendly by default.
 *
 * Owner: Tests + Monitoring (R2-I).
 */
const SENTRY_DSN = process.env.NEXT_PUBLIC_SENTRY_DSN
const isProd = process.env.NODE_ENV === 'production'
const explicitlyEnabled = process.env.NEXT_PUBLIC_SENTRY_ENABLED === '1'

// Only initialize Sentry when a DSN is provided and in production (or explicitly enabled)
if (SENTRY_DSN && (isProd || explicitlyEnabled)) {
  Promise.all([import('@sentry/nextjs'), import('@/lib/sentry-scrub')]).then(
    ([Sentry, { scrubSentryEvent }]) => {
      Sentry.init({
        dsn: SENTRY_DSN,
        enabled: true,
        environment: process.env.NODE_ENV ?? 'production',

        // 10 % performance sample rate in prod. Dev is fully disabled above so
        // this only affects production traffic. Tune per-project.
        tracesSampleRate: isProd ? 0.1 : 1.0,

        // Capture 100 % of (slow) release-health sessions — these are tiny and
        // give us crash-free-session metrics for free.
        replaysSessionSampleRate: 0.0,
        replaysOnErrorSampleRate: 1.0,

        beforeSend(event) {
          return scrubSentryEvent(event)
        },

        // Ignore noisy, unactionable errors (browser extensions, network blips).
        ignoreErrors: [
          // Browser extensions inject scripts that throw on cross-origin frames.
          'top.GLOBALS',
          'ResizeObserver loop completed with undelivered notifications',
          // Random network errors that the user can't do anything about.
          'Network request failed',
          'Failed to fetch',
        ],
      })
    },
  )
}

export const onRouterTransitionStart = undefined
