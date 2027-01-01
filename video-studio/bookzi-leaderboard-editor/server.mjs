#!/usr/bin/env node
/**
 * Bookzi Leaderboard Editor v1.0 — Zero-Dependency Visual Studio Server
 *
 * Pure Node.js built-ins (zero npm install required!).
 * Double-click START-LEADERBOARD-EDITOR.bat -> opens rich Persian RTL UI in your browser.
 *
 * Features:
 *  - Upload/crop/remove profile pictures (crisp 256x256 JPEG data URIs) or paste https:// URLs
 *  - Edit names, usernames, letter/emoji fallback avatars, avatar ring colors
 *  - Edit books read count & book title chips, pages, XP gained, total XP, level, levelTitle, rankChange
 *  - Drag & Drop / Up-Down / Quick #1 reorder + Auto-sort by XP + Auto level scaling
 *  - Live Bookzi dark-mode /leaderboard preview + 1920x1080 PNG export
 *  - Safe one-click sync straight into video-studio/projects/bookzi/ (with .lb-bak backup + node --check!)
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, 'public');
const DATA_DIR = path.join(__dirname, 'data');
const CONFIG_PATH = path.join(DATA_DIR, 'leaderboard.json');
const DEFAULT_PATH = path.join(DATA_DIR, 'default-leaderboard.json');
const SETTINGS_PATH = path.join(DATA_DIR, 'settings.json');
const EXPORT_MJS_PATH = path.join(DATA_DIR, 'leaderboard-export.mjs');

fs.mkdirSync(DATA_DIR, { recursive: true });

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

function normalizePathInput(raw) {
  let p = String(raw || '').trim().replace(/^"+|"+$/g, '').trim();
  if (!p) return '';
  if (p.endsWith('\\') || p.endsWith('/')) p = p.slice(0, -1);
  if (p.toLowerCase().endsWith('mock-data.mjs') || p.toLowerCase().endsWith('project.config.mjs')) {
    p = path.resolve(path.dirname(p), '..', '..');
  } else if (fs.existsSync(path.join(p, 'video-studio', 'projects', 'bookzi', 'mock-data.mjs'))) {
    p = path.join(p, 'video-studio');
  } else if (path.basename(p).toLowerCase() === 'bookzi' && fs.existsSync(path.join(p, 'mock-data.mjs'))) {
    p = path.resolve(p, '..', '..');
  }
  return p;
}

function inspectStudioDir(dirRaw) {
  const studioDir = normalizePathInput(dirRaw);
  if (!studioDir || !fs.existsSync(studioDir)) {
    return { valid: false, studioDir: studioDir || '', hasMockData: false, hasProjectConfig: false, hasBackup: false, reason: 'مسیر پیدا نشد.' };
  }
  const mockDataPath = path.join(studioDir, 'projects', 'bookzi', 'mock-data.mjs');
  const projectConfigPath = path.join(studioDir, 'projects', 'bookzi', 'project.config.mjs');
  const customJsonPath = path.join(studioDir, 'projects', 'bookzi', 'leaderboard-custom.json');
  const hasMockData = fs.existsSync(mockDataPath);
  const hasProjectConfig = fs.existsSync(projectConfigPath);
  const hasBackup = fs.existsSync(mockDataPath + '.lb-bak') || fs.existsSync(projectConfigPath + '.lb-bak');
  return {
    valid: hasMockData || hasProjectConfig,
    studioDir,
    mockDataPath,
    projectConfigPath,
    customJsonPath,
    hasMockData,
    hasProjectConfig,
    hasCustomJson: fs.existsSync(customJsonPath),
    hasBackup,
    reason: hasMockData ? '' : 'فایل projects/bookzi/mock-data.mjs در این مسیر یافت نشد.',
  };
}

function detectDefaultStudioDir() {
  const candidates = [
    path.resolve(__dirname, '..'),
    path.resolve(__dirname, '..', 'video-studio'),
    path.resolve(__dirname, '..', '..', 'video-studio'),
    path.resolve(__dirname, 'video-studio'),
  ];
  for (const c of candidates) {
    const info = inspectStudioDir(c);
    if (info.hasMockData) return info.studioDir;
  }
  return '';
}

function loadSettings() {
  let s = { studioDir: '' };
  if (fs.existsSync(SETTINGS_PATH)) {
    try { s = { ...s, ...JSON.parse(fs.readFileSync(SETTINGS_PATH, 'utf8')) }; } catch {}
  }
  if (!s.studioDir || !inspectStudioDir(s.studioDir).valid) {
    const auto = detectDefaultStudioDir();
    if (auto) s.studioDir = auto;
  }
  return s;
}

function saveSettings(s) {
  fs.writeFileSync(SETTINGS_PATH, JSON.stringify(s, null, 2), 'utf8');
}

function sanitizeEntry(raw, idx) {
  const name = String(raw?.name || `کاربر ${idx + 1}`).trim() || `کاربر ${idx + 1}`;
  const fallbackInitial = Array.from(name)[0] || 'ک';
  const rawImg = String(raw?.avatarImage || '').trim();
  const safeImg = (rawImg.startsWith('data:image/') || /^https?:\/\//i.test(rawImg)) ? rawImg : '';
  let booksList = [];
  if (Array.isArray(raw?.booksList)) {
    booksList = raw.booksList.map((b) => String(b || '').trim()).filter(Boolean).slice(0, 30);
  } else if (typeof raw?.booksList === 'string') {
    booksList = raw.booksList.split(/[,،\n]/).map((b) => b.trim()).filter(Boolean).slice(0, 30);
  }
  const xpGained = Math.max(0, Math.round(Number(raw?.xpGained) || 0));
  const totalXP = Math.max(xpGained, Math.round(Number(raw?.totalXP) || xpGained));
  const pagesRead = Math.max(0, Math.round(Number(raw?.pagesRead) || 0));
  const booksRead = Math.max(0, Math.round(Number(raw?.booksRead) ?? booksList.length));
  const level = Math.max(1, Math.min(999, Math.round(Number(raw?.level) || 1)));
  const rankChange = Math.max(-99, Math.min(99, Math.round(Number(raw?.rankChange) || 0)));
  const ringRaw = String(raw?.ringColor || '#b8956a').trim();
  const ringColor = /^#[0-9a-fA-F]{3,8}$/.test(ringRaw) ? ringRaw : '#b8956a';

  return {
    id: String(raw?.id || raw?.ownerId || `u${idx + 1}`).trim() || `u${idx + 1}`,
    name,
    username: String(raw?.username || `user_${idx + 1}`).trim().replace(/\s+/g, '_') || `user_${idx + 1}`,
    avatar: String(raw?.avatar || fallbackInitial).trim().slice(0, 4) || fallbackInitial,
    avatarImage: safeImg,
    ringColor,
    xpGained,
    totalXP,
    pagesRead,
    booksRead,
    booksList,
    level,
    levelTitle: String(raw?.levelTitle || 'کتاب‌خوان').trim() || 'کتاب‌خوان',
    rankChange,
    isCurrentUser: Boolean(raw?.isCurrentUser),
  };
}

function sanitizeConfig(raw) {
  const rawEntries = Array.isArray(raw?.entries) ? raw.entries : [];
  const entries = rawEntries.map((e, i) => sanitizeEntry(e, i));
  if (entries.length > 0 && !entries.some((e) => e.isCurrentUser)) entries[0].isCurrentUser = true;
  let seenMe = false;
  for (const e of entries) {
    if (e.isCurrentUser) {
      if (seenMe) e.isCurrentUser = false;
      else seenMe = true;
    }
  }
  const s = raw?.settings || {};
  const allowedPeriods = ['today', 'weekly', 'monthly', 'yearly', 'all'];
  const defaultPeriod = allowedPeriods.includes(s.defaultPeriod) ? s.defaultPeriod : 'weekly';
  const totalUsers = Math.max(entries.length, Math.round(Number(s.totalUsers) || 1240));
  return {
    version: '1.0',
    updatedAt: new Date().toISOString(),
    settings: {
      defaultPeriod,
      totalUsers,
      podiumOrder: s.podiumOrder === 'reversed' ? 'reversed' : 'standard',
      showBooksBadge: s.showBooksBadge !== false,
      showBooksList: s.showBooksList !== false,
      showUsernames: Boolean(s.showUsernames),
      maxRows: Math.max(3, Math.min(50, Math.round(Number(s.maxRows) || 12))),
      autoSyncJson: s.autoSyncJson !== false,
    },
    entries,
  };
}

function loadConfig() {
  if (fs.existsSync(CONFIG_PATH)) {
    try { return sanitizeConfig(JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'))); } catch {}
  }
  if (fs.existsSync(DEFAULT_PATH)) {
    return sanitizeConfig(JSON.parse(fs.readFileSync(DEFAULT_PATH, 'utf8')));
  }
  return sanitizeConfig({ entries: [], settings: {} });
}

function buildMockSnippetMjs(config) {
  const entries = config.entries.map((u, idx) => ({
    rank: idx + 1,
    ownerId: u.id,
    name: u.name,
    username: u.username,
    avatar: u.avatar,
    avatarImage: u.avatarImage || '',
    image: u.avatarImage || '',
    ringColor: u.ringColor || '#b8956a',
    xpGained: u.xpGained,
    pagesRead: u.pagesRead,
    booksRead: u.booksRead,
    booksCompleted: u.booksRead,
    booksList: u.booksList,
    totalXP: u.totalXP,
    level: u.level,
    levelTitle: u.levelTitle,
    isCurrentUser: u.isCurrentUser,
    rankChange: u.rankChange,
  }));
  const me = entries.find((u) => u.isCurrentUser) || entries[0] || { rank: 1, rankChange: 0 };
  return `// Auto-generated by Bookzi Leaderboard Editor v1.0 at ${config.updatedAt}
export const LEADERBOARD_ENTRIES = ${JSON.stringify(entries, null, 2)};

export const SEEDED_LEADERBOARD = {
  period: ${JSON.stringify(config.settings.defaultPeriod)},
  entries: LEADERBOARD_ENTRIES,
  leaderboard: LEADERBOARD_ENTRIES,
  users: LEADERBOARD_ENTRIES,
  currentUserRank: ${me.rank},
  currentUserRankChange: ${me.rankChange},
  totalUsers: ${config.settings.totalUsers},
};
`;
}

const toFaDigits = (v) => String(v).replace(/[0-9]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]);
const fmtFaNum = (n) => toFaDigits(Math.round(Number(n) || 0).toLocaleString('en-US'));

function buildMockProfileSnippets(config) {
  const entries = Array.isArray(config?.entries) ? config.entries : [];
  const me = entries.find((u) => u.isCurrentUser) || entries[0] || {};
  const name = String(me.name || 'کاربر').trim() || 'کاربر';
  const username = String(me.username || 'reader').trim() || 'reader';
  const initial = String(me.avatar || Array.from(name)[0] || 'ک').trim().slice(0, 4) || 'ک';
  const avatarImage = String(me.avatarImage || '').trim();

  const userSnippet = `export const MOCK_USER = {
  id: ${JSON.stringify(String(me.id || 'u_me'))},
  name: ${JSON.stringify(name)},
  initial: ${JSON.stringify(initial)},
  username: ${JSON.stringify(username)},
  email: ${JSON.stringify(`${username}@bookzi.ir`)},
  role: 'OWNER',
  image: ${avatarImage ? JSON.stringify(avatarImage) : 'null'},
};`;

  const totalXP = Math.max(0, Math.round(Number(me.totalXP) || Number(me.xpGained) || 0));
  const level = Math.max(1, Math.min(999, Math.round(Number(me.level) || 1)));
  const pagesRead = Math.max(0, Math.round(Number(me.pagesRead) || 0));
  const booksRead = Math.max(0, Math.round(Number(me.booksRead) || 0));
  const levelBase = String(me.levelTitle || 'کتاب‌خوان').split('·')[0].trim() || 'کتاب‌خوان';

  const statsSnippet = `export const MOCK_STATS = {
  totalXP: ${totalXP},
  totalXPDisplayFa: ${JSON.stringify(`${fmtFaNum(totalXP)} XP`)},
  level: ${level},
  levelTitle: ${JSON.stringify(`${levelBase} · سطح ${toFaDigits(level)}`)},
  progressPercentage: 100,
  xpForCurrentLevel: ${totalXP},
  xpForNextLevel: ${totalXP},
  pagesRead: ${pagesRead},
  booksStarted: ${booksRead},
  booksCompleted: ${booksRead},
  booksInProgress: ${Math.min(4, booksRead)},
  totalReadingMinutes: 4_920,
  totalReadingHours: 82,
  currentStreak: 312,
  longestStreak: 312,
  totalReadingDays: 312,
  vocabCount: 1_420,
  vocabReviewed: 1_285,
  vocabMastered: 1_120,
  vocabNew: 45,
  gamesPlayed: 186,
  consistencyScore: 96,
  avgPagesPerDay: 42,
  bestDayPages: 86,
  bestHour: 22,
  bestDayOfWeek: 5,
  achievementsTotalXP: 18_500,
  collectionsTotalBooks: 64,
  memberSinceIso: new Date(NOW - 410 * DAY).toISOString(),
};`;

  return { userSnippet, statsSnippet };
}

function findMatchingBracket(src, openIdx, openCh, closeCh) {
  let depth = 0;
  let i = openIdx;
  const n = src.length;
  while (i < n) {
    const ch = src[i];
    const nxt = src[i + 1] || '';
    if (ch === '/' && nxt === '/') { while (i < n && src[i] !== '\n') i++; continue; }
    if (ch === '/' && nxt === '*') { i += 2; while (i + 1 < n && !(src[i] === '*' && src[i + 1] === '/')) i++; i += 2; continue; }
    if (ch === "'" || ch === '"') {
      const q = ch; i++;
      while (i < n) {
        if (src[i] === '\\') { i += 2; continue; }
        if (src[i] === q) { i++; break; }
        i++;
      }
      continue;
    }
    if (ch === '`') {
      i++;
      while (i < n) {
        if (src[i] === '\\') { i += 2; continue; }
        if (src[i] === '`') { i++; break; }
        if (src[i] === '$' && src[i + 1] === '{') {
          const endExpr = findMatchingBracket(src, i + 1, '{', '}');
          if (endExpr < 0) return -1;
          i = endExpr + 1;
          continue;
        }
        i++;
      }
      continue;
    }
    if (ch === openCh) depth++;
    else if (ch === closeCh) {
      depth--;
      if (depth === 0) return i;
    }
    i++;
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

function patchMockDataSource(src, config) {
  const snippet = buildMockSnippetMjs(config);
  const newEntries = extractDeclaration(snippet, 'export const LEADERBOARD_ENTRIES = ', '[', ']');
  const newSeeded = extractDeclaration(snippet, 'export const SEEDED_LEADERBOARD = ', '{', '}');
  if (!newEntries || !newSeeded) throw new Error('تولید کد لیدربرد با خطا مواجه شد.');

  let out = src;
  const oldEntries = extractDeclaration(out, 'export const LEADERBOARD_ENTRIES = ', '[', ']');
  if (!oldEntries) throw new Error('بلاک LEADERBOARD_ENTRIES در mock-data.mjs پیدا نشد.');
  out = out.slice(0, oldEntries.start) + newEntries.text + out.slice(oldEntries.end);

  const oldSeeded = extractDeclaration(out, 'export const SEEDED_LEADERBOARD = ', '{', '}');
  if (oldSeeded) {
    out = out.slice(0, oldSeeded.start) + newSeeded.text + out.slice(oldSeeded.end);
  }

  // Sync the selected "current user" profile & stats into MOCK_USER / MOCK_STATS
  // so every recorded section (dashboard, header, session) shows the same person.
  const { userSnippet, statsSnippet } = buildMockProfileSnippets(config);
  const oldUser = extractDeclaration(out, 'export const MOCK_USER = ', '{', '}');
  if (oldUser) out = out.slice(0, oldUser.start) + userSnippet + out.slice(oldUser.end);
  const oldStats = extractDeclaration(out, 'export const MOCK_STATS = ', '{', '}');
  if (oldStats) out = out.slice(0, oldStats.start) + statsSnippet + out.slice(oldStats.end);

  return out;
}

function buildLeaderboardPrepareCode(config) {
  const s = config?.settings || {};
  const periodLabelMap = { today: 'امروز', weekly: 'هفته', monthly: 'ماه', yearly: 'سال', all: 'همیشه' };
  // Never pick 'هفته' first because Next.js SSR caches initialData for 'هفته' (60s staleTime)
  // so TanStack Query wouldn't fetch the mocked /api/leaderboard data from mock-data.mjs.
  const targetTabLabel = s.defaultPeriod && s.defaultPeriod !== 'weekly'
    ? (periodLabelMap[s.defaultPeriod] || 'ماه')
    : 'ماه';

  return `async (d) => {
        // Data comes cleanly from mock-data.mjs /api/leaderboard* mock — ZERO DOM hacking!
        await d.eval(\`(() => {
          const wantTab = ${JSON.stringify(targetTabLabel)};
          const tabs = Array.from(document.querySelectorAll('button'));
          const hit = tabs.find((b) => (b.innerText || '').trim() === wantTab)
            || tabs.find((b) => (b.innerText || '').trim() === 'ماه');
          if (hit) hit.click();
        })()\`);
        for (let i = 0; i < 20; i++) {
          await d.sleep(150);
          const ready = await d.eval(\`(document.querySelector('main')?.innerText || '').includes(\${JSON.stringify(LEADERBOARD_ENTRIES[0]?.name || '')})\`);
          if (ready) break;
        }
        // Wait for AnimatedPersianNumber counters & spring layout animations to settle completely
        await d.sleep(1400);
      }`;
}

function patchProjectConfigSource(src, config) {
  const idIdx = src.indexOf("id: 'leaderboard'");
  if (idIdx < 0) throw new Error("بخش id: 'leaderboard' در project.config.mjs پیدا نشد.");
  const prepIdx = src.indexOf('prepare:', idIdx);
  if (prepIdx < 0) throw new Error("تابع prepare در کارت leaderboard پیدا نشد.");
  const braceStart = src.indexOf('{', prepIdx);
  if (braceStart < 0) throw new Error('شروع بلوک prepare پیدا نشد.');
  // Prefer end-of-file card closing if leaderboard is the last card (avoids regex quote confusion)
  const afterBrace = src.indexOf('\n    },', idIdx);
  const braceEnd =
    findMatchingBracket(src, braceStart, '{', '}') !== -1 &&
    findMatchingBracket(src, braceStart, '{', '}') < (afterBrace > -1 ? afterBrace : src.length)
      ? findMatchingBracket(src, braceStart, '{', '}')
      : src.lastIndexOf('\n      }', afterBrace > -1 ? afterBrace : src.length) + 7;
  if (braceEnd < 0 || braceEnd <= braceStart) throw new Error('انتهای بلوک prepare پیدا نشد.');
  return src.slice(0, prepIdx) + 'prepare: ' + buildLeaderboardPrepareCode(config) + src.slice(braceEnd + 1);
}

function syntaxCheckFile(filePath) {
  const res = spawnSync(process.execPath, ['--check', filePath], { stdio: 'pipe', encoding: 'utf8' });
  return { ok: res.status === 0, stderr: (res.stderr || '').trim() };
}

function appCustomJsonPath(studioDir) {
  // studioDir points at <repo>/video-studio → app copy lives at <repo>/src/data/
  const repoRoot = path.resolve(studioDir, '..');
  return path.join(repoRoot, 'src', 'data', 'leaderboard-custom.json');
}

function syncAppCustomJson(studioDir, config) {
  try {
    const target = appCustomJsonPath(studioDir);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, JSON.stringify(config, null, 2), 'utf8');
    return true;
  } catch {
    return false;
  }
}

function applyToStudio(config, studioDirInput) {
  const info = inspectStudioDir(studioDirInput);
  if (!info.hasMockData) throw new Error(info.reason || 'پوشه‌ی معتبر video-studio پیدا نشد.');
  const results = { studioDir: info.studioDir, updated: [], backups: [] };

  fs.writeFileSync(info.customJsonPath, JSON.stringify(config, null, 2), 'utf8');
  results.updated.push('projects/bookzi/leaderboard-custom.json');
  if (syncAppCustomJson(info.studioDir, config)) {
    results.updated.push('src/data/leaderboard-custom.json');
  }

  const mockBak = info.mockDataPath + '.lb-bak';
  const origMock = fs.readFileSync(info.mockDataPath, 'utf8');
  if (!fs.existsSync(mockBak)) {
    fs.writeFileSync(mockBak, origMock, 'utf8');
    results.backups.push('mock-data.mjs.lb-bak');
  }
  const patchedMock = patchMockDataSource(origMock, config);
  fs.writeFileSync(info.mockDataPath, patchedMock, 'utf8');
  const chkMock = syntaxCheckFile(info.mockDataPath);
  if (!chkMock.ok) {
    fs.writeFileSync(info.mockDataPath, origMock, 'utf8');
    throw new Error(`بررسی سینتکس mock-data.mjs خطا داد و فایل اصلی برگردانده شد: ${chkMock.stderr}`);
  }
  results.updated.push('projects/bookzi/mock-data.mjs');

  if (info.hasProjectConfig) {
    const cfgBak = info.projectConfigPath + '.lb-bak';
    const origCfg = fs.readFileSync(info.projectConfigPath, 'utf8');
    if (!fs.existsSync(cfgBak)) {
      fs.writeFileSync(cfgBak, origCfg, 'utf8');
      results.backups.push('project.config.mjs.lb-bak');
    }
    const patchedCfg = patchProjectConfigSource(origCfg, config);
    fs.writeFileSync(info.projectConfigPath, patchedCfg, 'utf8');
    const chkCfg = syntaxCheckFile(info.projectConfigPath);
    if (!chkCfg.ok) {
      fs.writeFileSync(info.projectConfigPath, origCfg, 'utf8');
      throw new Error(`بررسی سینتکس project.config.mjs خطا داد و فایل اصلی برگردانده شد: ${chkCfg.stderr}`);
    }
    results.updated.push('projects/bookzi/project.config.mjs');
  }
  return results;
}

function restoreStudioBackup(studioDirInput) {
  const info = inspectStudioDir(studioDirInput);
  if (!info.studioDir) throw new Error('مسیر video-studio تنظیم نشده است.');
  const restored = [];
  for (const target of [info.mockDataPath, info.projectConfigPath]) {
    if (!target) continue;
    const bak = target + '.lb-bak';
    if (fs.existsSync(bak)) { fs.copyFileSync(bak, target); restored.push(path.basename(target)); }
  }
  if (!restored.length) throw new Error('فایل پشتیبانی (.lb-bak) برای بازگردانی پیدا نشد.');
  return { restored };
}

async function importFromStudio(studioDirInput) {
  const info = inspectStudioDir(studioDirInput);
  if (!info.hasMockData) throw new Error('فایل mock-data.mjs در این مسیر پیدا نشد.');
  const modUrl = pathToFileURL(info.mockDataPath).href + `?t=${Date.now()}`;
  const mod = await import(modUrl);
  const rawList = Array.isArray(mod.LEADERBOARD_ENTRIES) ? mod.LEADERBOARD_ENTRIES : [];
  if (!rawList.length) throw new Error('آرایه LEADERBOARD_ENTRIES خالی است.');
  const curCfg = loadConfig();
  const nextEntries = rawList.map((u, idx) => sanitizeEntry({
    id: u.ownerId || u.id || `u${idx + 1}`,
    name: u.name,
    username: u.username,
    avatar: u.avatar,
    avatarImage: u.avatarImage || u.image || '',
    ringColor: u.ringColor || (idx === 0 ? '#e5b869' : idx === 1 ? '#c9c9c9' : idx === 2 ? '#c87d4b' : '#b8956a'),
    xpGained: u.xpGained,
    totalXP: u.totalXP,
    pagesRead: u.pagesRead,
    booksRead: u.booksRead ?? u.booksCompleted ?? (Array.isArray(u.booksList) ? u.booksList.length : Math.max(1, Math.round((u.pagesRead || 100) / 15))),
    booksList: Array.isArray(u.booksList) ? u.booksList : [],
    level: u.level,
    levelTitle: u.levelTitle,
    rankChange: u.rankChange,
    isCurrentUser: u.isCurrentUser,
  }, idx));
  const nextCfg = sanitizeConfig({
    settings: {
      ...curCfg.settings,
      defaultPeriod: mod.SEEDED_LEADERBOARD?.period || curCfg.settings.defaultPeriod,
      totalUsers: mod.SEEDED_LEADERBOARD?.totalUsers || curCfg.settings.totalUsers,
    },
    entries: nextEntries,
  });
  fs.writeFileSync(CONFIG_PATH, JSON.stringify(nextCfg, null, 2), 'utf8');
  return nextCfg;
}

function readJsonBody(req, limitBytes = 32 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > limitBytes) { req.destroy(); reject(new Error('حجم داده بیش از حد مجاز است.')); return; }
      chunks.push(c);
    });
    req.on('end', () => {
      try { const text = Buffer.concat(chunks).toString('utf8'); resolve(text ? JSON.parse(text) : {}); }
      catch { reject(new Error('فرمت JSON نامعتبر است.')); }
    });
    req.on('error', reject);
  });
}

function sendJson(res, status, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(body);
}

function openBrowser(url) {
  try {
    if (process.platform === 'win32') spawn('cmd', ['/c', 'start', '', url], { detached: true, stdio: 'ignore' }).unref();
    else if (process.platform === 'darwin') spawn('open', [url], { detached: true, stdio: 'ignore' }).unref();
    else spawn('xdg-open', [url], { detached: true, stdio: 'ignore' }).unref();
  } catch {}
}

function openFolder(dirPath) {
  if (!dirPath || !fs.existsSync(dirPath)) return;
  try {
    if (process.platform === 'win32') spawn('explorer', [dirPath], { detached: true, stdio: 'ignore' }).unref();
    else if (process.platform === 'darwin') spawn('open', [dirPath], { detached: true, stdio: 'ignore' }).unref();
    else spawn('xdg-open', [dirPath], { detached: true, stdio: 'ignore' }).unref();
  } catch {}
}

const server = http.createServer(async (req, res) => {
  try {
    const u = new URL(req.url || '/', 'http://127.0.0.1');
    const p = u.pathname;

    if (req.method === 'GET' && p === '/api/state') {
      const settings = loadSettings();
      return sendJson(res, 200, { config: loadConfig(), settings, studioStatus: inspectStudioDir(settings.studioDir) });
    }
    if (req.method === 'POST' && p === '/api/settings') {
      const body = await readJsonBody(req);
      const nextDir = normalizePathInput(body.studioDir || '');
      const settings = { ...loadSettings(), studioDir: nextDir };
      saveSettings(settings);
      return sendJson(res, 200, { ok: true, settings, studioStatus: inspectStudioDir(nextDir) });
    }
    if (req.method === 'POST' && p === '/api/save') {
      const body = await readJsonBody(req);
      const cfg = sanitizeConfig(body.config || body);
      fs.writeFileSync(CONFIG_PATH, JSON.stringify(cfg, null, 2), 'utf8');
      fs.writeFileSync(EXPORT_MJS_PATH, buildMockSnippetMjs(cfg), 'utf8');
      const settings = loadSettings();
      const status = inspectStudioDir(settings.studioDir);
      let jsonSynced = false;
      if (cfg.settings.autoSyncJson && status.hasMockData) {
        fs.writeFileSync(status.customJsonPath, JSON.stringify(cfg, null, 2), 'utf8');
        syncAppCustomJson(status.studioDir, cfg);
        jsonSynced = true;
      }
      return sendJson(res, 200, { ok: true, config: cfg, jsonSynced, studioStatus: inspectStudioDir(settings.studioDir) });
    }
    if (req.method === 'POST' && p === '/api/apply-to-studio') {
      const body = await readJsonBody(req);
      const cfg = body.config ? sanitizeConfig(body.config) : loadConfig();
      fs.writeFileSync(CONFIG_PATH, JSON.stringify(cfg, null, 2), 'utf8');
      fs.writeFileSync(EXPORT_MJS_PATH, buildMockSnippetMjs(cfg), 'utf8');
      const settings = loadSettings();
      const targetDir = body.studioDir ? normalizePathInput(body.studioDir) : settings.studioDir;
      if (targetDir && targetDir !== settings.studioDir) { settings.studioDir = targetDir; saveSettings(settings); }
      const applyRes = applyToStudio(cfg, targetDir);
      return sendJson(res, 200, { ok: true, config: cfg, applyRes, studioStatus: inspectStudioDir(targetDir) });
    }
    if (req.method === 'POST' && p === '/api/restore-backup') {
      const settings = loadSettings();
      const r = restoreStudioBackup(settings.studioDir);
      return sendJson(res, 200, { ok: true, ...r, studioStatus: inspectStudioDir(settings.studioDir) });
    }
    if (req.method === 'POST' && p === '/api/import-from-studio') {
      const settings = loadSettings();
      const cfg = await importFromStudio(settings.studioDir);
      return sendJson(res, 200, { ok: true, config: cfg, studioStatus: inspectStudioDir(settings.studioDir) });
    }
    if (req.method === 'POST' && p === '/api/reset-default') {
      const cfg = sanitizeConfig(JSON.parse(fs.readFileSync(DEFAULT_PATH, 'utf8')));
      fs.writeFileSync(CONFIG_PATH, JSON.stringify(cfg, null, 2), 'utf8');
      fs.writeFileSync(EXPORT_MJS_PATH, buildMockSnippetMjs(cfg), 'utf8');
      return sendJson(res, 200, { ok: true, config: cfg });
    }
    if (req.method === 'POST' && p === '/api/open-folder') {
      const body = await readJsonBody(req);
      const settings = loadSettings();
      openFolder(body.which === 'studio' ? settings.studioDir : DATA_DIR);
      return sendJson(res, 200, { ok: true });
    }
    if (req.method === 'GET' && p === '/api/export-json') {
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Disposition': 'attachment; filename="bookzi-leaderboard.json"' });
      res.end(JSON.stringify(loadConfig(), null, 2));
      return;
    }
    if (req.method === 'GET' && p === '/api/export-mjs') {
      res.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8', 'Content-Disposition': 'attachment; filename="leaderboard-mock-snippet.mjs"' });
      res.end(buildMockSnippetMjs(loadConfig()));
      return;
    }

    const relPath = p === '/' ? '/index.html' : p;
    const filePath = path.normalize(path.join(PUBLIC_DIR, relPath));
    if (!filePath.startsWith(PUBLIC_DIR) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not found');
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    fs.createReadStream(filePath).pipe(res);
  } catch (err) {
    sendJson(res, 500, { ok: false, error: err?.message || String(err) });
  }
});

function startListening(port = 3789, tries = 0) {
  server.once('error', (err) => {
    if (err.code === 'EADDRINUSE' && tries < 12) startListening(port + 1, tries + 1);
    else { console.error('❌ خطا در اجرای سرور:', err.message); process.exit(1); }
  });
  server.listen(port, '127.0.0.1', () => {
    const url = `http://127.0.0.1:${port}/`;
    const settings = loadSettings();
    const st = inspectStudioDir(settings.studioDir);
    console.log('\n====================================================================');
    console.log('   BOOKZI LEADERBOARD EDITOR v1.0 — UI IS LIVE!');
    console.log(`   URL: ${url}`);
    console.log(`   Studio link: ${st.hasMockData ? 'CONNECTED -> ' + st.studioDir : 'STANDALONE (set path inside UI)'}`);
    console.log('====================================================================');
    console.log('   Keep this window open while editing. Press Ctrl+C to stop.\n');
    if (process.env.NO_OPEN !== '1') openBrowser(url);
  });
}

startListening(Number(process.env.PORT) || 3789);
