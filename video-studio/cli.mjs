#!/usr/bin/env node
/**
 * Video Studio v7.0 — Live-Video Modular CLI
 *
 * Commands:
 *   node video-studio/cli.mjs doctor
 *   node video-studio/cli.mjs music [youtube-url]
 *   node video-studio/cli.mjs record <project> [--url=http://localhost:3000] [--fps=30]
 *   node video-studio/cli.mjs render <project> <storyboard> [--fps=30] [--scene=N] [--qa] [--no-music]
 *   node video-studio/cli.mjs all <project> <storyboard> [--url=http://localhost:3000] [--fps=30]
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { downloadMusic } from './core/audio.mjs';
import { findChrome, recordProjectClips } from './core/recorder.mjs';
import { renderStoryboard } from './core/compositor.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const STUDIO_ROOT = __dirname;

function parseArgs(argv) {
  const pos = [];
  const flags = {};
  for (const a of argv) {
    if (a.startsWith('--')) {
      const [k, v] = a.slice(2).split('=');
      flags[k] = v === undefined ? true : v;
    } else {
      pos.push(a);
    }
  }
  return { pos, flags };
}

async function loadProject(projectName) {
  const projectDir = path.join(STUDIO_ROOT, 'projects', projectName);
  const configPath = path.join(projectDir, 'project.config.mjs');
  if (!fs.existsSync(configPath)) throw new Error(`پروژه «${projectName}» پیدا نشد: ${configPath}`);
  const mod = await import(pathToFileURL(configPath).href);
  return { projectDir, projectConfig: mod.default };
}

async function loadStoryboard(projectDir, name) {
  const file = path.join(projectDir, name.endsWith('.mjs') ? name : `${name}.mjs`);
  if (!fs.existsSync(file)) throw new Error(`استوری‌برد پیدا نشد: ${file}`);
  const mod = await import(pathToFileURL(file).href);
  return mod.default;
}

function runDoctor() {
  console.log('🩺 بررسی سیستم استودیو ویدیو (نسخه ۷.۰ — ضبط ویدیوی زنده واقعی):\n');
  const checks = [
    ['Node.js', () => process.version],
    ['Chrome / Edge', () => findChrome()],
    ['FFmpeg', () => execFileSync('ffmpeg', ['-version'], { encoding: 'utf8' }).split('\n')[0]],
    ['Python 3', () => execFileSync(process.platform === 'win32' ? 'python' : 'python3', ['--version'], { encoding: 'utf8' }).trim()],
    ['yt-dlp (برای موزیک)', () => execFileSync('yt-dlp', ['--version'], { encoding: 'utf8' }).trim()],
  ];
  for (const [label, fn] of checks) {
    try { console.log(`  ✅ ${label.padEnd(22)} : ${fn()}`); }
    catch { console.log(`  ⚠️  ${label.padEnd(22)} : پیدا نشد`); }
  }
  const musicExists = fs.existsSync(path.join(STUDIO_ROOT, 'assets', 'music', 'trailer-music.m4a'));
  console.log(`  ${musicExists ? '✅' : 'ℹ️ '} ${'موزیک تریلر'.padEnd(22)} : ${musicExists ? 'آماده است' : 'هنوز دانلود نشده (اجرا کن: node video-studio/cli.mjs music)'}`);
}

async function main() {
  const { pos, flags } = parseArgs(process.argv.slice(2));
  const cmd = pos[0] || 'help';

  if (cmd === 'doctor') return runDoctor();
  if (cmd === 'music') {
    const out = downloadMusic(pos[1]);
    console.log(`✅ موزیک آماده شد: ${out}`);
    return;
  }

  if (cmd === 'record' || cmd === 'all') {
    const projectName = pos[1] || 'bookzi';
    const { projectDir, projectConfig } = await loadProject(projectName);
    await recordProjectClips({
      projectConfig,
      projectDir,
      baseUrl: flags.url,
      fps: flags.fps ? Number(flags.fps) : 30,
    });
    if (cmd === 'record') return;
  }

  if (cmd === 'render' || cmd === 'all') {
    const projectName = pos[1] || 'bookzi';
    const sbName = pos[2] || 'trailer-90s';
    const { projectDir, projectConfig } = await loadProject(projectName);
    const storyboard = await loadStoryboard(projectDir, sbName);
    const res = await renderStoryboard({
      projectConfig,
      projectDir,
      storyboard,
      fps: flags.fps ? Number(flags.fps) : (Number(process.env.FPS) || 30),
      onlyScene: flags.scene !== undefined ? Number(flags.scene) : null,
      previewFramesDir: flags.qa ? path.join(STUDIO_ROOT, 'output', 'qa-frames') : null,
      useMusic: !flags['no-music'],
    });
    console.log('\n✅ ویدیوی نهایی با موفقیت رندر شد!');
    console.log(`   🎥 فایل ویدیو : ${res.outVideo}`);
    console.log(`   🖼️  تامبنیل    : ${res.outThumb}`);
    console.log(`   ⏱️  مدت‌زمان  : ${res.duration.toFixed(1)}s (${res.frames} فریم)`);
    console.log(`   🎵 موزیک     : ${res.musicUsed ? 'میکس‌شده با موزیک یوتیوب + ساندافکت ارگانیک' : 'فقط ساندافکت ارگانیک (برای دانلود موزیک: node video-studio/cli.mjs music)'}`);
    return;
  }

  console.log(`
🎬 استودیو ویدیوی زنده بوکزی (Video Studio v7.0)

دستورها:
  node video-studio/cli.mjs doctor
  node video-studio/cli.mjs music
  node video-studio/cli.mjs record bookzi
  node video-studio/cli.mjs render bookzi trailer-90s [--fps=30] [--qa]
  node video-studio/cli.mjs all bookzi trailer-90s
`);
}

main().catch((err) => {
  console.error('\n❌ خطا:', err.message);
  process.exit(1);
});
