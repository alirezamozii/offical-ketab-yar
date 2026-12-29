'use client';

/**
 * src/components/reader/text-with-highlights.tsx
 * -----------------------------------------------------------------------------
 * Renders a single paragraph (EN or FA) with non-overlapping `<mark>` segments
 * produced by `buildRenderSegments`, supporting:
 *   - Exact phrase-level & split-verb Persian highlights
 *   - Live Preview (`draftSelection`) with dashed translucent styling before save
 *   - Linked Hover (`hoveredQuoteId`) lighting up both EN & FA spans simultaneously
 *   - Click on any highlight to open the Highlights Panel on that quote
 *   - Zero interference when there are no highlights or previews for this paragraph
 * -----------------------------------------------------------------------------
 */

import { buildRenderSegments, type HighlightOverlayItem } from '@/lib/reader/highlight-engine';
import { HIGHLIGHT_COLORS, type HighlightColor } from '@/lib/reader/types';
import { cn } from '@/lib/utils';
import { useMemo } from 'react';

interface TextWithHighlightsProps {
  text: string;
  overlays: HighlightOverlayItem[];
  hoveredQuoteId: string | null;
  onHoverQuote: (id: string | null) => void;
  onClickQuote: (id: string) => void;
  accent: string;
  fallbackRender?: (text: string) => React.ReactNode;
}

const PREVIEW_BG = 'rgba(205, 184, 154, 0.24)';

export function TextWithHighlights({
  text,
  overlays,
  hoveredQuoteId,
  onHoverQuote,
  onClickQuote,
  accent,
  fallbackRender,
}: TextWithHighlightsProps) {
  const segments = useMemo(() => buildRenderSegments(text, overlays), [text, overlays]);

  if (!overlays.length) {
    return <>{fallbackRender ? fallbackRender(text) : text}</>;
  }

  return (
    <>
      {segments.map((seg) => {
        if (seg.quoteIds.length === 0) {
          return <span key={`${seg.start}-${seg.end}`}>{seg.text}</span>;
        }

        const isLinkedHover = Boolean(hoveredQuoteId && seg.quoteIds.includes(hoveredQuoteId));
        const primaryId = seg.quoteIds.find((id) => id !== '__draft__') ?? seg.quoteIds[0];
        const colorKey = seg.color as HighlightColor | undefined;
        const baseBg = seg.isPreview
          ? PREVIEW_BG
          : colorKey && HIGHLIGHT_COLORS[colorKey]
            ? HIGHLIGHT_COLORS[colorKey]
            : HIGHLIGHT_COLORS.yellow;

        return (
          <mark
            key={`${seg.start}-${seg.end}`}
            data-quote-ids={seg.quoteIds.join(' ')}
            data-preview={seg.isPreview ? 'true' : undefined}
            data-linked-hover={isLinkedHover ? 'true' : undefined}
            className={cn(
              'rounded-[3px] px-[1px] text-inherit transition-[background-color,box-shadow,filter,opacity] duration-150',
              !seg.isPreview && 'cursor-pointer',
              seg.isPreview && 'opacity-85',
            )}
            style={{
              backgroundColor: baseBg,
              ...(seg.isPreview
                ? {
                    borderBottom: `1.5px dashed ${accent}`,
                  }
                : undefined),
              ...(isLinkedHover
                ? {
                    filter: 'brightness(1.18)',
                    boxShadow: `0 0 0 1.5px ${accent}, 0 2px 10px ${baseBg}`,
                  }
                : undefined),
            }}
            onMouseEnter={() => {
              if (!seg.isPreview && primaryId) onHoverQuote(primaryId);
            }}
            onMouseLeave={() => {
              if (!seg.isPreview) onHoverQuote(null);
            }}
            onClick={(e) => {
              if (seg.isPreview || !primaryId) return;
              // Do not hijack clicks while user is actively dragging a new selection
              const sel = typeof window !== 'undefined' ? window.getSelection()?.toString() : '';
              if (sel && sel.trim().length > 0) return;
              e.stopPropagation();
              onClickQuote(primaryId);
            }}
          >
            {seg.text}
          </mark>
        );
      })}
    </>
  );
}
