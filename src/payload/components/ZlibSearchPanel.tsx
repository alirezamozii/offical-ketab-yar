'use client'

import React, { useState } from 'react'
import {
  AlertCircle,
  Check,
  Copy,
  Download,
  ExternalLink,
  Loader2,
  Search,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

export type ZlibSource = 'all' | 'zlib' | 'ia' | 'libgen'
export type ConcreteSource = Exclude<ZlibSource, 'all'>

export interface ZlibBookResult {
  id: string
  hash?: string
  source?: ConcreteSource
  name: string
  authors?: string[]
  publisher?: string
  year?: string
  language?: string
  extension?: string
  size?: string
  pages?: string
  rating?: string
  quality?: string
  isbn_13?: string
  isbn_10?: string
  isbn?: string
  url?: string
  cover?: string
}

const SOURCE_LABELS: Record<ConcreteSource, string> = {
  zlib: 'Z-Lib',
  ia: 'IA',
  libgen: 'Libgen',
}

interface ZlibSearchPanelProps {
  onSelectFile: (file: File) => Promise<void> | void
  disabled?: boolean
}

function sanitizeCell(value: string | undefined): string {
  return (value || '').replace(/[\t\r\n]+/g, ' ').trim()
}

export const ZlibSearchPanel: React.FC<ZlibSearchPanelProps> = ({
  onSelectFile,
  disabled = false,
}) => {
  const [query, setQuery] = useState('')
  const [source, setSource] = useState<ZlibSource>('all')
  const [ext, setExt] = useState('epub')
  const [order, setOrder] = useState('bestmatch')
  const [language, setLanguage] = useState('')
  const [fromYear, setFromYear] = useState('')
  const [toYear, setToYear] = useState('')
  const [exact, setExact] = useState(false)
  const [loading, setLoading] = useState(false)
  const [loadingMore, setLoadingMore] = useState(false)
  const [downloadingId, setDownloadingId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [books, setBooks] = useState<ZlibBookResult[]>([])
  const [page, setPage] = useState(1)
  const [totalPages, setTotalPages] = useState(0)
  const [copiedMode, setCopiedMode] = useState<'tsv' | 'md' | null>(null)

  const handleSearch = async (targetPage = 1, append = false) => {
    const trimmed = query.trim()
    if (!trimmed) {
      setError('لطفاً نام کتاب یا نویسنده را وارد کنید.')
      return
    }
    if (append) {
      setLoadingMore(true)
    } else {
      setLoading(true)
      setError(null)
    }
    try {
      const fetchOneSource = async (src: ConcreteSource) => {
        const params = new URLSearchParams({
          q: trimmed,
          source: src,
          ext,
          order,
          count: '20',
          page: String(targetPage),
        })
        if (language.trim()) params.set('language', language.trim())
        if (fromYear.trim()) params.set('fromYear', fromYear.trim())
        if (toYear.trim()) params.set('toYear', toYear.trim())
        if (exact) params.set('exact', 'true')
        const res = await fetch(`/api/admin/zlib/search?${params.toString()}`)
        const data = await res.json()
        if (!res.ok) {
          throw new Error(data.details || data.error || `خطا در ${SOURCE_LABELS[src]}`)
        }
        const items: ZlibBookResult[] = (Array.isArray(data.books) ? data.books : []).map(
          (b: ZlibBookResult) => ({ ...b, source: src }),
        )
        return {
          items,
          totalPages: Number(data.total_pages || 0),
          page: Number(data.page || targetPage),
        }
      }

      let nextBooks: ZlibBookResult[] = []
      let maxTotalPages = 0

      if (source === 'all') {
        const allSources: ConcreteSource[] = ['zlib', 'ia', 'libgen']
        const settled = await Promise.allSettled(allSources.map((s) => fetchOneSource(s)))
        const seen = new Set<string>()
        const warnings: string[] = []
        for (let i = 0; i < settled.length; i++) {
          const r = settled[i]
          if (r.status === 'fulfilled') {
            if (r.value.totalPages > maxTotalPages) maxTotalPages = r.value.totalPages
            for (const b of r.value.items) {
              const dedupeKey = b.id.toLowerCase()
              if (seen.has(dedupeKey)) continue
              seen.add(dedupeKey)
              nextBooks.push(b)
            }
          } else {
            warnings.push(SOURCE_LABELS[allSources[i]])
          }
        }
        if (nextBooks.length === 0 && warnings.length === allSources.length) {
          throw new Error('هیچ‌کدام از منابع پاسخ ندادند.')
        }
        if (warnings.length > 0 && !append) {
          setError(`برخی منابع پاسخ ندادند (نتایج بقیه نمایش داده شد): ${warnings.join('، ')}`)
        }
        if (order === 'year') {
          nextBooks.sort((a, b) => (Number(b.year) || 0) - (Number(a.year) || 0))
        } else if (order === 'titleA') {
          nextBooks.sort((a, b) => a.name.localeCompare(b.name))
        } else if (order === 'title') {
          nextBooks.sort((a, b) => b.name.localeCompare(a.name))
        } else if (order === 'popular') {
          nextBooks.sort((a, b) => (Number(b.rating) || 0) - (Number(a.rating) || 0))
        }
      } else {
        const result = await fetchOneSource(source)
        nextBooks = result.items
        maxTotalPages = result.totalPages
      }

      if (append) {
        setBooks((prev) => {
          const seen = new Set(prev.map((b) => `${b.source || source}:${b.id}`))
          const unique = nextBooks.filter((b) => !seen.has(`${b.source || source}:${b.id}`))
          return [...prev, ...unique]
        })
      } else {
        setBooks(nextBooks)
      }
      setPage(targetPage)
      setTotalPages(maxTotalPages)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'خطا در ارتباط با سرور')
    } finally {
      if (append) {
        setLoadingMore(false)
      } else {
        setLoading(false)
      }
    }
  }

  const handleScroll = (e: React.UIEvent<HTMLDivElement>) => {
    if (loading || loadingMore || page >= totalPages) return
    const el = e.currentTarget
    if (el.scrollTop + el.clientHeight >= el.scrollHeight - 80) {
      void handleSearch(page + 1, true)
    }
  }

  const handleDownload = async (book: ZlibBookResult) => {
    if (downloadingId || disabled) return
    setDownloadingId(book.id)
    setError(null)
    try {
      const res = await fetch('/api/admin/zlib/download', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: book.id,
          source: book.source || (source === 'all' ? 'zlib' : source),
          ext,
        }),
      })
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}))
        throw new Error(errData.details || errData.error || 'خطا در دانلود کتاب')
      }
      const blob = await res.blob()
      const headerName = res.headers.get('X-Filename')
      const fallbackName = `${book.name.replace(/[<>:"/\\|?*]+/g, '_').slice(0, 80)}.${book.extension || 'epub'}`
      const filename = headerName ? decodeURIComponent(headerName) : fallbackName
      const file = new File([blob], filename, {
        type: blob.type || 'application/epub+zip',
      })
      await onSelectFile(file)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'خطا در دانلود کتاب')
    } finally {
      setDownloadingId(null)
    }
  }

  const copyResults = async (mode: 'tsv' | 'md') => {
    if (books.length === 0) return
    const headers = [
      'Source',
      'ID',
      'Title',
      'Authors',
      'Publisher',
      'Year',
      'Language',
      'Format',
      'Size',
      'Pages',
      'Rating',
      'Quality',
      'ISBN',
    ]
    const rows = books.map((b) => [
      sanitizeCell(b.source ? SOURCE_LABELS[b.source] : source),
      sanitizeCell(b.id),
      sanitizeCell(b.name),
      sanitizeCell((b.authors || []).join(', ')),
      sanitizeCell(b.publisher),
      sanitizeCell(b.year),
      sanitizeCell(b.language),
      sanitizeCell(b.extension),
      sanitizeCell(b.size),
      sanitizeCell(b.pages),
      sanitizeCell(b.rating),
      sanitizeCell(b.quality),
      sanitizeCell(b.isbn_13 || b.isbn_10 || b.isbn),
    ])

    let text = ''
    if (mode === 'tsv') {
      text = [headers.join('\t'), ...rows.map((r) => r.join('\t'))].join('\n')
    } else {
      const sep = headers.map(() => '---').join(' | ')
      text = [
        `| ${headers.join(' | ')} |`,
        `| ${sep} |`,
        ...rows.map((r) => `| ${r.map((c) => c.replace(/\|/g, '\\|')).join(' | ')} |`),
      ].join('\n')
    }

    await navigator.clipboard.writeText(text)
    setCopiedMode(mode)
    setTimeout(() => setCopiedMode(null), 2000)
  }

  return (
    <div className="space-y-3 rounded-xl border border-border/80 bg-card/60 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-sm font-semibold text-foreground">
            جستجو و واردسازی مستقیم از Z-Library
          </h4>
          <p className="text-xs text-muted-foreground">
            با CLI لوکال (`zlib`) جستجو کنید، مشخصات همه نتایج را کپی کنید یا مستقیم وارد ویزارد شوید.
          </p>
        </div>
        {books.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => copyResults('tsv')}
              className="h-7 gap-1 text-xs"
            >
              {copiedMode === 'tsv' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              کپی همه (اکسل/TSV)
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => copyResults('md')}
              className="h-7 gap-1 text-xs"
            >
              {copiedMode === 'md' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              کپی Markdown
            </Button>
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <select
          value={source}
          onChange={(e) => setSource(e.target.value as ZlibSource)}
          className="h-9 rounded-md border border-input bg-background px-2 text-xs font-medium"
          disabled={loading || disabled}
        >
          <option value="all">همه منابع</option>
          <option value="zlib">Z-Library</option>
          <option value="ia">Internet Archive</option>
          <option value="libgen">Libgen (.li + .rs)</option>
        </select>
        <Input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              handleSearch(1)
            }
          }}
          placeholder="نام کتاب یا نویسنده (مثلاً: Hamlet Shakespeare)"
          className="min-w-[220px] flex-1 bg-background text-sm"
          disabled={loading || disabled}
        />
        <select
          value={ext}
          onChange={(e) => setExt(e.target.value)}
          className="h-9 rounded-md border border-input bg-background px-2 text-xs"
          disabled={loading || disabled}
        >
          <option value="epub">EPUB</option>
          <option value="all">همه فرمت‌ها</option>
          <option value="pdf">PDF</option>
          <option value="mobi">MOBI</option>
          <option value="azw3">AZW3</option>
          <option value="fb2">FB2</option>
          <option value="txt">TXT</option>
        </select>
        <select
          value={language}
          onChange={(e) => setLanguage(e.target.value)}
          className="h-9 rounded-md border border-input bg-background px-2 text-xs"
          disabled={loading || disabled}
        >
          <option value="">همه زبان‌ها</option>
          <option value="english">English</option>
          <option value="persian">Persian / فارسی</option>
          <option value="french">French</option>
          <option value="german">German</option>
          <option value="spanish">Spanish</option>
          <option value="arabic">Arabic</option>
          <option value="russian">Russian</option>
        </select>
        <select
          value={order}
          onChange={(e) => setOrder(e.target.value)}
          className="h-9 rounded-md border border-input bg-background px-2 text-xs"
          disabled={loading || disabled}
        >
          <option value="bestmatch">مرتبط‌ترین</option>
          <option value="popular">محبوب‌ترین</option>
          <option value="date">جدیدترین افزوده</option>
          <option value="year">جدیدترین سال</option>
          <option value="titleA">عنوان (A-Z)</option>
          <option value="title">عنوان (Z-A)</option>
          <option value="filesize">بزرگ‌ترین حجم</option>
          <option value="filesizeA">کمترین حجم</option>
        </select>
        <Button
          type="button"
          size="sm"
          onClick={() => handleSearch(1)}
          disabled={loading || disabled}
          className="h-9 gap-1.5"
        >
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
          جستجو
        </Button>
      </div>

      <div className="flex flex-wrap items-center gap-2 text-xs">
        <Input
          type="number"
          value={fromYear}
          onChange={(e) => setFromYear(e.target.value)}
          placeholder="از سال (مثلاً 2000)"
          className="h-8 w-36 bg-background text-xs"
          disabled={loading || disabled}
        />
        <Input
          type="number"
          value={toYear}
          onChange={(e) => setToYear(e.target.value)}
          placeholder="تا سال (مثلاً 2026)"
          className="h-8 w-36 bg-background text-xs"
          disabled={loading || disabled}
        />
        <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-input bg-background px-2.5 py-1.5">
          <input
            type="checkbox"
            checked={exact}
            onChange={(e) => setExact(e.target.checked)}
            disabled={loading || disabled}
          />
          <span>تطابق دقیق (exact)</span>
        </label>
      </div>

      {error && (
        <div className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span className="break-words">{error}</span>
        </div>
      )}

      {books.length > 0 && (
        <div className="space-y-2">
          <div
            onScroll={handleScroll}
            className="max-h-96 overflow-auto rounded-lg border border-border/80 bg-background"
          >
            <table className="w-full min-w-[780px] text-right text-xs">
              <thead className="sticky top-0 bg-muted/80 backdrop-blur">
                <tr className="border-b">
                  <th className="p-2 font-medium">عنوان</th>
                  <th className="p-2 font-medium">نویسنده</th>
                  <th className="p-2 font-medium">ناشر</th>
                  <th className="p-2 font-medium">سال</th>
                  <th className="p-2 font-medium">زبان</th>
                  <th className="p-2 font-medium">صفحه</th>
                  <th className="p-2 font-medium">حجم</th>
                  <th className="p-2 font-medium">فرمت</th>
                  <th className="p-2 font-medium">امتیاز</th>
                  <th className="p-2 font-medium">عملیات</th>
                </tr>
              </thead>
              <tbody>
                {books.map((book) => {
                  const isBusy = downloadingId === book.id
                  return (
                    <tr key={book.id} className="border-b last:border-b-0 hover:bg-muted/40">
                      <td className="max-w-[220px] p-2 font-medium">
                        <div className="line-clamp-2" title={book.name}>
                          {book.name}
                        </div>
                        <div className="mt-0.5 flex items-center gap-1.5 text-[10px] text-muted-foreground">
                          {book.source && (
                            <span className="rounded border border-border/80 bg-muted px-1 py-0.5 font-medium text-foreground">
                              {SOURCE_LABELS[book.source]}
                            </span>
                          )}
                          <span dir="ltr">{book.id}</span>
                          {book.url && (
                            <a
                              href={book.url}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center hover:text-foreground"
                              title="باز کردن در Z-Library"
                            >
                              <ExternalLink className="h-3 w-3" />
                            </a>
                          )}
                        </div>
                      </td>
                      <td className="max-w-[140px] p-2 text-muted-foreground">
                        <div className="line-clamp-2">{(book.authors || []).join(', ') || '—'}</div>
                      </td>
                      <td className="max-w-[120px] p-2 text-muted-foreground">
                        <div className="line-clamp-2">{book.publisher || '—'}</div>
                      </td>
                      <td className="whitespace-nowrap p-2">{book.year && book.year !== '0' ? book.year : '—'}</td>
                      <td className="whitespace-nowrap p-2">{book.language || '—'}</td>
                      <td className="whitespace-nowrap p-2">{book.pages || '—'}</td>
                      <td className="whitespace-nowrap p-2" dir="ltr">{book.size || '—'}</td>
                      <td className="whitespace-nowrap p-2 uppercase">{book.extension || '—'}</td>
                      <td className="whitespace-nowrap p-2" dir="ltr">
                        {book.rating && book.rating !== '0' ? book.rating : '—'}
                      </td>
                      <td className="whitespace-nowrap p-2">
                        <Button
                          type="button"
                          size="sm"
                          variant="default"
                          className="h-7 gap-1 px-2 text-xs"
                          disabled={Boolean(downloadingId) || disabled}
                          onClick={() => handleDownload(book)}
                        >
                          {isBusy ? (
                            <Loader2 className="h-3 w-3 animate-spin" />
                          ) : (
                            <Download className="h-3 w-3" />
                          )}
                          واردسازی
                        </Button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>

          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>
              {books.length} نتیجه بارگذاری شده
              {totalPages > 1 ? ` (صفحه ${page} از ${totalPages})` : ''}
            </span>
            {page < totalPages && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-7 gap-1.5 text-xs"
                disabled={loading || loadingMore}
                onClick={() => handleSearch(page + 1, true)}
              >
                {loadingMore && <Loader2 className="h-3 w-3 animate-spin" />}
                {loadingMore ? 'در حال بارگذاری...' : 'بارگذاری بیشتر'}
              </Button>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
