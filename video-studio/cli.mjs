#!/usr/bin/env node
/**
 * Video Studio v22.0 — Hardware GPU + 3x Time-Dilation Zero-Lag 120fps Master CLI
 */
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { recordOneTakeJourney, recordLeaderboardOnly } from './core/recorder.mjs';
import { renderStoryboard } from './core/compositor.mjs';
import { downloadMusic, DEFAULT_MUSIC_URL } from './core/audio.mjs';
import { syncLeaderboardCustomToProject } from './core/leaderboard-sync.mjs';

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
  try {
    const syncRes = await syncLeaderboardCustomToProject(path.join(__dirname, 'projects', projectId));
    if (syncRes.synced) {
      console.log(`✅ همگام‌سازی لیدربورد از فایل ادیتور: ${syncRes.entries} نفر (${syncRes.withPhotos} عکس پروفایل)`);
    }
  } catch (e) {
    console.warn('⚠️ همگام‌سازی لیدربورد انجام نشد:', e?.message || e);
  }

  if (cmd === 'help' || cmd === '--help' || cmd === '-h') {
    console.log(`
🎬 Video Studio v22.0 — ضبط بدون لگ GPU + Time-Dilation 3x (انیمیشن‌های واقعی 120fps!)

دستورها:
  node cli.mjs all         [--fps=120] [--rec-fps=120] [--slow-mo=3] [--lb-fps=120] [--dpr=1.3333] [--out-dpr=1.3333] [--codec=mp4-master]
  node cli.mjs record      ضبط بدون لگ Journey با Time-Dilation 3x + کارت‌ها + صعود 120fps لیدربورد (#100->#3)
  node cli.mjs leaderboard ضبط مجدد سریع فقط لیدربورد (#100->#3 نیتیو 120fps FLIP)
  node cli.mjs cards       عکاسی 2.5K بدون افت کیفیت از کارت‌های فیچر
  node cli.mjs render      [--fps=120] [--out-dpr=1.3333|1] [--codec=mp4-master|prores422hq|prores4444|lossless]
  node cli.mjs music       دانلود موزیک پس‌زمینه
`);
    return;
  }

  if (cmd === 'music') {
    const url = typeof flags.url === 'string' ? flags.url : DEFAULT_MUSIC_URL;
    downloadMusic(url, 'trailer-music.mp3');
    return;
  }

  const { projectDir, projectConfig, storyboard } = await loadProject(projectId);
  const fastPreview = Boolean(flags.fast || flags['fast-preview'] || flags.low || flags['low-quality'] || flags.preview);
  const captureScale = Math.max(0.25, Math.min(1, Number(flags['preview-scale'] || flags.scale) || 0.5));
  const renderFps = fastPreview ? 30 : Math.max(15, Math.min(120, Number(flags.fps) || 120));
  const recFps = fastPreview ? 30 : Math.max(60, Math.min(120, Number(flags['rec-fps']) || 120));
  const slowMo = fastPreview ? 1 : Math.max(1, Math.min(5, Number(flags['slow-mo']) || 3));
  const lbFps = fastPreview ? 30 : Math.max(60, Math.min(120, Number(flags['lb-fps']) || 120));
  const recDpr = Math.max(1, Math.min(2, Number(flags.dpr) || 1.333333));
  const outDpr = fastPreview ? 1 : (flags['1080p'] ? 1 : Math.max(1, Math.min(2, Number(flags['out-dpr']) || 1.333333)));
  const codec = fastPreview ? 'preview-low' : (typeof flags.codec === 'string' ? flags.codec : 'mp4-master');
  const previewMp4 = Boolean(flags['preview-mp4']);
  const baseUrl = typeof flags.url === 'string' ? flags.url : projectConfig.defaultBaseUrl;

  if (cmd === 'cards') {
    await recordOneTakeJourney({
      projectConfig, projectDir, baseUrl, fps: recFps, lbFps, slowMo: 1, dpr: recDpr, cardsOnly: true, rawCodec: codec,
    });
    return;
  }

  if (cmd === 'leaderboard') {
    await recordLeaderboardOnly({
      projectConfig, projectDir, baseUrl, fps: lbFps, dpr: recDpr, rawCodec: codec,
    });
    return;
  }

  if (cmd === 'record' || cmd === 'all') {
    await recordOneTakeJourney({
      projectConfig, projectDir, baseUrl, fps: recFps, lbFps, slowMo, dpr: recDpr, rawCodec: codec, exportRawPremiere: true,
    });
  }

  if (cmd === 'render' || cmd === 'all') {
    await renderStoryboard({
      projectConfig,
      projectDir,
      storyboard,
      fps: renderFps,
      outDpr,
      codec,
      previewMp4,
      useMusic: !flags['no-music'],
      musicPath: typeof flags.music === 'string' ? flags.music : null,
      saveQaFrames: Boolean(flags.qa),
      fastPreview,
      captureScale,
    });
  }
}

main().catch((err) => {
  console.error('\n❌ خطا:', err?.message || err);
  process.exit(1);
});
