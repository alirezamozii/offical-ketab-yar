import { getPayload } from 'payload'
import { isDbOffline, tripDbOffline } from '@/lib/db'

export class DbOfflineError extends Error {
  constructor(message = 'Database is offline; skipping Payload initialization') {
    super(message)
    this.name = 'DbOfflineError'
  }
}

function isPayloadConnectionError(err: unknown): boolean {
  if (!err) return false
  const code =
    typeof err === 'object' && 'code' in err ? String((err as { code?: unknown }).code ?? '') : ''
  const msg = err instanceof Error ? err.message : String(err)
  return (
    code === 'ECONNREFUSED' ||
    code === 'ENOTFOUND' ||
    code === 'ETIMEDOUT' ||
    msg.includes('ECONNREFUSED') ||
    msg.includes("Can't reach database server") ||
    msg.includes('cannot connect to Postgres')
  )
}

export const getPayloadClient = async () => {
  if (isDbOffline()) {
    throw new DbOfflineError()
  }

  const { default: config } = await import('@/payload.config')
  const initPromise = getPayload({ config })

  // Prevent Node UnhandledPromiseRejectionWarning if Payload's internal
  // singleton init promise rejects asynchronously or races across callers.
  initPromise.catch(() => {})

  try {
    return await initPromise
  } catch (err) {
    if (isPayloadConnectionError(err)) {
      tripDbOffline(30000)
    }
    throw err
  }
}
