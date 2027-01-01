'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerHandle,
  DrawerTitle,
} from '@/components/ui/drawer';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet';
import { Slider } from '@/components/ui/slider';
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  BookOpen,
  Contrast,
  Highlighter,
  MessageSquare,
  Minus,
  Moon,
  Plus,
  RotateCcw,
  ScrollText,
  Sun,
  X,
} from 'lucide-react';
import { useReaderSettingsStore } from '@/lib/store/reader-settings-store';
import { useIsMobile } from '@/hooks/use-mobile';
import { cn } from '@/lib/utils';
import type {
  ReaderFontFamily,
  ReadingPreferences,
  ReaderTheme,
  TranslationMode,
} from '@/lib/reader/types';
import {
  DEFAULT_PREFERENCES,
  READER_FONT_FAMILIES_EN,
  READER_FONT_FAMILIES_FA,
  THEME_STYLES,
  toPersianDigits,
  type ReaderFontFamilyEn,
  type ReaderFontFamilyFa,
} from '@/lib/reader/types';

interface SettingsPanelProps {
  prefs: ReadingPreferences;
  onChange: <K extends keyof ReadingPreferences>(key: K, value: ReadingPreferences[K]) => void;
  theme: ReaderTheme;
  open: boolean;
  onClose: () => void;
  hasNotes?: boolean;
  onOpenHighlights?: () => void;
  onOpenDictionary?: () => void;
  onOpenChat?: () => void;
}

/**
 * The reader settings drawer. Owns every "reading experience" knob:
 * theme preset, font family + size + line-height + letter-spacing, column
 * width + margin density, layout mode (continuous vs paginated), subtitles,
 * paragraph numbers, and auto-scroll speed. Every change flows through
 * `onChange` → `useReadingPreferences`, which persists to `STORAGE_KEYS.readerPrefs`.
 */
export function SettingsPanel({
  prefs,
  onChange,
  theme,
  open,
  onClose,
  hasNotes,
  onOpenHighlights,
  onOpenDictionary,
  onOpenChat,
}: SettingsPanelProps) {
  const s = THEME_STYLES[theme];
  const enVoiceId = useReaderSettingsStore((state) => state.enVoiceId);
  const setEnVoiceId = useReaderSettingsStore((state) => state.setEnVoiceId);
  const faVoiceId = useReaderSettingsStore((state) => state.faVoiceId);
  const setFaVoiceId = useReaderSettingsStore((state) => state.setFaVoiceId);
  const isMobile = useIsMobile();

  const panelInner = (
    <div className="flex min-h-0 flex-1 flex-col">
        <div
          className="flex shrink-0 items-center justify-between border-b px-4 py-3"
          style={{ borderColor: s.border }}
        >
          <h2 className="text-base font-bold" aria-hidden>
            تنظیمات
          </h2>
          <Button variant="ghost" size="icon" className="h-8 w-8" onClick={onClose} aria-label="بستن">
            <X className="h-4.5 w-4.5" />
          </Button>
        </div>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto scroll-warm px-4 py-4 pb-safe">
          {/* ---- Mobile Quick Actions (replaces redundant Tools sheet) ---- */}
          {isMobile && (onOpenHighlights || onOpenDictionary || onOpenChat) && (
            <div className="grid grid-cols-3 gap-2">
              {onOpenHighlights && (
                <button
                  type="button"
                  onClick={onOpenHighlights}
                  className="flex flex-col items-center gap-1 rounded-xl border py-2.5 text-[11px] font-semibold transition-transform active:scale-95"
                  style={{ borderColor: s.border, background: `${s.accent}10`, color: s.text }}
                >
                  <Highlighter className="h-4 w-4" style={{ color: s.accent }} />
                  <span>هایلایت‌ها</span>
                </button>
              )}
              {onOpenDictionary && (
                <button
                  type="button"
                  onClick={onOpenDictionary}
                  className="flex flex-col items-center gap-1 rounded-xl border py-2.5 text-[11px] font-semibold transition-transform active:scale-95"
                  style={{ borderColor: s.border, background: `${s.accent}10`, color: s.text }}
                >
                  <BookOpen className="h-4 w-4" style={{ color: s.accent }} />
                  <span>دیکشنری</span>
                </button>
              )}
              {onOpenChat && (
                <button
                  type="button"
                  onClick={onOpenChat}
                  className="flex flex-col items-center gap-1 rounded-xl border py-2.5 text-[11px] font-semibold transition-transform active:scale-95"
                  style={{ borderColor: s.border, background: `${s.accent}10`, color: s.text }}
                >
                  <MessageSquare className="h-4 w-4" style={{ color: s.accent }} />
                  <span>هوش مصنوعی</span>
                </button>
              )}
            </div>
          )}

          {/* ---- Theme presets (single sleek 5-column row) ---- */}
          <Group label="پس‌زمینه">
            <div className="grid grid-cols-5 gap-1.5">
              {[
                { id: 'light' as const, label: 'روز', Icon: Sun, bg: '#faf8f3', fg: '#2a2a2a', bd: '#e4dcc8' },
                { id: 'sepia' as const, label: 'سپیا', Icon: ScrollText, bg: '#f4ecd8', fg: '#5b4636', bd: '#d9ccb0' },
                { id: 'paper' as const, label: 'دفتر', Icon: BookOpen, bg: '#fbfaf4', fg: '#1f5368', bd: '#c2d1d8' },
                { id: 'dark' as const, label: 'شب', Icon: Moon, bg: '#1a1814', fg: '#e8e4dc', bd: '#3d3830' },
                { id: 'high-contrast' as const, label: 'کنتراست', Icon: Contrast, bg: '#000000', fg: '#ffd54a', bd: '#666666' },
              ].map((t) => {
                const active = prefs.theme === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => onChange('theme', t.id)}
                    className={cn(
                      'flex flex-col items-center justify-center gap-1 rounded-xl border py-2 px-1 text-[10.5px] font-medium transition-all active:scale-95',
                      active ? 'font-bold shadow-xs' : 'opacity-80 hover:opacity-100',
                    )}
                    style={{
                      background: t.bg,
                      color: t.fg,
                      borderColor: active ? s.accent : t.bd,
                      ...(active ? { boxShadow: `0 0 0 2px ${s.accent}55` } : {}),
                    }}
                  >
                    <t.Icon className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">{t.label}</span>
                  </button>
                );
              })}
            </div>
          </Group>

          <Separator />

          {/* ---- Font Size (clean compact row) ---- */}
          <Group label={`اندازه قلم: ${toPersianDigits(prefs.fontSize)}px`}>
            <div className="flex items-center gap-2" dir="ltr">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => onChange('fontSize', Math.max(14, prefs.fontSize - 1))}
                className="h-8 w-8 shrink-0 rounded-lg border p-0"
                style={{ borderColor: s.border }}
                aria-label="کاهش اندازه قلم"
              >
                <Minus className="h-3.5 w-3.5" />
              </Button>
              <Slider
                value={[prefs.fontSize]}
                min={14}
                max={32}
                step={1}
                onValueChange={(v) => onChange('fontSize', v[0])}
                aria-label="اندازه قلم"
                className="flex-1"
              />
              <Button
                variant="ghost"
                size="sm"
                onClick={() => onChange('fontSize', Math.min(32, prefs.fontSize + 1))}
                className="h-8 w-8 shrink-0 rounded-lg border p-0"
                style={{ borderColor: s.border }}
                aria-label="افزایش اندازه قلم"
              >
                <Plus className="h-3.5 w-3.5" />
              </Button>
            </div>
          </Group>

          {/* ---- Separate Persian (6) & English (6) Literary Font Pickers ---- */}
          <Group label="فونت فارسی">
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  { id: 'vazirmatn', label: 'وزیر' },
                  { id: 'naskh', label: 'نسخ' },
                  { id: 'amiri', label: 'امیری' },
                  { id: 'markazi', label: 'مرکزی' },
                  { id: 'lalezar', label: 'هارماتان' },
                  { id: 'tahoma', label: 'تاهوما' },
                ] as const satisfies ReadonlyArray<{ id: ReaderFontFamilyFa; label: string }>
              ).map((f) => {
                const active = (prefs.fontFamilyFa ?? 'vazirmatn') === f.id;
                return (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => onChange('fontFamilyFa', f.id)}
                    className={cn(
                      'rounded-xl border py-2 px-1.5 text-xs transition-all active:scale-95',
                      active ? 'font-bold shadow-xs' : 'font-medium opacity-75 hover:opacity-100',
                    )}
                    style={{
                      fontFamily: READER_FONT_FAMILIES_FA[f.id],
                      borderColor: active ? s.accent : s.border,
                      background: active ? s.accent + '1a' : 'transparent',
                      color: active ? s.accent : s.text,
                    }}
                  >
                    {f.label}
                  </button>
                );
              })}
            </div>
          </Group>

          <Group label="فونت انگلیسی">
            <div className="grid grid-cols-3 gap-1.5" dir="ltr">
              {(
                [
                  { id: 'vazirmatn', label: 'Vazir' },
                  { id: 'georgia', label: 'Georgia' },
                  { id: 'palatino', label: 'Palatino' },
                  { id: 'garamond', label: 'Garamond' },
                  { id: 'baskerville', label: 'Baskerville' },
                  { id: 'literata', label: 'Literata' },
                ] as const satisfies ReadonlyArray<{ id: ReaderFontFamilyEn; label: string }>
              ).map((f) => {
                const active = (prefs.fontFamilyEn ?? 'vazirmatn') === f.id;
                return (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => onChange('fontFamilyEn', f.id)}
                    className={cn(
                      'rounded-xl border py-2 px-1.5 text-xs transition-all active:scale-95',
                      active ? 'font-bold shadow-xs' : 'font-medium opacity-75 hover:opacity-100',
                    )}
                    style={{
                      fontFamily: READER_FONT_FAMILIES_EN[f.id],
                      borderColor: active ? s.accent : s.border,
                      background: active ? s.accent + '1a' : 'transparent',
                      color: active ? s.accent : s.text,
                    }}
                  >
                    {f.label}
                  </button>
                );
              })}
            </div>
          </Group>

          <Separator />

          {/* ---- Line height ---- */}
          <Group label={`فاصله خطوط: ${toPersianDigits(prefs.lineHeight.toFixed(1))}`}>
            <Slider
              value={[prefs.lineHeight * 10]}
              min={14}
              max={22}
              step={1}
              onValueChange={(v) => onChange('lineHeight', v[0] / 10)}
              aria-label="فاصله خطوط"
            />
            <div className="flex justify-between text-[11px] opacity-60">
              <span>۱٫۴</span>
              <span>۲٫۲</span>
            </div>
          </Group>

          <Separator />

          {/* ---- Letter spacing ---- */}
          <Group
            label={`فاصله حروف: ${toPersianDigits((prefs.letterSpacing * 100).toFixed(0))}/۱۰۰ em`}
          >
            <Slider
              value={[Math.round(prefs.letterSpacing * 1000)]}
              min={-50}
              max={50}
              step={5}
              onValueChange={(v) => onChange('letterSpacing', v[0] / 1000)}
              aria-label="فاصله حروف"
            />
            <div className="flex justify-between text-[11px] opacity-60">
              <span>فشرده</span>
              <span>گشاده</span>
            </div>
          </Group>

          <Separator />

          {/* ---- Column width (acts as container max-width) ---- */}
          <Group label="پهنای کادر متن">
            <SegmentedThree
              value={prefs.columnWidth}
              onChange={(v) => onChange('columnWidth', v)}
              options={[
                { id: 'narrow', label: 'باریک', Icon: AlignLeft },
                { id: 'normal', label: 'متوسط', Icon: AlignCenter },
                { id: 'wide', label: 'عریض', Icon: AlignJustify },
              ]}
              accent={s.accent}
              border={s.border}
            />
          </Group>

          <Separator />

          {/* ---- Paragraph spacing / Margin density ---- */}
          <Group label="فاصله بین پاراگراف‌ها">
            <SegmentedThree
              value={prefs.margin}
              onChange={(v) => onChange('margin', v)}
              options={[
                { id: 'compact', label: 'فشرده' },
                { id: 'normal', label: 'استاندارد' },
                { id: 'comfortable', label: 'باز و راحت' },
              ]}
              accent={s.accent}
              border={s.border}
            />
          </Group>

          <Separator />

          {/* ---- Subtitles toggle + Translation mode ---- */}
          <div className="space-y-3">
            <ToggleRow
              label="نمایش ترجمه"
              hint="نمایش ترجمه فارسی همراه متن اصلی"
              active={prefs.showSubtitles}
              accent={s.accent}
              border={s.border}
              onToggle={() => onChange('showSubtitles', !prefs.showSubtitles)}
            />
            {hasNotes && (
              <ToggleRow
                label="نمایش یادداشت‌ها و پانویس‌ها"
                hint="هایلایت و باز شدن توضیحات و تصاویر کنار کلمات"
                active={prefs.showNotes !== false}
                accent={s.accent}
                border={s.border}
                onToggle={() => onChange('showNotes', prefs.showNotes === false)}
              />
            )}
            <ToggleRow
              label="نمایش تصویر شخصیت‌ها"
              hint="نمایش پروفایل هنری شخصیت‌ها کنار نام گوینده در نمایشنامه‌ها"
              active={prefs.showCharacterAvatars !== false}
              accent={s.accent}
              border={s.border}
              onToggle={() => onChange('showCharacterAvatars', prefs.showCharacterAvatars === false)}
            />
            {prefs.showSubtitles && (
              <Group label="حالت نمایش ترجمه">
                <SegmentedThree
                  value={prefs.translationMode}
                  onChange={(v) => onChange('translationMode', v as TranslationMode)}
                  options={[
                    { id: 'paragraph', label: 'پاراگرافی (پیش‌فرض)' },
                    { id: 'sentence', label: 'خط به خط' },
                  ]}
                  accent={s.accent}
                  border={s.border}
                />
                <p className="mt-1.5 text-[11px] leading-relaxed opacity-65">
                  حالت خط‌به‌خط روی متن اصلی اعمال می‌شود؛ نمودارها و جدول‌ها به‌صورت ساختاریافته نمایش داده می‌شوند.
                </p>
              </Group>
            )}
          </div>

          <Separator />

          {/* ---- Audio / TTS Settings ---- */}
          <Group label="صدای گوینده (TTS)">
            <div className="space-y-4">
              <div className="flex flex-col gap-1.5">
                <span className="text-xs font-semibold opacity-70">انتخاب گوینده انگلیسی</span>
                <SegmentedThree
                  value={enVoiceId}
                  onChange={setEnVoiceId}
                  options={[
                    { id: 'en-US-AvaMultilingualNeural', label: 'آوا (زن)' },
                    { id: 'en-US-AndrewMultilingualNeural', label: 'اندرو (مرد)' },
                  ]}
                  accent={s.accent}
                  border={s.border}
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <span className="text-xs font-semibold opacity-70">انتخاب گوینده فارسی</span>
                <SegmentedThree
                  value={faVoiceId}
                  onChange={setFaVoiceId}
                  options={[
                    { id: 'fa-IR-DilaraNeural', label: 'دیلارا (زن)' },
                    { id: 'fa-IR-FaridNeural', label: 'فرید (مرد)' },
                  ]}
                  accent={s.accent}
                  border={s.border}
                />
              </div>
            </div>
          </Group>
        </div>

        <div
          className="flex shrink-0 items-center justify-between gap-2 border-t px-4 py-3 text-[11px]"
          style={{ borderColor: s.border }}
        >
          <span className="opacity-60">تنظیمات به‌صورت خودکار ذخیره می‌شود.</span>
          <button
            type="button"
            onClick={() => {
              (Object.keys(DEFAULT_PREFERENCES) as Array<keyof ReadingPreferences>).forEach((k) => {
                onChange(k, DEFAULT_PREFERENCES[k]);
              });
            }}
            className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-opacity hover:opacity-80"
            style={{ borderColor: s.border, color: s.accent, background: `${s.accent}10` }}
          >
            <RotateCcw className="h-3 w-3" />
            <span>بازنشانی</span>
          </button>
        </div>
    </div>
  );

  const themeVars = {
    background: s.bg,
    color: s.text,
    borderColor: s.border,
    '--background': s.bg,
    '--foreground': s.text,
    '--primary': s.accent,
    '--primary-foreground': s.accentFg,
    '--border': s.border,
    '--muted': s.border,
    '--muted-foreground': s.muted,
    '--ring': s.accent,
  } as React.CSSProperties;

  if (isMobile) {
    return (
      <Drawer
        open={open}
        onOpenChange={(o) => {
          if (!o) onClose();
        }}
      >
        <DrawerContent
          data-reader-theme={theme}
          className="flex flex-col gap-0 overflow-hidden rounded-t-3xl border-t pb-safe"
          style={themeVars}
        >
          <DrawerHandle className="opacity-40" style={{ background: s.accent }} />
          <DrawerTitle className="sr-only">تنظیمات مطالعه</DrawerTitle>
          <DrawerDescription className="sr-only">
            تنظیمات قلم، فاصله خطوط، طرح پس‌زمینه و حالت نمایش متن.
          </DrawerDescription>
          {panelInner}
        </DrawerContent>
      </Drawer>
    );
  }

  return (
    <Sheet
      open={open}
      onOpenChange={(o) => {
        if (!o) onClose();
      }}
    >
      <SheetContent
        data-reader-theme={theme}
        side="right"
        showCloseButton={false}
        className="gap-0 border-e-2 p-0 sm:max-w-md"
        style={themeVars}
      >
        <SheetTitle className="sr-only">تنظیمات مطالعه</SheetTitle>
        <SheetDescription className="sr-only">
          تنظیمات قلم، فاصله خطوط، طرح پس‌زمینه و حالت نمایش متن.
        </SheetDescription>
        {panelInner}
      </SheetContent>
    </Sheet>
  );
}

function Group({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-3">
      <label className="block text-sm font-semibold opacity-80">{label}</label>
      {children}
    </div>
  );
}

interface SegOption<T extends string> {
  id: T;
  label: string;
  Icon?: React.ComponentType<{ className?: string }>;
}

function SegmentedThree<T extends string>({
  value,
  onChange,
  options,
  accent,
  border,
}: {
  value: T;
  onChange: (v: T) => void;
  options: SegOption<T>[];
  accent: string;
  border: string;
}) {
  return (
    <div
      className="grid gap-1.5 rounded-lg border-2 p-1"
      style={{
        borderColor: border,
        gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))`,
      }}
    >
      {options.map((opt) => {
        const active = opt.id === value;
        return (
          <button
            key={opt.id}
            onClick={() => onChange(opt.id)}
            className={cn(
              'flex items-center justify-center gap-1.5 rounded-md px-2 py-2 text-xs font-medium transition-[transform,opacity,colors,border-color,background-color]',
              active ? 'shadow-sm' : 'opacity-65 hover:opacity-100',
            )}
            style={active ? { background: accent + '22', color: accent } : undefined}
          >
            {opt.Icon && <opt.Icon className="h-3.5 w-3.5" />}
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

function ToggleRow({
  label,
  hint,
  active,
  accent,
  border,
  onToggle,
  Icon,
}: {
  label: string;
  hint?: string;
  active: boolean;
  accent: string;
  border: string;
  onToggle: () => void;
  Icon?: React.ComponentType<{ className?: string }>;
}) {
  return (
    <button
      onClick={onToggle}
      className="flex w-full items-center justify-between gap-3 rounded-lg border-2 p-3 text-start text-sm"
      style={{ borderColor: border }}
      role="switch"
      aria-checked={active}
    >
      <span className="flex flex-col">
        <span className="flex items-center gap-2 font-medium">
          {Icon && <Icon className="h-4 w-4 opacity-70" />}
          {label}
        </span>
        {hint && <span className="mt-0.5 text-[11px] opacity-60">{hint}</span>}
      </span>
      <span
        className={cn(
          'relative h-6 w-11 shrink-0 rounded-full transition-colors',
          active ? '' : 'opacity-50',
        )}
        style={{ background: active ? accent : border }}
      >
        <span
          className={cn(
            'absolute top-0.5 h-5 w-5 rounded-full bg-white shadow ring-1 ring-black/15 transition-[transform,opacity,colors,border-color,background-color]',
            active ? 'start-0.5' : 'start-5',
          )}
        />
      </span>
    </button>
  );
}
