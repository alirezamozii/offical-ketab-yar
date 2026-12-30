'use client';

import React, { useCallback, useMemo } from 'react';
import { useAllFormFields, useForm } from '@payloadcms/ui';
import { WordBookEditor } from './WordBookEditor';

const newRowId = () =>
  typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `row-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

function collectRows(fields: Record<string, any>, prefix: string) {
  const rows = new Map<number, Record<string, any>>();
  const meta: Array<{ id?: string; collapsed?: boolean }> = Array.isArray(fields?.[prefix]?.rows)
    ? fields[prefix].rows
    : [];
  for (const key of Object.keys(fields)) {
    if (!key.startsWith(`${prefix}.`)) continue;
    const rest = key.slice(prefix.length + 1);
    const match = /^(\d+)\.(.+)$/.exec(rest);
    if (!match) continue;
    const idx = Number(match[1]);
    if (!rows.has(idx)) rows.set(idx, {});
    const row = rows.get(idx)!;
    const prop = match[2];
    row[prop] = fields[key]?.value;
    if (prop === 'id' && row.id === undefined) row.id = meta[idx]?.id;
  }
  return [...rows.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([idx, row]) => {
      if (!row.id) row.id = meta[idx]?.id || newRowId();
      return row;
    });
}

export const BookContentEditorField: React.FC<{ path: string }> = () => {
  const [fields, dispatchFields] = useAllFormFields();
  const { setModified } = useForm() as any;

  const pages = useMemo(() => collectRows(fields, 'pages'), [fields]);
  const chapters = useMemo(() => collectRows(fields, 'chapters'), [fields]);

  const bookMeta = useMemo(
    () => ({
      title: (fields.title?.value as string) || 'کتاب',
      slug: (fields.slug?.value as string) || '',
      level: (fields.level?.value as string) || 'B1',
    }),
    [fields.title?.value, fields.slug?.value, fields.level?.value],
  );

  const syncRows = useCallback(
    (prefix: string, nextRows: Record<string, any>[]) => {
      const prevRows = collectRows(fields, prefix);
      const prevMeta: Array<{ id?: string; collapsed?: boolean }> = Array.isArray(
        fields?.[prefix]?.rows,
      )
        ? fields[prefix].rows
        : [];
      const updates: Record<string, any> = {};
      const stalePaths: string[] = [];

      // Remove flat keys that no longer correspond to a row/property
      for (const key of Object.keys(fields)) {
        if (!key.startsWith(`${prefix}.`)) continue;
        const match = /^(\d+)\.(.+)$/.exec(key.slice(prefix.length + 1));
        if (!match) continue;
        const idx = Number(match[1]);
        const prop = match[2];
        if (idx >= nextRows.length || !(prop in (nextRows[idx] || {}))) {
          stalePaths.push(key);
        }
      }

      const rowsMeta: Array<{ id: string; collapsed?: boolean }> = [];
      nextRows.forEach((row, idx) => {
        const prevId = prevRows[idx]?.id || prevMeta[idx]?.id;
        const id = row.id || prevId || newRowId();
        rowsMeta.push({
          id,
          collapsed: prevMeta[idx]?.collapsed ?? true,
        });
        const merged = { ...row, id };
        for (const [prop, value] of Object.entries(merged)) {
          const path = `${prefix}.${idx}.${prop}`;
          const existing = fields[path] || {};
          if (existing.value === value && existing.isModified !== undefined) continue;
          updates[path] = {
            ...existing,
            valid: true,
            passesCondition: true,
            isModified: true,
            value,
          };
        }
      });

      // Parent array field metadata (row count, rows list)
      updates[prefix] = {
        ...(fields[prefix] || {}),
        disableFormData: nextRows.length > 0,
        rows: rowsMeta,
        value: nextRows.length,
        valid: true,
        passesCondition: true,
      };

      dispatchFields({ type: 'UPDATE_MANY', formState: updates });
      for (const path of stalePaths) {
        dispatchFields({ type: 'REMOVE', path });
      }
      if (typeof setModified === 'function') setModified(true);
    },
    [fields, dispatchFields, setModified],
  );

  return (
    <div className="book-custom-studio-field-root" dir="rtl">
      <WordBookEditor
        bookTitle={bookMeta.title}
        bookSlug={bookMeta.slug}
        bookLevel={bookMeta.level}
        pages={pages}
        chapters={chapters}
        onPagesChange={(newPages) => syncRows('pages', newPages as any[])}
        onChaptersChange={(newChapters) => syncRows('chapters', newChapters as any[])}
        showReaderPreviewLink={Boolean(bookMeta.slug)}
      />
    </div>
  );
};
