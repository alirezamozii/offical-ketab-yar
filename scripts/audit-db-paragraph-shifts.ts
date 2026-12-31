/**
 * scripts/audit-db-paragraph-shifts.ts
 * -----------------------------------------------------------------------------
 * Audits bilingual `BookPage` records (from Prisma DB or `scratch_db_pages.json`)
 * for paragraph-count mismatches and shifted paragraph length ratios:
 *   1. `enParas.length !== faParas.length`
 *   2. At least 2 paragraphs in the same page with `faLen / enLen > 3.2` or `< 0.25`
 *
 * Run with:
 *   pnpm exec tsx scripts/audit-db-paragraph-shifts.ts
 * -----------------------------------------------------------------------------
 */

import fs from 'node:fs';
import path from 'node:path';

interface AuditPage {
  bookSlug?: string;
  pageNumber?: number;
  english?: string | null;
  farsi?: string | null;
  book?: { slug?: string };
}

function splitParas(text: string | null | undefined): string[] {
  if (!text || !text.trim()) return [];
  return text
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);
}

function auditPages(pages: AuditPage[]) {
  const countMismatches: Array<{ book: string; page: number; enCount: number; faCount: number }> = [];
  const ratioShifts: Array<{
    book: string;
    page: number;
    badCount: number;
    samples: Array<{ idx: number; enLen: number; faLen: number; ratio: number }>;
  }> = [];

  for (const p of pages) {
    const book = p.bookSlug ?? p.book?.slug ?? 'unknown';
    const pageNum = Number(p.pageNumber ?? 0);
    const enParas = splitParas(p.english);
    const faParas = splitParas(p.farsi);
    if (enParas.length === 0 || faParas.length === 0) continue;

    if (enParas.length !== faParas.length) {
      countMismatches.push({ book, page: pageNum, enCount: enParas.length, faCount: faParas.length });
      continue;
    }

    const bad: Array<{ idx: number; enLen: number; faLen: number; ratio: number }> = [];
    for (let i = 0; i < enParas.length; i++) {
      const enLen = enParas[i].length;
      const faLen = faParas[i].length;
      if (enLen < 12 && faLen < 12) continue;
      const ratio = faLen / Math.max(1, enLen);
      if (ratio > 3.2 || ratio < 0.25) {
        bad.push({ idx: i, enLen, faLen, ratio: Number(ratio.toFixed(2)) });
      }
    }
    if (bad.length >= 2) {
      ratioShifts.push({ book, page: pageNum, badCount: bad.length, samples: bad.slice(0, 4) });
    }
  }

  console.log(`Audited ${pages.length} bilingual pages.`);
  console.log(`1) Paragraph count mismatches: ${countMismatches.length}`);
  for (const m of countMismatches) {
    console.log(`   - ${m.book} p.${m.page}: EN=${m.enCount} vs FA=${m.faCount}`);
  }
  console.log(`2) Suspected paragraph shifts (>=2 paragraphs with ratio >3.2x or <0.25x): ${ratioShifts.length}`);
  for (const s of ratioShifts) {
    const detail = s.samples.map((x) => `#${x.idx}(en=${x.enLen},fa=${x.faLen},r=${x.ratio})`).join(', ');
    console.log(`   - ${s.book} p.${s.page} [${s.badCount} bad]: ${detail}`);
  }
}

async function main() {
  const scratchPath = path.resolve(process.cwd(), 'scratch_db_pages.json');
  if (fs.existsSync(scratchPath)) {
    const raw = JSON.parse(fs.readFileSync(scratchPath, 'utf8'));
    const pages: AuditPage[] = Array.isArray(raw) ? raw : Array.isArray(raw?.pages) ? raw.pages : [];
    auditPages(pages);
    return;
  }

  const { PrismaClient } = await import('@prisma/client');
  const prisma = new PrismaClient();
  try {
    const pages = await prisma.bookPage.findMany({
      select: {
        pageNumber: true,
        english: true,
        farsi: true,
        book: { select: { slug: true } },
      },
      orderBy: [{ bookId: 'asc' }, { pageNumber: 'asc' }],
    });
    auditPages(pages);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error('Audit failed:', err);
  process.exit(1);
});
