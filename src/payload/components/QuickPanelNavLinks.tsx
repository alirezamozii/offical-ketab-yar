'use client'

import React from 'react'
import Link from 'next/link'
import { usePathname, useSearchParams } from 'next/navigation'
import {
  BarChart3,
  BookOpen,
  ExternalLink,
  FileText,
  PenTool,
  Quote,
  Users,
} from 'lucide-react'

const NAV_ITEMS = [
  { id: 'stats', href: '/admin?tab=stats', label: 'آمار و پیشخوان', icon: BarChart3 },
  { id: 'books', href: '/admin?tab=books', label: 'کتاب‌ها', icon: BookOpen },
  { id: 'authors', href: '/admin?tab=authors', label: 'نویسندگان', icon: PenTool },
  { id: 'quotes', href: '/admin?tab=quotes', label: 'نقل‌قول‌ها', icon: Quote },
  { id: 'blog', href: '/admin?tab=blog', label: 'مقالات', icon: FileText },
  { id: 'users', href: '/admin?tab=users', label: 'مدیریت کاربران', icon: Users },
] as const

export const QuickPanelNavLinks: React.FC = () => {
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const isDashboard = pathname === '/admin' || pathname === '/admin/'
  const rawTab = searchParams?.get('tab') || 'stats'
  const activeTab =
    rawTab === 'library' || rawTab === 'epub' || rawTab === 'prompts' || rawTab === 'import' || rawTab === 'studio'
      ? 'books'
      : rawTab

  return (
    <nav className="bz-quick-nav" aria-label="بخش‌های مدیریت بوکزی">
      <div className="bz-quick-nav__heading">پیشخوان بوکزی</div>
      {NAV_ITEMS.map((item) => {
        const Icon = item.icon
        const isActive = isDashboard && activeTab === item.id
        return (
          <Link
            key={item.id}
            href={item.href}
            className={`bz-quick-nav__link${isActive ? ' bz-quick-nav__link--active' : ''}`}
          >
            <Icon className="bz-quick-nav__icon" />
            <span>{item.label}</span>
          </Link>
        )
      })}
      <div className="mt-2 border-t border-border/60 pt-2">
        <a
          href="/"
          className="bz-quick-nav__link text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
        >
          <ExternalLink className="bz-quick-nav__icon" />
          <span>مشاهده سایت بوکزی</span>
        </a>
      </div>
    </nav>
  )
}
