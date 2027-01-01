/**
 * Client helper for the background Gemini Web automation endpoint.
 *
 * - POST returns a job id immediately; we poll until done.
 * - Transient network errors / server restarts are retried automatically, and
 *   if the dev server lost the in-memory job we transparently restart it.
 * - AbortSignal still cancels cleanly (user pressed "توقف").
 */
export interface GeminiAutomationRequest {
  prompt: string
  model?: string
  timeoutSec?: number
  imageUrls?: string[]
  tabId?: string
  preferAdjacentTab?: boolean
  adminUrl?: string
}

export interface GeminiAutomationResult {
  success?: boolean
  validJson?: boolean
  data?: unknown
  raw?: string
  tabId?: string | null
}

function abortError(): DOMException {
  return new DOMException('Aborted', 'AbortError')
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(abortError())
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort)
      resolve()
    }, ms)
    const onAbort = () => {
      clearTimeout(timer)
      reject(abortError())
    }
    signal?.addEventListener('abort', onAbort, { once: true })
  })
}

function isAbort(err: unknown): boolean {
  return (
    (err instanceof DOMException && err.name === 'AbortError') ||
    (err instanceof Error && err.name === 'AbortError')
  )
}

function isNetworkError(err: unknown): boolean {
  if (err instanceof TypeError) return true
  if (err instanceof Error && /failed to fetch|networkerror|load failed|network request failed/i.test(err.message)) {
    return true
  }
  return false
}

async function fetchWithRetry(
  input: RequestInfo | URL,
  init: RequestInit,
  signal: AbortSignal | undefined,
  retries = 5,
): Promise<Response> {
  let lastErr: unknown
  for (let attempt = 0; attempt <= retries; attempt++) {
    if (signal?.aborted) throw abortError()
    try {
      return await fetch(input, { ...init, signal })
    } catch (err) {
      if (isAbort(err)) throw err
      if (!isNetworkError(err) || attempt === retries) {
        lastErr = err
        break
      }
      lastErr = err
      // Small backoff so a dev-server restart has time to come back.
      await sleep(Math.min(1000 * (attempt + 1), 4000), signal)
    }
  }
  if (isNetworkError(lastErr)) {
    throw new Error(
      'ارتباط با سرور قطع شد. لطفاً بررسی کنید سرور در حال اجرا باشد و دوباره تلاش کنید.',
    )
  }
  throw lastErr
}

function parseErrorMessage(data: any, fallback: string): string {
  if (data && typeof data.details === 'string' && data.details.trim()) return data.details.trim()
  if (data && typeof data.error === 'string' && data.error.trim()) return data.error.trim()
  return fallback
}

/**
 * Run the Gemini Web automation and resolve with the same payload shape the old
 * synchronous endpoint returned (`raw`, `data`, `validJson`, `tabId`).
 */
export async function runGeminiAutomation(
  request: GeminiAutomationRequest,
  options: {
    signal?: AbortSignal
    onStatus?: (status: string) => void
  } = {},
): Promise<GeminiAutomationResult> {
  const { signal, onStatus } = options
  const maxRestarts = 2
  let restarts = 0

  for (;;) {
    if (signal?.aborted) throw abortError()
    onStatus?.(restarts > 0 ? 'reconnecting' : 'starting')

    const startRes = await fetchWithRetry(
      '/api/admin/gemini-automate',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(request),
        cache: 'no-store',
      },
      signal,
    )

    let startData: any = {}
    try {
      startData = await startRes.json()
    } catch {
      startData = {}
    }

    if (!startRes.ok) {
      throw new Error(parseErrorMessage(startData, 'خطا در شروع اجرای Gemini Web'))
    }

    // Backwards compatibility: if an older server answers synchronously.
    if (startData && startData.raw !== undefined) {
      return startData as GeminiAutomationResult
    }

    const jobId = String(startData?.jobId || '')
    if (!jobId) {
      throw new Error('شناسه‌ی کار Gemini Web دریافت نشد.')
    }

    onStatus?.('running')

    let lostJob = false
    let pollNetworkFailures = 0

    for (;;) {
      await sleep(1500, signal)

      let pollRes: Response
      try {
        pollRes = await fetch(`/api/admin/gemini-automate?jobId=${encodeURIComponent(jobId)}`, {
          method: 'GET',
          cache: 'no-store',
          signal,
        })
        pollNetworkFailures = 0
      } catch (err) {
        if (isAbort(err)) throw err
        if (!isNetworkError(err)) throw err
        pollNetworkFailures++
        if (pollNetworkFailures >= 5) {
          lostJob = true
          break
        }
        continue
      }

      let pollData: any = {}
      try {
        pollData = await pollRes.json()
      } catch {
        pollData = {}
      }

      if (pollRes.status === 404) {
        // Server restarted while the job was running — start it again.
        lostJob = true
        break
      }

      if (!pollRes.ok) {
        if (pollRes.status === 401) {
          throw new Error('نشست مدیریت منقضی شده است. لطفاً دوباره وارد شوید.')
        }
        throw new Error(parseErrorMessage(pollData, 'خطا در دریافت وضعیت Gemini Web'))
      }

      if (pollData?.status === 'done') {
        return pollData as GeminiAutomationResult
      }

      if (pollData?.status === 'error') {
        throw new Error(parseErrorMessage(pollData, 'خطا در اجرای اتوماسیون Gemini Web.'))
      }

      // Legacy synchronous payload without a status field.
      if (!pollData?.status && pollData?.raw !== undefined) {
        return pollData as GeminiAutomationResult
      }

      if (pollData?.tabId) {
        // Surface the tab id early so the caller can reuse it.
        onStatus?.('running')
      }
    }

    if (lostJob) {
      restarts++
      if (restarts > maxRestarts) {
        throw new Error(
          'ارتباط با سرور در حین ترجمه چند بار قطع شد. لطفاً سرور را بررسی کنید و دوباره تلاش کنید.',
        )
      }
      continue
    }
  }
}
