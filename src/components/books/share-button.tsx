'use client'

import { Button } from '@/components/ui/button'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import { Check, Link2, Share2, Send, Twitter } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'

interface ShareButtonProps {
  bookSlug: string
  bookTitle: string
}

export function ShareButton({ bookSlug, bookTitle }: ShareButtonProps) {
  const [open, setOpen] = useState(false)
  const [copied, setCopied] = useState(false)
  const copyTimerRef = useRef<number | null>(null)

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current)
      }
    }
  }, [])

  const url =
    typeof window !== 'undefined'
      ? `${window.location.origin}/books/${bookSlug}`
      : `/books/${bookSlug}`
  const text = `در حال خواندن «${bookTitle}» در بوکزی — مطالعه دوزبانه با هوش مصنوعی`
  const twitterHref = `https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}&url=${encodeURIComponent(url)}`
  const telegramHref = `https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(text)}`

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
      toast.success('لینک کپی شد')
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current)
      }
      copyTimerRef.current = window.setTimeout(() => setCopied(false), 2000)
    } catch {
      toast.error('کپی ناموفق بود')
    }
  }

  /**
   * Native share sheet on mobile / Safari / Chrome Android. Falls back to
   * opening the popover on desktop browsers that don't implement the Web
   * Share API.
   */
  async function nativeShare() {
    if (
      typeof navigator !== 'undefined' &&
      typeof navigator.share === 'function'
    ) {
      try {
        await navigator.share({ title: bookTitle, text, url })
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return
        setOpen(true)
      }
    } else {
      setOpen(true)
    }
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          size="lg"
          className="h-11 w-11 shrink-0 gap-2 rounded-xl border-border bg-card px-0 text-xs font-bold text-foreground shadow-sm transition-colors hover:border-gold-500/60 hover:bg-accent dark:border-border/90 dark:bg-[#231c15] dark:hover:bg-[#2e251c] sm:w-auto sm:px-4 sm:text-sm"
          aria-label="اشتراک‌گذاری کتاب"
          onClick={(e) => {
            e.preventDefault()
            nativeShare()
          }}
        >
          <Share2 className="h-4 w-4 shrink-0 text-gold-600 dark:text-gold-400" />
          <span className="hidden sm:inline">اشتراک‌گذاری</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-56 p-3">
        <p className="mb-2 px-1 text-xs font-semibold text-muted-foreground">
          اشتراک‌گذاری کتاب
        </p>
        <div className="space-y-1">
          <a
            href={twitterHref}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => setOpen(false)}
            className="flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-sm transition-colors hover:bg-accent"
          >
            <Twitter className="h-4 w-4 text-gold-500" />
            توییتر
          </a>
          <a
            href={telegramHref}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => setOpen(false)}
            className="flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-sm transition-colors hover:bg-accent"
          >
            <Send className="h-4 w-4 text-gold-500" />
            تلگرام
          </a>
          <button
            type="button"
            onClick={copyLink}
            className="flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-sm transition-colors hover:bg-accent"
          >
            {copied ? (
              <Check className="h-4 w-4 text-emerald-500" />
            ) : (
              <Link2 className="h-4 w-4 text-muted-foreground" />
            )}
            {copied ? 'کپی شد!' : 'کپی لینک'}
          </button>
        </div>
      </PopoverContent>
    </Popover>
  )
}
