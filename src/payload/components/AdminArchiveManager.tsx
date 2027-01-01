'use client'

import React, { useCallback, useEffect, useState } from 'react'
import { AlertCircle, Archive, CheckCircle2, Loader2, RefreshCw, RotateCcw, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import {
  listArchiveAdminAction,
  permanentlyDeleteArchivedAdminAction,
  restoreArchivedAdminAction,
  type AdminArchiveEntity,
  type AdminArchiveItem,
} from './cms-crud-actions'

export interface AdminArchiveManagerProps {
  onDataChanged: () => Promise<void> | void
  onNotify: (type: 'success' | 'error', text: string) => void
}

function formatDeletedAt(value: string): string {
  try {
    return new Intl.DateTimeFormat('fa-IR', {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date(value))
  } catch {
    return value
  }
}

const ENTITY_STYLES: Record<AdminArchiveEntity, string> = {
  books: 'border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-300',
  authors: 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300',
  quotes: 'border-violet-500/30 bg-violet-500/10 text-violet-700 dark:text-violet-300',
  blogPosts: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
}

export const AdminArchiveManager: React.FC<AdminArchiveManagerProps> = ({
  onDataChanged,
  onNotify,
}) => {
  const [items, setItems] = useState<AdminArchiveItem[]>([])
  const [loading, setLoading] = useState(true)
  const [busyKey, setBusyKey] = useState<string | null>(null)
  const [confirmKey, setConfirmKey] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const list = await listArchiveAdminAction()
      setItems(list)
    } catch (err: any) {
      setError(err?.message || 'خطا در دریافت آرشیو.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const handleRestore = async (item: AdminArchiveItem) => {
    setBusyKey(item.key)
    try {
      const res = await restoreArchivedAdminAction(item.entity, item.id)
      if (!res.success) {
        onNotify('error', res.message)
        return
      }
      setConfirmKey(null)
      onNotify('success', res.message)
      await Promise.all([load(), Promise.resolve(onDataChanged())])
    } finally {
      setBusyKey(null)
    }
  }

  const handlePermanentDelete = async (item: AdminArchiveItem) => {
    if (confirmKey !== item.key) {
      setConfirmKey(item.key)
      return
    }
    setBusyKey(item.key)
    try {
      const res = await permanentlyDeleteArchivedAdminAction(item.entity, item.id)
      if (!res.success) {
        onNotify('error', res.message)
        return
      }
      setConfirmKey(null)
      onNotify('success', res.message)
      await Promise.all([load(), Promise.resolve(onDataChanged())])
    } finally {
      setBusyKey(null)
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-extrabold tracking-tight text-foreground">
            <Archive className="h-5 w-5 text-muted-foreground" />
            آرشیو
          </h1>
          <p className="mt-1 text-xs text-muted-foreground bz-tabular">
            {items.length > 0
              ? `${items.length} مورد در آرشیو است. موارد آرشیوی در سایت و بخش‌های اصلی نمایش داده نمی‌شوند.`
              : 'هر چیزی که از بخش‌های کتاب‌ها، نویسندگان، نقل‌قول‌ها یا مقالات حذف کنید ابتدا به آرشیو منتقل می‌شود.'}
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => void load()}
          disabled={loading}
          className="h-9 gap-1.5 rounded-lg text-xs"
        >
          <RefreshCw className={cn('h-3.5 w-3.5', loading && 'animate-spin')} />
          <span>تازه‌سازی</span>
        </Button>
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-xs text-foreground">
          <AlertCircle className="h-4 w-4 shrink-0 text-destructive" />
          <span>{error}</span>
        </div>
      )}

      <div className="overflow-hidden rounded-xl border border-border/70 bg-card">
        {loading ? (
          <div className="flex items-center justify-center gap-2 px-5 py-14 text-xs text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" />
            <span>در حال بارگذاری آرشیو...</span>
          </div>
        ) : items.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 px-5 py-16 text-center">
            <CheckCircle2 className="h-6 w-6 text-emerald-600 dark:text-emerald-400" />
            <p className="text-sm font-semibold text-foreground">آرشیو خالی است</p>
            <p className="text-xs text-muted-foreground">
              موردی برای بازگردانی یا حذف دائمی وجود ندارد.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-border/50">
            {items.map((item) => {
              const isBusy = busyKey === item.key
              const isConfirming = confirmKey === item.key
              return (
                <div
                  key={item.key}
                  className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 transition-colors hover:bg-muted/25"
                >
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <span
                      className={cn(
                        'inline-flex shrink-0 items-center rounded-md border px-2 py-0.5 text-[10px] font-semibold',
                        ENTITY_STYLES[item.entity],
                      )}
                    >
                      {item.entityLabel}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold text-foreground">{item.title}</p>
                      <p className="mt-0.5 truncate text-[11px] text-muted-foreground bz-tabular">
                        حذف‌شده در {formatDeletedAt(item.deletedAt)}
                        {item.subtitle ? ` · ${item.subtitle}` : ''}
                      </p>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={isBusy}
                      onClick={() => void handleRestore(item)}
                      className="h-8 gap-1.5 rounded-lg px-3 text-[11px] font-medium"
                    >
                      {isBusy && !isConfirming ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <RotateCcw className="h-3.5 w-3.5" />
                      )}
                      <span>بازگردانی</span>
                    </Button>
                    <Button
                      type="button"
                      variant={isConfirming ? 'destructive' : 'ghost'}
                      size="sm"
                      disabled={isBusy}
                      onClick={() => void handlePermanentDelete(item)}
                      onBlur={() => {
                        if (isConfirming && !isBusy) setConfirmKey(null)
                      }}
                      className={cn(
                        'h-8 gap-1.5 rounded-lg px-3 text-[11px] font-medium',
                        !isConfirming &&
                          'text-destructive hover:bg-destructive/10 hover:text-destructive',
                      )}
                    >
                      {isBusy && isConfirming ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Trash2 className="h-3.5 w-3.5" />
                      )}
                      <span>{isConfirming ? 'حذف برای همیشه؟' : 'حذف دائمی'}</span>
                    </Button>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
