/**
 * src/lib/sentry-scrub.ts
 * ---------------------------------------------------------------
 * Shared GDPR / PII scrubber for Sentry events across browser,
 * Node.js server, and Edge runtimes.
 */

const EMAIL_RE = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g
const MAILTO_RE = /mailto:[^"'<\s]+/gi
const IPV4_RE = /\b(?:\d{1,3}\.){3}\d{1,3}\b/g
const IPV6_RE = /\b(?:[A-Fa-f0-9]{1,4}:){2,7}[A-Fa-f0-9]{1,4}\b/g

const SENSITIVE_PII_KEYS = new Set(['email', 'ip_address', 'ipaddress'])
const SENSITIVE_HEADER_KEYS = new Set([
  'cookie',
  'set-cookie',
  'authorization',
  'proxy-authorization',
  'x-forwarded-for',
  'x-real-ip',
  'x-api-key',
])

export function scrubString(s: string): string {
  return s
    .replace(EMAIL_RE, '[REDACTED:email]')
    .replace(MAILTO_RE, '[REDACTED:mailto]')
    .replace(IPV4_RE, '[REDACTED:ipv4]')
    .replace(IPV6_RE, '[REDACTED:ipv6]')
}

export function scrubValue(value: unknown): unknown {
  if (typeof value === 'string') return scrubString(value)
  if (Array.isArray(value)) return value.map(scrubValue)
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      const lower = k.toLowerCase()
      if (SENSITIVE_PII_KEYS.has(lower)) {
        out[k] = '[REDACTED]'
      } else if (SENSITIVE_HEADER_KEYS.has(lower)) {
        out[k] = '[REDACTED:header]'
      } else {
        out[k] = scrubValue(v)
      }
    }
    return out
  }
  return value
}

export interface ScrubbableEvent {
  request?: {
    url?: string
    headers?: Record<string, string>
    cookies?: Record<string, string>
  }
  user?: {
    email?: string | null
    ip_address?: string | null
  }
  breadcrumbs?: Array<{
    message?: string
    data?: Record<string, unknown>
  }>
  extra?: Record<string, unknown>
  contexts?: Record<string, unknown>
}

export function scrubSentryEvent<T extends ScrubbableEvent>(event: T | null | undefined): T | null {
  if (!event) return null

  if (event.request) {
    if (typeof event.request.url === 'string') {
      event.request.url = scrubString(event.request.url)
    }
    if (event.request.headers) {
      const scrubbed: Record<string, string> = {}
      for (const [k, v] of Object.entries(event.request.headers)) {
        if (SENSITIVE_HEADER_KEYS.has(k.toLowerCase())) {
          scrubbed[k] = '[REDACTED:header]'
        } else {
          scrubbed[k] = typeof v === 'string' ? scrubString(v) : '[REDACTED]'
        }
      }
      event.request.headers = scrubbed
    }
    if (event.request.cookies) {
      event.request.cookies = { '[REDACTED]': 'cookies' }
    }
  }

  if (event.user) {
    if (event.user.email) event.user.email = '[REDACTED]'
    if (event.user.ip_address) event.user.ip_address = '[REDACTED]'
  }

  if (Array.isArray(event.breadcrumbs)) {
    event.breadcrumbs = event.breadcrumbs.map((b) => ({
      ...b,
      message: b.message ? scrubString(b.message) : b.message,
      data: (b.data ? scrubValue(b.data) : b.data) as Record<string, unknown> | undefined,
    }))
  }

  if (event.extra) event.extra = scrubValue(event.extra) as Record<string, unknown>
  if (event.contexts) event.contexts = scrubValue(event.contexts) as typeof event.contexts

  return event
}
