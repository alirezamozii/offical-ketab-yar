/**
 * Keeps video-studio/projects/bookzi/mock-data.mjs in sync with the user's
 * latest leaderboard-custom.json (written by bookzi-leaderboard-editor).
 * This guarantees that names, photos (avatarImage), XP and order edited in
 * the visual editor are always what gets recorded into the video — even if
 * the editor's "apply" button was not pressed or mock-data.mjs went stale.
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

function findMatchingBracket(src, openIdx, openCh, closeCh) {
  let depth = 0;
  for (let i = openIdx; i < src.length; i++) {
    const ch = src[i];
    const nxt = src[i + 1] || '';
    if (ch === '/' && nxt === '/') { while (i < src.length && src[i] !== '\n') i++; continue; }
    if (ch === '/' && nxt === '*') { i += 2; while (i + 1 < src.length && !(src[i] === '*' && src[i + 1] === '/')) i++; i += 2; continue; }
    if (ch === "'" || ch === '"' || ch === '`') {
      const q = ch; i++;
      while (i < src.length) {
        if (src[i] === '\\') { i += 2; continue; }
        if (src[i] === q) break;
        i++;
      }
      continue;
    }
    if (ch === openCh) depth++;
    else if (ch === closeCh) {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

function extractDeclaration(src, prefix, openCh, closeCh) {
  const start = src.indexOf(prefix);
  if (start < 0) return null;
  const openIdx = src.indexOf(openCh, start);
  if (openIdx < 0) return null;
  const closeIdx = findMatchingBracket(src, openIdx, openCh, closeCh);
  if (closeIdx < 0) return null;
  let end = closeIdx + 1;
  if (src[end] === ';') end++;
  return { start, end, text: src.slice(start, end) };
}

function toMockEntries(config) {
  return (Array.isArray(config?.entries) ? config.entries : []).map((u, idx) => ({
    rank: idx + 1,
    ownerId: String(u.id || u.ownerId || `u${idx + 1}`),
    name: String(u.name || ''),
    username: String(u.username || ''),
    avatar: String(u.avatar || Array.from(String(u.name || '?'))[0] || '?'),
    avatarImage: String(u.avatarImage || ''),
    image: String(u.avatarImage || ''),
    ringColor: String(u.ringColor || '#b8956a'),
    xpGained: Number(u.xpGained) || 0,
    pagesRead: Number(u.pagesRead) || 0,
    totalXP: Number(u.totalXP) || 0,
    level: Number(u.level) || 1,
    levelTitle: String(u.levelTitle || ''),
    rankChange: Number(u.rankChange) || 0,
    isCurrentUser: Boolean(u.isCurrentUser),
    booksRead: Number(u.booksRead) || 0,
    booksList: Array.isArray(u.booksList) ? u.booksList : [],
  }));
}

function sameEntries(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    const x = a[i] || {};
    const y = b[i] || {};
    if (String(x.name || '') !== String(y.name || '')) return false;
    if (String(x.avatarImage || '') !== String(y.avatarImage || y.image || '')) return false;
    if (String(x.avatar || '') !== String(y.avatar || '')) return false;
    if (Number(x.xpGained) !== Number(y.xpGained)) return false;
    if (Number(x.pagesRead) !== Number(y.pagesRead)) return false;
    if (Number(x.totalXP || 0) !== Number(y.totalXP || 0)) return false;
    if (Number(x.level || 0) !== Number(y.level || 0)) return false;
    if (String(x.levelTitle || '') !== String(y.levelTitle || '')) return false;
    if (String(x.username || '') !== String(y.username || '')) return false;
    if (String(x.ringColor || '') !== String(y.ringColor || '')) return false;
    if (Boolean(x.isCurrentUser) !== Boolean(y.isCurrentUser)) return false;
  }
  return true;
}

export async function syncLeaderboardCustomToProject(projectDir) {
  const customPath = path.join(projectDir, 'leaderboard-custom.json');
  const mockPath = path.join(projectDir, 'mock-data.mjs');
  if (!fs.existsSync(customPath) || !fs.existsSync(mockPath)) return { synced: false, reason: 'missing-file' };

  let config;
  try {
    config = JSON.parse(fs.readFileSync(customPath, 'utf8'));
  } catch {
    return { synced: false, reason: 'invalid-json' };
  }
  const desired = toMockEntries(config);
  if (!desired.length) return { synced: false, reason: 'empty-entries' };

  // Keep the Next.js app's bundled copy in sync so the live /leaderboard
  // shows the same custom names/photos/XP as the trailer (even when the
  // mock-data file is already up to date).
  try {
    const repoRoot = path.resolve(projectDir, '..', '..', '..');
    const appCopy = path.join(repoRoot, 'src', 'data', 'leaderboard-custom.json');
    fs.mkdirSync(path.dirname(appCopy), { recursive: true });
    fs.writeFileSync(appCopy, JSON.stringify(config, null, 2), 'utf8');
  } catch {}

  try {
    const mod = await import(pathToFileURL(mockPath).href + `?t=${Date.now()}`);
    if (sameEntries(desired, mod.LEADERBOARD_ENTRIES)) {
      return { synced: false, reason: 'already-in-sync', entries: desired.length, withPhotos: desired.filter((e) => e.avatarImage).length };
    }
  } catch {}

  const src = fs.readFileSync(mockPath, 'utf8');
  const newEntriesText = `export const LEADERBOARD_ENTRIES = ${JSON.stringify(desired, null, 2)};`;
  const me = desired.find((e) => e.isCurrentUser) || desired[0];
  const seededObj = {
    period: config?.settings?.defaultPeriod || 'monthly',
    entries: desired,
    leaderboard: desired,
    users: desired,
    currentUserRank: me.rank,
    currentUserRankChange: me.rankChange,
    totalUsers: Math.max(desired.length, Number(config?.settings?.totalUsers) || 1240),
  };
  const newSeededText = `export const SEEDED_LEADERBOARD = ${JSON.stringify(seededObj, null, 2)};`;

  const oldEntries = extractDeclaration(src, 'export const LEADERBOARD_ENTRIES = ', '[', ']');
  if (!oldEntries) return { synced: false, reason: 'entries-declaration-not-found' };
  let out = src.slice(0, oldEntries.start) + newEntriesText + src.slice(oldEntries.end);
  const oldSeeded = extractDeclaration(out, 'export const SEEDED_LEADERBOARD = ', '{', '}');
  if (oldSeeded) out = out.slice(0, oldSeeded.start) + newSeededText + out.slice(oldSeeded.end);

  const backup = mockPath + '.lb-bak';
  if (!fs.existsSync(backup)) fs.writeFileSync(backup, src, 'utf8');
  fs.writeFileSync(mockPath, out, 'utf8');

  return { synced: true, entries: desired.length, withPhotos: desired.filter((e) => e.avatarImage).length };
}
