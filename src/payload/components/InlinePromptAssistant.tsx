'use client'

import React, { useMemo, useRef, useState } from 'react'
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  Loader2,
  Sparkles,
  Square,
  Upload,
} from 'lucide-react'
import { ALL_AI_PROMPTS, type AIPromptDefinition } from '@/payload/prompts/ai-prompts'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { stripJsonFences, validateImportedJson } from '@/lib/admin-helpers'
import { cn } from '@/lib/utils'

export interface DirectImportResult {
  success: boolean
  message: string
  details?: string
  bookSlug?: string
}

export interface InlinePromptAssistantProps {
  /** Prompt IDs from src/payload/prompts/ai-prompts.ts relevant to THIS section only */
  promptIds: string[]
  /** Label shown on the collapsible bar */
  title: string
  /** Concise helper line */
  description?: string
  /** Extra context appended to the copied prompt (e.g., active book title/slug) */
  contextSuffix?: string
  /** Open expanded by default (useful inside focused dialogs or dedicated steps) */
  defaultOpen?: boolean
  /** Compact visual mode for embedding inside dialogs */
  compact?: boolean
  /** Populate the surrounding form fields from parsed JSON */
  onApplyToForm?: (parsed: any, promptId: string) => string | void
  /** Label for the form-fill button */
  applyLabel?: string
  /** Directly import the raw JSON into the database via server action */
  onDirectImport?: (rawJson: string, promptId: string) => Promise<DirectImportResult>
  /** Label for the direct-import button */
  importLabel?: string
  /** Optional callback when an imported book should open in the reader/editor */
  onOpenImportedBook?: (bookSlug: string) => void
}

export const InlinePromptAssistant: React.FC<InlinePromptAssistantProps> = ({
  promptIds,
  title,
  description,
  contextSuffix,
  defaultOpen = false,
  compact = false,
  onApplyToForm,
  applyLabel = 'پر کردن فیلدهای فرم',
  onDirectImport,
  importLabel = 'ثبت مستقیم در سیستم',
  onOpenImportedBook,
}) => {
  const prompts = useMemo<AIPromptDefinition[]>(() => {
    const matched = promptIds
      .map((id) => ALL_AI_PROMPTS.find((p) => p.id === id))
      .filter((p): p is AIPromptDefinition => Boolean(p))
    return matched.length > 0 ? matched : [ALL_AI_PROMPTS[0]]
  }, [promptIds])

  const [open, setOpen] = useState(defaultOpen)
  const [activePromptId, setActivePromptId] = useState<string>(prompts[0].id)
  const [copiedKey, setCopiedKey] = useState<'prompt' | 'sample' | null>(null)
  const [showPromptText, setShowPromptText] = useState(false)
  const [jsonInput, setJsonInput] = useState('')
  const [busy, setBusy] = useState(false)
  const geminiAbortRef = useRef<AbortController | null>(null)
  const [draggingJson, setDraggingJson] = useState(false)
  const [result, setResult] = useState<DirectImportResult | null>(null)
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  const activePrompt = useMemo(
    () => prompts.find((p) => p.id === activePromptId) || prompts[0],
    [activePromptId, prompts],
  )

  const finalPromptText = useMemo(() => {
    if (!contextSuffix?.trim()) return activePrompt.systemPrompt
    return `${activePrompt.systemPrompt}\n\n---\n${contextSuffix.trim()}`
  }, [activePrompt.systemPrompt, contextSuffix])

  const validation = useMemo(
    () => (jsonInput.trim() ? validateImportedJson(activePrompt.id, jsonInput) : null),
    [activePrompt.id, jsonInput],
  )

  const copyText = async (text: string, key: 'prompt' | 'sample') => {
    try {
      await navigator.clipboard.writeText(text)
      setCopiedKey(key)
      setTimeout(() => setCopiedKey(null), 1800)
    } catch {
      // Clipboard unavailable
    }
  }

  const downloadPrompt = () => {
    const content = `${finalPromptText}\n\n--- نمونه خروجی JSON ---\n${JSON.stringify(
      activePrompt.sampleJson,
      null,
      2,
    )}`
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `bookzi-prompt-${activePrompt.id}.txt`
    link.click()
    URL.revokeObjectURL(url)
  }

  const readJsonFile = (file: File) => {
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setJsonInput(reader.result)
        setResult(null)
        setOpen(true)
      }
    }
    reader.readAsText(file, 'utf-8')
  }

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    readJsonFile(file)
    e.target.value = ''
  }

  const handleApplyToForm = () => {
    if (!onApplyToForm || !validation?.valid) return
    try {
      const parsed = JSON.parse(stripJsonFences(jsonInput))
      const msg = onApplyToForm(parsed, activePrompt.id)
      setResult({
        success: true,
        message: msg || 'اطلاعات در فیلدهای فرم قرار گرفت. می‌توانید پیش از ذخیره بازبینی کنید.',
      })
    } catch (err: any) {
      setResult({
        success: false,
        message: err?.message || 'خواندن داده‌های JSON ناموفق بود.',
      })
    }
  }

  const handleDirectImport = async () => {
    if (!onDirectImport || !validation?.valid || busy) return
    setBusy(true)
    setResult(null)
    try {
      const res = await onDirectImport(jsonInput, activePrompt.id)
      setResult(res)
      if (res.success) {
        setJsonInput('')
      }
    } catch (err: any) {
      setResult({
        success: false,
        message: err?.message || 'خطا در ثبت اطلاعات.',
      })
    } finally {
      setBusy(false)
    }
  }

  const handleGeminiAutomate = async () => {
    if (busy) {
      geminiAbortRef.current?.abort()
      geminiAbortRef.current = null
      setBusy(false)
      setResult({ success: false, message: 'اجرای Gemini Web متوقف شد.' })
      return
    }
    const controller = new AbortController()
    geminiAbortRef.current = controller
    setBusy(true)
    setResult(null)
    try {
      const res = await fetch('/api/admin/gemini-automate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({ prompt: finalPromptText, model: 'Helium', timeoutSec: 0 }),
      })
      const data = await res.json()
      if (!res.ok) {
        throw new Error(data.details || data.error || 'خطا در اجرای Gemini Web')
      }
      const rawOutput = String(data.raw || '')
      setJsonInput(rawOutput)
      if (data.validJson && data.data) {
        if (onApplyToForm) {
          const msg = onApplyToForm(data.data, activePrompt.id)
          setResult({
            success: true,
            message: msg || 'پاسخ Gemini Web دریافت شد و فیلدهای فرم خودکار پر شدند.',
          })
        } else if (onDirectImport) {
          const importRes = await onDirectImport(rawOutput, activePrompt.id)
          setResult(importRes)
          if (importRes.success) setJsonInput('')
        } else {
          setResult({
            success: true,
            message: 'پاسخ JSON از Gemini Web دریافت شد و در کادر زیر قرار گرفت.',
          })
        }
      } else {
        setResult({
          success: false,
          message: 'پاسخ دریافت شد اما JSON معتبر نبود؛ در کادر زیر قرار گرفت.',
        })
      }
    } catch (err: any) {
      if (err?.name === 'AbortError') return
      setResult({
        success: false,
        message: err?.message || 'خطا در ارتباط با Gemini Web.',
      })
    } finally {
      if (geminiAbortRef.current === controller) {
        geminiAbortRef.current = null
      }
      setBusy(false)
    }
  }

  return (
    <div
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) {
          e.preventDefault()
          setDraggingJson(true)
        }
      }}
      onDragLeave={() => setDraggingJson(false)}
      onDrop={(e) => {
        const file = e.dataTransfer.files?.[0]
        if (file) {
          e.preventDefault()
          setDraggingJson(false)
          readJsonFile(file)
        }
      }}
      className={cn(
        'rounded-xl border transition-colors',
        draggingJson
          ? 'border-primary bg-primary/8'
          : 'border-border/60 bg-muted/25',
        compact ? 'px-3 py-2' : 'px-4 py-2.5',
      )}
    >
      {/* Top bar — 1-click Copy Prompt works even when collapsed */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setOpen((prev) => !prev)}
          aria-expanded={open}
          className="flex min-w-0 flex-1 items-center gap-2 rounded-lg text-right focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
        >
          <Sparkles className="h-3.5 w-3.5 shrink-0 text-primary" />
          <span className="truncate text-xs font-semibold text-foreground">{title}</span>
        </button>

        <div className="flex shrink-0 items-center gap-1.5">
          <Button
            type="button"
            variant={busy ? 'destructive' : 'outline'}
            size="sm"
            onClick={() => void handleGeminiAutomate()}
            className="h-7 gap-1.5 rounded-lg px-2.5 text-[11px] font-medium"
          >
            {busy ? (
              <Square className="h-3 w-3 fill-current" />
            ) : (
              <Sparkles className="h-3 w-3 text-primary" />
            )}
            <span>{busy ? 'توقف' : 'اجرا با Gemini Web'}</span>
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void copyText(finalPromptText, 'prompt')}
            className="h-7 gap-1.5 rounded-lg bg-card px-2.5 text-[11px] font-medium"
          >
            {copiedKey === 'prompt' ? (
              <Check className="h-3 w-3 text-emerald-600 dark:text-emerald-400" />
            ) : (
              <Copy className="h-3 w-3" />
            )}
            <span>{copiedKey === 'prompt' ? 'کپی شد' : 'کپی پرامپت'}</span>
          </Button>
          <Button
            type="button"
            variant={open ? 'secondary' : 'ghost'}
            size="sm"
            onClick={() => setOpen((prev) => !prev)}
            className="h-7 gap-1 rounded-lg px-2 text-[11px] font-medium"
          >
            <span>{open ? 'بستن' : 'JSON'}</span>
            {open ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          </Button>
        </div>
      </div>

      {/* Expandable body */}
      {open && (
        <div className="mt-3 space-y-3 border-t border-border/60 pt-3">
          {/* Prompt switch only when this section owns more than one prompt */}
          {prompts.length > 1 && (
            <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-border/60 bg-background p-1">
              {prompts.map((p) => {
                const active = p.id === activePrompt.id
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      setActivePromptId(p.id)
                      setResult(null)
                    }}
                    className={cn(
                      'flex-1 rounded-md px-3 py-1.5 text-[11px] font-medium whitespace-nowrap transition-colors',
                      active
                        ? 'bg-primary text-primary-foreground shadow-sm font-semibold'
                        : 'text-muted-foreground hover:text-foreground',
                    )}
                  >
                    {p.title}
                  </button>
                )
              })}
            </div>
          )}

          {/* Contextual note + quick utilities */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <span className="text-muted-foreground">{activePrompt.titleFa}</span>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setShowPromptText((prev) => !prev)}
                className="rounded-md px-2 py-1 font-medium text-primary hover:bg-primary/10"
              >
                {showPromptText ? 'مخفی کردن متن پرامپت' : 'مشاهده متن پرامپت'}
              </button>
              <button
                type="button"
                onClick={handleGeminiAutomate}
                disabled={busy}
                className="inline-flex items-center gap-1 rounded-md border border-border/80 bg-background px-2 py-1 font-medium text-foreground hover:bg-muted disabled:opacity-50"
              >
                {busy ? <Loader2 className="h-3 w-3 animate-spin" /> : <Sparkles className="h-3 w-3" />}
                اجرا با Gemini Web
              </button>
              <button
                type="button"
                onClick={downloadPrompt}
                className="inline-flex items-center gap-1 rounded-md px-2 py-1 font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <Download className="h-3 w-3" />
                دانلود
              </button>
              <button
                type="button"
                onClick={() => {
                  setJsonInput(JSON.stringify(activePrompt.sampleJson, null, 2))
                  setResult(null)
                }}
                className="rounded-md px-2 py-1 font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                درج نمونه
              </button>
              <button
                type="button"
                onClick={() => void copyText(JSON.stringify(activePrompt.sampleJson, null, 2), 'sample')}
                className="rounded-md px-2 py-1 font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                {copiedKey === 'sample' ? 'نمونه کپی شد' : 'کپی نمونه'}
              </button>
            </div>
          </div>

          {showPromptText && (
            <div className="max-h-52 overflow-y-auto whitespace-pre-wrap rounded-lg border border-border/60 bg-card p-3 text-xs leading-6 text-foreground">
              {finalPromptText}
            </div>
          )}

          {/* Paste / Upload JSON */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor={`bz-inline-json-${activePrompt.id}`}
                className="text-[11px] font-medium text-muted-foreground"
              >
                خروجی JSON را اینجا جای‌گذاری کنید یا فایل آن را بارگذاری نمایید:
              </label>
              <div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".json,.txt"
                  onChange={handleFileUpload}
                  className="hidden"
                  aria-label="بارگذاری فایل JSON"
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => fileInputRef.current?.click()}
                  className="h-7 gap-1 rounded-lg bg-card px-2.5 text-[11px]"
                >
                  <Upload className="h-3 w-3" />
                  بارگذاری فایل
                </Button>
              </div>
            </div>

            <Textarea
              id={`bz-inline-json-${activePrompt.id}`}
              dir="ltr"
              rows={compact ? 5 : 6}
              value={jsonInput}
              onChange={(e) => {
                setJsonInput(e.target.value)
                setResult(null)
              }}
              onPaste={(e) => {
                const pasted = e.clipboardData?.getData('text') || ''
                if (!pasted.trim()) return
                const cleaned = stripJsonFences(pasted)
                const check = validateImportedJson(activePrompt.id, cleaned)
                if (!check.valid) return
                e.preventDefault()
                setJsonInput(pasted)
                setResult(null)
                if (onApplyToForm) {
                  try {
                    const parsed = JSON.parse(cleaned)
                    const msg = onApplyToForm(parsed, activePrompt.id)
                    setResult({
                      success: true,
                      message:
                        msg ||
                        'JSON به‌محض پیست خوانده شد و در فیلدهای فرم قرار گرفت.',
                    })
                  } catch (err: any) {
                    setResult({
                      success: false,
                      message: err?.message || 'خواندن داده‌های JSON ناموفق بود.',
                    })
                  }
                } else if (onDirectImport && !busy) {
                  setBusy(true)
                  void onDirectImport(pasted, activePrompt.id)
                    .then((res) => {
                      setResult(res)
                      if (res.success) setJsonInput('')
                    })
                    .catch((err: any) => {
                      setResult({
                        success: false,
                        message: err?.message || 'خطا در ثبت اطلاعات.',
                      })
                    })
                    .finally(() => setBusy(false))
                }
              }}
              placeholder='{ ... }'
              className="rounded-lg bg-card font-mono text-xs leading-relaxed"
            />
          </div>

          {/* Live Validation */}
          {validation && (
            <div
              className={cn(
                'flex items-start gap-2 rounded-lg border px-3 py-2 text-[11px]',
                validation.valid
                  ? 'border-border/60 bg-card text-foreground'
                  : 'border-destructive/40 bg-destructive/10 text-destructive',
              )}
            >
              {validation.valid ? (
                <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
              ) : (
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-destructive" />
              )}
              <div className="min-w-0 flex-1 space-y-0.5">
                {validation.valid ? (
                  <>
                    <div className="flex flex-wrap items-center gap-1.5 font-semibold">
                      <span>ساختار معتبر</span>
                      {validation.summary.map((item, idx) => (
                        <span key={idx} className="font-normal text-muted-foreground">
                          · {item}
                        </span>
                      ))}
                    </div>
                    {validation.warnings.map((w, idx) => (
                      <p key={idx} className="text-amber-700 dark:text-amber-300">
                        توجه: {w}
                      </p>
                    ))}
                  </>
                ) : (
                  <span className="font-medium">{validation.error}</span>
                )}
              </div>
            </div>
          )}

          {/* Action buttons */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={!jsonInput}
              onClick={() => {
                setJsonInput('')
                setResult(null)
              }}
              className="h-8 rounded-lg px-2.5 text-[11px] text-muted-foreground hover:text-foreground"
            >
              پاک کردن
            </Button>

            <div className="flex flex-wrap items-center gap-2">
              {onApplyToForm && (
                <Button
                  type="button"
                  variant={onDirectImport ? 'outline' : 'default'}
                  size="sm"
                  disabled={!validation?.valid || busy}
                  onClick={handleApplyToForm}
                  className={cn(
                    'h-8 rounded-lg px-3 text-xs font-semibold',
                    onDirectImport && 'bg-card',
                  )}
                >
                  {applyLabel}
                </Button>
              )}
              {onDirectImport && (
                <Button
                  type="button"
                  size="sm"
                  disabled={!validation?.valid || busy}
                  onClick={() => void handleDirectImport()}
                  className="h-8 gap-1.5 rounded-lg px-3.5 text-xs font-semibold"
                >
                  {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  {busy ? 'در حال ثبت...' : importLabel}
                </Button>
              )}
            </div>
          </div>

          {/* Result notice */}
          {result && (
            <div
              role="status"
              className={cn(
                'flex flex-col gap-1.5 rounded-lg border px-3 py-2.5 text-xs',
                result.success
                  ? 'border-emerald-500/35 bg-emerald-500/10 text-foreground'
                  : 'border-destructive/40 bg-destructive/10 text-foreground',
              )}
            >
              <div className="flex flex-wrap items-center justify-between gap-2 font-semibold">
                <span className="flex items-center gap-1.5">
                  {result.success ? (
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                  ) : (
                    <AlertCircle className="h-4 w-4 shrink-0 text-destructive" />
                  )}
                  {result.message}
                </span>
                {result.success && result.bookSlug && onOpenImportedBook && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => onOpenImportedBook(result.bookSlug!)}
                    className="h-7 rounded-md bg-card px-2.5 text-[11px] font-semibold text-primary"
                  >
                    باز کردن در کتاب‌خوان
                  </Button>
                )}
              </div>
              {result.details && (
                <pre className="whitespace-pre-wrap text-[11px] leading-relaxed text-muted-foreground">
                  {result.details}
                </pre>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
