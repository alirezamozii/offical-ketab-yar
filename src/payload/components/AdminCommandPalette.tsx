'use client'

import React, { useEffect, useMemo, useRef, useState } from 'react'
import {
  BookOpen,
  FileText,
  FileUp,
  Languages,
  Moon,
  PenTool,
  Plus,
  Quote,
  RefreshCw,
  Search,
  Settings2,
  Sun,
  Users,
} from 'lucide-react'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@/components/ui/dialog'
import { cn } from '@/lib/utils'
import type {
  AdminAuthorRecord,
  AdminBlogPostRecord,
  AdminBookRecord,
  AdminQuoteRecord,
} from './admin-types'
import type { ManagedUser } from './actions'
import type { AdminShellTab } from './AdminAppShell'
import type { BooksManagerView } from './AdminBooksManager'

export interface CommandPaletteAction {
  id: string
  group: 'اقدام‌های سریع' | 'کتاب‌ها' | 'نویسندگان' | 'مقالات' | 'نقل‌قول‌ها' | 'کاربران'
  title: string
  subtitle?: string
  keywords?: string
  icon: React.ComponentType<{ className?: string }>
  onSelect: () => void
}

export interface AdminCommandPaletteProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  books: AdminBookRecord[]
  authors: AdminAuthorRecord[]
  quotes: AdminQuoteRecord[]
  posts: AdminBlogPostRecord[]
  users: ManagedUser[]
  isDark: boolean
  onToggleTheme: () => void
  onRefreshAll: () => void
  onOpenMaintenance: () => void
  onNavigate: (
    tab: AdminShellTab,
    options?: { booksView?: BooksManagerView; bookSlug?: string; recordId?: string },
  ) => void
}

export const AdminCommandPalette: React.FC<AdminCommandPaletteProps> = ({
  open,
  onOpenChange,
  books,
  authors,
  quotes,
  posts,
  users,
  isDark,
  onToggleTheme,
  onRefreshAll,
  onOpenMaintenance,
  onNavigate,
}) => {
  const [query, setQuery] = useState('')
  const [activeIndex, setActiveIndex] = useState(0)
  const inputRef = useRef<HTMLInputElement | null>(null)
  const listRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (open) {
      setQuery('')
      setActiveIndex(0)
      requestAnimationFrame(() => inputRef.current?.focus())
    }
  }, [open])

  const allItems = useMemo<CommandPaletteAction[]>(() => {
    const closeAnd = (fn: () => void) => () => {
      onOpenChange(false)
      fn()
    }

    const actions: CommandPaletteAction[] = [
      {
        id: 'act-new-book',
        group: 'اقدام‌های سریع',
        title: 'ورود کتاب جدید',
        subtitle: 'شروع ویزارد ثبت کتاب و نویسنده',
        keywords: 'add book new create کتاب جدید',
        icon: Plus,
        onSelect: closeAnd(() => onNavigate('books', { booksView: 'wizard' })),
      },
      {
        id: 'act-epub',
        group: 'اقدام‌های سریع',
        title: 'آپلود EPUB و ترجمه دسته‌ای',
        subtitle: 'باز کردن استودیوی تبدیل و ترجمه',
        keywords: 'epub translate upload ترجمه فایل',
        icon: FileUp,
        onSelect: closeAnd(() => onNavigate('books', { booksView: 'epub' })),
      },
      {
        id: 'act-reader',
        group: 'اقدام‌های سریع',
        title: 'ویرایشگر دوزبانه کتاب‌خوان',
        subtitle: 'مطالعه و ویرایش مستقیم در ریدر واقعی بوکزی',
        keywords: 'reader edit ریدر کتابخوان',
        icon: Languages,
        onSelect: closeAnd(() => onNavigate('books', { booksView: 'reader' })),
      },
      {
        id: 'act-authors',
        group: 'اقدام‌های سریع',
        title: 'مدیریت نویسندگان',
        subtitle: `${authors.length.toLocaleString('fa-IR')} نویسنده`,
        keywords: 'author نویسنده بیوگرافی',
        icon: PenTool,
        onSelect: closeAnd(() => onNavigate('authors')),
      },
      {
        id: 'act-quotes',
        group: 'اقدام‌های سریع',
        title: 'مدیریت نقل‌قول‌ها',
        subtitle: `${quotes.length.toLocaleString('fa-IR')} نقل‌قول`,
        keywords: 'quote نقل قول',
        icon: Quote,
        onSelect: closeAnd(() => onNavigate('quotes')),
      },
      {
        id: 'act-blog',
        group: 'اقدام‌های سریع',
        title: 'مقالات وبلاگ',
        subtitle: `${posts.length.toLocaleString('fa-IR')} مقاله`,
        keywords: 'blog post article مقاله وبلاگ',
        icon: FileText,
        onSelect: closeAnd(() => onNavigate('blog')),
      },
      {
        id: 'act-users',
        group: 'اقدام‌های سریع',
        title: 'مدیریت کاربران',
        subtitle: `${users.length.toLocaleString('fa-IR')} کاربر`,
        keywords: 'user کاربر نقش مسدود',
        icon: Users,
        onSelect: closeAnd(() => onNavigate('users')),
      },
      {
        id: 'act-maintenance',
        group: 'اقدام‌های سریع',
        title: 'ابزارهای سیستم و خروجی CSV',
        subtitle: 'همگام‌سازی دیتابیس، حالت نمایشی و خروجی اکسل',
        keywords: 'sync export csv backup همگام سازی خروجی',
        icon: Settings2,
        onSelect: closeAnd(onOpenMaintenance),
      },
      {
        id: 'act-refresh',
        group: 'اقدام‌های سریع',
        title: 'تازه‌سازی همه اطلاعات پیشخوان',
        keywords: 'refresh reload بروزرسانی',
        icon: RefreshCw,
        onSelect: closeAnd(onRefreshAll),
      },
      {
        id: 'act-theme',
        group: 'اقدام‌های سریع',
        title: isDark ? 'تغییر به تم روشن' : 'تغییر به تم تاریک',
        keywords: 'theme dark light تم روشن تاریک',
        icon: isDark ? Sun : Moon,
        onSelect: closeAnd(onToggleTheme),
      },
    ]

    for (const book of books) {
      actions.push({
        id: `book-${book.id}`,
        group: 'کتاب‌ها',
        title: book.title,
        subtitle: `${book.authorNameFa || book.authorName || 'نویسنده'} · سطح ${book.level} · ${book.isPublished ? 'منتشرشده' : 'پیش‌نویس'}`,
        keywords: `${book.slug} ${book.genres.join(' ')}`,
        icon: BookOpen,
        onSelect: closeAnd(() =>
          onNavigate('books', {
            booksView: book.pagesLength > 0 || book.pageCount > 0 ? 'reader' : 'epub',
            bookSlug: book.slug,
          }),
        ),
      })
    }

    for (const author of authors) {
      actions.push({
        id: `author-${author.id}`,
        group: 'نویسندگان',
        title: author.nameFa || author.name,
        subtitle: [author.name, author.nationalityFa || author.eraFa || author.era]
          .filter(Boolean)
          .join(' · '),
        keywords: author.slug,
        icon: PenTool,
        onSelect: closeAnd(() => onNavigate('authors', { recordId: author.id })),
      })
    }

    for (const post of posts) {
      actions.push({
        id: `post-${post.id}`,
        group: 'مقالات',
        title: post.title,
        subtitle: `${post.status === 'published' ? 'منتشرشده' : 'پیش‌نویس'}${post.relatedBookTitle ? ` · ${post.relatedBookTitle}` : ''}`,
        keywords: `${post.slug} ${post.tags.join(' ')}`,
        icon: FileText,
        onSelect: closeAnd(() => onNavigate('blog', { recordId: post.id })),
      })
    }

    for (const quote of quotes.slice(0, 60)) {
      actions.push({
        id: `quote-${quote.id}`,
        group: 'نقل‌قول‌ها',
        title: (quote.textFa || quote.text).slice(0, 84),
        subtitle: quote.bookTitle || quote.bookAuthor || 'نقل‌قول',
        keywords: `${quote.text} ${quote.bookTitle} ${quote.bookAuthor}`,
        icon: Quote,
        onSelect: closeAnd(() => onNavigate('quotes', { recordId: quote.id })),
      })
    }

    for (const user of users.slice(0, 40)) {
      actions.push({
        id: `user-${user.id}`,
        group: 'کاربران',
        title: user.name || user.username || user.email || 'کاربر',
        subtitle: user.email || user.username || undefined,
        keywords: `${user.email || ''} ${user.username || ''} ${user.role}`,
        icon: Users,
        onSelect: closeAnd(() => onNavigate('users')),
      })
    }

    return actions
  }, [authors, books, isDark, onNavigate, onOpenChange, onOpenMaintenance, onRefreshAll, onToggleTheme, posts, quotes, users])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) {
      // Show quick actions + top 6 books + top 4 authors when empty for calm scanning
      const actions = allItems.filter((i) => i.group === 'اقدام‌های سریع')
      const topBooks = allItems.filter((i) => i.group === 'کتاب‌ها').slice(0, 5)
      const topAuthors = allItems.filter((i) => i.group === 'نویسندگان').slice(0, 3)
      return [...actions, ...topBooks, ...topAuthors]
    }
    return allItems
      .filter((item) => {
        const haystack = `${item.title} ${item.subtitle || ''} ${item.keywords || ''}`.toLowerCase()
        return haystack.includes(q)
      })
      .slice(0, 28)
  }, [allItems, query])

  useEffect(() => {
    setActiveIndex(0)
  }, [query])

  useEffect(() => {
    const el = listRef.current?.querySelector(`[data-cmd-idx="${activeIndex}"]`) as HTMLElement | null
    el?.scrollIntoView({ block: 'nearest' })
  }, [activeIndex])

  const grouped = useMemo(() => {
    const map = new Map<string, Array<{ item: CommandPaletteAction; index: number }>>()
    filtered.forEach((item, index) => {
      const arr = map.get(item.group) || []
      arr.push({ item, index })
      map.set(item.group, arr)
    })
    return Array.from(map.entries())
  }, [filtered])

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setActiveIndex((prev) => (filtered.length > 0 ? (prev + 1) % filtered.length : 0))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActiveIndex((prev) =>
        filtered.length > 0 ? (prev - 1 + filtered.length) % filtered.length : 0,
      )
    } else if (e.key === 'Enter' && filtered[activeIndex]) {
      e.preventDefault()
      filtered[activeIndex].onSelect()
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        dir="rtl"
        showCloseButton={false}
        className="gap-0 overflow-hidden rounded-2xl border-border/80 bg-card p-0 shadow-xl sm:max-w-xl"
      >
        <DialogTitle className="sr-only">جستجو و دستور سریع</DialogTitle>
        <DialogDescription className="sr-only">
          جستجو در کتاب‌ها، نویسندگان، نقل‌قول‌ها، مقالات، کاربران و اجرای سریع عملیات مدیریت
        </DialogDescription>

        <div className="flex items-center gap-2.5 border-b border-border/70 px-4 py-3">
          <Search className="h-4 w-4 shrink-0 text-muted-foreground" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="جستجوی کتاب، نویسنده، مقاله، نقل‌قول یا اجرای دستور..."
            className="w-full bg-transparent text-sm text-foreground placeholder:text-muted-foreground focus:outline-none"
          />
          <kbd className="hidden shrink-0 rounded border border-border/70 bg-muted/60 px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground sm:inline-block">
            Esc
          </kbd>
        </div>

        <div ref={listRef} className="max-h-[60vh] overflow-y-auto p-2">
          {filtered.length === 0 ? (
            <div className="px-4 py-12 text-center text-xs text-muted-foreground">
              نتیجه‌ای برای «{query}» یافت نشد.
            </div>
          ) : (
            grouped.map(([group, entries]) => (
              <div key={group} className="mb-2 last:mb-0">
                <div className="px-3 py-1.5 text-[11px] font-semibold text-muted-foreground">
                  {group}
                </div>
                <div className="space-y-0.5">
                  {entries.map(({ item, index }) => {
                    const Icon = item.icon
                    const active = index === activeIndex
                    return (
                      <button
                        key={item.id}
                        type="button"
                        data-cmd-idx={index}
                        onMouseEnter={() => setActiveIndex(index)}
                        onClick={item.onSelect}
                        className={cn(
                          'flex w-full items-center gap-3 rounded-xl px-3 py-2 text-start transition-colors',
                          active
                            ? 'bg-primary/12 text-foreground'
                            : 'text-foreground/90 hover:bg-muted/50',
                        )}
                      >
                        <Icon
                          className={cn(
                            'h-4 w-4 shrink-0',
                            active ? 'text-primary' : 'text-muted-foreground',
                          )}
                        />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-xs font-semibold">{item.title}</span>
                          {item.subtitle && (
                            <span className="mt-0.5 block truncate text-[11px] text-muted-foreground">
                              {item.subtitle}
                            </span>
                          )}
                        </span>
                      </button>
                    )
                  })}
                </div>
              </div>
            ))
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}
