'use client'

import React, { useMemo, useState } from 'react'
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  RotateCcw,
  Sparkles,
  X,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { formatFaNumber } from '@/lib/admin-helpers'
import {
  buildSmartFieldPrompt,
  type FieldCheckOverrides,
  type SmartPromptFieldDef,
} from '@/lib/smart-field-prompt'
import { cn } from '@/lib/utils'

export interface SmartDialogPromptBarProps {
  entityLabel: string
  fields: SmartPromptFieldDef[]
  overrides: FieldCheckOverrides
  onResetOverrides: () => void
  onApplyJson: (rawJson: string) => void
  extraContext?: string
  placeholder?: string
  feedback?: { type: 'success' | 'error'; text: string } | null
  onClearFeedback?: () => void
}

export const SmartDialogPromptBar: React.FC<SmartDialogPromptBarProps> = ({
  entityLabel,
  fields,
  overrides,
  onResetOverrides,
  onApplyJson,
  extraContext,
  placeholder = '{ ... }',
  feedback,
  onClearFeedback,
}) => {
  const [showPreview, setShowPreview] = useState(false)
  const [pasteOpen, setPasteOpen] = useState(false)
  const [jsonInput, setJsonInput] = useState('')
  const [copied, setCopied] = useState(false)

  const built = useMemo(
    () =>
      buildSmartFieldPrompt({
        entityLabel,
        fields,
        overrides,
        extraContext,
      }),
    [entityLabel, extraContext, fields, overrides],
  )

  const handleCopy = async () => {
    if (!built.prompt) return
    try {
      await navigator.clipboard.writeText(built.prompt)
      setCopied(true)
      setTimeout(() => setCopied(false), 1800)
    } catch {
      setShowPreview(true)
    }
  }

  const handleApply = () => {
    if (!jsonInput.trim()) return
    onApplyJson(jsonInput)
    setJsonInput('')
    setPasteOpen(false)
  }

  return (
    <div className="space-y-2">
      <div className="rounded-xl border border-border/70 bg-muted/25 px-3.5 py-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs">
            <Sparkles className="h-3.5 w-3.5 shrink-0 text-primary" />
            <span className="font-semibold text-foreground">پرامپت هوشمند</span>
            <span className="text-[11px] text-muted-foreground tabular-nums">
              {built.activeCount > 0
                ? `${formatFaNumber(built.activeCount)} فیلد انتخاب شده${
                    built.replaceCount > 0 ? ` (${formatFaNumber(built.replaceCount)} بازنویسی)` : ''
                  }${built.factCheckCount > 0 ? ` + ${formatFaNumber(built.factCheckCount)} فکت‌چک` : ''}`
                : built.factCheckCount > 0
                  ? `آماده فکت‌چک (${formatFaNumber(built.factCheckCount)} فیلد)`
                  : 'فیلدی وارد نشده است'}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1">
            {Object.keys(overrides).length > 0 && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={onResetOverrides}
                className="h-7 gap-1 rounded-lg px-2 text-[11px] text-muted-foreground"
              >
                <RotateCcw className="h-3 w-3" />
                خودکار
              </Button>
            )}
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={!built.prompt}
              onClick={() => setShowPreview((prev) => !prev)}
              className="h-7 rounded-lg px-2 text-[11px]"
            >
              {showPreview ? 'مخفی' : 'مشاهده'}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={!built.prompt}
              onClick={() => void handleCopy()}
              className="h-7 gap-1.5 rounded-lg px-2.5 text-[11px] font-semibold"
            >
              {copied ? (
                <Check className="h-3 w-3 text-emerald-600 dark:text-emerald-400" />
              ) : (
                <Copy className="h-3 w-3" />
              )}
              {copied ? 'کپی شد' : built.activeCount === 0 && built.factCheckCount > 0 ? 'کپی پرامپت فکت‌چک' : 'کپی پرامپت'}
            </Button>
            <Button
              type="button"
              variant={pasteOpen ? 'secondary' : 'ghost'}
              size="sm"
              onClick={() => setPasteOpen((prev) => !prev)}
              className="h-7 gap-1 rounded-lg px-2.5 text-[11px]"
            >
              اعمال JSON
              {pasteOpen ? (
                <ChevronUp className="h-3 w-3" />
              ) : (
                <ChevronDown className="h-3 w-3" />
              )}
            </Button>
          </div>
        </div>

        {showPreview && built.prompt && (
          <pre className="mt-2.5 max-h-44 overflow-y-auto whitespace-pre-wrap rounded-lg bg-background/80 p-3 text-[11px] leading-6 text-foreground">
            {built.prompt}
          </pre>
        )}

        {pasteOpen && (
          <div className="mt-2.5 space-y-2 border-t border-border/60 pt-2.5">
            <Textarea
              dir="ltr"
              rows={4}
              value={jsonInput}
              onChange={(e) => setJsonInput(e.target.value)}
              placeholder={placeholder}
              className="rounded-lg bg-background font-mono text-xs"
            />
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setJsonInput('')}
                className="h-7 rounded-lg text-[11px]"
              >
                پاک کردن
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={!jsonInput.trim()}
                onClick={handleApply}
                className="h-7 rounded-lg px-3.5 text-[11px] font-semibold"
              >
                اعمال روی فرم
              </Button>
            </div>
          </div>
        )}
      </div>

      {feedback && (
        <div
          role="alert"
          className={cn(
            'flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-[11px] font-medium',
            feedback.type === 'success'
              ? 'border-emerald-500/35 bg-emerald-500/10 text-foreground'
              : 'border-destructive/40 bg-destructive/10 text-foreground',
          )}
        >
          <span className="flex items-center gap-1.5">
            {feedback.type === 'success' ? (
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
            ) : (
              <AlertCircle className="h-3.5 w-3.5 shrink-0 text-destructive" />
            )}
            {feedback.text}
          </span>
          {onClearFeedback && (
            <button
              type="button"
              aria-label="بستن پیام"
              onClick={onClearFeedback}
              className="text-muted-foreground hover:text-foreground"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      )}
    </div>
  )
}
