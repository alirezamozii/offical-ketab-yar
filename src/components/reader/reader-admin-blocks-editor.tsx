'use client';

import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  ChevronDown,
  ChevronUp,
  Code2,
  Image as ImageIcon,
  Languages,
  List,
  Loader2,
  Quote,
  Table2,
  Type,
} from 'lucide-react';
import { formatFaNumber } from '@/lib/admin-helpers';
import { parsePageMeta } from '@/lib/reader/page-meta';
import type { ReaderBlock, ReaderPageMeta } from '@/lib/reader/types';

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
  bookTitle?: string;
  bookLevel?: string;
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
  bookTitle,
  bookLevel,
  themeStyle,
  onChangeMeta,
}: ReaderAdminBlocksEditorProps) {
  const parsedMeta = useMemo<ReaderPageMeta | undefined>(() => parsePageMeta(meta), [meta]);
  const blocks = useMemo<ReaderBlock[]>(() => parsedMeta?.blocks || [], [parsedMeta]);

  const [expanded, setExpanded] = useState(false);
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
    let ocrTotal = 0;
    let ocrDone = 0;
    for (const b of blocks) {
      if (b.type === 'image' && b.presentation !== 'logo' && b.presentation !== 'divider') {
        images++;
        if (b.ocrLines) {
          for (const l of b.ocrLines) {
            if (l.text.trim()) {
              ocrTotal++;
              if (l.fa?.trim()) ocrDone++;
            }
          }
        }
      } else if (b.type === 'table') {
        tables++;
      }
    }
    return { total: blocks.length, images, tables, ocrTotal, ocrDone };
  }, [blocks]);

  if (blocks.length === 0 && !parsedMeta) {
    return null;
  }

  const updateBlock = (blockId: string, updater: (prev: ReaderBlock) => ReaderBlock) => {
    const nextBlocks = blocks.map((b) => (b.id === blockId ? updater(b) : b));
    onChangeMeta({
      ...(parsedMeta || { version: 1 }),
      blocks: nextBlocks,
    });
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

  const editableBlocks = blocks.filter((b) => b.type !== 'divider' && b.type !== 'code');

  return (
    <div
      className="mt-4 rounded-xl border"
      style={{
        borderColor: themeStyle.border,
        background: `color-mix(in srgb, ${themeStyle.text} 2%, ${themeStyle.bg})`,
      }}
    >
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        aria-expanded={expanded}
        className="flex w-full flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-xs"
        style={{ color: themeStyle.text }}
      >
        <span className="flex flex-wrap items-center gap-2 font-semibold">
          <span>بلوک‌ها و ترجمه تصاویر (OCR) صفحه {formatFaNumber(pageNumber)}</span>
          <span className="bz-tabular text-[11px] font-normal" style={{ color: themeStyle.muted }}>
            {formatFaNumber(stats.total)} بلوک
            {stats.images > 0 ? ` · ${formatFaNumber(stats.images)} تصویر` : ''}
            {stats.ocrTotal > 0
              ? ` · ${formatFaNumber(stats.ocrDone)} از ${formatFaNumber(stats.ocrTotal)} خط OCR ترجمه‌شده`
              : ''}
            {stats.tables > 0 ? ` · ${formatFaNumber(stats.tables)} جدول` : ''}
          </span>
        </span>
        {expanded ? (
          <ChevronUp className="h-4 w-4 opacity-70" />
        ) : (
          <ChevronDown className="h-4 w-4 opacity-70" />
        )}
      </button>

      {expanded && (
        <div
          className="space-y-4 border-t p-3.5 sm:p-4"
          style={{ borderColor: themeStyle.border }}
        >
          {editableBlocks.map((block) => {
            const notice = blockNotice?.blockId === block.id ? blockNotice : null;
            const isBusy = busyBlockId === block.id;

            return (
              <div
                key={block.id}
                className="space-y-3 rounded-xl border p-3.5"
                style={{
                  borderColor: themeStyle.border,
                  background: themeStyle.bg,
                }}
              >
                {/* Block Header */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-2" style={{ borderColor: themeStyle.border }}>
                  <div className="flex items-center gap-2 text-xs font-semibold" style={{ color: themeStyle.accent }}>
                    <BlockTypeIcon type={block.type} />
                    <span>{BLOCK_TYPE_LABEL[block.type]}</span>
                    <span dir="ltr" className="font-mono text-[10px] font-normal opacity-60">
                      {block.id}
                    </span>
                  </div>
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
                    <span>{isBusy ? 'در حال ترجمه...' : 'ترجمه هوشمند این بلوک'}</span>
                  </button>
                </div>

                {notice && (() => {
                  const bg = (themeStyle.bg || '').replace('#', '')
                  const isDarkBg =
                    bg.length === 6 &&
                    (parseInt(bg.slice(0, 2), 16) * 299 +
                      parseInt(bg.slice(2, 4), 16) * 587 +
                      parseInt(bg.slice(4, 6), 16) * 114) /
                      1000 <
                      140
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
                  )
                })()}

                {/* IMAGE BLOCK EDITOR (including in-place OCR lines!) */}
                {block.type === 'image' && (
                  <div className="space-y-3">
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
                      <div
                        className="flex items-center justify-center overflow-hidden rounded-lg border p-2 sm:col-span-3"
                        style={{ borderColor: themeStyle.border }}
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={block.url}
                          alt={block.altFa || block.alt || ''}
                          className="max-h-28 w-auto object-contain"
                        />
                      </div>

                      <div className="grid grid-cols-1 gap-2 sm:col-span-9 sm:grid-cols-2">
                        <LabeledInput
                          label="برچسب شکل (فارسی)"
                          placeholder={block.figureLabel || 'مثلاً شکل ۱'}
                          value={block.figureLabelFa || ''}
                          onChange={(val) =>
                            updateBlock(block.id, (prev) => ({
                              ...(prev as Extract<ReaderBlock, { type: 'image' }>),
                              figureLabelFa: val,
                            }))
                          }
                          style={inputStyle}
                          muted={themeStyle.muted}
                        />
                        <LabeledInput
                          label="عنوان بالای تصویر (فارسی)"
                          placeholder={block.titleEn || ''}
                          value={block.titleFa || ''}
                          onChange={(val) =>
                            updateBlock(block.id, (prev) => ({
                              ...(prev as Extract<ReaderBlock, { type: 'image' }>),
                              titleFa: val,
                            }))
                          }
                          style={inputStyle}
                          muted={themeStyle.muted}
                        />
                        <LabeledInput
                          label="متن جایگزین (alt فارسی)"
                          placeholder={block.alt || ''}
                          value={block.altFa || ''}
                          onChange={(val) =>
                            updateBlock(block.id, (prev) => ({
                              ...(prev as Extract<ReaderBlock, { type: 'image' }>),
                              altFa: val,
                            }))
                          }
                          style={inputStyle}
                          muted={themeStyle.muted}
                        />
                        <LabeledInput
                          label="منبع / اعتبار (فارسی)"
                          placeholder={block.creditEn || ''}
                          value={block.creditFa || ''}
                          onChange={(val) =>
                            updateBlock(block.id, (prev) => ({
                              ...(prev as Extract<ReaderBlock, { type: 'image' }>),
                              creditFa: val,
                            }))
                          }
                          style={inputStyle}
                          muted={themeStyle.muted}
                        />
                        {(block.captionEn || block.captionFa) && (
                          <div className="sm:col-span-2">
                            <LabeledInput
                              label={`کپشن زیر تصویر (فارسی)${block.captionEn ? ` — اصلی: ${block.captionEn.slice(0, 70)}` : ''}`}
                              value={block.captionFa || ''}
                              onChange={(val) =>
                                updateBlock(block.id, (prev) => ({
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
                    </div>

                    {/* Side-by-side comparison labels (BEFORE / AFTER) */}
                    {block.sideLabelsEn && block.sideLabelsEn.length > 0 && (
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        {block.sideLabelsEn.map((enLabel, sIdx) => (
                          <LabeledInput
                            key={sIdx}
                            label={`برچسب کناری «${enLabel}»`}
                            value={block.sideLabelsFa?.[sIdx] || ''}
                            onChange={(val) =>
                              updateBlock(block.id, (prev) => {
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

                    {/* OCR LINE-BY-LINE IN-PLACE TRANSLATION EDITOR */}
                    {block.ocrLines && block.ocrLines.length > 0 && (
                      <div className="space-y-2 border-t pt-3" style={{ borderColor: themeStyle.border }}>
                        <p className="text-[11px] font-semibold" style={{ color: themeStyle.text }}>
                          خطوط متن داخل تصویر (جایگزینی درجا روی نمودار) —{' '}
                          <span className="bz-tabular font-normal" style={{ color: themeStyle.muted }}>
                            {formatFaNumber(block.ocrLines.filter((l) => l.fa?.trim()).length)} از{' '}
                            {formatFaNumber(block.ocrLines.length)} خط
                          </span>
                        </p>
                        <div className="space-y-1.5">
                          {block.ocrLines.map((line, lIdx) => (
                            <div
                              key={lIdx}
                              className="grid grid-cols-1 items-center gap-2 sm:grid-cols-2"
                            >
                              <div
                                dir="ltr"
                                className="truncate rounded-lg border px-2.5 py-1.5 font-mono text-[11px] opacity-80"
                                style={{ borderColor: themeStyle.border, color: themeStyle.muted }}
                                title={line.text}
                              >
                                {line.text}
                              </div>
                              <input
                                type="text"
                                dir="rtl"
                                value={line.fa || ''}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  updateBlock(block.id, (prev) => {
                                    const img = prev as Extract<ReaderBlock, { type: 'image' }>;
                                    const nextLines = (img.ocrLines || []).map((ol, i) =>
                                      i === lIdx ? { ...ol, fa: val } : ol,
                                    );
                                    return { ...img, ocrLines: nextLines };
                                  });
                                }}
                                placeholder="ترجمه کوتاه فارسی برای نمایش روی عکس..."
                                aria-label={`ترجمه فارسی خط OCR: ${line.text}`}
                                className="w-full rounded-lg border px-2.5 py-1.5 text-xs focus:outline-none focus:ring-1"
                                style={inputStyle}
                              />
                            </div>
                          ))}
                        </div>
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
                                  updateBlock(block.id, (prev) => {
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
                      <LabeledInput
                        key={iIdx}
                        label={`${formatFaNumber(iIdx + 1)}. ${it.slice(0, 80)}`}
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

                {/* HEADING / PARAGRAPH / FOOTNOTE */}
                {(block.type === 'heading' ||
                  block.type === 'paragraph' ||
                  block.type === 'footnote') && (
                  <div className="space-y-1.5">
                    <p dir="ltr" className="text-[11px] opacity-75" style={{ color: themeStyle.muted }}>
                      {block.type === 'footnote' ? `[${block.label}] ` : ''}
                      {block.english}
                    </p>
                    <input
                      type="text"
                      dir="rtl"
                      value={block.farsi || ''}
                      onChange={(e) => {
                        const val = e.target.value;
                        updateBlock(block.id, (prev) => ({
                          ...(prev as Extract<
                            ReaderBlock,
                            { type: 'heading' | 'paragraph' | 'footnote' }
                          >),
                          farsi: val,
                        }));
                      }}
                      placeholder="ترجمه فارسی..."
                      aria-label={`ترجمه فارسی بلوک ${block.id}`}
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
