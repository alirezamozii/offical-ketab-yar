/**
 * src/lib/reader/page-meta.ts
 * -----------------------------------------------------------------------------
 * Safe helpers for parsing, validating, and merging structured `ReaderPageMeta`
 * stored in `BookPage.meta` (JSON string) across Prisma, Payload, API routes,
 * AI translation merging, and the bilingual reader.
 * -----------------------------------------------------------------------------
 */

import type { BilingualItemType, DiagramLabelPair, ReaderBlock, ReaderPageMeta } from './types';

const VALID_ITEM_TYPES = new Set<BilingualItemType>([
  'text',
  'heading',
  'image',
  'quote',
  'table',
  'list',
  'callout',
  'code',
  'footnote',
  'divider',
  'mixed',
]);

export function normalizeItemType(raw: unknown): BilingualItemType {
  const s = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  if (VALID_ITEM_TYPES.has(s as BilingualItemType)) {
    return s as BilingualItemType;
  }
  return 'text';
}

export function parsePageMeta(raw: unknown): ReaderPageMeta | undefined {
  if (!raw) return undefined;
  if (typeof raw === 'object' && !Array.isArray(raw)) {
    const obj = raw as ReaderPageMeta;
    return Object.keys(obj).length > 0 ? obj : undefined;
  }
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed || trimmed === '{}' || trimmed === 'null') return undefined;
  try {
    const parsed = JSON.parse(trimmed);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      const obj = parsed as ReaderPageMeta;
      return Object.keys(obj).length > 0 ? obj : undefined;
    }
  } catch {
    return undefined;
  }
  return undefined;
}

export function serializePageMeta(raw: unknown): string {
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return '{}';
    try {
      JSON.parse(trimmed);
      return trimmed;
    } catch {
      return '{}';
    }
  }
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    try {
      return JSON.stringify(raw);
    } catch {
      return '{}';
    }
  }
  return '{}';
}

export interface BlockTranslationPatch {
  fa?: string;
  farsi?: string;
  titleFa?: string;
  figureLabelFa?: string;
  tableLabelFa?: string;
  sideLabelsFa?: string[];
  captionFa?: string;
  creditFa?: string;
  attributionFa?: string;
  headersFa?: string[];
  rowsFa?: string[][];
  itemsFa?: string[];
  sectionsFa?: Array<{ headingFa?: string; itemsFa?: string[] }>;
  labels?: DiagramLabelPair[];
}

/**
 * Merge AI-returned per-block Persian translations back into a page's `blocks`
 * without ever touching image URLs, dimensions, presentation hints, or table structure.
 */
export function mergeBlockTranslations(
  blocks: ReaderBlock[],
  patches: Record<string, BlockTranslationPatch>,
): ReaderBlock[] {
  return blocks.map((block) => {
    const patch = patches[block.id];
    if (!patch) return block;

    switch (block.type) {
      case 'heading':
      case 'paragraph': {
        const fa = (patch.fa ?? patch.farsi ?? '').trim();
        return fa ? { ...block, farsi: fa } : block;
      }
      case 'quote': {
        const fa = (patch.fa ?? patch.farsi ?? '').trim();
        const attrFa = patch.attributionFa?.trim();
        return {
          ...block,
          ...(fa ? { farsi: fa } : {}),
          ...(attrFa ? { attributionFa: attrFa } : {}),
        };
      }
      case 'image': {
        return {
          ...block,
          ...(patch.figureLabelFa?.trim() ? { figureLabelFa: patch.figureLabelFa.trim() } : {}),
          ...(patch.titleFa?.trim() ? { titleFa: patch.titleFa.trim() } : {}),
          ...(Array.isArray(patch.sideLabelsFa) && patch.sideLabelsFa.length > 0
            ? { sideLabelsFa: patch.sideLabelsFa.map((s) => String(s).trim()) }
            : {}),
          ...(patch.captionFa?.trim() ? { captionFa: patch.captionFa.trim() } : {}),
          ...(patch.creditFa?.trim() ? { creditFa: patch.creditFa.trim() } : {}),
          ...(Array.isArray(patch.labels) && patch.labels.length > 0
            ? {
                labels: patch.labels
                  .filter((l) => l && typeof l.en === 'string')
                  .map((l) => ({ en: l.en.trim(), fa: l.fa?.trim() || undefined })),
              }
            : {}),
        };
      }
      case 'table': {
        return {
          ...block,
          ...(patch.tableLabelFa?.trim() ? { tableLabelFa: patch.tableLabelFa.trim() } : {}),
          ...(patch.titleFa?.trim() ? { titleFa: patch.titleFa.trim() } : {}),
          ...(patch.captionFa?.trim() ? { captionFa: patch.captionFa.trim() } : {}),
          ...(patch.creditFa?.trim() ? { creditFa: patch.creditFa.trim() } : {}),
          ...(Array.isArray(patch.headersFa) && patch.headersFa.length > 0
            ? { headersFa: patch.headersFa.map((h) => String(h).trim()) }
            : {}),
          ...(Array.isArray(patch.rowsFa) && patch.rowsFa.length > 0
            ? {
                rowsFa: patch.rowsFa.map((row) =>
                  Array.isArray(row) ? row.map((c) => String(c).trim()) : [],
                ),
              }
            : {}),
          ...(block.sections && Array.isArray(patch.sectionsFa) && patch.sectionsFa.length > 0
            ? {
                sections: block.sections.map((sec, idx) => {
                  const sp = patch.sectionsFa?.[idx];
                  if (!sp) return sec;
                  return {
                    ...sec,
                    ...(sp.headingFa?.trim() ? { headingFa: sp.headingFa.trim() } : {}),
                    ...(Array.isArray(sp.itemsFa) && sp.itemsFa.length > 0
                      ? { itemsFa: sp.itemsFa.map((it) => String(it).trim()) }
                      : {}),
                  };
                }),
              }
            : {}),
        };
      }
      case 'list':
      case 'callout': {
        return {
          ...block,
          ...(patch.titleFa?.trim() ? { titleFa: patch.titleFa.trim() } : {}),
          ...(Array.isArray(patch.itemsFa) && patch.itemsFa.length > 0
            ? { itemsFa: patch.itemsFa.map((it) => String(it).trim()) }
            : {}),
        };
      }
      case 'footnote': {
        const fa = (patch.fa ?? patch.farsi ?? '').trim();
        return fa ? { ...block, farsi: fa } : block;
      }
      default:
        return block;
    }
  });
}

/**
 * Extract only the translatable text payload from a page's blocks so AI prompts
 * stay compact and NEVER expose image URLs, blurhashes, or binary metadata.
 */
export function extractTranslatableBlocks(blocks: ReaderBlock[]): Array<Record<string, unknown>> {
  const out: Array<Record<string, unknown>> = [];
  for (const b of blocks) {
    if (b.type === 'divider' || b.type === 'code') continue;
    if (b.type === 'image') {
      if (b.presentation === 'logo' || b.presentation === 'divider') continue;
      if (
        b.figureLabel ||
        b.titleEn ||
        b.sideLabelsEn?.length ||
        b.captionEn ||
        b.creditEn ||
        b.labels?.length
      ) {
        out.push({
          id: b.id,
          type: 'image',
          ...(b.figureLabel ? { figureLabel: b.figureLabel } : {}),
          ...(b.titleEn ? { titleEn: b.titleEn } : {}),
          ...(b.sideLabelsEn?.length ? { sideLabelsEn: b.sideLabelsEn } : {}),
          ...(b.captionEn ? { captionEn: b.captionEn } : {}),
          ...(b.creditEn ? { creditEn: b.creditEn } : {}),
          ...(b.labels?.length ? { labels: b.labels.map((l) => l.en) } : {}),
        });
      }
      continue;
    }
    if (b.type === 'heading' || b.type === 'paragraph') {
      out.push({ id: b.id, type: b.type, en: b.english });
      continue;
    }
    if (b.type === 'quote') {
      out.push({
        id: b.id,
        type: 'quote',
        en: b.english,
        ...(b.attributionEn ? { attributionEn: b.attributionEn } : {}),
      });
      continue;
    }
    if (b.type === 'table') {
      out.push({
        id: b.id,
        type: 'table',
        ...(b.tableLabel ? { tableLabel: b.tableLabel } : {}),
        ...(b.titleEn ? { titleEn: b.titleEn } : {}),
        ...(b.sections?.length
          ? { sections: b.sections.map((s) => ({ headingEn: s.headingEn, itemsEn: s.itemsEn })) }
          : {
              ...(b.headersEn?.length ? { headersEn: b.headersEn } : {}),
              rowsEn: b.rowsEn,
            }),
        ...(b.captionEn ? { captionEn: b.captionEn } : {}),
        ...(b.creditEn ? { creditEn: b.creditEn } : {}),
      });
      continue;
    }
    if (b.type === 'list' || b.type === 'callout') {
      out.push({
        id: b.id,
        type: b.type,
        ...(b.titleEn ? { titleEn: b.titleEn } : {}),
        itemsEn: b.itemsEn,
      });
      continue;
    }
    if (b.type === 'footnote') {
      out.push({ id: b.id, type: 'footnote', label: b.label, en: b.english });
    }
  }
  return out;
}
