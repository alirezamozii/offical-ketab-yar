'use client'

import { LogIn } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { navigateOfflineSafe } from '@/lib/offline-nav'

export interface HeaderUser {
  name?: string | null
  email?: string | null
  image?: string | null
  username?: string | null
  role?: string | null
}

const SiteHeaderUserMenu = lazy(() =>
  import('@/components/layout/site-header-user-menu').then((module) => ({
    default: module.SiteHeaderUserMenu,
  })),
)

async function readSession(): Promise<HeaderUser | null> {
  try {
    const response = await fetch('/api/auth/session', {
      credentials: 'same-origin',
      cache: 'no-store',
    })
    if (!response.ok) return null
    const session = (await response.json()) as { user?: HeaderUser }
    return session.user ?? null
  } catch {
    return null
  }
}

export function SiteHeaderAuth() {
  const router = useRouter()
  const [user, setUser] = useState<HeaderUser | null>(null)
  const [checked, setChecked] = useState(false)
  const aliveRef = useRef(true)

  useEffect(() => {
    aliveRef.current = true
    void readSession().then((nextUser) => {
      if (!aliveRef.current) return
      setUser(nextUser)
      setChecked(true)
    })
    return () => {
      aliveRef.current = false
    }
  }, [])

  async function handleLogin() {
    if (!checked) {
      const activeUser = await readSession()
      if (!aliveRef.current) return
      setUser(activeUser)
      setChecked(true)
      if (activeUser) return
    } else if (user) {
      return
    }
    const pathname = window.location.pathname
    const currentTarget =
      pathname === '/' || pathname.startsWith('/auth/') || pathname.startsWith('/onboarding')
        ? '/dashboard'
        : `${pathname}${window.location.search}`
    navigateOfflineSafe(router, `/auth/signin?callbackUrl=${encodeURIComponent(currentTarget)}`)
  }

  if (user) {
    return (
      <Suspense fallback={<span className="h-8 w-8 rounded-full bg-muted" />}>
        <SiteHeaderUserMenu user={user} />
      </Suspense>
    )
  }

  return (
    <button
      type="button"
      data-header-login
      onClick={() => void handleLogin()}
      className="group relative inline-flex h-9 shrink-0 items-center gap-1.5 overflow-hidden rounded-xl px-3.5 text-xs font-extrabold transition-[transform,border-radius] duration-300 ease-[var(--ease-out-expo)] hover:scale-[1.03] active:scale-[0.97] sm:h-10 sm:gap-2 sm:px-5 sm:text-sm md:h-10"
      aria-label="ورود با گوگل"
      style={{
        background: 'linear-gradient(135deg, #c6a072 0%, #9b734b 50%, #6d523a 100%)',
        color: '#fff',
        boxShadow: '0 6px 18px rgba(138, 104, 71, 0.38)',
      }}
    >
      <LogIn aria-hidden="true" className="relative z-10 h-4 w-4" strokeWidth={2.5} />
      <span className="relative z-10">ورود</span>
    </button>
  )
}
