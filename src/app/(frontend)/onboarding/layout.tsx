import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'تنظیمات اولیه',
  robots: { index: false, follow: false },
}

export default function OnboardingLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return children
}
