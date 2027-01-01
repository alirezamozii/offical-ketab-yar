'use client';

import React, { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowDown,
  ArrowUp,
  Check,
  ChevronDown,
  ChevronUp,
  Code2,
  Frame,
  Image as ImageIcon,
  Languages,
  List,
  Loader2,
  Move,
  PanelLeft,
  PanelRight,
  Plus,
  Quote,
  ScanText,
  Table2,
  Trash2,
  Type,
  Upload,
  X,
} from 'lucide-react';
import { getDiagramImageStyle } from '@/components/reader/reader-blocks';
import { formatFaNumber } from '@/lib/admin-helpers';
import { parsePageMeta } from '@/lib/reader/page-meta';
import type {
  ImageBlockAlign,
  ImageBlockSpacing,
  OcrLineBox,
  ReaderBlock,
  ReaderPageMeta,
  ReaderTheme,
} from '@/lib/reader/types';

interface ThemeTokens {
  bg: string;
  text: string;
  accent: string;
  accentFg?: string;
  border: string;
  muted: string;
}

interface ReaderAdminBlocksEditorProps {
  pageNumber: number;
  meta: unknown;
  pageEnglish?: string;
  pageFarsi?: string;
  bookTitle?: string;
  bookLevel?: string;
  readerTheme?: ReaderTheme;
  themeStyle: ThemeTokens;
  onChangeMeta: (nextMeta: ReaderPageMeta) => void;
}

const BLOCK_TYPE_LABEL: Record<ReaderBlock['type'], string> = {
  heading: 'تیتر',
  paragraph: 'پاراگراف',
  image: 'تصویر / نمودار',
  table: 'جدول',
  list: 'فهرست',
  quote: 'نقل‌قول',
  callout: 'نکته کلیدی',
  code: 'کد',
  footnote: 'پانویس',
  divider: 'جداکننده',
};

const WIDTH_PRESETS = [30, 50, 70, 85, 100] as const;

const ALIGN_OPTIONS: Array<{
  value: ImageBlockAlign;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { value: 'right', label: 'راست', icon: AlignRight },
  { value: 'center', label: 'وسط', icon: AlignCenter },
  { value: 'left', label: 'چپ', icon: AlignLeft },
  { value: 'float-right', label: 'شناور راست', icon: PanelRight },
  { value: 'float-left', label: 'شناور چپ', icon: PanelLeft },
];

const SPACING_OPTIONS: Array<{ value: ImageBlockSpacing; label: string }> = [
  { value: 'compact', label: 'فشرده' },
  { value: 'normal', label: 'عادی' },
  { value: 'relaxed', label: 'باز' },
];

function splitParagraphText(text: string | null | undefined): string[] {
  if (!text || !text.trim()) return [];
  return text.split(/\n{2,}/).map((p) => p.replace(/^\n+|\n+$/g, '')).filter(Boolean);
}

/**
 * Ensures adding an image block to a plain-text page preserves all existing
 * paragraphs inside `meta.blocks` so Read Mode renders text AND image in order.
 */
function ensureBlocksWithTextPreserved(
  parsedMeta: ReaderPageMeta | undefined,
  pageNumber: number,
  pageEnglish?: string,
  pageFarsi?: string,
): ReaderBlock[] {
  if (parsedMeta?.blocks && parsedMeta.blocks.length > 0) {
    return parsedMeta.blocks;
  }

  const enParas = splitParagraphText(pageEnglish);
  const faParas = splitParagraphText(pageFarsi);
  const count = Math.max(enParas.length, faParas.length);
  const seeded: ReaderBlock[] = [];
  for (let i = 0; i < count; i++) {
    seeded.push({
      id: `p${pageNumber}-para-${i + 1}`,
      type: 'paragraph',
      english: enParas[i] || '',
      farsi: faParas[i] || undefined,
    });
  }
  return seeded;
}

function summarizeNeighborBlock(block: ReaderBlock | undefined): string {
  if (!block) return '';
  switch (block.type) {
    case 'paragraph': {
      const sample = (block.farsi || block.english || '').trim().replace(/\s+/g, ' ');
      return sample ? `پاراگراف «${sample.slice(0, 28)}${sample.length > 28 ? '…' : ''}»` : 'پاراگراف';
    }
    case 'heading': {
      const sample = (block.farsi || block.english || '').trim();
      return sample ? `تیتر «${sample.slice(0, 24)}»` : 'تیتر';
    }
    case 'image':
      return block.figureLabelFa || block.figureLabel || 'تصویر دیگر';
    case 'table':
      return block.tableLabelFa || block.tableLabel || 'جدول';
    case 'quote':
      return 'نقل‌قول';
    case 'list':
      return 'فهرست';
    case 'callout':
      return 'نکته کلیدی';
    default:
      return BLOCK_TYPE_LABEL[block.type];
  }
}

async function optimizeImageFileToDataUrl(file: File): Promise<{
  dataUrl: string;
  width: number;
  height: number;
}> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('خواندن فایل تصویر ناموفق بود.'));
      el.src = objectUrl;
    });

    const natW = Math.max(1, img.naturalWidth || 800);
    const natH = Math.max(1, img.naturalHeight || 600);
    const maxDim = 1400;
    const scale = Math.min(1, maxDim / Math.max(natW, natH));
    const targetW = Math.max(1, Math.round(natW * scale));
    const targetH = Math.max(1, Math.round(natH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('پردازش تصویر در مرورگر پشتیبانی نمی‌شود.');
    ctx.drawImage(img, 0, 0, targetW, targetH);

    // Keep PNG when file may contain transparency, otherwise crisp JPEG/WebP
    const mime =
      file.type === 'image/png' || file.type === 'image/webp' ? 'image/webp' : 'image/jpeg';
    const dataUrl = canvas.toDataURL(mime, 0.88);
    return { dataUrl, width: targetW, height: targetH };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

function BlockTypeIcon({ type }: { type: ReaderBlock['type'] }) {
  switch (type) {
    case 'image':
      return <ImageIcon className="h-3.5 w-3.5 shrink-0" />;
    case 'table':
      return <Table2 className="h-3.5 w-3.5 shrink-0" />;
    case 'list':
    case 'callout':
      return <List className="h-3.5 w-3.5 shrink-0" />;
    case 'quote':
      return <Quote className="h-3.5 w-3.5 shrink-0" />;
    case 'code':
      return <Code2 className="h-3.5 w-3.5 shrink-0" />;
    default:
      return <Type className="h-3.5 w-3.5 shrink-0" />;
  }
}

export function ReaderAdminBlocksEditor({
  pageNumber,
  meta,
  pageEnglish,
  pageFarsi,
  bookTitle,
  bookLevel,
  readerTheme = 'light',
  themeStyle,
  onChangeMeta,
}: ReaderAdminBlocksEditorProps) {
  const parsedMeta = useMemo<ReaderPageMeta | undefined>(() => parsePageMeta(meta), [meta]);
  const blocks = useMemo<ReaderBlock[]>(() => parsedMeta?.blocks || [], [parsedMeta]);

  // Only edit genuine structured / non-prose elements here (images, OCR overlays, tables, lists, callouts, quotes, footnotes).
  const editableBlocks = useMemo(
    () =>
      blocks.filter(
        (b) =>
          b.type !== 'divider' &&
          b.type !== 'code' &&
          b.type !== 'heading' &&
          b.type !== 'paragraph' &&
          !(b.type === 'image' && (b.presentation === 'logo' || b.presentation === 'divider')),
      ),
    [blocks],
  );

  const [expanded, setExpanded] = useState<boolean>(() => editableBlocks.length > 0);
  const [focusedOcrKey, setFocusedOcrKey] = useState<string | null>(null);
  const [openOcrCoordKeys, setOpenOcrCoordKeys] = useState<Record<string, boolean>>({});
  const [openImageReplaceId, setOpenImageReplaceId] = useState<string | null>(null);
  const [replaceUrlInput, setReplaceUrlInput] = useState('');
  const ocrInputRefs = useRef<Record<string, HTMLInputElement | null>>({});

  // Add New Image bar
  const [showAddImageForm, setShowAddImageForm] = useState(false);
  const [newImgUrl, setNewImgUrl] = useState('');
  const [newImgCaption, setNewImgCaption] = useState('');
  const [newImgBusy, setNewImgBusy] = useState(false);
  const [newImgError, setNewImgError] = useState<string | null>(null);
  const addImageFileRef = useRef<HTMLInputElement | null>(null);

  // Dragging width readout state
  const [draggingWidthBlockId, setDraggingWidthBlockId] = useState<string | null>(null);

  const [showRawJson, setShowRawJson] = useState(false);
  const [rawDraft, setRawDraft] = useState('');
  const [rawError, setRawError] = useState<string | null>(null);
  const [rawSaved, setRawSaved] = useState(false);
  const [busyBlockId, setBusyBlockId] = useState<string | null>(null);
  const [blockNotice, setBlockNotice] = useState<{
    blockId: string;
    ok: boolean;
    text: string;
  } | null>(null);

  const stats = useMemo(() => {
    let images = 0;
    let tables = 0;
    let others = 0;
    let ocrTotal = 0;
    let ocrDone = 0;
    for (const b of editableBlocks) {
      if (b.type === 'image') {
        images++;
        if (b.ocrLines) {
          for (const l of b.ocrLines) {
            if (l.text.trim() || l.fa?.trim()) {
              ocrTotal++;
              if (l.fa?.trim()) ocrDone++;
            }
          }
        }
      } else if (b.type === 'table') {
        tables++;
      } else {
        others++;
      }
    }
    return { total: editableBlocks.length, images, tables, others, ocrTotal, ocrDone };
  }, [editableBlocks]);

  const updateBlock = (blockId: string, updater: (prev: ReaderBlock) => ReaderBlock) => {
    const nextBlocks = blocks.map((b) => (b.id === blockId ? updater(b) : b));
    onChangeMeta({
      ...(parsedMeta || { version: 1 }),
      blocks: nextBlocks,
    });
  };

  const moveBlockInPage = (blockId: string, direction: -1 | 1) => {
    const currentIndex = blocks.findIndex((b) => b.id === blockId);
    if (currentIndex === -1) return;
    const targetIndex = currentIndex + direction;
    if (targetIndex < 0 || targetIndex >= blocks.length) return;
    const nextBlocks = blocks.slice();
    const [moved] = nextBlocks.splice(currentIndex, 1);
    nextBlocks.splice(targetIndex, 0, moved);
    onChangeMeta({
      ...(parsedMeta || { version: 1 }),
      blocks: nextBlocks,
    });
  };

  const removeBlockFromPage = (blockId: string) => {
    const nextBlocks = blocks.filter((b) => b.id !== blockId);
    onChangeMeta({
      ...(parsedMeta || { version: 1 }),
      blocks: nextBlocks,
    });
  };

  const addImageBlockToPage = (
    url: string,
    opts?: { width?: number; height?: number; captionFa?: string },
  ) => {
    const cleanUrl = url.trim();
    if (!cleanUrl) {
      setNewImgError('آدرس تصویر یا فایل تصویری انتخاب نشده است.');
      return;
    }

    const baseBlocks = ensureBlocksWithTextPreserved(
      parsedMeta,
      pageNumber,
      pageEnglish,
      pageFarsi,
    );
    const id = `p${pageNumber}-img-${Date.now().toString(36).slice(-5)}`;
    const newImage: Extract<ReaderBlock, { type: 'image' }> = {
      id,
      type: 'image',
      url: cleanUrl,
      alt: opts?.captionFa || `Image on page ${pageNumber}`,
      captionFa: opts?.captionFa?.trim() || undefined,
      width: opts?.width,
      height: opts?.height,
      aspectRatio:
        opts?.width && opts?.height ? Number((opts.width / opts.height).toFixed(3)) : undefined,
      presentation: 'photo',
      hasLightBg: false,
      isMonochrome: false,
      maxWidthPct: 80,
      align: 'center',
      spacing: 'normal',
      showFrame: true,
    };

    onChangeMeta({
      ...(parsedMeta || { version: 1 }),
      blocks: [...baseBlocks, newImage],
    });
    setNewImgUrl('');
    setNewImgCaption('');
    setNewImgError(null);
    setShowAddImageForm(false);
    setExpanded(true);
  };

  const handleAddImageFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setNewImgBusy(true);
    setNewImgError(null);
    try {
      const res = await optimizeImageFileToDataUrl(file);
      addImageBlockToPage(res.dataUrl, {
        width: res.width,
        height: res.height,
        captionFa: newImgCaption,
      });
    } catch (err) {
      setNewImgError(err instanceof Error ? err.message : 'بارگذاری تصویر ناموفق بود.');
    } finally {
      setNewImgBusy(false);
    }
  };

  const handleReplaceBlockFile = async (
    blockId: string,
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const res = await optimizeImageFileToDataUrl(file);
      updateBlock(blockId, (prev) => ({
        ...(prev as Extract<ReaderBlock, { type: 'image' }>),
        url: res.dataUrl,
        width: res.width,
        height: res.height,
        aspectRatio: Number((res.width / res.height).toFixed(3)),
      }));
      setOpenImageReplaceId(null);
    } catch {
      setBlockNotice({
        blockId,
        ok: false,
        text: 'خواندن فایل تصویر جدید ناموفق بود.',
      });
    }
  };

  const handleAutoTranslateBlock = async (block: ReaderBlock) => {
    if (busyBlockId) return;
    setBusyBlockId(block.id);
    setBlockNotice(null);
    try {
      const { translateDraftBlockAction } = await import('@/payload/components/content-actions');
      const res = await translateDraftBlockAction(block, {
        bookTitle,
        level: bookLevel,
      });
      if (!res.success || !res.block) {
        setBlockNotice({
          blockId: block.id,
          ok: false,
          text: res.message || 'ترجمه هوشمند ناموفق بود.',
        });
        return;
      }
      updateBlock(block.id, () => res.block as ReaderBlock);
      setBlockNotice({
        blockId: block.id,
        ok: true,
        text:
          res.warnings && res.warnings.length > 0
            ? `${res.message} — ${res.warnings[0]}`
            : res.message || 'ترجمه اعمال شد.',
      });
    } catch (err) {
      setBlockNotice({
        blockId: block.id,
        ok: false,
        text: err instanceof Error ? err.message : 'خطا در ارتباط با سرویس ترجمه.',
      });
    } finally {
      setBusyBlockId(null);
    }
  };

  const openRawJson = () => {
    if (!showRawJson) {
      setRawDraft(JSON.stringify(parsedMeta || {}, null, 2));
      setRawError(null);
      setRawSaved(false);
    }
    setShowRawJson((v) => !v);
  };

  const applyRawJson = () => {
    try {
      const next = JSON.parse(rawDraft);
      if (!next || typeof next !== 'object' || Array.isArray(next)) {
        throw new Error('ریشه JSON باید یک آبجکت معتبر باشد.');
      }
      onChangeMeta(next as ReaderPageMeta);
      setRawError(null);
      setRawSaved(true);
      setTimeout(() => setRawSaved(false), 1800);
    } catch (err) {
      setRawError(err instanceof Error ? err.message : 'ساختار JSON نامعتبر است.');
    }
  };

  const inputStyle: React.CSSProperties = {
    borderColor: themeStyle.border,
    background: themeStyle.bg,
    color: themeStyle.text,
  };

  const focusOcrInput = (blockId: string, lineIdx: number) => {
    const key = `${blockId}:${lineIdx}`;
    setFocusedOcrKey(key);
    const el = ocrInputRefs.current[key];
    if (el) {
      el.focus({ preventScroll: true });
      el.select();
    }
  };

  const renderAddImageForm = () =>
    showAddImageForm ? (
      <div
        className="mt-2.5 space-y-2.5 rounded-xl border p-3"
        dir="rtl"
        style={{
          borderColor: themeStyle.accent + '55',
          background: themeStyle.bg,
        }}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold" style={{ color: themeStyle.text }}>
            افزودن تصویر جدید به صفحه {formatFaNumber(pageNumber)}
          </span>
          <button
            type="button"
            onClick={() => {
              setShowAddImageForm(false);
              setNewImgError(null);
            }}
            className="rounded p-1 opacity-70 hover:opacity-100"
            style={{ color: themeStyle.muted }}
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <input
            type="text"
            dir="ltr"
            value={newImgUrl}
            onChange={(e) => setNewImgUrl(e.target.value)}
            placeholder="آدرس تصویر (https://... یا /uploads/...)"
            className="w-full rounded-lg border px-2.5 py-1.5 text-xs focus:outline-none"
            style={inputStyle}
          />
          <input
            type="text"
            dir="rtl"
            value={newImgCaption}
            onChange={(e) => setNewImgCaption(e.target.value)}
            placeholder="توضیح یا کپشن کوتاه زیر تصویر (اختیاری)"
            className="w-full rounded-lg border px-2.5 py-1.5 text-xs focus:outline-none"
            style={inputStyle}
          />
        </div>

        {newImgError && (
          <p className="text-[11px] text-red-600 dark:text-red-400">{newImgError}</p>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <input
              ref={addImageFileRef}
              type="file"
              accept="image/*"
              onChange={(e) => void handleAddImageFileChange(e)}
              className="hidden"
            />
            <button
              type="button"
              disabled={newImgBusy}
              onClick={() => addImageFileRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium hover:opacity-90 disabled:opacity-50"
              style={{ borderColor: themeStyle.border, color: themeStyle.text }}
            >
              {newImgBusy ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Upload className="h-3.5 w-3.5" />
              )}
              <span>آپلود تصویر از سیستم</span>
            </button>
          </div>
          <button
            type="button"
            disabled={newImgBusy || !newImgUrl.trim()}
            onClick={() => addImageBlockToPage(newImgUrl, { captionFa: newImgCaption })}
            className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[11px] font-semibold disabled:opacity-45"
            style={{
              background: themeStyle.accent,
              color: themeStyle.accentFg || '#1a140e',
            }}
          >
            <Plus className="h-3.5 w-3.5" />
            <span>درج تصویر در صفحه</span>
          </button>
        </div>
      </div>
    ) : null;

  // Pages without existing structured blocks get subtle `+ افزودن تصویر` + optional raw JSON
  if (editableBlocks.length === 0) {
    return (
      <div className="mt-4 space-y-2" dir="rtl">
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => setShowAddImageForm((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-opacity hover:opacity-100"
            style={{ borderColor: themeStyle.border, color: themeStyle.accent }}
          >
            <ImageIcon className="h-3.5 w-3.5" />
            <span>افزودن تصویر به این صفحه</span>
          </button>

          {parsedMeta && (
            <button
              type="button"
              onClick={openRawJson}
              className="inline-flex items-center gap-1.5 text-[11px] font-medium opacity-55 transition-opacity hover:opacity-100"
              style={{ color: themeStyle.muted }}
            >
              <Code2 className="h-3.5 w-3.5" />
              <span>{showRawJson ? 'بستن JSON صفحه' : 'ساختار خام JSON صفحه'}</span>
            </button>
          )}
        </div>

        {renderAddImageForm()}

        {showRawJson && parsedMeta && (
          <div className="mt-2 space-y-2 rounded-xl border p-3" style={{ borderColor: themeStyle.border }}>
            <textarea
              dir="ltr"
              rows={7}
              value={rawDraft}
              onChange={(e) => setRawDraft(e.target.value)}
              aria-label="داده خام JSON صفحه"
              className="w-full rounded-lg border p-2.5 font-mono text-[11px] leading-relaxed"
              style={inputStyle}
            />
            {rawError && <p className="text-xs text-red-600 dark:text-red-400">{rawError}</p>}
            <div className="flex items-center justify-end gap-2">
              {rawSaved && <span className="text-xs text-emerald-600 dark:text-emerald-400">اعمال شد</span>}
              <button
                type="button"
                onClick={applyRawJson}
                className="rounded-lg px-3 py-1.5 text-[11px] font-semibold"
                style={{
                  background: themeStyle.accent,
                  color: themeStyle.accentFg || '#1a140e',
                }}
              >
                اعتبارسنجی و اعمال JSON
              </button>
            </div>
          </div>
        )}
      </div>
    );
  }

  const sectionTitle =
    stats.images > 0
      ? `تصاویر، چیدمان (OCR) و اجزای صفحه ${formatFaNumber(pageNumber)}`
      : stats.tables > 0
        ? `جدول‌ها و اجزای صفحه ${formatFaNumber(pageNumber)}`
        : `اجزای ساختاریافته صفحه ${formatFaNumber(pageNumber)}`;

  return (
    <div
      className="mt-5 rounded-xl border"
      dir="rtl"
      style={{
        borderColor: themeStyle.border,
        background: `color-mix(in srgb, ${themeStyle.text} 2%, ${themeStyle.bg})`,
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-xs">
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          aria-expanded={expanded}
          className="flex flex-1 flex-wrap items-center gap-2 text-start font-semibold"
          style={{ color: themeStyle.text }}
        >
          <span>{sectionTitle}</span>
          <span className="bz-tabular text-[11px] font-normal" style={{ color: themeStyle.muted }}>
            {stats.images > 0 ? `${formatFaNumber(stats.images)} تصویر` : ''}
            {stats.images > 0 && stats.ocrTotal > 0 ? ' · ' : ''}
            {stats.ocrTotal > 0
              ? `${formatFaNumber(stats.ocrDone)} از ${formatFaNumber(stats.ocrTotal)} متن OCR`
              : ''}
            {stats.tables > 0 ? `${stats.images > 0 || stats.ocrTotal > 0 ? ' · ' : ''}${formatFaNumber(stats.tables)} جدول` : ''}
            {stats.others > 0
              ? `${stats.images > 0 || stats.tables > 0 || stats.ocrTotal > 0 ? ' · ' : ''}${formatFaNumber(stats.others)} جز دیگر`
              : ''}
          </span>
          {expanded ? (
            <ChevronUp className="h-4 w-4 opacity-70" />
          ) : (
            <ChevronDown className="h-4 w-4 opacity-70" />
          )}
        </button>

        <button
          type="button"
          onClick={() => {
            setExpanded(true);
            setShowAddImageForm((v) => !v);
          }}
          className="inline-flex h-7 items-center gap-1 rounded-lg border px-2.5 text-[11px] font-medium hover:opacity-85"
          style={{ borderColor: themeStyle.border, color: themeStyle.accent }}
        >
          <Plus className="h-3 w-3" />
          <span>افزودن تصویر</span>
        </button>
      </div>

      {showAddImageForm && (
        <div className="border-t px-3.5 pb-3.5" style={{ borderColor: themeStyle.border }}>
          {renderAddImageForm()}
        </div>
      )}

      {expanded && (
        <div
          className="space-y-4 border-t p-3.5 sm:p-4"
          style={{ borderColor: themeStyle.border }}
        >
          {editableBlocks.map((block) => {
            const notice = blockNotice?.blockId === block.id ? blockNotice : null;
            const isBusy = busyBlockId === block.id;
            const blockIdxInPage = blocks.findIndex((b) => b.id === block.id);
            const prevNeighbor = blockIdxInPage > 0 ? blocks[blockIdxInPage - 1] : undefined;
            const nextNeighbor =
              blockIdxInPage >= 0 && blockIdxInPage < blocks.length - 1
                ? blocks[blockIdxInPage + 1]
                : undefined;

            const hasTranslatablePayload =
              block.type !== 'image' ||
              Boolean(
                block.alt?.trim() ||
                  block.figureLabel?.trim() ||
                  block.titleEn?.trim() ||
                  block.captionEn?.trim() ||
                  block.creditEn?.trim() ||
                  block.sideLabelsEn?.length ||
                  block.labels?.length ||
                  block.ocrLines?.length,
              );

            return (
              <div
                key={block.id}
                className="space-y-3 rounded-xl border p-3.5"
                style={{
                  borderColor: themeStyle.border,
                  background: themeStyle.bg,
                }}
              >
                {/* Block Header with natural Page Position & Reorder / Delete */}
                <div
                  className="flex flex-wrap items-center justify-between gap-2 border-b pb-2.5"
                  style={{ borderColor: themeStyle.border }}
                >
                  <div className="flex flex-wrap items-center gap-2 text-xs font-semibold" style={{ color: themeStyle.accent }}>
                    <BlockTypeIcon type={block.type} />
                    <span>{BLOCK_TYPE_LABEL[block.type]}</span>
                    <span dir="ltr" className="font-mono text-[10px] font-normal opacity-60">
                      {block.id}
                    </span>
                    {blocks.length > 1 && blockIdxInPage !== -1 && (
                      <span
                        className="rounded-md px-1.5 py-0.5 text-[10px] font-normal"
                        style={{
                          background: `color-mix(in srgb, ${themeStyle.text} 6%, transparent)`,
                          color: themeStyle.muted,
                        }}
                        title={`پیشین: ${summarizeNeighborBlock(prevNeighbor) || 'ابتدای صفحه'} | بعدی: ${summarizeNeighborBlock(nextNeighbor) || 'انتهای صفحه'}`}
                      >
                        جایگاه {formatFaNumber(blockIdxInPage + 1)} از {formatFaNumber(blocks.length)}
                        {prevNeighbor ? ` (پس از ${summarizeNeighborBlock(prevNeighbor)})` : ' (ابتدای صفحه)'}
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {blocks.length > 1 && (
                      <div className="flex items-center gap-0.5 rounded-lg border p-0.5" style={{ borderColor: themeStyle.border }}>
                        <button
                          type="button"
                          disabled={blockIdxInPage <= 0}
                          onClick={() => moveBlockInPage(block.id, -1)}
                          title="انتقال یک بخش بالاتر در صفحه"
                          aria-label="جابه‌جایی به بالا"
                          className="inline-flex h-6 w-6 items-center justify-center rounded text-[11px] hover:bg-black/5 disabled:opacity-30 dark:hover:bg-white/10"
                          style={{ color: themeStyle.text }}
                        >
                          <ArrowUp className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={blockIdxInPage === -1 || blockIdxInPage >= blocks.length - 1}
                          onClick={() => moveBlockInPage(block.id, 1)}
                          title="انتقال یک بخش پایین‌تر در صفحه"
                          aria-label="جابه‌جایی به پایین"
                          className="inline-flex h-6 w-6 items-center justify-center rounded text-[11px] hover:bg-black/5 disabled:opacity-30 dark:hover:bg-white/10"
                          style={{ color: themeStyle.text }}
                        >
                          <ArrowDown className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}

                    {hasTranslatablePayload && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleAutoTranslateBlock(block)}
                        className="inline-flex h-7 items-center gap-1 rounded-lg border px-2.5 text-[11px] font-medium disabled:opacity-50"
                        style={{
                          borderColor: themeStyle.border,
                          color: themeStyle.accent,
                        }}
                      >
                        {isBusy ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : (
                          <Languages className="h-3 w-3" />
                        )}
                        <span>{isBusy ? 'در حال ترجمه...' : 'ترجمه هوشمند'}</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => removeBlockFromPage(block.id)}
                      title="حذف این بخش از صفحه (قابل بازگشت با دکمه بازگشت)"
                      aria-label={`حذف ${BLOCK_TYPE_LABEL[block.type]}`}
                      className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-red-500/25 text-red-600 hover:bg-red-500/10 dark:text-red-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {notice && (() => {
                  const bg = (themeStyle.bg || '').replace('#', '');
                  const isDarkBg =
                    bg.length === 6 &&
                    (parseInt(bg.slice(0, 2), 16) * 299 +
                      parseInt(bg.slice(2, 4), 16) * 587 +
                      parseInt(bg.slice(4, 6), 16) * 114) /
                      1000 <
                      140;
                  return (
                    <p
                      className="flex items-center gap-1.5 text-[11px]"
                      style={{
                        color: notice.ok
                          ? isDarkBg
                            ? '#86efac'
                            : '#15803d'
                          : isDarkBg
                            ? '#fca5a5'
                            : '#b91c1c',
                      }}
                    >
                      {notice.ok ? (
                        <Check className="h-3.5 w-3.5 shrink-0" />
                      ) : (
                        <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                      )}
                      <span>{notice.text}</span>
                    </p>
                  );
                })()}

                {/* IMAGE BLOCK EDITOR with live drag-to-resize, align/float, replace & draggable OCR */}
                {block.type === 'image' && (
                  <InteractiveImageBlockEditor
                    block={block}
                    readerTheme={readerTheme}
                    themeStyle={themeStyle}
                    inputStyle={inputStyle}
                    focusedOcrKey={focusedOcrKey}
                    openOcrCoordKeys={openOcrCoordKeys}
                    setOpenOcrCoordKeys={setOpenOcrCoordKeys}
                    isDraggingWidth={draggingWidthBlockId === block.id}
                    setDraggingWidth={(active) =>
                      setDraggingWidthBlockId(active ? block.id : null)
                    }
                    isReplaceOpen={openImageReplaceId === block.id}
                    replaceUrlInput={replaceUrlInput}
                    setReplaceUrlInput={setReplaceUrlInput}
                    onToggleReplace={() => {
                      setReplaceUrlInput(block.url);
                      setOpenImageReplaceId((prev) => (prev === block.id ? null : block.id));
                    }}
                    onReplaceFile={(e) => void handleReplaceBlockFile(block.id, e)}
                    onFocusOcrInput={focusOcrInput}
                    setFocusedOcrKey={setFocusedOcrKey}
                    ocrInputRefs={ocrInputRefs}
                    updateBlock={(updater) => updateBlock(block.id, updater)}
                  />
                )}

                {/* TABLE BLOCK EDITOR */}
                {block.type === 'table' && (
                  <div className="space-y-3">
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <LabeledInput
                        label="برچسب جدول (فارسی)"
                        placeholder={block.tableLabel || 'جدول ۱'}
                        value={block.tableLabelFa || ''}
                        onChange={(val) =>
                          updateBlock(block.id, (prev) => ({
                            ...(prev as Extract<ReaderBlock, { type: 'table' }>),
                            tableLabelFa: val,
                          }))
                        }
                        style={inputStyle}
                        muted={themeStyle.muted}
                      />
                      <LabeledInput
                        label="عنوان جدول (فارسی)"
                        placeholder={block.titleEn || ''}
                        value={block.titleFa || ''}
                        onChange={(val) =>
                          updateBlock(block.id, (prev) => ({
                            ...(prev as Extract<ReaderBlock, { type: 'table' }>),
                            titleFa: val,
                          }))
                        }
                        style={inputStyle}
                        muted={themeStyle.muted}
                      />
                      <LabeledInput
                        label="کپشن جدول (فارسی)"
                        placeholder={block.captionEn || ''}
                        value={block.captionFa || ''}
                        onChange={(val) =>
                          updateBlock(block.id, (prev) => ({
                            ...(prev as Extract<ReaderBlock, { type: 'table' }>),
                            captionFa: val,
                          }))
                        }
                        style={inputStyle}
                        muted={themeStyle.muted}
                      />
                      <LabeledInput
                        label="منبع جدول (فارسی)"
                        placeholder={block.creditEn || ''}
                        value={block.creditFa || ''}
                        onChange={(val) =>
                          updateBlock(block.id, (prev) => ({
                            ...(prev as Extract<ReaderBlock, { type: 'table' }>),
                            creditFa: val,
                          }))
                        }
                        style={inputStyle}
                        muted={themeStyle.muted}
                      />
                    </div>

                    {block.headersEn && block.headersEn.length > 0 && (
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        {block.headersEn.map((hdr, hIdx) => (
                          <LabeledInput
                            key={hIdx}
                            label={`ستون «${hdr}»`}
                            value={block.headersFa?.[hIdx] || ''}
                            onChange={(val) =>
                              updateBlock(block.id, (prev) => {
                                const tbl = prev as Extract<ReaderBlock, { type: 'table' }>;
                                const next = [...(tbl.headersFa || tbl.headersEn?.map(() => '') || [])];
                                next[hIdx] = val;
                                return { ...tbl, headersFa: next };
                              })
                            }
                            style={inputStyle}
                            muted={themeStyle.muted}
                          />
                        ))}
                      </div>
                    )}

                    {block.rowsEn.length > 0 && (
                      <div className="space-y-2 border-t pt-2.5" style={{ borderColor: themeStyle.border }}>
                        {block.rowsEn.map((row, rIdx) => (
                          <div key={rIdx} className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                            {row.map((cell, cIdx) => (
                              <LabeledInput
                                key={cIdx}
                                label={`ردیف ${formatFaNumber(rIdx + 1)} · ${cell.slice(0, 40)}`}
                                value={block.rowsFa?.[rIdx]?.[cIdx] || ''}
                                onChange={(val) =>
                                  updateBlock(block.id, (prev) => {
                                    const tbl = prev as Extract<ReaderBlock, { type: 'table' }>;
                                    const nextRows = tbl.rowsEn.map((r, ri) =>
                                      tbl.rowsFa?.[ri] ? [...tbl.rowsFa[ri]] : r.map(() => ''),
                                    );
                                    nextRows[rIdx][cIdx] = val;
                                    return { ...tbl, rowsFa: nextRows };
                                  })
                                }
                                style={inputStyle}
                                muted={themeStyle.muted}
                              />
                            ))}
                          </div>
                        ))}
                      </div>
                    )}

                    {block.sections && block.sections.length > 0 && (
                      <div className="space-y-3 border-t pt-2.5" style={{ borderColor: themeStyle.border }}>
                        {block.sections.map((sec, sIdx) => (
                          <div key={sIdx} className="space-y-1.5">
                            <LabeledInput
                              label={`بخش ${formatFaNumber(sIdx + 1)}: ${sec.headingEn}`}
                              value={sec.headingFa || ''}
                              onChange={(val) =>
                                updateBlock(block.id, (prev) => {
                                  const tbl = prev as Extract<ReaderBlock, { type: 'table' }>;
                                  const nextSecs = (tbl.sections || []).map((s, i) =>
                                    i === sIdx ? { ...s, headingFa: val } : s,
                                  );
                                  return { ...tbl, sections: nextSecs };
                                })
                              }
                              style={inputStyle}
                              muted={themeStyle.muted}
                            />
                            {sec.itemsEn.map((it, iIdx) => (
                              <LabeledInput
                                key={iIdx}
                                label={it.slice(0, 75)}
                                value={sec.itemsFa?.[iIdx] || ''}
                                onChange={(val) =>
                                  updateBlock(block.id, (prev) => {
                                    const tbl = prev as Extract<ReaderBlock, { type: 'table' }>;
                                    const nextSecs = (tbl.sections || []).map((s, i) => {
                                      if (i !== sIdx) return s;
                                      const nextItems = [...(s.itemsFa || s.itemsEn.map(() => ''))];
                                      nextItems[iIdx] = val;
                                      return { ...s, itemsFa: nextItems };
                                    });
                                    return { ...tbl, sections: nextSecs };
                                  })
                                }
                                style={inputStyle}
                                muted={themeStyle.muted}
                              />
                            ))}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* LIST & CALLOUT BLOCK EDITOR */}
                {(block.type === 'list' || block.type === 'callout') && (
                  <div className="space-y-2">
                    {(block.titleEn || block.titleFa) && (
                      <LabeledInput
                        label={`عنوان (${block.titleEn || 'فارسی'})`}
                        value={block.titleFa || ''}
                        onChange={(val) =>
                          updateBlock(block.id, (prev) => ({
                            ...(prev as Extract<ReaderBlock, { type: 'list' | 'callout' }>),
                            titleFa: val,
                          }))
                        }
                        style={inputStyle}
                        muted={themeStyle.muted}
                      />
                    )}
                    {block.itemsEn.map((it, iIdx) => (
                      <div
                        key={iIdx}
                        className="space-y-1.5 rounded-lg border p-2"
                        style={{ borderColor: themeStyle.border }}
                      >
                        <LabeledInput
                          label={`${formatFaNumber(iIdx + 1)}. متن انگلیسی`}
                          value={it}
                          onChange={(val) =>
                            updateBlock(block.id, (prev) => {
                              const lc = prev as Extract<ReaderBlock, { type: 'list' | 'callout' }>;
                              const nextEn = [...lc.itemsEn];
                              nextEn[iIdx] = val;
                              return { ...lc, itemsEn: nextEn };
                            })
                          }
                          style={inputStyle}
                          muted={themeStyle.muted}
                        />
                        <LabeledInput
                          label={`${formatFaNumber(iIdx + 1)}. ترجمه فارسی`}
                          value={block.itemsFa?.[iIdx] || ''}
                          onChange={(val) =>
                            updateBlock(block.id, (prev) => {
                              const lc = prev as Extract<ReaderBlock, { type: 'list' | 'callout' }>;
                              const nextItems = [...(lc.itemsFa || lc.itemsEn.map(() => ''))];
                              nextItems[iIdx] = val;
                              return { ...lc, itemsFa: nextItems };
                            })
                          }
                          style={inputStyle}
                          muted={themeStyle.muted}
                        />
                      </div>
                    ))}
                  </div>
                )}

                {/* QUOTE BLOCK EDITOR */}
                {block.type === 'quote' && (
                  <div className="space-y-2">
                    <p dir="ltr" className="text-[11px] italic opacity-75" style={{ color: themeStyle.muted }}>
                      {block.english}
                    </p>
                    <LabeledInput
                      label="ترجمه فارسی نقل‌قول"
                      value={block.farsi || ''}
                      onChange={(val) =>
                        updateBlock(block.id, (prev) => ({
                          ...(prev as Extract<ReaderBlock, { type: 'quote' }>),
                          farsi: val,
                        }))
                      }
                      style={inputStyle}
                      muted={themeStyle.muted}
                    />
                    {(block.attributionEn || block.attributionFa) && (
                      <LabeledInput
                        label={`منبع / گوینده (${block.attributionEn || ''})`}
                        value={block.attributionFa || ''}
                        onChange={(val) =>
                          updateBlock(block.id, (prev) => ({
                            ...(prev as Extract<ReaderBlock, { type: 'quote' }>),
                            attributionFa: val,
                          }))
                        }
                        style={inputStyle}
                        muted={themeStyle.muted}
                      />
                    )}
                  </div>
                )}

                {/* FOOTNOTE BLOCK EDITOR */}
                {block.type === 'footnote' && (
                  <div className="space-y-1.5">
                    <p dir="ltr" className="text-[11px] opacity-75" style={{ color: themeStyle.muted }}>
                      {`[${block.label}] `}
                      {block.english}
                    </p>
                    <input
                      type="text"
                      dir="rtl"
                      value={block.farsi || ''}
                      onChange={(e) => {
                        const val = e.target.value;
                        updateBlock(block.id, (prev) => ({
                          ...(prev as Extract<ReaderBlock, { type: 'footnote' }>),
                          farsi: val,
                        }));
                      }}
                      placeholder="ترجمه فارسی پانویس..."
                      aria-label={`ترجمه فارسی پانویس ${block.id}`}
                      className="w-full rounded-lg border px-2.5 py-1.5 text-xs focus:outline-none"
                      style={inputStyle}
                    />
                  </div>
                )}
              </div>
            );
          })}

          {/* Raw JSON Meta Fallback */}
          <div className="border-t pt-2.5" style={{ borderColor: themeStyle.border }}>
            <button
              type="button"
              onClick={openRawJson}
              className="inline-flex items-center gap-1.5 text-[11px] font-medium opacity-75 hover:opacity-100"
              style={{ color: themeStyle.muted }}
            >
              <Code2 className="h-3.5 w-3.5" />
              <span>{showRawJson ? 'بستن ویرایشگر خام JSON' : 'مشاهده و ویرایش خام JSON (پیشرفته)'}</span>
            </button>

            {showRawJson && (
              <div className="mt-2 space-y-2">
                <textarea
                  dir="ltr"
                  rows={8}
                  value={rawDraft}
                  onChange={(e) => setRawDraft(e.target.value)}
                  aria-label="داده خام JSON صفحه"
                  className="w-full rounded-lg border p-2.5 font-mono text-[11px] leading-relaxed"
                  style={inputStyle}
                />
                {rawError && (
                  <p className="text-xs text-red-600 dark:text-red-400">
                    {rawError}
                  </p>
                )}
                <div className="flex items-center justify-end gap-2">
                  {rawSaved && (
                    <span className="text-xs text-emerald-600 dark:text-emerald-400">
                      اعمال شد
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={applyRawJson}
                    className="rounded-lg px-3 py-1.5 text-[11px] font-semibold"
                    style={{
                      background: themeStyle.accent,
                      color: themeStyle.accentFg || '#1a140e',
                    }}
                  >
                    اعتبارسنجی و اعمال JSON
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/* ─────────────────────────────────────────────────────────────────────────── */
/* Interactive Image Preview (Drag Resize, Align/Float, Replace, Draggable OCR) */
/* ─────────────────────────────────────────────────────────────────────────── */

function InteractiveImageBlockEditor({
  block,
  readerTheme,
  themeStyle,
  inputStyle,
  focusedOcrKey,
  openOcrCoordKeys,
  setOpenOcrCoordKeys,
  isDraggingWidth,
  setDraggingWidth,
  isReplaceOpen,
  replaceUrlInput,
  setReplaceUrlInput,
  onToggleReplace,
  onReplaceFile,
  onFocusOcrInput,
  setFocusedOcrKey,
  ocrInputRefs,
  updateBlock,
}: {
  block: Extract<ReaderBlock, { type: 'image' }>;
  readerTheme: ReaderTheme;
  themeStyle: ThemeTokens;
  inputStyle: React.CSSProperties;
  focusedOcrKey: string | null;
  openOcrCoordKeys: Record<string, boolean>;
  setOpenOcrCoordKeys: React.Dispatch<React.SetStateAction<Record<string, boolean>>>;
  isDraggingWidth: boolean;
  setDraggingWidth: (active: boolean) => void;
  isReplaceOpen: boolean;
  replaceUrlInput: string;
  setReplaceUrlInput: (val: string) => void;
  onToggleReplace: () => void;
  onReplaceFile: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onFocusOcrInput: (blockId: string, lineIdx: number) => void;
  setFocusedOcrKey: (key: string | null) => void;
  ocrInputRefs: React.MutableRefObject<Record<string, HTMLInputElement | null>>;
  updateBlock: (updater: (prev: ReaderBlock) => ReaderBlock) => void;
}) {
  const columnStageRef = useRef<HTMLDivElement | null>(null);
  const ocrStageRef = useRef<HTMLDivElement | null>(null);
  const replaceFileRef = useRef<HTMLInputElement | null>(null);

  const [isSelected, setIsSelected] = useState(false);
  const [isMovingImage, setIsMovingImage] = useState(false);
  const [showManualOcr, setShowManualOcr] = useState(false);
  const [showEmptyMetaFields, setShowEmptyMetaFields] = useState(false);

  const diagStyle = getDiagramImageStyle(block, readerTheme);
  const ocrLines = block.ocrLines || [];
  const currentAlign: ImageBlockAlign = block.align || 'center';
  const currentSpacing: ImageBlockSpacing = block.spacing || 'normal';
  const showFrame = block.showFrame !== false;
  const currentWidthPct = Math.max(
    20,
    Math.min(
      100,
      Math.round(
        typeof block.maxWidthPct === 'number'
          ? block.maxWidthPct
          : currentAlign === 'float-left' || currentAlign === 'float-right'
            ? 46
            : 100,
      ),
    ),
  );

  // Corner drag handles — Photoshop-style proportional scale from any of 4 corners
  const startCornerResize = (corner: 'nw' | 'ne' | 'sw' | 'se', e: React.PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsSelected(true);
    const stageEl = columnStageRef.current;
    if (!stageEl) return;
    const stageRect = stageEl.getBoundingClientRect();
    if (stageRect.width <= 0) return;

    const startX = e.clientX;
    const startPct = currentWidthPct;
    const isRightSide = corner === 'ne' || corner === 'se';
    setDraggingWidth(true);

    const onMove = (ev: PointerEvent) => {
      const dx = ev.clientX - startX;
      const deltaPct = (dx / stageRect.width) * 100;
      const multiplier = currentAlign === 'center' ? 2 : 1;
      const signedDelta = isRightSide ? deltaPct * multiplier : -deltaPct * multiplier;
      const nextPct = Math.max(20, Math.min(100, Math.round(startPct + signedDelta)));
      updateBlock((prev) => ({
        ...(prev as Extract<ReaderBlock, { type: 'image' }>),
        maxWidthPct: nextPct,
      }));
    };

    const onUp = () => {
      setDraggingWidth(false);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  // Drag image body directly left / center / right across column stage
  const startImagePositionDrag = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    const target = e.target as HTMLElement;
    if (target.closest('[data-bz-handle]') || target.closest('[data-bz-ocr-box]')) return;

    setIsSelected(true);
    const stageEl = columnStageRef.current;
    if (!stageEl) return;
    const stageRect = stageEl.getBoundingClientRect();
    if (stageRect.width <= 0) return;

    const startX = e.clientX;
    const startY = e.clientY;
    let moved = false;

    const onMove = (ev: PointerEvent) => {
      const dx = ev.clientX - startX;
      const dy = ev.clientY - startY;
      if (!moved && Math.hypot(dx, dy) < 8) return;
      if (!moved) {
        moved = true;
        setIsMovingImage(true);
      }

      const relX = (ev.clientX - stageRect.left) / stageRect.width;
      const nextAlign: ImageBlockAlign =
        relX < 0.34 ? 'left' : relX > 0.66 ? 'right' : 'center';

      updateBlock((prev) => {
        const img = prev as Extract<ReaderBlock, { type: 'image' }>;
        if (img.align === nextAlign) return img;
        return {
          ...img,
          align: nextAlign,
          maxWidthPct:
            nextAlign !== 'center' && (!img.maxWidthPct || img.maxWidthPct > 85)
              ? 70
              : img.maxWidthPct,
        };
      });
    };

    const onUp = () => {
      setIsMovingImage(false);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  // Drag / corner-resize OCR overlay boxes directly on the image
  const startOcrDragOrResize = (
    lineIdx: number,
    mode: 'move' | 'resize',
    e: React.PointerEvent,
  ) => {
    e.preventDefault();
    e.stopPropagation();
    const stageEl = ocrStageRef.current;
    if (!stageEl) return;
    const rect = stageEl.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const line = ocrLines[lineIdx];
    if (!line) return;

    const startClientX = e.clientX;
    const startClientY = e.clientY;
    const startX = line.x;
    const startY = line.y;
    const startW = Math.max(5, line.w || 20);
    const startH = Math.max(4, line.h || 7);
    let moved = false;

    const onMove = (ev: PointerEvent) => {
      const dxPx = ev.clientX - startClientX;
      const dyPx = ev.clientY - startClientY;
      if (!moved && Math.hypot(dxPx, dyPx) < 3) return;
      moved = true;

      const dxPct = (dxPx / rect.width) * 100;
      const dyPct = (dyPx / rect.height) * 100;

      updateBlock((prev) => {
        const img = prev as Extract<ReaderBlock, { type: 'image' }>;
        const nextLines = (img.ocrLines || []).map((ol, idx) => {
          if (idx !== lineIdx) return ol;
          if (mode === 'move') {
            const clampedX = Math.max(0, Math.min(100 - startW, Number((startX + dxPct).toFixed(1))));
            const clampedY = Math.max(0, Math.min(100 - startH, Number((startY + dyPct).toFixed(1))));
            return { ...ol, x: clampedX, y: clampedY };
          }
          const maxW = 100 - startX;
          const maxH = 100 - startY;
          const nextW = Math.max(5, Math.min(maxW, Number((startW + dxPct).toFixed(1))));
          const nextH = Math.max(4, Math.min(maxH, Number((startH + dyPct).toFixed(1))));
          return { ...ol, w: nextW, h: nextH };
        });
        return { ...img, ocrLines: nextLines };
      });
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      if (!moved) {
        onFocusOcrInput(block.id, lineIdx);
      } else {
        setFocusedOcrKey(`${block.id}:${lineIdx}`);
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const isPreviewFloatLeft = currentAlign === 'float-left';
  const isPreviewFloatRight = currentAlign === 'float-right';
  const isPreviewFloated = isPreviewFloatLeft || isPreviewFloatRight;

  const previewWrapperStyle: React.CSSProperties = {
    width: `${currentWidthPct}%`,
    ...(isPreviewFloatLeft
      ? { float: 'left', marginRight: '14px', marginBottom: '8px' }
      : isPreviewFloatRight
        ? { float: 'right', marginLeft: '14px', marginBottom: '8px' }
        : currentAlign === 'left'
          ? { marginLeft: 0, marginRight: 'auto' }
          : currentAlign === 'right'
            ? { marginRight: 0, marginLeft: 'auto' }
            : { marginLeft: 'auto', marginRight: 'auto' }),
  };

  const hasPopulatedMeta = Boolean(
    block.figureLabel?.trim() ||
      block.figureLabelFa?.trim() ||
      block.titleEn?.trim() ||
      block.titleFa?.trim() ||
      block.alt?.trim() ||
      block.altFa?.trim() ||
      block.creditEn?.trim() ||
      block.creditFa?.trim() ||
      block.captionEn?.trim() ||
      block.captionFa?.trim() ||
      block.sideLabelsEn?.length,
  );

  const showOcrPanel = block.presentation === 'diagram' || ocrLines.length > 0 || showManualOcr;

  return (
    <div className="space-y-3">
      {/* Photoshop-style Direct On-Canvas Stage (single crisp frame, 4 corner handles, anchored floating toolbar) */}
      <div
        ref={columnStageRef}
        dir="ltr"
        className="flow-root w-full py-1"
        onClick={(e) => {
          if (e.target === e.currentTarget) setIsSelected(false);
        }}
      >
        <div
          className="group/canvas relative transition-[width] duration-75"
          style={previewWrapperStyle}
          onPointerDown={startImagePositionDrag}
          onClick={(e) => {
            e.stopPropagation();
            setIsSelected(true);
          }}
        >
          {/* Floating Photoshop Toolbar when Selected */}
          {isSelected && (
            <div
              dir="rtl"
              data-bz-handle="toolbar"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => e.stopPropagation()}
              className="mb-2 flex flex-wrap items-center justify-between gap-1.5 rounded-xl border px-2 py-1.5 shadow-md"
              style={{
                borderColor: themeStyle.accent,
                background: themeStyle.bg,
                color: themeStyle.text,
              }}
            >
              {/* Align & Float Icons */}
              <div className="flex flex-wrap items-center gap-0.5">
                {ALIGN_OPTIONS.map((opt) => {
                  const Icon = opt.icon;
                  const active = currentAlign === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      title={opt.label}
                      aria-label={opt.label}
                      onClick={() =>
                        updateBlock((prev) => {
                          const img = prev as Extract<ReaderBlock, { type: 'image' }>;
                          const switchingToFloat =
                            (opt.value === 'float-left' || opt.value === 'float-right') &&
                            (!img.maxWidthPct || img.maxWidthPct >= 85);
                          return {
                            ...img,
                            align: opt.value,
                            maxWidthPct: switchingToFloat ? 46 : img.maxWidthPct,
                          };
                        })
                      }
                      className="inline-flex h-7 items-center gap-1 rounded-lg border px-1.5 text-[10px] font-medium transition-colors"
                      style={{
                        borderColor: active ? themeStyle.accent : 'transparent',
                        background: active ? `${themeStyle.accent}22` : 'transparent',
                        color: active ? themeStyle.accent : themeStyle.text,
                      }}
                    >
                      <Icon className="h-3.5 w-3.5 shrink-0" />
                      <span className="hidden sm:inline">{opt.label}</span>
                    </button>
                  );
                })}
              </div>

              {/* Width Presets (No slider!) */}
              <div className="flex flex-wrap items-center gap-1">
                {WIDTH_PRESETS.map((pct) => {
                  const active = Math.abs(currentWidthPct - pct) <= 2;
                  return (
                    <button
                      key={pct}
                      type="button"
                      onClick={() =>
                        updateBlock((prev) => ({
                          ...(prev as Extract<ReaderBlock, { type: 'image' }>),
                          maxWidthPct: pct,
                        }))
                      }
                      className="h-6 rounded-md border px-1.5 text-[10px] font-semibold bz-tabular"
                      style={{
                        borderColor: active ? themeStyle.accent : themeStyle.border,
                        background: active ? `${themeStyle.accent}20` : 'transparent',
                        color: active ? themeStyle.accent : themeStyle.muted,
                      }}
                    >
                      {formatFaNumber(pct)}٪
                    </button>
                  );
                })}
              </div>

              {/* Frame, Spacing, Type, OCR & Replace */}
              <div className="flex flex-wrap items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    const order: ImageBlockSpacing[] = ['compact', 'normal', 'relaxed'];
                    const nextSpacing = order[(order.indexOf(currentSpacing) + 1) % order.length];
                    updateBlock((prev) => ({
                      ...(prev as Extract<ReaderBlock, { type: 'image' }>),
                      spacing: nextSpacing,
                    }));
                  }}
                  title="فاصله عمودی"
                  className="h-6 rounded-md border px-1.5 text-[10px]"
                  style={{ borderColor: themeStyle.border, color: themeStyle.muted }}
                >
                  فاصله: {SPACING_OPTIONS.find((s) => s.value === currentSpacing)?.label}
                </button>

                <button
                  type="button"
                  onClick={() =>
                    updateBlock((prev) => {
                      const img = prev as Extract<ReaderBlock, { type: 'image' }>;
                      return { ...img, showFrame: img.showFrame === false ? true : false };
                    })
                  }
                  className="inline-flex h-6 items-center gap-1 rounded-md border px-1.5 text-[10px]"
                  style={{
                    borderColor: showFrame ? themeStyle.accent : themeStyle.border,
                    background: showFrame ? `${themeStyle.accent}18` : 'transparent',
                    color: showFrame ? themeStyle.accent : themeStyle.muted,
                  }}
                >
                  <Frame className="h-3 w-3" />
                  <span>{showFrame ? 'کادر' : 'بدون کادر'}</span>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    updateBlock((prev) => {
                      const img = prev as Extract<ReaderBlock, { type: 'image' }>;
                      return {
                        ...img,
                        presentation: img.presentation === 'diagram' ? 'photo' : 'diagram',
                      };
                    })
                  }
                  className="h-6 rounded-md border px-1.5 text-[10px]"
                  style={{ borderColor: themeStyle.border, color: themeStyle.text }}
                >
                  {block.presentation === 'diagram' ? 'نمودار' : 'عکس'}
                </button>

                {!showOcrPanel && (
                  <button
                    type="button"
                    onClick={() => setShowManualOcr(true)}
                    className="inline-flex h-6 items-center gap-1 rounded-md border px-1.5 text-[10px]"
                    style={{ borderColor: themeStyle.border, color: themeStyle.accent }}
                    title="افزودن یا ویرایش متن OCR روی تصویر"
                  >
                    <ScanText className="h-3 w-3" />
                    <span>+ OCR</span>
                  </button>
                )}

                <input
                  ref={replaceFileRef}
                  type="file"
                  accept="image/*"
                  onChange={onReplaceFile}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => replaceFileRef.current?.click()}
                  title="جایگزینی با فایل جدید"
                  className="inline-flex h-6 items-center gap-1 rounded-md border px-1.5 text-[10px]"
                  style={{ borderColor: themeStyle.border, color: themeStyle.text }}
                >
                  <Upload className="h-3 w-3" />
                  <span>فایل</span>
                </button>
                <button
                  type="button"
                  onClick={onToggleReplace}
                  className="h-6 rounded-md border px-1.5 text-[10px]"
                  style={{ borderColor: themeStyle.border, color: themeStyle.accent }}
                >
                  آدرس
                </button>
                <button
                  type="button"
                  onClick={() => setIsSelected(false)}
                  aria-label="بستن نوار ابزار تصویر"
                  className="inline-flex h-6 w-6 items-center justify-center rounded-md hover:opacity-75"
                  style={{ color: themeStyle.muted }}
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            </div>
          )}

          {isReplaceOpen && isSelected && (
            <div
              dir="rtl"
              data-bz-handle="replace"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => e.stopPropagation()}
              className="mb-2 flex flex-wrap items-center gap-2 rounded-xl border p-2"
              style={{ borderColor: themeStyle.border, background: themeStyle.bg }}
            >
              <input
                type="text"
                dir="ltr"
                value={replaceUrlInput}
                onChange={(e) => setReplaceUrlInput(e.target.value)}
                placeholder="آدرس جدید تصویر..."
                className="min-w-0 flex-1 rounded-lg border px-2.5 py-1 text-xs focus:outline-none"
                style={inputStyle}
              />
              <button
                type="button"
                disabled={!replaceUrlInput.trim()}
                onClick={() => {
                  updateBlock((prev) => ({
                    ...(prev as Extract<ReaderBlock, { type: 'image' }>),
                    url: replaceUrlInput.trim(),
                  }));
                  onToggleReplace();
                }}
                className="rounded-lg px-3 py-1 text-[11px] font-semibold disabled:opacity-45"
                style={{
                  background: themeStyle.accent,
                  color: themeStyle.accentFg || '#1a140e',
                }}
              >
                ثبت آدرس
              </button>
            </div>
          )}

          {/* Live Scale / Alignment HUD Badge */}
          {(isDraggingWidth || isMovingImage) && (
            <span
              className="pointer-events-none absolute left-1/2 top-2 z-30 -translate-x-1/2 rounded-full px-2.5 py-0.5 text-[10px] font-bold shadow-sm"
              style={{
                background: themeStyle.accent,
                color: themeStyle.accentFg || '#1a140e',
              }}
            >
              {isDraggingWidth
                ? `${formatFaNumber(currentWidthPct)}٪`
                : ALIGN_OPTIONS.find((o) => o.value === currentAlign)?.label || currentAlign}
            </span>
          )}

          {/* Single Selection Canvas Container (no double outer card!) */}
          <div
            className={`relative w-full transition-shadow ${
              isSelected ? 'cursor-move' : 'cursor-pointer'
            } ${showFrame ? diagStyle.frameClass : 'border-0 bg-transparent p-0 shadow-none'}`}
            style={{
              ...(showFrame ? diagStyle.frameStyle : {}),
              outline: isSelected ? `2px solid ${themeStyle.accent}` : undefined,
              outlineOffset: isSelected ? '2px' : undefined,
            }}
          >
            {/* 4 Corner Proportional Resize Handles (Photoshop Transform Box) */}
            {isSelected &&
              (['nw', 'ne', 'sw', 'se'] as const).map((corner) => (
                <button
                  key={corner}
                  type="button"
                  data-bz-handle={corner}
                  onPointerDown={(e) => startCornerResize(corner, e)}
                  aria-label={`تغییر اندازه متناسب از گوشه ${corner}`}
                  className={`absolute z-30 h-3.5 w-3.5 rounded-sm border-2 shadow-sm transition-transform hover:scale-125 ${
                    corner === 'nw'
                      ? '-left-2 -top-2 cursor-nwse-resize'
                      : corner === 'ne'
                        ? '-right-2 -top-2 cursor-nesw-resize'
                        : corner === 'sw'
                          ? '-bottom-2 -left-2 cursor-nesw-resize'
                          : '-bottom-2 -right-2 cursor-nwse-resize'
                  }`}
                  style={{
                    borderColor: themeStyle.accent,
                    background: themeStyle.bg,
                  }}
                />
              ))}

            <div ref={ocrStageRef} className="relative w-full select-none">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={block.url}
                alt={block.altFa || block.alt || ''}
                draggable={false}
                className="mx-auto block max-h-80 w-full select-none object-contain"
                style={diagStyle.imgStyle}
              />

              {ocrLines.map((line, lIdx) => {
                const ocrKey = `${block.id}:${lIdx}`;
                const isFocused = focusedOcrKey === ocrKey;
                const left = Math.max(0, Math.min(95, line.x));
                const top = Math.max(0, Math.min(95, line.y));
                const width = Math.max(5, Math.min(100 - left, line.w || 20));
                const height = Math.max(4, Math.min(100 - top, line.h || 7));
                const label = line.fa?.trim() || line.text;
                const hasFa = Boolean(line.fa?.trim());
                return (
                  <div
                    key={lIdx}
                    data-bz-ocr-box="true"
                    role="button"
                    tabIndex={0}
                    onPointerDown={(e) => startOcrDragOrResize(lIdx, 'move', e)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onFocusOcrInput(block.id, lIdx);
                      }
                    }}
                    title={`${line.text}${line.fa ? ` ← ${line.fa}` : ''} — بکشید تا جابه‌جا شود`}
                    dir={hasFa ? 'rtl' : 'ltr'}
                    className="group/ocrbox absolute flex cursor-grab items-center justify-center rounded px-1 text-[10px] font-semibold shadow-xs active:cursor-grabbing"
                    style={{
                      left: `${left}%`,
                      top: `${top}%`,
                      width: `${width}%`,
                      height: `${height}%`,
                      touchAction: 'none',
                      background: hasFa ? themeStyle.bg : `${themeStyle.accent}24`,
                      color: hasFa ? themeStyle.text : themeStyle.accent,
                      border: `1.5px ${hasFa ? 'solid' : 'dashed'} ${
                        isFocused ? themeStyle.accent : hasFa ? themeStyle.border : themeStyle.accent
                      }`,
                      boxShadow: isFocused ? `0 0 0 2px ${themeStyle.accent}45` : undefined,
                    }}
                  >
                    <span className="pointer-events-none truncate">{label}</span>
                    <span
                      data-bz-handle="ocr-resize"
                      onPointerDown={(e) => startOcrDragOrResize(lIdx, 'resize', e)}
                      title="کشیدن برای تغییر اندازه کادر OCR"
                      className="absolute -bottom-1 -right-1 h-2.5 w-2.5 cursor-nwse-resize rounded-xs border opacity-65 transition-opacity group-hover/ocrbox:opacity-100"
                      style={{
                        borderColor: themeStyle.bg,
                        background: themeStyle.accent,
                        opacity: isFocused ? 1 : undefined,
                      }}
                    />
                  </div>
                );
              })}
            </div>
          </div>

          {!isSelected && (
            <p className="mt-1.5 text-center text-[10px] opacity-60 transition-opacity group-hover/canvas:opacity-95" style={{ color: themeStyle.muted }}>
              برای تغییر اندازه از گوشه‌ها، چیدمان و کادر، روی تصویر کلیک کنید ({formatFaNumber(currentWidthPct)}٪)
            </p>
          )}
        </div>

        {isPreviewFloated && (
          <p dir="rtl" className="pt-1 text-[11px] leading-relaxed opacity-55" style={{ color: themeStyle.muted }}>
            پیش‌نمایش چرخش متن کنار تصویر: متن صفحه در حالت مطالعه کنار این تصویر قرار می‌گیرد.
          </p>
        )}
      </div>

      {/* Caption & Metadata Fields — populated fields shown directly; empty optional fields tucked cleanly behind toggle */}
      {(hasPopulatedMeta || showEmptyMetaFields) && (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {(block.figureLabel?.trim() || block.figureLabelFa?.trim() || showEmptyMetaFields) && (
            <LabeledInput
              label="برچسب شکل (فارسی)"
              placeholder={block.figureLabel || 'مثلاً شکل ۱'}
              value={block.figureLabelFa || ''}
              onChange={(val) =>
                updateBlock((prev) => ({
                  ...(prev as Extract<ReaderBlock, { type: 'image' }>),
                  figureLabelFa: val,
                }))
              }
              style={inputStyle}
              muted={themeStyle.muted}
            />
          )}
          {(block.titleEn?.trim() || block.titleFa?.trim() || showEmptyMetaFields) && (
            <LabeledInput
              label="عنوان بالای تصویر (فارسی)"
              placeholder={block.titleEn || ''}
              value={block.titleFa || ''}
              onChange={(val) =>
                updateBlock((prev) => ({
                  ...(prev as Extract<ReaderBlock, { type: 'image' }>),
                  titleFa: val,
                }))
              }
              style={inputStyle}
              muted={themeStyle.muted}
            />
          )}
          {(block.alt?.trim() || block.altFa?.trim() || showEmptyMetaFields) && (
            <LabeledInput
              label="متن جایگزین (alt فارسی)"
              placeholder={block.alt || ''}
              value={block.altFa || ''}
              onChange={(val) =>
                updateBlock((prev) => ({
                  ...(prev as Extract<ReaderBlock, { type: 'image' }>),
                  altFa: val,
                }))
              }
              style={inputStyle}
              muted={themeStyle.muted}
            />
          )}
          {(block.creditEn?.trim() || block.creditFa?.trim() || showEmptyMetaFields) && (
            <LabeledInput
              label="منبع / اعتبار (فارسی)"
              placeholder={block.creditEn || ''}
              value={block.creditFa || ''}
              onChange={(val) =>
                updateBlock((prev) => ({
                  ...(prev as Extract<ReaderBlock, { type: 'image' }>),
                  creditFa: val,
                }))
              }
              style={inputStyle}
              muted={themeStyle.muted}
            />
          )}
          {(block.captionEn?.trim() || block.captionFa?.trim() || showEmptyMetaFields) && (
            <div className="sm:col-span-2">
              <LabeledInput
                label={`کپشن زیر تصویر (فارسی)${block.captionEn ? ` — اصلی: ${block.captionEn.slice(0, 70)}` : ''}`}
                value={block.captionFa || ''}
                onChange={(val) =>
                  updateBlock((prev) => ({
                    ...(prev as Extract<ReaderBlock, { type: 'image' }>),
                    captionFa: val,
                  }))
                }
                style={inputStyle}
                muted={themeStyle.muted}
              />
            </div>
          )}
        </div>
      )}

      {!showEmptyMetaFields && (
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowEmptyMetaFields(true)}
            className="inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-medium opacity-75 hover:opacity-100"
            style={{ borderColor: themeStyle.border, color: themeStyle.muted }}
          >
            <Plus className="h-3 w-3" />
            <span>{hasPopulatedMeta ? 'نمایش سایر فیلدهای اختیاری تصویر' : 'افزودن کپشن، عنوان یا منبع تصویر'}</span>
          </button>
        </div>
      )}

      {/* Side-by-side comparison labels (BEFORE / AFTER) */}
      {block.sideLabelsEn && block.sideLabelsEn.length > 0 && (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {block.sideLabelsEn.map((enLabel, sIdx) => (
            <LabeledInput
              key={sIdx}
              label={`برچسب کناری «${enLabel}»`}
              value={block.sideLabelsFa?.[sIdx] || ''}
              onChange={(val) =>
                updateBlock((prev) => {
                  const img = prev as Extract<ReaderBlock, { type: 'image' }>;
                  const next = [...(img.sideLabelsFa || img.sideLabelsEn?.map(() => '') || [])];
                  next[sIdx] = val;
                  return { ...img, sideLabelsFa: next };
                })
              }
              style={inputStyle}
              muted={themeStyle.muted}
            />
          ))}
        </div>
      )}

      {/* CONDITIONAL OCR LINE-BY-LINE EDITOR (shown only for diagrams or images with OCR boxes) */}
      {showOcrPanel && (
        <div className="space-y-2 border-t pt-3" style={{ borderColor: themeStyle.border }}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-[11px] font-semibold" style={{ color: themeStyle.text }}>
              خطوط متن داخل تصویر (جایگزینی درجا روی نمودار)
              {ocrLines.length > 0 && (
                <>
                  {' — '}
                  <span className="bz-tabular font-normal" style={{ color: themeStyle.muted }}>
                    {formatFaNumber(ocrLines.filter((l) => l.fa?.trim()).length)} از{' '}
                    {formatFaNumber(ocrLines.length)} خط
                  </span>
                </>
              )}
            </p>
            <button
              type="button"
              onClick={() =>
                updateBlock((prev) => {
                  const img = prev as Extract<ReaderBlock, { type: 'image' }>;
                  const cur = img.ocrLines || [];
                  const nextLine: OcrLineBox = {
                    text: '',
                    fa: '',
                    x: 20,
                    y: Math.min(82, 12 + cur.length * 10),
                    w: 28,
                    h: 8,
                    words: [],
                  };
                  return {
                    ...img,
                    ocrLines: [...cur, nextLine],
                  };
                })
              }
              className="inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[10px] font-medium hover:opacity-80"
              style={{ borderColor: themeStyle.border, color: themeStyle.accent }}
            >
              <Plus className="h-3 w-3" />
              <span>افزودن برچسب OCR</span>
            </button>
          </div>

          {ocrLines.length > 0 && (
            <div className="space-y-2">
              {ocrLines.map((line, lIdx) => {
                const ocrKey = `${block.id}:${lIdx}`;
                const showCoords = Boolean(openOcrCoordKeys[ocrKey]);
                return (
                  <div
                    key={lIdx}
                    className="space-y-1.5 rounded-lg border p-2"
                    style={{
                      borderColor: focusedOcrKey === ocrKey ? themeStyle.accent : themeStyle.border,
                    }}
                  >
                    <div className="grid grid-cols-1 items-center gap-2 sm:grid-cols-12">
                      <input
                        type="text"
                        dir="ltr"
                        value={line.text}
                        onChange={(e) => {
                          const val = e.target.value;
                          updateBlock((prev) => {
                            const img = prev as Extract<ReaderBlock, { type: 'image' }>;
                            const nextLines = (img.ocrLines || []).map((ol, i) =>
                              i === lIdx ? { ...ol, text: val } : ol,
                            );
                            return { ...img, ocrLines: nextLines };
                          });
                        }}
                        placeholder="متن انگلیسی روی تصویر..."
                        aria-label={`متن انگلیسی OCR خط ${lIdx + 1}`}
                        className="rounded-md border px-2 py-1 font-mono text-[11px] focus:outline-none sm:col-span-5"
                        style={inputStyle}
                      />
                      <input
                        ref={(el) => {
                          ocrInputRefs.current[ocrKey] = el;
                        }}
                        type="text"
                        dir="rtl"
                        value={line.fa || ''}
                        onFocus={() => setFocusedOcrKey(ocrKey)}
                        onChange={(e) => {
                          const val = e.target.value;
                          updateBlock((prev) => {
                            const img = prev as Extract<ReaderBlock, { type: 'image' }>;
                            const nextLines = (img.ocrLines || []).map((ol, i) =>
                              i === lIdx ? { ...ol, fa: val } : ol,
                            );
                            return { ...img, ocrLines: nextLines };
                          });
                        }}
                        placeholder="ترجمه کوتاه فارسی برای نمایش روی عکس..."
                        aria-label={`ترجمه فارسی خط OCR: ${line.text || lIdx + 1}`}
                        className="rounded-md border px-2 py-1 text-xs focus:outline-none focus:ring-1 sm:col-span-5"
                        style={inputStyle}
                      />
                      <div className="flex items-center justify-end gap-1 sm:col-span-2">
                        <button
                          type="button"
                          onClick={() =>
                            setOpenOcrCoordKeys((prev) => ({
                              ...prev,
                              [ocrKey]: !prev[ocrKey],
                            }))
                          }
                          title="تنظیم عددی موقعیت و ابعاد کادر (x, y, w, h)"
                          aria-label={`تنظیم عددی مختصات OCR ${lIdx + 1}`}
                          className="inline-flex h-6 w-6 items-center justify-center rounded border text-[10px]"
                          style={{
                            borderColor: showCoords ? themeStyle.accent : themeStyle.border,
                            color: showCoords ? themeStyle.accent : themeStyle.muted,
                          }}
                        >
                          <Move className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            updateBlock((prev) => {
                              const img = prev as Extract<ReaderBlock, { type: 'image' }>;
                              return {
                                ...img,
                                ocrLines: (img.ocrLines || []).filter((_, i) => i !== lIdx),
                              };
                            })
                          }
                          aria-label={`حذف خط OCR ${lIdx + 1}`}
                          className="inline-flex h-6 w-6 items-center justify-center rounded text-red-600 hover:bg-red-500/15 dark:text-red-400"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    </div>

                    {showCoords && (
                      <div dir="ltr" className="grid grid-cols-4 gap-1.5 border-t pt-1.5 text-[10px]" style={{ borderColor: themeStyle.border }}>
                        {(['x', 'y', 'w', 'h'] as const).map((field) => (
                          <label key={field} className="flex items-center gap-1">
                            <span className="font-mono uppercase opacity-70" style={{ color: themeStyle.muted }}>
                              {field}%
                            </span>
                            <input
                              type="number"
                              step={0.5}
                              min={field === 'w' ? 5 : field === 'h' ? 4 : 0}
                              max={100}
                              value={Math.round((line[field] || 0) * 10) / 10}
                              onChange={(e) => {
                                const num = Number(e.target.value);
                                if (!Number.isFinite(num)) return;
                                updateBlock((prev) => {
                                  const img = prev as Extract<ReaderBlock, { type: 'image' }>;
                                  const nextLines = (img.ocrLines || []).map((ol, i) =>
                                    i === lIdx ? { ...ol, [field]: Math.max(0, Math.min(100, num)) } : ol,
                                  );
                                  return { ...img, ocrLines: nextLines };
                                });
                              }}
                              className="w-full rounded border px-1.5 py-0.5 font-mono text-[10px]"
                              style={inputStyle}
                            />
                          </label>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Glossary Labels */}
      {block.labels && block.labels.length > 0 && (
        <div className="space-y-1.5 border-t pt-3" style={{ borderColor: themeStyle.border }}>
          <p className="text-[11px] font-semibold" style={{ color: themeStyle.text }}>
            واژه‌نامه اصطلاحات نمودار
          </p>
          <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
            {block.labels.map((lbl, gIdx) => (
              <div key={gIdx} className="flex items-center gap-2">
                <span
                  dir="ltr"
                  className="w-2/5 truncate font-mono text-[10px]"
                  style={{ color: themeStyle.muted }}
                  title={lbl.en}
                >
                  {lbl.en}
                </span>
                <input
                  type="text"
                  dir="rtl"
                  value={lbl.fa || ''}
                  onChange={(e) => {
                    const val = e.target.value;
                    updateBlock((prev) => {
                      const img = prev as Extract<ReaderBlock, { type: 'image' }>;
                      const nextLabels = (img.labels || []).map((item, i) =>
                        i === gIdx ? { ...item, fa: val } : item,
                      );
                      return { ...img, labels: nextLabels };
                    });
                  }}
                  placeholder="معادل فارسی"
                  aria-label={`معادل فارسی ${lbl.en}`}
                  className="flex-1 rounded-md border px-2 py-1 text-[11px]"
                  style={inputStyle}
                />
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function LabeledInput({
  label,
  value,
  onChange,
  placeholder,
  style,
  muted,
}: {
  label: string;
  value: string;
  onChange: (val: string) => void;
  placeholder?: string;
  style: React.CSSProperties;
  muted: string;
}) {
  return (
    <label className="block space-y-1">
      <span className="block truncate text-[10px] font-medium" style={{ color: muted }} title={label}>
        {label}
      </span>
      <input
        type="text"
        dir="rtl"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="w-full rounded-lg border px-2.5 py-1.5 text-xs focus:outline-none"
        style={style}
      />
    </label>
  );
}
