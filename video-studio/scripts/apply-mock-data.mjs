#!/usr/bin/env node
/**
 * Standalone Mock-Data Injector / Exporter / Cleaner for Bookzi Video Studio.
 *
 * Reads strictly from `video-studio/projects/bookzi/mock-data.mjs` so you can
 * edit mock data in one file, double-click `apply-mock-data.bat`, and browse or
 * screen-record Bookzi manually (or run `record-trailer.bat`).
 *
 * Usage:
 *   node video-studio/scripts/apply-mock-data.mjs --launch [--url=http://localhost:3000]
 *   node video-studio/scripts/apply-mock-data.mjs --export
 *   node video-studio/scripts/apply-mock-data.mjs --clear
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { connectWebSocket, findChrome, sleep, tryMintNextAuthCookie } from '../core/recorder.mjs';
import {
  MOCK_STATS,
  MOCK_USER,
  LEADERBOARD_ENTRIES,
  ALL_ACHIEVEMENTS,
  buildBrowserClearScript,
  buildBrowserSeedScript,
  buildLocalStorageSeed,
  buildNetworkMocks,
} from '../projects/bookzi/mock-data.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const STUDIO_ROOT = path.resolve(__dirname, '..');
const CACHE_DIR = path.join(STUDIO_ROOT, 'projects', 'bookzi', '.cache');
const PROFILE_DIR = path.join(CACHE_DIR, 'mock-chrome-profile');
const EXPORT_DIR = path.join(CACHE_DIR, 'mock-export');

function parseFlags(argv) {
  const flags = {};
  for (const a of argv) {
    if (a.startsWith('--')) {
      const [k, v] = a.slice(2).split('=');
      flags[k] = v === undefined ? true : v;
    }
  }
  return flags;
}

function exportMockFiles() {
  fs.mkdirSync(EXPORT_DIR, { recursive: true });
  const seedJson = {
    generatedAt: new Date().toISOString(),
    user: MOCK_USER,
    stats: MOCK_STATS,
    leaderboard: LEADERBOARD_ENTRIES,
    achievementsCount: ALL_ACHIEVEMENTS.length,
    localStorage: buildLocalStorageSeed(),
  };
  fs.writeFileSync(path.join(EXPORT_DIR, 'mock-seed.json'), JSON.stringify(seedJson, null, 2));
  fs.writeFileSync(path.join(EXPORT_DIR, 'inject-localstorage.js'), buildBrowserSeedScript({ onlyIfUnset: false }));
  fs.writeFileSync(path.join(EXPORT_DIR, 'clear-localstorage.js'), buildBrowserClearScript());
  console.log(`✅ فایل‌های موک دیتا استخراج شدند در: ${EXPORT_DIR}`);
  console.log(`   • mock-seed.json`);
  console.log(`   • inject-localstorage.js  (قابل اجرا در Console مرورگر)`);
  console.log(`   • clear-localstorage.js   (پاک‌سازی کامل موک دیتا)`);
}

function clearMockFiles() {
  if (fs.existsSync(PROFILE_DIR)) fs.rmSync(PROFILE_DIR, { recursive: true, force: true });
  if (fs.existsSync(EXPORT_DIR)) fs.rmSync(EXPORT_DIR, { recursive: true, force: true });
  console.log('🧹 پروفایل ایزوله مرورگر و کش موک دیتا با موفقیت پاک شدند.');
  console.log('   (پروفایل اصلی کروم و دیتابیس واقعی برنامه اصلاً دست نخورده‌اند.)');
}

function httpGetJson(url) {
  return new Promise((resolve, reject) => {
    http.get(url, (res) => {
      let body = '';
      res.on('data', (c) => (body += c));
      res.on('end', () => {
        try { resolve(JSON.parse(body)); } catch (e) { reject(e); }
      });
    }).on('error', reject);
  });
}

async function launchMockBrowser(baseUrl) {
  exportMockFiles();
  fs.mkdirSync(PROFILE_DIR, { recursive: true });
  const chromeBin = findChrome();
  const port = 9444;

  console.log(`\n🚀 در حال باز کردن کروم ایزوله با موک دیتا روی ${baseUrl} ...`);
  console.log(`   👤 کاربر واردشده   : ${MOCK_USER.name} (سطح ${MOCK_STATS.level} · ${MOCK_STATS.totalXP.toLocaleString()} XP)`);
  console.log(`   🔥 استمرار / ساعت  : ${MOCK_STATS.currentStreak} روز · ${MOCK_STATS.totalReadingHours} ساعت`);
  console.log(`   🏆 دستاوردها       : ${ALL_ACHIEVEMENTS.length}/${ALL_ACHIEVEMENTS.length} (۱۰۰٪ بازشده)`);
  console.log(`   🥇 لیدربورد        : ۱) ${LEADERBOARD_ENTRIES[0].name} · ۲) ${LEADERBOARD_ENTRIES[1].name} · ۳) ${LEADERBOARD_ENTRIES[2].name}`);
  console.log(`\n   ℹ️  تا زمانی که این پنجره باز است، همه APIها و localStorage با موک دیتا تزریق می‌شوند.`);
  console.log(`   ℹ️  برای بستن، پنجره کروم را ببند یا Ctrl+C بزن.\n`);

  const proc = spawn(
    chromeBin,
    [
      `--user-data-dir=${PROFILE_DIR}`,
      `--remote-debugging-port=${port}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--window-size=1600,900',
      `${baseUrl}/dashboard`,
    ],
    { stdio: 'ignore' },
  );

  let wsUrl = null;
  for (let i = 0; i < 60; i++) {
    await sleep(200);
    try {
      const targets = await httpGetJson(`http://127.0.0.1:${port}/json`);
      const page = targets.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
      if (page) { wsUrl = page.webSocketDebuggerUrl; break; }
    } catch {}
  }
  if (!wsUrl) {
    proc.kill();
    throw new Error('اتصال به Chrome DevTools برقرار نشد.');
  }

  const ws = await connectWebSocket(wsUrl);
  let nextId = 1;
  const pending = new Map();
  const networkMocks = buildNetworkMocks();
  const seedScript = buildBrowserSeedScript({ onlyIfUnset: false });

  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const id = nextId++;
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });

  ws.onMessage(async (raw) => {
    const msg = JSON.parse(String(raw));
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) reject(new Error(msg.error.message));
      else resolve(msg.result);
      return;
    }
    if (msg.method === 'Fetch.requestPaused') {
      const params = msg.params;
      const reqUrl = params.request.url || '';
      const method = (params.request.method || 'GET').toUpperCase();
      const match = networkMocks.find((m) => {
        if (m.method && m.method.toUpperCase() !== method) return false;
        if (m.matchSubstring && !reqUrl.includes(m.matchSubstring)) return false;
        if (typeof m.matchFn === 'function' && !m.matchFn(reqUrl, params.request)) return false;
        return Boolean(m.matchSubstring || typeof m.matchFn === 'function');
      });
      if (match) {
        if (match.delayMs) await sleep(match.delayMs);
        const bodyStr = typeof match.body === 'function' ? JSON.stringify(match.body(params.request)) : JSON.stringify(match.body);
        await send('Fetch.fulfillRequest', {
          requestId: params.requestId,
          responseCode: match.status || 200,
          responseHeaders: [
            { name: 'Content-Type', value: 'application/json; charset=utf-8' },
            { name: 'Cache-Control', value: 'no-store' },
          ],
          body: Buffer.from(bodyStr, 'utf8').toString('base64'),
        }).catch(() => {});
      } else {
        await send('Fetch.continueRequest', { requestId: params.requestId }).catch(() => {});
      }
    }
  });

  await send('Network.enable');
  const appRootDir = path.resolve(STUDIO_ROOT, '..');
  const sessionJwt = await tryMintNextAuthCookie(appRootDir, MOCK_USER);
  if (sessionJwt) {
    const parsedUrl = new URL(baseUrl);
    for (const cookieName of ['next-auth.session-token', 'authjs.session-token']) {
      await send('Network.setCookie', {
        name: cookieName,
        value: sessionJwt,
        domain: parsedUrl.hostname,
        path: '/',
        httpOnly: true,
        sameSite: 'Lax',
      }).catch(() => {});
    }
  }
  await send('Page.enable');
  await send('Runtime.enable');
  await send('Page.addScriptToEvaluateOnNewDocument', { source: seedScript });
  await send('Fetch.enable', {
    patterns: networkMocks.map((m) => ({ urlPattern: m.urlPattern, requestStage: 'Request' })),
  });
  // Reload once so the initial page gets NextAuth session + localStorage seed + mocked APIs immediately
  await send('Page.navigate', { url: `${baseUrl}/dashboard` });

  await new Promise((resolve) => {
    proc.on('close', resolve);
    process.on('SIGINT', () => { try { proc.kill(); } catch {} resolve(); });
  });
}

async function main() {
  const flags = parseFlags(process.argv.slice(2));
  const baseUrl = flags.url || process.env.BASE_URL || 'http://localhost:3000';

  if (flags.clear) return clearMockFiles();
  if (flags.export && !flags.launch) return exportMockFiles();
  return launchMockBrowser(baseUrl);
}

main().catch((err) => {
  console.error('❌ خطا:', err.message);
  process.exit(1);
});
