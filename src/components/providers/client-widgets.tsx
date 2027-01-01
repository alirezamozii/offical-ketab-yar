'use client';

import dynamic from 'next/dynamic';

// Capture `beforeinstallprompt` early on every page so the hero button and
// settings can trigger the native install prompt inside a later click.
import '@/lib/pwa-install';

import { CommandPaletteLoader } from '@/components/layout/command-palette-loader';
const OnboardingTrigger = dynamic(
  () => import('@/components/onboarding/onboarding-trigger').then((m) => m.OnboardingTrigger),
  { ssr: false },
);
const NotificationsProvider = dynamic(
  () =>
    import('@/components/providers/notifications-provider').then((m) => m.NotificationsProvider),
  { ssr: false },
);
const SignupPrompt = dynamic(
  () => import('@/components/providers/signup-prompt').then((m) => m.SignupPrompt),
  { ssr: false },
);
const InstallPrompt = dynamic(
  () => import('@/components/pwa/install-prompt').then((m) => m.InstallPrompt),
  { ssr: false },
);
const OfflineBanner = dynamic(
  () => import('@/components/pwa/offline-banner').then((m) => m.OfflineBanner),
  { ssr: false },
);
const OfflinePackageSync = dynamic(
  () => import('@/components/pwa/offline-package-sync').then((m) => m.OfflinePackageSync),
  { ssr: false },
);
const NotificationPrompt = dynamic(
  () => import('@/components/pwa/notification-prompt').then((m) => m.NotificationPrompt),
  { ssr: false },
);
const GlobalCelebrations = dynamic(
  () => import('@/components/dashboard/global-celebrations').then((m) => m.GlobalCelebrations),
  { ssr: false },
);
const LazyToaster = dynamic(() => import('sonner').then((m) => m.Toaster), { ssr: false });

export function ClientWidgets() {
  return (
    <>
      <CommandPaletteLoader />
      <LazyToaster
        position="top-center"
        richColors
        duration={2800}
        style={{ zIndex: 'var(--z-toast, 200000)' }}
        toastOptions={{
          className: 'mt-safe',
          style: { zIndex: 'var(--z-toast, 200000)' },
        }}
      />
      <InstallPrompt />
      <OfflineBanner />
      <OfflinePackageSync />
      <NotificationPrompt />
      <OnboardingTrigger />
      <NotificationsProvider />
      <GlobalCelebrations />
      <SignupPrompt />
    </>
  );
}
