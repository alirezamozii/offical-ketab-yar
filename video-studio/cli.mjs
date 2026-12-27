#!/usr/bin/env node
/**
 * Bookzi Video Studio — Unified Reusable CLI (v5.0)
 *
 * Commands:
 *   node video-studio/cli.mjs doctor
 *   node video-studio/cli.mjs music [youtube-url]
 *   node video-studio/cli.mjs capture [project=bookzi]
 *   node video-studio/cli.mjs render  [project=bookzi] [storyboard=trailer-90s] [--fps=30] [--scene=0] [--qa]
 *   node video-studio/cli.mjs all     [project=bookzi] [storyboard=trailer-90s]
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { DEFAULT_MUSIC_URL, downloadMusic, findMusicFile, findPythonCmd, findYtDlp } from './core/audio.mjs';
import { findChromePath, runProjectCapture } from './core/capture.mjs';
import { renderStoryboard } from './core/compositor.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECTS_DIR = path.join(__dirname, 'projects');

const args = process.argv.slice(2);
const cmd = args[0] || 'help';
const posArgs = args.filter((a) => !a.startsWith('--'));
const getFlag = (name, def = null) => {
  const hit = args.find((a) => a.startsWith(`--${name}=`));
  if (hit) return hit.slice(name.length + 3);
  if (args.includes(`--${name}`)) return true;
  return def;
};

async function loadProject(projectName = 'bookzi') {
  const projectDir = path.join(PROJECTS_DIR, projectName);
  const cfgPath = path.join(projectDir, 'project.config.mjs');
  if (!fs.existsSync(cfgPath)) {
    throw new Error(`پروژه "${projectName}" در ${PROJECTS_DIR} پیدا نشد.`);
  }
  const mod = await import(pathToFileURL(cfgPath).href);
  return { projectDir, projectConfig: mod.default };
}

async function loadStoryboard(projectDir, storyboardName = 'trailer-90s') {
  const sbPath = path.join(projectDir, `${storyboardName}.mjs`);
  if (!fs.existsSync(sbPath)) {
    throw new Error(`استوری‌بورد "${storyboardName}.mjs" در ${projectDir} پیدا نشد.`);
  }
  const mod = await import(pathToFileURL(sbPath).href);
  return mod.default;
}

function runDoctor() {
  console.log('🩺 بررسی ابزارهای سیستم برای Video Studio v5.0:\n');
  const checks = [
    ['Node.js', process.version, true],
    ['Chrome/Chromium', findChromePath(), fs.existsSync(findChromePath())],
    ['FFmpeg', spawnSync('ffmpeg', ['-version'], { stdio: 'pipe' }).status === 0 ? 'installed' : 'MISSING', spawnSync('ffmpeg', ['-version'], { stdio: 'pipe' }).status === 0],
    ['Python 3', findPythonCmd(), spawnSync(findPythonCmd(), ['--version'], { stdio: 'pipe' }).status === 0],
    ['yt-dlp (YouTube Music)', findYtDlp() ? 'installed' : 'not installed (pip install yt-dlp)', Boolean(findYtDlp())],
    ['Trailer Music MP3', findMusicFile() || 'not downloaded yet (run: cli.mjs music)', Boolean(findMusicFile())],
  ];
  for (const [label, val, ok] of checks) {
    console.log(`  ${ok ? '✅' : '⚠️ '} ${label.padEnd(24)} : ${val}`);
  }
}

async function main() {
  if (cmd === 'doctor') {
    runDoctor();
    return;
  }

  if (cmd === 'music') {
    const url = posArgs[1] || DEFAULT_MUSIC_URL;
    downloadMusic(url);
    return;
  }

  if (cmd === 'capture') {
    const projectName = posArgs[1] || 'bookzi';
    const { projectDir, projectConfig } = await loadProject(projectName);
    await runProjectCapture(projectConfig, projectDir);
    return;
  }

  if (cmd === 'render' || cmd === 'all') {
    const projectName = posArgs[1] || 'bookzi';
    const storyboardName = posArgs[2] || 'trailer-90s';
    const { projectDir, projectConfig } = await loadProject(projectName);
    const storyboard = await loadStoryboard(projectDir, storyboardName);

    if (cmd === 'all') {
      await runProjectCapture(projectConfig, projectDir);
    }

    const fps = Number(getFlag('fps', process.env.FPS || 30));
    const sceneArg = getFlag('scene', null);
    const onlyScene = sceneArg !== null ? Number(sceneArg) : null;
    const qaDir = getFlag('qa', false) ? path.join(__dirname, 'output', 'qa-frames') : null;
    const useMusic = !getFlag('no-music', false);

    const res = await renderStoryboard({
      projectConfig,
      projectDir,
      storyboard,
      fps,
      onlyScene,
      previewFramesDir: qaDir,
      useMusic,
    });

    console.log('\n✅ ویدیوی نهایی با موفقیت رندر شد!');
    console.log(`   🎥 فایل ویدیو : ${res.outVideo}`);
    console.log(`   🖼️  تامبنیل    : ${res.outThumb}`);
    console.log(`   ⏱️  مدت‌زمان  : ${res.duration.toFixed(1)}s (${res.frames} فریم @ ${fps}fps)`);
    console.log(`   🎵 موزیک     : ${res.musicUsed || 'فقط ساندافکت ارگانیک (برای دانلود موزیک: node video-studio/cli.mjs music)'}`);
    return;
  }

  console.log(`
🎬 Bookzi Video Studio v5.0 — دستورالعمل اجرا:

  node video-studio/cli.mjs doctor                      بررسی ابزارهای سیستم
  node video-studio/cli.mjs music [youtube-url]         دانلود موزیک تریلر از یوتیوب (پیش‌فرض LangEase)
  node video-studio/cli.mjs capture bookzi              استخراج صفحات و المان‌های واقعی UI از برنامه در حال اجرا
  node video-studio/cli.mjs render bookzi trailer-90s   رندر تریلر ۹۰ ثانیه‌ای با کامپوزیتور سه‌بعدی
  node video-studio/cli.mjs all bookzi trailer-90s      استخراج + رندر کامل یکجا

گزینه‌های رندر:
  --fps=60          رندر فوق‌نرم ۶۰ فریم بر ثانیه
  --scene=0         تست سریع فقط یک پرده (از ۰ تا ۱۱)
  --qa              ذخیره فریم میانی هر پرده برای کنترل کیفیت بصری
  --no-music        رندر فقط با ساندافکت ارگانیک
`);
}

main().catch((err) => {
  console.error('❌ خطا:', err.message);
  process.exit(1);
});
