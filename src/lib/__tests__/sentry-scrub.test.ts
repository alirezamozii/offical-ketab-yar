import { describe, it, expect } from 'vitest'
import { scrubSentryEvent, scrubString, scrubValue } from '@/lib/sentry-scrub'

describe('sentry PII & header scrubber', () => {
  it('redacts emails, mailto links, IPv4, and IPv6 strings', () => {
    expect(scrubString('contact user@example.com from 192.168.1.42')).toBe(
      'contact [REDACTED:email] from [REDACTED:ipv4]',
    )
    expect(scrubString('mailto:secret@test.org')).toBe('[REDACTED:mailto]')
    expect(scrubString('ipv6 2001:0db8:85a3:0000:0000:8a2e:0370:7334')).toBe(
      'ipv6 [REDACTED:ipv6]',
    )
  })

  it('redacts sensitive request headers case-insensitively and preserves benign ones', () => {
    const scrubbed = scrubSentryEvent({
      request: {
        url: 'https://bookzi.ir/profile?email=alice@example.com',
        headers: {
          Cookie: 'next-auth.session-token=secret-jwt-value',
          authorization: 'Bearer super-secret-token',
          'X-Forwarded-For': '203.0.113.9',
          accept: 'application/json',
        },
        cookies: { session: 'abc' },
      },
      user: {
        email: 'alice@example.com',
        ip_address: '10.0.0.1',
      },
    })

    expect(scrubbed?.request?.url).toBe('https://bookzi.ir/profile?email=[REDACTED:email]')
    expect(scrubbed?.request?.headers).toEqual({
      Cookie: '[REDACTED:header]',
      authorization: '[REDACTED:header]',
      'X-Forwarded-For': '[REDACTED:header]',
      accept: 'application/json',
    })
    expect(scrubbed?.request?.cookies).toEqual({ '[REDACTED]': 'cookies' })
    expect(scrubbed?.user).toEqual({
      email: '[REDACTED]',
      ip_address: '[REDACTED]',
    })
  })

  it('deep-scrubs nested extra payloads and breadcrumbs', () => {
    const out = scrubValue({
      nested: {
        email: 'x@y.com',
        Authorization: 'Bearer abc',
        note: 'client 127.0.0.1 failed',
      },
    })
    expect(out).toEqual({
      nested: {
        email: '[REDACTED]',
        Authorization: '[REDACTED:header]',
        note: 'client [REDACTED:ipv4] failed',
      },
    })
  })
})
