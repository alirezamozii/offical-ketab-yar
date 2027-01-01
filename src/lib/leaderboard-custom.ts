import fs from 'node:fs';
import path from 'node:path';
import fallbackData from '@/data/leaderboard-custom.json';

/**
 * Custom leaderboard entries edited with `video-studio/bookzi-leaderboard-editor`.
 *
 * The editor writes both `video-studio/projects/bookzi/leaderboard-custom.json`
 * (used by the trailer) and `src/data/leaderboard-custom.json` (bundled into
 * the Next.js app). Reading the studio file first lets local/dev servers pick
 * up edits immediately without rebuilding, while the bundled JSON keeps
 * production deployments working even when `video-studio/**` is excluded from
 * output tracing.
 */
export interface CustomLeaderboardEntry {
  id?: string;
  ownerId?: string;
  name?: string;
  username?: string;
  avatar?: string;
  avatarImage?: string;
  image?: string;
  ringColor?: string;
  xpGained?: number;
  pagesRead?: number;
  totalXP?: number;
  level?: number;
  levelTitle?: string;
  rankChange?: number;
  isCurrentUser?: boolean;
  booksRead?: number;
  booksList?: string[];
}

export interface CustomLeaderboardFile {
  version?: string;
  updatedAt?: string;
  settings?: {
    defaultPeriod?: string;
    totalUsers?: number;
    maxRows?: number;
    [key: string]: unknown;
  };
  entries?: CustomLeaderboardEntry[];
}

let cached:
  | { key: string; data: CustomLeaderboardFile | null }
  | null = null;

function tryReadJson(filePath: string): CustomLeaderboardFile | null {
  try {
    if (!fs.existsSync(filePath)) return null;
    const stat = fs.statSync(filePath);
    const key = `${filePath}:${stat.mtimeMs}:${stat.size}`;
    if (cached && cached.key === key) return cached.data;
    const raw = fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, '');
    const parsed = JSON.parse(raw) as CustomLeaderboardFile;
    if (!parsed || !Array.isArray(parsed.entries)) {
      cached = { key, data: null };
      return null;
    }
    cached = { key, data: parsed };
    return parsed;
  } catch {
    return null;
  }
}

export function loadCustomLeaderboard(): CustomLeaderboardFile | null {
  const candidates = [
    path.join(process.cwd(), 'video-studio', 'projects', 'bookzi', 'leaderboard-custom.json'),
    path.join(process.cwd(), 'src', 'data', 'leaderboard-custom.json'),
  ];
  for (const candidate of candidates) {
    const data = tryReadJson(candidate);
    if (data && data.entries && data.entries.length > 0) return data;
  }
  const fallback = fallbackData as CustomLeaderboardFile;
  return fallback && Array.isArray(fallback.entries) && fallback.entries.length > 0
    ? fallback
    : null;
}
