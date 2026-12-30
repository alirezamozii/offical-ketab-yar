import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const sqlPath = path.resolve(process.cwd(), 'prisma', 'books-export.sql');
const dbUrl = process.env.DATABASE_URL || '';

if (!fs.existsSync(sqlPath)) {
  console.log('[auto-db] prisma/books-export.sql not found, skipping.');
  process.exit(0);
}

if (!dbUrl || dbUrl.includes('dummy') || !dbUrl.startsWith('postgres')) {
  console.log('[auto-db] No live PostgreSQL DATABASE_URL set, skipping auto-import.');
  process.exit(0);
}

try {
  execSync('psql --version', { stdio: 'ignore' });
} catch {
  console.log('[auto-db] psql not available in this environment, skipping auto-import.');
  process.exit(0);
}

try {
  // Only auto-import when the Book table is empty to stay idempotent on rebuilds.
  const countRaw = execSync(
    `psql "${dbUrl}" -tAc "SELECT COUNT(*) FROM \\"Book\\";"`,
    { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] },
  ).trim();

  const count = Number.parseInt(countRaw, 10);
  if (Number.isFinite(count) && count > 0) {
    console.log(`[auto-db] Database already has ${count} books, skipping auto-import.`);
    process.exit(0);
  }

  console.log('[auto-db] Database is empty — importing prisma/books-export.sql...');
  execSync(`psql "${dbUrl}" -v ON_ERROR_STOP=0 -f "${sqlPath}"`, { stdio: 'inherit' });
  console.log('[auto-db] Database import complete.');
} catch (err) {
  console.warn('[auto-db] Auto-import skipped (DB not reachable or schema not ready):', err?.message || err);
  process.exit(0);
}
