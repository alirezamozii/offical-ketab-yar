'use client'

import dynamic from 'next/dynamic'

import { CommandPaletteLoader } from '@/components/layout/command-palette-loader'
const OnboardingTrigger = dynamic(
  () => import('@/components/onboarding/onboarding-trigger').then((m) => m.OnboardingTrigger),
  { ssr: false },
)
const NotificationsProvider = dynamic(
  () => import('@/components/providers/notifications-provider').then((m) => m.NotificationsProvider),
  { ssr: false },
)
const SignupPrompt = dynamic(
  () => import('@/components/providers/signup-prompt').then((m) => m.SignupPrompt),
  { ssr: false },
)
const InstallPrompt = dynamic(
  () => import('@/components/pwa/install-prompt').then((m) => m.InstallPrompt),
  { ssr: false },
)
const OfflineBanner = dynamic(
  () => import('@/components/pwa/offline-banner').then((m) => m.OfflineBanner),
  { ssr: false },
)
const LazyToaster = dynamic(
  () => import('sonner').then((m) => m.Toaster),
  { ssr: false },
)

export function ClientWidgets() {
  return (
    <>
      <CommandPaletteLoader />
      <LazyToaster
        position="bottom-center"
        richColors
        toastOptions={{
          className: 'mb-safe',
        }}
      />
      <InstallPrompt />
      <OfflineBanner />
      <OnboardingTrigger />
      <NotificationsProvider />
      <SignupPrompt />
    </>
  )
}
