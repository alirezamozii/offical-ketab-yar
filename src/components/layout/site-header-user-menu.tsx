'use client'

import type { HeaderUser } from '@/components/layout/site-header-auth'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { clearPrivateClientCaches } from '@/lib/client-logout'
import {
  DASHBOARD_BADGE_EVENT,
  readDashboardBadgeState,
  type DashboardBadgeState,
} from '@/lib/dashboard-badge'
import { REWARD_NOTIFICATIONS_EVENT } from '@/lib/reward-notifications'
import { toPersianDigits } from '@/lib/typography'
import { Bell, LogOut, ShieldCheck, User } from 'lucide-react'
import Link from 'next/link'
import { useEffect, useState } from 'react'

export function SiteHeaderUserMenu({ user }: { user: HeaderUser }) {
  const isAdmin = user.role === 'ADMIN' || user.role === 'OWNER'
  const [badgeState, setBadgeState] = useState<DashboardBadgeState | null>(null)

  useEffect(() => {
    const refresh = () => setBadgeState(readDashboardBadgeState())
    refresh()
    window.addEventListener('storage', refresh)
    window.addEventListener('ky_srs:change', refresh)
    window.addEventListener(REWARD_NOTIFICATIONS_EVENT, refresh)
    window.addEventListener(DASHBOARD_BADGE_EVENT, refresh)
    return () => {
      window.removeEventListener('storage', refresh)
      window.removeEventListener('ky_srs:change', refresh)
      window.removeEventListener(REWARD_NOTIFICATIONS_EVENT, refresh)
      window.removeEventListener(DASHBOARD_BADGE_EVENT, refresh)
    }
  }, [])

  async function logout() {
    await clearPrivateClientCaches()
    const { signOut } = await import('next-auth/react')
    await signOut({ callbackUrl: '/' })
  }

  const totalBadge = badgeState?.totalCount ?? 0

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className="flex items-center gap-2 rounded-full p-0.5 ring-offset-background transition-all hover:ring-2 hover:ring-ring/40"
          aria-label="حساب کاربری"
        >
          <Avatar className="h-8 w-8 shadow-sm ring-1 ring-gold-500/30 sm:h-9 sm:w-9">
            <AvatarImage src={user.image || ''} alt={user.name || 'user'} referrerPolicy="no-referrer" />
            <AvatarFallback className="text-xs font-bold">
              {(user.name || user.email || '?')[0]?.toUpperCase()}
            </AvatarFallback>
          </Avatar>
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60 rounded-2xl backdrop-blur-xl">
        <DropdownMenuLabel className="flex flex-col gap-0.5">
          <span className="font-medium">{user.name || user.username || 'کاربر'}</span>
          {user.email && (
            <span className="text-xs font-normal text-muted-foreground" dir="ltr">
              {user.email}
            </span>
          )}
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link href="/dashboard" className="flex w-full cursor-pointer items-center justify-between gap-2">
            <span className="flex items-center gap-2">
              <User className="h-4 w-4" />
              داشبورد
            </span>
            {totalBadge > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-gold-500/15 px-2 py-0.5 text-[11px] font-bold text-gold-700 tabular-nums dark:text-gold-300">
                <Bell className="h-3 w-3" aria-hidden="true" />
                {toPersianDigits(totalBadge)}
              </span>
            )}
          </Link>
        </DropdownMenuItem>
        {totalBadge > 0 && badgeState && (
          <div className="px-2.5 pb-1.5 text-[11px] leading-snug text-muted-foreground">
            {badgeState.unreadItems[0]?.title ||
              (badgeState.visibleDueCount > 0
                ? `${toPersianDigits(badgeState.visibleDueCount)} واژه آماده مرور در واژگان`
                : 'اعلان جدید در داشبورد')}
          </div>
        )}
        {isAdmin && (
          <DropdownMenuItem asChild>
            <Link href="/admin" className="cursor-pointer gap-2">
              <ShieldCheck className="h-4 w-4" />
              پنل مدیریت
            </Link>
          </DropdownMenuItem>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem
          onClick={() => void logout()}
          className="cursor-pointer gap-2 text-destructive focus:text-destructive"
        >
          <LogOut className="h-4 w-4" />
          خروج
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
