'use client'

import React, { useRef, useState } from 'react'
import {
  Check,
  CheckCircle2,
  Copy,
  Download,
  Loader2,
  Plus,
  Sparkles,
  Square,
  Trash2,
  XCircle,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'

export interface GeminiQueueItem {
  id: string
  title: string
  prompt: string
  status: 'pending' | 'running' | 'done' | 'error'
  resultRaw?: string
  error?: string
}

export const GeminiQueuePanel: React.FC = () => {
  const [items, setItems] = useState<GeminiQueueItem[]>([])
  const [draftTitle, setDraftTitle] = useState('')
  const [draftPrompt, setDraftPrompt] = useState('')
  const [concurrency, setConcurrency] = useState(2)
  const [running, setRunning] = useState(false)
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const abortRef = useRef<AbortController | null>(null)

  const addItem = () => {
    const prompt = draftPrompt.trim()
    if (!prompt) return
    const id = `q-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
    setItems((prev) => [
      ...prev,
      {
        id,
        title: draftTitle.trim() || `کتاب / فصل ${prev.length + 1}`,
        prompt,
        status: 'pending',
      },
    ])
    setDraftTitle('')
    setDraftPrompt('')
  }

  const removeItem = (id: string) => {
    setItems((prev) => prev.filter((item) => item.id !== id))
  }

  const stopQueue = () => {
    abortRef.current?.abort()
    abortRef.current = null
    setRunning(false)
    setItems((prev) =>
      prev.map((it) => (it.status === 'running' ? { ...it, status: 'pending' } : it)),
    )
  }

  const startQueue = async () => {
    if (running) {
      stopQueue()
      return
    }
    const pendingItems = items.filter((it) => it.status === 'pending' || it.status === 'error')
    if (pendingItems.length === 0) return

    const controller = new AbortController()
    abortRef.current = controller
    setRunning(true)

    const queue = [...pendingItems]
    const workers = Array.from({ length: Math.min(concurrency, queue.length) }).map(async () => {
      while (queue.length > 0 && !controller.signal.aborted) {
        const current = queue.shift()
        if (!current) break
        setItems((prev) =>
          prev.map((it) => (it.id === current.id ? { ...it, status: 'running', error: undefined } : it)),
        )
        try {
          const res = await fetch('/api/admin/gemini-automate', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            signal: controller.signal,
            body: JSON.stringify({
              prompt: current.prompt,
              model: 'Helium',
              timeoutSec: 0,
            }),
          })
          const data = await res.json()
          if (!res.ok) {
            throw new Error(data.details || data.error || 'خطا در اجرای Gemini Web')
          }
          setItems((prev) =>
            prev.map((it) =>
              it.id === current.id
                ? { ...it, status: 'done', resultRaw: String(data.raw || '') }
                : it,
            ),
          )
        } catch (err: any) {
          if (err?.name === 'AbortError') return
          setItems((prev) =>
            prev.map((it) =>
              it.id === current.id
                ? { ...it, status: 'error', error: err?.message || 'خطا در ارتباط' }
                : it,
            ),
          )
        }
      }
    })

    await Promise.all(workers)
    if (abortRef.current === controller) {
      abortRef.current = null
    }
    setRunning(false)
  }

  const downloadItemJson = (item: GeminiQueueItem) => {
    if (!item.resultRaw) return
    const blob = new Blob([item.resultRaw], { type: 'application/json;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${item.title.replace(/[<>:"/\\|?*]+/g, '_').slice(0, 60)}.json`
    a.click()
    URL.revokeObjectURL(url)
  }

  const copyItemJson = async (item: GeminiQueueItem) => {
    if (!item.resultRaw) return
    await navigator.clipboard.writeText(item.resultRaw)
    setCopiedId(item.id)
    setTimeout(() => setCopiedId((prev) => (prev === item.id ? null : prev)), 1800)
  }

  const pendingCount = items.filter((it) => it.status === 'pending' || it.status === 'error').length
  const doneCount = items.filter((it) => it.status === 'done').length

  return (
    <div className="space-y-4 rounded-xl border border-border/80 bg-card/60 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-sm font-semibold text-foreground">
            صف موازی چندکتاب / چندفصل با Gemini Web
          </h4>
          <p className="text-xs text-muted-foreground">
            چند پرامپت را اضافه کنید؛ هر مورد بدون پریدن پنجره و در پس‌زمینه روی یک تب جدا اجرا می‌شود (موارد انجام‌شده رد می‌شوند).
          </p>
        </div>

        <div className="flex items-center gap-2">
          <select
            value={concurrency}
            onChange={(e) => setConcurrency(Number(e.target.value))}
            disabled={running}
            className="h-8 rounded-lg border border-input bg-background px-2 text-xs"
            aria-label="تعداد تب هم‌زمان"
          >
            <option value={1}>۱ تب هم‌زمان</option>
            <option value={2}>۲ تب هم‌زمان</option>
            <option value={3}>۳ تب هم‌زمان</option>
            <option value={4}>۴ تب هم‌زمان</option>
          </select>
          <Button
            type="button"
            variant={running ? 'destructive' : 'default'}
            size="sm"
            disabled={!running && pendingCount === 0}
            onClick={() => void startQueue()}
            className="h-8 gap-1.5 rounded-lg px-3 text-xs font-semibold"
          >
            {running ? (
              <Square className="h-3.5 w-3.5 fill-current" />
            ) : (
              <Sparkles className="h-3.5 w-3.5" />
            )}
            <span>{running ? 'توقف صف' : `شروع صف (${pendingCount})`}</span>
          </Button>
        </div>
      </div>

      <div className="grid gap-2 sm:grid-cols-[200px_1fr_auto]">
        <Input
          value={draftTitle}
          onChange={(e) => setDraftTitle(e.target.value)}
          placeholder="عنوان (مثلاً: Atomic Habits - Ch1)"
          className="h-9 bg-background text-xs"
        />
        <Textarea
          value={draftPrompt}
          onChange={(e) => setDraftPrompt(e.target.value)}
          rows={2}
          placeholder="متن کامل پرامپت این کتاب یا فصل..."
          className="min-h-[36px] bg-background text-xs"
        />
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={!draftPrompt.trim()}
          onClick={addItem}
          className="h-9 gap-1 self-start rounded-lg text-xs"
        >
          <Plus className="h-3.5 w-3.5" />
          افزودن
        </Button>
      </div>

      {items.length > 0 && (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[11px] text-muted-foreground">
            <span>
              {doneCount} از {items.length} انجام شده
            </span>
          </div>
          <div className="max-h-72 space-y-1.5 overflow-auto">
            {items.map((item) => (
              <div
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/70 bg-background px-3 py-2 text-xs"
              >
                <div className="flex min-w-0 items-center gap-2">
                  {item.status === 'running' && (
                    <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-primary" />
                  )}
                  {item.status === 'done' && (
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                  )}
                  {item.status === 'error' && (
                    <XCircle className="h-3.5 w-3.5 shrink-0 text-destructive" />
                  )}
                  {item.status === 'pending' && (
                    <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-muted-foreground/40" />
                  )}
                  <div className="min-w-0">
                    <div className="truncate font-medium">{item.title}</div>
                    {item.error && (
                      <div className="truncate text-[10px] text-destructive">{item.error}</div>
                    )}
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-1">
                  {item.status === 'done' && item.resultRaw && (
                    <>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => void copyItemJson(item)}
                        className="h-7 gap-1 px-2 text-[11px]"
                      >
                        {copiedId === item.id ? (
                          <Check className="h-3 w-3 text-emerald-600" />
                        ) : (
                          <Copy className="h-3 w-3" />
                        )}
                        کپی
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => downloadItemJson(item)}
                        className="h-7 gap-1 px-2 text-[11px]"
                      >
                        <Download className="h-3 w-3" />
                        JSON
                      </Button>
                    </>
                  )}
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={item.status === 'running'}
                    onClick={() => removeItem(item.id)}
                    className="h-7 px-1.5 text-muted-foreground hover:text-destructive"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
