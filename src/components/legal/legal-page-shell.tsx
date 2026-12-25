/**
 * LegalPageShell — shared responsive layout for /terms, /privacy, /cookies and /dmca.
 *
 * Each legal page passes its own accent theme, eyebrow label, optional
 * unique highlights strip, and sections so every page feels distinct while
 * remaining mobile-first and accessible.
 */

import Link from 'next/link';
import type { LucideIcon } from 'lucide-react';
import { ChevronLeft, Clock, FileText } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import { toPersianDigits } from '@/lib/typography';
import { cn } from '@/lib/utils';

export type LegalAccent = 'gold' | 'emerald' | 'cyan' | 'rose';

export interface LegalSectionData {
  /** Anchor id, used by the TOC + the section heading. */
  id: string;
  /** Heading text (Persian). */
  title: string;
  /** Body — JSX so we can use paragraphs, lists, links, callouts. */
  body: React.ReactNode;
}

interface LegalPageShellProps {
  icon: LucideIcon;
  title: string;
  subtitle: string;
  /** Short category badge above title, unique per page. */
  eyebrow?: string;
  /** Visual accent palette unique to each legal page. */
  accent?: LegalAccent;
  /** Current route path (e.g. "/terms") to highlight in the bottom legal nav. */
  currentPath?: '/terms' | '/privacy' | '/cookies' | '/dmca';
  /** Persian date string, e.g. "۲۲ تیر ۱۴۰۴". */
  lastUpdated: string;
  /** Optional unique summary/highlight strip rendered below the hero header. */
  highlights?: React.ReactNode;
  /** Sections to render + wire into the TOC. */
  sections: LegalSectionData[];
  /** Optional CTA at the bottom (usually a "contact support" link). */
  footerCta?: React.ReactNode;
}

const ACCENT_MAP: Record<
  LegalAccent,
  {
    heroBg: string;
    heroBorder: string;
    iconBox: string;
    badge: string;
    dot: string;
    number: string;
    tocHover: string;
    sectionAccent: string;
  }
> = {
  gold: {
    heroBg:
      'from-gold-500/12 via-gold-500/4 to-transparent dark:from-gold-500/15 dark:via-gold-500/5',
    heroBorder: 'border-gold-500/25',
    iconBox: 'from-gold-500 to-gold-700 shadow-gold-500/25',
    badge: 'border-gold-500/25 bg-gold-500/10 text-gold-700 dark:text-gold-300',
    dot: 'bg-gold-500',
    number: 'text-gold-600 dark:text-gold-400',
    tocHover: 'hover:bg-gold-500/10 hover:text-gold-700 dark:hover:text-gold-300',
    sectionAccent: 'border-s-2 border-s-gold-500/60',
  },
  emerald: {
    heroBg:
      'from-emerald-500/12 via-emerald-500/4 to-transparent dark:from-emerald-500/15 dark:via-emerald-500/5',
    heroBorder: 'border-emerald-500/25',
    iconBox: 'from-emerald-500 to-teal-700 shadow-emerald-500/25',
    badge: 'border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
    dot: 'bg-emerald-500',
    number: 'text-emerald-600 dark:text-emerald-400',
    tocHover: 'hover:bg-emerald-500/10 hover:text-emerald-700 dark:hover:text-emerald-300',
    sectionAccent: 'border-s-2 border-s-emerald-500/60',
  },
  cyan: {
    heroBg:
      'from-cyan-500/12 via-sky-500/4 to-transparent dark:from-cyan-500/15 dark:via-sky-500/5',
    heroBorder: 'border-cyan-500/25',
    iconBox: 'from-cyan-500 to-sky-700 shadow-cyan-500/25',
    badge: 'border-cyan-500/25 bg-cyan-500/10 text-cyan-700 dark:text-cyan-300',
    dot: 'bg-cyan-500',
    number: 'text-cyan-600 dark:text-cyan-400',
    tocHover: 'hover:bg-cyan-500/10 hover:text-cyan-700 dark:hover:text-cyan-300',
    sectionAccent: 'border-s-2 border-s-cyan-500/60',
  },
  rose: {
    heroBg:
      'from-rose-500/12 via-amber-500/4 to-transparent dark:from-rose-500/15 dark:via-amber-500/5',
    heroBorder: 'border-rose-500/25',
    iconBox: 'from-rose-500 to-amber-700 shadow-rose-500/25',
    badge: 'border-rose-500/25 bg-rose-500/10 text-rose-700 dark:text-rose-300',
    dot: 'bg-rose-500',
    number: 'text-rose-600 dark:text-rose-400',
    tocHover: 'hover:bg-rose-500/10 hover:text-rose-700 dark:hover:text-rose-300',
    sectionAccent: 'border-s-2 border-s-rose-500/60',
  },
};

const LEGAL_NAV = [
  { href: '/terms', label: 'قوانین و شرایط استفاده' },
  { href: '/privacy', label: 'حریم خصوصی' },
  { href: '/cookies', label: 'سیاست کوکی' },
  { href: '/dmca', label: 'DMCA و کپی‌رایت' },
] as const;

export function LegalPageShell({
  icon: Icon,
  title,
  subtitle,
  eyebrow,
  accent = 'gold',
  currentPath,
  lastUpdated,
  highlights,
  sections,
  footerCta,
}: LegalPageShellProps) {
  const theme = ACCENT_MAP[accent];

  return (
    <div className="mx-auto w-full max-w-5xl px-3.5 py-6 sm:px-6 sm:py-10 lg:py-14">
      {/* ── Hero Header ─────────────────────────────────────────────────────── */}
      <header
        className={cn(
          'relative mb-6 overflow-hidden rounded-2xl border bg-gradient-to-b p-5 text-center sm:mb-8 sm:rounded-3xl sm:p-8 lg:p-10',
          theme.heroBg,
          theme.heroBorder,
        )}
      >
        <div className="mx-auto flex max-w-2xl flex-col items-center gap-3 sm:gap-4">
          <span
            className={cn(
              'flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br text-white shadow-lg sm:h-14 sm:w-14',
              theme.iconBox,
            )}
          >
            <Icon className="h-6 w-6 sm:h-7 sm:w-7" />
          </span>

          {eyebrow ? (
            <span
              className={cn(
                'inline-flex items-center gap-1.5 rounded-full border px-3 py-0.5 text-[11px] font-semibold sm:text-xs',
                theme.badge,
              )}
            >
              <span className={cn('h-1.5 w-1.5 rounded-full', theme.dot)} />
              {eyebrow}
            </span>
          ) : null}

          <h1 className="text-2xl font-extrabold tracking-tight text-foreground sm:text-3xl lg:text-4xl">
            {title}
          </h1>

          <p className="text-xs leading-relaxed text-muted-foreground sm:text-sm md:text-base">
            {subtitle}
          </p>

          <div className="flex flex-wrap items-center justify-center gap-2 pt-1 text-[11px] text-muted-foreground sm:gap-3 sm:text-xs">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-border/60 bg-background/70 px-3 py-1 backdrop-blur-sm">
              <Clock className={cn('h-3.5 w-3.5', theme.number)} />
              بروزرسانی: {lastUpdated}
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-border/60 bg-background/70 px-3 py-1 backdrop-blur-sm">
              <FileText className={cn('h-3.5 w-3.5', theme.number)} />
              {toPersianDigits(String(sections.length))} بخش
            </span>
          </div>
        </div>
      </header>

      {/* ── Page-specific Highlights / Summary Strip ────────────────────────── */}
      {highlights ? <div className="mb-6 sm:mb-8">{highlights}</div> : null}

      {/* ── Body: TOC (rail) + sections ─────────────────────────────────────── */}
      <div className="grid min-w-0 gap-5 lg:grid-cols-[240px_1fr] lg:gap-7">
        {/* Table of contents — sticky rail on lg+, horizontal pill strip on mobile */}
        <aside className="min-w-0 lg:sticky lg:top-24 lg:self-start">
          <nav
            aria-label="فهرست بخش‌ها"
            className="rounded-2xl border border-border/60 bg-card/90 p-3 shadow-sm backdrop-blur-sm sm:p-4"
          >
            <p className="mb-2 px-1 text-[11px] font-bold tracking-wide text-foreground sm:text-xs">
              فهرست سریع
            </p>
            <ul className="flex gap-1.5 overflow-x-auto pb-1 lg:flex-col lg:gap-1 lg:overflow-visible lg:pb-0">
              {sections.map((s, i) => (
                <li key={s.id} className="shrink-0 lg:shrink">
                  <a
                    href={`#${s.id}`}
                    className={cn(
                      'flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-border/40 bg-background/60 px-2.5 py-1.5 text-xs text-muted-foreground transition-colors lg:border-0 lg:bg-transparent lg:whitespace-normal',
                      theme.tocHover,
                    )}
                  >
                    <span
                      className={cn('font-mono text-[11px] font-bold tabular-nums', theme.number)}
                    >
                      {toPersianDigits(String(i + 1).padStart(2, '0'))}
                    </span>
                    <span className="lg:line-clamp-2">{s.title}</span>
                  </a>
                </li>
              ))}
            </ul>
          </nav>
        </aside>

        {/* Sections list — min-w-0 prevents long URLs/tables from breaking mobile width */}
        <div className="min-w-0 space-y-4 sm:space-y-5">
          {sections.map((s, i) => (
            <Card
              key={s.id}
              id={s.id}
              className={cn(
                'scroll-mt-24 overflow-hidden border-border/60 shadow-sm',
                theme.sectionAccent,
              )}
            >
              <CardHeader className="px-4 py-4 sm:px-6 sm:py-5">
                <CardTitle className="flex items-baseline gap-2.5 text-base leading-snug sm:gap-3 sm:text-lg">
                  <span
                    className={cn('shrink-0 font-mono text-xs font-bold sm:text-sm', theme.number)}
                  >
                    {toPersianDigits(String(i + 1).padStart(2, '0'))}
                  </span>
                  <span className="break-words">{s.title}</span>
                </CardTitle>
              </CardHeader>
              <Separator className="bg-border/50" />
              <CardContent className="space-y-3 break-words px-4 py-4 text-[13.5px] leading-7 text-foreground/90 sm:px-6 sm:py-5 sm:text-sm">
                {s.body}
              </CardContent>
            </Card>
          ))}
        </div>
      </div>

      {/* ── Cross-navigation between legal pages ────────────────────────────── */}
      <nav
        aria-label="سایر اسناد قانونی"
        className="mt-8 rounded-2xl border border-border/60 bg-card/60 p-4 sm:mt-10 sm:p-5"
      >
        <p className="mb-3 text-center text-xs font-semibold text-muted-foreground">
          اسناد قانونی و راهنمای بوکزی
        </p>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {LEGAL_NAV.map((item) => {
            const active = item.href === currentPath;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  'flex items-center justify-center rounded-xl border px-3 py-2 text-center text-xs font-medium transition-colors',
                  active
                    ? cn('font-bold', theme.badge)
                    : 'border-border/60 bg-background/60 text-muted-foreground hover:bg-accent hover:text-foreground',
                )}
              >
                {item.label}
              </Link>
            );
          })}
        </div>
      </nav>

      {footerCta ? (
        <div className="mt-6 text-center text-sm text-muted-foreground">{footerCta}</div>
      ) : null}
    </div>
  );
}

/* ── Re-usable bits for section bodies ─────────────────────────────────────── */

export function P({ children }: { children: React.ReactNode }) {
  return <p className="leading-7 text-foreground/90">{children}</p>;
}

export function Ul({ children }: { children: React.ReactNode }) {
  return <ul className="list-disc space-y-1.5 pr-4 sm:pr-5">{children}</ul>;
}

export function Li({ children }: { children: React.ReactNode }) {
  return <li className="leading-7 text-foreground/90">{children}</li>;
}

export function Callout({
  children,
  tone = 'gold',
}: {
  children: React.ReactNode;
  tone?: 'gold' | 'warning';
}) {
  const toneClass =
    tone === 'warning'
      ? 'border-amber-500/40 bg-amber-500/8 text-amber-900 dark:text-amber-200'
      : 'border-gold-500/40 bg-gold-500/8 text-gold-900 dark:text-gold-200';
  return (
    <div className={`rounded-xl border px-3.5 py-3 text-xs leading-6 sm:px-4 ${toneClass}`}>
      {children}
    </div>
  );
}

export function ContactLine({ email }: { email: string }) {
  return (
    <p className="flex flex-wrap items-center justify-center gap-1.5 text-center text-xs text-muted-foreground">
      <ChevronLeft className="h-3 w-3 shrink-0 rotate-180 text-gold-500" />
      <span>سوال دیگری دارید؟ به</span>
      <a
        href={`mailto:${email}`}
        className="break-all font-medium text-gold-700 underline-offset-4 hover:underline dark:text-gold-300"
        dir="ltr"
      >
        {email}
      </a>
      <span>ایمیل بزنید.</span>
    </p>
  );
}
