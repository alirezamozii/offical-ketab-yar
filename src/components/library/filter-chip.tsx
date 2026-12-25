'use client';

import { cn } from '@/lib/utils';

/**
 * Shared filter pill used in both desktop library filters and the mobile
 * bottom-sheet filter drawer.
 */
export function FilterChip({
  children,
  active,
  onClick,
  ariaLabel,
}: {
  children: React.ReactNode;
  active: boolean;
  onClick: () => void;
  ariaLabel?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={ariaLabel}
      aria-pressed={active}
      className={cn(
        'tap-feedback inline-flex max-w-full min-w-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-start text-xs font-medium transition-colors',
        active
          ? 'border-primary bg-primary/15 text-primary'
          : 'border-border bg-background text-muted-foreground hover:border-primary/50 hover:text-foreground',
      )}
    >
      {children}
    </button>
  );
}
