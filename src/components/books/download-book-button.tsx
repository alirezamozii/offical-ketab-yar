'use client'

import { Button } from '@/components/ui/button'
import { isBookFullyCached, prefetchBook, verifyBookCachedOffline } from '@/lib/book-prefetcher'
import { CheckCircle2, Download, Loader2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { toPersianDigits } from '@/lib/typography'

interface DownloadBookButtonProps {
  slug: string
  title: string
  pageCount: number
}

export function DownloadBookButton({ slug, title, pageCount }: DownloadBookButtonProps) {
  const [cached, setCached] = useState(false)
  const [downloading, setDownloading] = useState(false)
  const [progress, setProgress] = useState(0)
  const aliveRef = useRef(true)

  useEffect(() => {
    aliveRef.current = true
    setCached(isBookFullyCached(slug))
    void verifyBookCachedOffline(slug).then((ok) => {
      if (aliveRef.current) setCached(ok)
    })
    return () => {
      aliveRef.current = false
    }
  }, [slug])

  const handleDownload = async () => {
    if (downloading || cached) return
    setDownloading(true)
    setProgress(0)

    try {
      await prefetchBook(slug, title, pageCount, (p) => {
        if (aliveRef.current) setProgress(p)
      })
      if (!aliveRef.current) return
      setCached(true)
      toast.success('کتاب با موفقیت دانلود شد!', {
        description: 'اکنون می‌توانید این کتاب را به‌صورت کاملاً آفلاین مطالعه کنید.',
      })
    } catch {
      if (!aliveRef.current) return
      toast.error('دانلود ناموفق بود', {
        description: 'لطفاً اتصال خود را بررسی کرده و دوباره تلاش کنید.',
      })
    } finally {
      if (aliveRef.current) setDownloading(false)
    }
  }

  if (cached) {
    return (
      <Button
        variant="outline"
        size="lg"
        className="h-11 cursor-default gap-2 rounded-xl border-emerald-500/50 bg-emerald-50 px-3.5 text-xs font-bold text-emerald-800 shadow-sm hover:bg-emerald-50 disabled:opacity-100 dark:border-emerald-400/50 dark:bg-[#0f2922] dark:text-emerald-300 dark:hover:bg-[#0f2922] sm:px-4 sm:text-sm"
        disabled
      >
        <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
        <span className="truncate">آماده آفلاین</span>
      </Button>
    )
  }

  return (
    <Button
      variant="outline"
      size="lg"
      onClick={handleDownload}
      disabled={downloading}
      className="h-11 gap-2 rounded-xl border-border bg-card px-3.5 text-xs font-bold text-foreground shadow-sm transition-colors hover:border-gold-500/60 hover:bg-accent disabled:opacity-100 dark:border-border/90 dark:bg-[#231c15] dark:hover:bg-[#2e251c] sm:px-4 sm:text-sm"
    >
      {downloading ? (
        <>
          <Loader2 className="h-4 w-4 shrink-0 animate-spin text-gold-600 dark:text-gold-400" />
          <span className="tabular-nums">{toPersianDigits(progress)}٪</span>
        </>
      ) : (
        <>
          <Download className="h-4 w-4 shrink-0 text-gold-600 dark:text-gold-400" />
          <span>دانلود آفلاین</span>
        </>
      )}
    </Button>
  )
}
