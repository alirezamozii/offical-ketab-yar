#!/usr/bin/env node
/**
 * Video Studio v18.0 — True 120fps Beat-Locked Cinema Trailer CLI
 *
 * Commands:
 *   node cli.mjs all    [--project=bookzi] [--url=http://localhost:3000] [--fps=120] [--rec-fps=60] [--qa]
 *   node cli.mjs record [--project=bookzi] [--url=http://localhost:3000] [--rec-fps=60]
 *   node cli.mjs render [--project=bookzi] [--fps=120] [--qa] [--no-music] [--music=path.mp3]
 *   node cli.mjs music  [--url=https://youtu.be/SgmuplXU2iY]
 */
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { recordOneTakeJourney } from './core/recorder.mjs';
import { renderStoryboard } from './core/compositor.mjs';
import { downloadMusic, DEFAULT_MUSIC_URL } from './core/audio.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function parseArgs(argv) {
  const cmd = argv[2] || 'help';
  const flags = {};
  for (const arg of argv.slice(3)) {
    if (arg.startsWith('--')) {
      const [k, ...rest] = arg.slice(2).split('=');
      flags[k] = rest.length ? rest.join('=') : true;
    }
  }
  return { cmd, flags };
}

async function loadProject(projectId) {
  const projectDir = path.join(__dirname, 'projects', projectId);
  const cfgPath = path.join(projectDir, 'project.config.mjs');
  const sbPath = path.join(projectDir, 'trailer-90s.mjs');
  const projectConfig = (await import(pathToFileURL(cfgPath).href)).default;
  const storyboard = (await import(pathToFileURL(sbPath).href)).default;
  return { projectDir, projectConfig, storyboard };
}

async function main() {
  const { cmd, flags } = parseArgs(process.argv);
  const projectId = String(flags.project || 'bookzi');

  if (cmd === 'help' || cmd === '--help' || cmd === '-h') {
    console.log(`
🎬 Video Studio v18.0 — موتور تریلر سینمایی 120fps (قفل چندنقطه‌ای روی لیریک و ضرب موزیک)

دستورها:
  node cli.mjs all    [--url=http://localhost:3000] [--fps=120]  ضبط کامل + ۹ کارت + رندر 120fps
  node cli.mjs record [--url=http://localhost:3000]              ضبط تک‌برداشت 1080p + عکاسی ۹ فیچر
  node cli.mjs render [--fps=120] [--qa] [--no-music]            رندر سینمایی 120fps + میکس صوتی
  node cli.mjs music  [--url=...]                                دانلود موزیک پس‌زمینه

موک دیتا (جدا از پروژه اصلی):
  projects/bookzi/mock-data.mjs   تنظیم تمام آمار، اچیومنت‌ها و لیدربرد ۹ نفره
  apply-mock-data.bat             اجرای کروم ایزوله با موک دیتا
  clear-mock-data.bat             پاک‌سازی کامل پروفایل و کش موک دیتا
`);
    return;
  }

  if (cmd === 'music') {
    const url = typeof flags.url === 'string' ? flags.url : DEFAULT_MUSIC_URL;
    downloadMusic(url, 'trailer-music.mp3');
    return;
  }

  const { projectDir, projectConfig, storyboard } = await loadProject(projectId);
  const renderFps = Math.max(15, Math.min(120, Number(flags.fps) || 120));
  const recFps = Math.max(30, Math.min(60, Number(flags['rec-fps']) || 60));
  const baseUrl = typeof flags.url === 'string' ? flags.url : projectConfig.defaultBaseUrl;

  if (cmd === 'record' || cmd === 'all') {
    await recordOneTakeJourney({ projectConfig, projectDir, baseUrl, fps: recFps });
  }

  if (cmd === 'render' || cmd === 'all') {
    await renderStoryboard({
      projectConfig,
      projectDir,
      storyboard,
      fps: renderFps,
      useMusic: !flags['no-music'],
      musicPath: typeof flags.music === 'string' ? flags.music : null,
      saveQaFrames: Boolean(flags.qa),
    });
  }
}

main().catch((err) => {
  console.error('\n❌ خطا:', err?.message || err);
  process.exit(1);
});
