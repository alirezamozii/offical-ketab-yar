'use client'

import React, { useRef, useState } from 'react'
import { ImageIcon, Loader2, Trash2, UploadCloud } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

export interface AdminImageUploaderProps {
  /** Current image preview URL */
  imageUrl?: string
  /** Label shown above or beside the control */
  label: string
  /** Short helper hint */
  hint?: string
  /** Alt text saved with the uploaded media document */
  alt?: string
  /** Visual style: circular avatar preview, compact button bar only, or cover thumbnail */
  variant?: 'avatar' | 'compact'
  /** Fallback text/initials shown inside avatar when no image is set */
  fallbackInitial?: string
  /** Called after successful upload with Payload media ID and URL */
  onUploaded: (result: { id: string; url: string; blurhash?: string }) => void
  /** Called when the user removes the current image */
  onRemove: () => void
  className?: string
}

const ACCEPT_ATTR = 'image/jpeg,image/png,image/webp,image/avif,image/gif'

export const AdminImageUploader: React.FC<AdminImageUploaderProps> = ({
  imageUrl,
  label,
  hint,
  alt,
  variant = 'avatar',
  fallbackInitial,
  onUploaded,
  onRemove,
  className,
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null)
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [imgFailed, setImgFailed] = useState(false)

  const handleFile = async (file: File) => {
    setUploading(true)
    setError(null)
    setImgFailed(false)
    try {
      const formData = new FormData()
      formData.append('file', file)
      if (alt?.trim()) formData.append('alt', alt.trim())

      const res = await fetch('/api/admin/media', {
        method: 'POST',
        body: formData,
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || !data?.id || !data?.url) {
        throw new Error(data?.error || 'آپلود تصویر ناموفق بود.')
      }
      onUploaded({
        id: String(data.id),
        url: String(data.url),
        blurhash: typeof data.blurhash === 'string' ? data.blurhash : undefined,
      })
    } catch (err: any) {
      setError(err?.message || 'خطا در آپلود تصویر.')
    } finally {
      setUploading(false)
    }
  }

  const hasPreview = Boolean(imageUrl && !imgFailed)

  if (variant === 'compact') {
    return (
      <div className={cn('space-y-1.5', className)}>
        <input
          ref={inputRef}
          type="file"
          accept={ACCEPT_ATTR}
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0]
            if (f) void handleFile(f)
            e.target.value = ''
          }}
        />
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={uploading}
            onClick={() => inputRef.current?.click()}
            className="h-8 flex-1 gap-1.5 rounded-lg text-xs"
          >
            {uploading ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <UploadCloud className="h-3.5 w-3.5" />
            )}
            {uploading ? 'در حال آپلود...' : hasPreview ? 'تغییر تصویر جلد' : label}
          </Button>
          {hasPreview && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              disabled={uploading}
              aria-label="حذف تصویر"
              title="حذف تصویر"
              onClick={() => {
                setError(null)
                setImgFailed(false)
                onRemove()
              }}
              className="h-8 w-8 rounded-lg text-destructive hover:bg-destructive/10 hover:text-destructive"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          )}
        </div>
        {hint && !error && <p className="text-[11px] text-muted-foreground">{hint}</p>}
        {error && (
          <p role="alert" className="text-[11px] font-medium text-destructive">
            {error}
          </p>
        )}
      </div>
    )
  }

  return (
    <div
      className={cn(
        'flex flex-wrap items-center gap-4 rounded-xl border border-border/70 bg-muted/20 p-3.5',
        className,
      )}
    >
      <input
        ref={inputRef}
        type="file"
        accept={ACCEPT_ATTR}
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0]
          if (f) void handleFile(f)
          e.target.value = ''
        }}
      />

      {hasPreview ? (
        <img
          src={imageUrl}
          alt={alt || label}
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="h-16 w-16 shrink-0 rounded-full border-2 border-primary/30 object-cover shadow-sm"
        />
      ) : (
        <div
          aria-hidden="true"
          className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full border border-dashed border-border bg-muted/60 text-lg font-bold text-muted-foreground"
        >
          {fallbackInitial?.trim() ? (
            fallbackInitial.trim().slice(0, 1)
          ) : (
            <ImageIcon className="h-6 w-6 opacity-60" />
          )}
        </div>
      )}

      <div className="min-w-0 flex-1 space-y-1.5">
        <div className="text-xs font-semibold text-foreground">{label}</div>
        {hint && <p className="text-[11px] text-muted-foreground">{hint}</p>}
        <div className="flex flex-wrap items-center gap-2 pt-0.5">
          <Button
            type="button"
            variant={hasPreview ? 'outline' : 'secondary'}
            size="sm"
            disabled={uploading}
            onClick={() => inputRef.current?.click()}
            className="h-8 gap-1.5 rounded-lg text-xs"
          >
            {uploading ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <UploadCloud className="h-3.5 w-3.5" />
            )}
            {uploading ? 'در حال آپلود...' : hasPreview ? 'تغییر تصویر' : 'انتخاب و آپلود تصویر'}
          </Button>
          {hasPreview && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={uploading}
              onClick={() => {
                setError(null)
                setImgFailed(false)
                onRemove()
              }}
              className="h-8 gap-1 rounded-lg px-2.5 text-xs text-destructive hover:bg-destructive/10 hover:text-destructive"
            >
              <Trash2 className="h-3.5 w-3.5" />
              حذف
            </Button>
          )}
        </div>
        {error && (
          <p role="alert" className="text-[11px] font-medium text-destructive">
            {error}
          </p>
        )}
      </div>
    </div>
  )
}
