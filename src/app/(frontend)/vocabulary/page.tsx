import { SITE } from '@/lib/site';
import { VocabularyClient } from '@/components/vocabulary/vocabulary-client';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  alternates: { canonical: `${SITE.url}/vocabulary` },
  title: 'واژگان من — لایتنر و ۶ بازی تعاملی',
  description:
    'مرور لغات ذخیره‌شده از دل کتاب‌ها با لایتنر ۷ جعبه مهربان و ۶ بازی تعاملی: مرور هوشمند، کوئیز، شنیداری، تطبیق سریع، جمله‌سازی و املا.',
  robots: {
    index: true,
    follow: true,
  },
};

export default function VocabularyPage() {
  return (
    <div className="mx-auto max-w-5xl px-4 pt-6 pb-24 sm:px-6 sm:pt-8 sm:pb-12">
      <header className="mb-5 space-y-1 sm:mb-6">
        <h1 className="text-2xl font-black tracking-tight sm:text-3xl">واژگان و ۶ بازی یادگیری</h1>
        <p className="text-sm text-muted-foreground">
          مرور هوشمند با لایتنر ۷ جعبه مهربان — بدون فراموشی، مستقیم از دل کتاب‌هایی که می‌خوانی.
        </p>
      </header>
      <VocabularyClient />
    </div>
  );
}
