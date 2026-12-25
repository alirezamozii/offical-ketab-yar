import {
  BarChart3,
  BookMarked,
  BookOpen,
  Feather,
  FileText,
  Library,
  Quote,
  Sparkles,
  type LucideIcon,
} from 'lucide-react';

export type NavTier = 'primary' | 'secondary' | 'tertiary';

export interface SiteNavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  accessKey: string;
  tier: NavTier;
}

export const FOCUS_RING =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background rounded-lg';

export const SITE_NAV_ITEMS: readonly SiteNavItem[] = [
  { href: '/', label: 'خانه', icon: BookOpen, accessKey: 'h', tier: 'primary' },
  { href: '/library', label: 'کتابخانه', icon: Library, accessKey: 'l', tier: 'primary' },
  { href: '/quotes', label: 'کوت‌ها', icon: Quote, accessKey: 'q', tier: 'primary' },
  { href: '/authors', label: 'نویسندگان', icon: Feather, accessKey: 'a', tier: 'primary' },
  { href: '/blog', label: 'بلاگ', icon: FileText, accessKey: 'g', tier: 'secondary' },
  { href: '/dashboard', label: 'داشبورد', icon: Sparkles, accessKey: 'd', tier: 'secondary' },
  { href: '/vocabulary', label: 'واژگان', icon: BookMarked, accessKey: 'v', tier: 'tertiary' },
  { href: '/leaderboard', label: 'لیدربورد', icon: BarChart3, accessKey: 'b', tier: 'tertiary' },
] as const;

export function isNavHrefActive(href: string, pathname: string): boolean {
  return href === '/' ? pathname === '/' : pathname.startsWith(href);
}
