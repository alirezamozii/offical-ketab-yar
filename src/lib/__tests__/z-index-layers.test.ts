import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = process.cwd();
const GLOBALS_CSS = join(ROOT, 'src', 'app', 'globals.css');
const SRC_DIR = join(ROOT, 'src');

/**
 * Expected strict ascending order of global stacking layers defined in globals.css.
 * Any future change that flips or collides these layers will fail this test.
 */
const EXPECTED_LAYER_ORDER = [
  '--z-reader',
  '--z-reader-bar',
  '--z-modal-backdrop',
  '--z-modal',
  '--z-search-modal',
  '--z-studio-backdrop',
  '--z-studio',
  '--z-popover',
  '--z-reader-note',
  '--z-alert-backdrop',
  '--z-alert',
  '--z-celebration',
  '--z-lightbox',
  '--z-lightbox-control',
  '--z-admin-popover',
  '--z-toast',
] as const;

/**
 * Files allowed to hold isolated numeric z-index values above 9999
 * (e.g. Payload batch studio or one-off theme reveal overlay).
 */
const ALLOWED_HIGH_NUMERIC_Z_FILES = new Set([
  'src/payload/components/EpubBatchStudio.tsx',
  'src/lib/theme-transition.ts',
]);

function walkSourceFiles(dir: string, acc: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) {
      if (entry === 'node_modules' || entry === '__tests__') continue;
      walkSourceFiles(full, acc);
    } else if (/\.(ts|tsx|js|jsx|mjs)$/.test(entry)) {
      acc.push(full);
    }
  }
  return acc;
}

describe('semantic z-index layer architecture', () => {
  it('defines every --z-* token in globals.css in strict ascending order', () => {
    const css = readFileSync(GLOBALS_CSS, 'utf8');
    const tokens = new Map<string, number>();

    for (const match of css.matchAll(/(--z-[a-z0-9-]+)\s*:\s*(\d+)\s*;/g)) {
      tokens.set(match[1], Number(match[2]));
    }

    for (const name of EXPECTED_LAYER_ORDER) {
      expect(tokens.has(name), `Missing CSS token ${name} in src/app/globals.css`).toBe(true);
    }

    for (let i = 1; i < EXPECTED_LAYER_ORDER.length; i++) {
      const prev = EXPECTED_LAYER_ORDER[i - 1];
      const curr = EXPECTED_LAYER_ORDER[i];
      const prevVal = tokens.get(prev)!;
      const currVal = tokens.get(curr)!;
      expect(
        currVal,
        `Layer order violation: ${curr} (${currVal}) must be greater than ${prev} (${prevVal})`,
      ).toBeGreaterThan(prevVal);
    }
  });

  it('prevents rogue hardcoded z-[>=10000] classes outside globals.css tokens', () => {
    const files = walkSourceFiles(SRC_DIR);
    const violations: string[] = [];

    for (const file of files) {
      const rel = relative(ROOT, file).replace(/\\/g, '/');
      if (ALLOWED_HIGH_NUMERIC_Z_FILES.has(rel)) continue;

      const content = readFileSync(file, 'utf8');
      const lines = content.split(/\r?\n/);

      lines.forEach((line, idx) => {
        for (const match of line.matchAll(/\bz-\[(\d+)\]/g)) {
          const val = Number(match[1]);
          if (val >= 10000) {
            violations.push(`${rel}:${idx + 1} -> ${match[0]} (use a semantic z-(--z-*) token)`);
          }
        }
      });
    }

    expect(violations, violations.join('\n')).toEqual([]);
  });
});
