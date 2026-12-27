/**
 * Bookzi Video Studio v3.0 — CLI Runner (Built for Local PC Production)
 *
 * Commands:
 *   node video-studio/run.mjs preview [--port=4173]
 *   node video-studio/run.mjs capture [--force] [--only=a,b] [--skip=c] [--elements]
 *   node video-studio/run.mjs render <target> [--aspect=16:9|9:16|1:1|4:5] [--quality=draft|hd|master|4k] [--fps=30|60] [--mood=trailer|ambient|kinetic|minimal|none] [--act=1..6] [--from=sec] [--to=sec] [--stems] [--recapture]
 *   node video-studio/run.mjs audio <target> [--mood=trailer] [--stems]
 *   node video-studio/run.mjs doctor
 *   node video-studio/run.mjs manifest
 *   node video-studio/run.mjs clean
 *
 * Backward-compatible shorthand:
 *   node video-studio/run.mjs 01-trailer-90s
 *   node video-studio/run.mjs all-features
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { FEATURE_CLIPS_14, TRAILER_90S_ACTS } from './config/scenes.manifest.mjs';
import { ASPECT_PRESETS, QUALITY_PRESETS, AUDIO_MOODS } from './config/presets.mjs';
import {
  FONT_PATH,
  ICON_PATH,
  COVER_ATOMIC_PATH,
  COVER_HP_PATH,
  CURSOR_NORMAL_PATH,
  CURSOR_CLICK_PATH,
  CUSTOM_MUSIC_PATH,
  PLATES_DIR,
  ELEMENTS_DIR,
  OUT_DIR,
  detectChromiumPath,
  detectPythonCmd,
  remuxAudioOnly,
} from './engine.mjs';

const rawArgs = process.argv.slice(2);
const flags = {};
const positionals = [];

for (const a of rawArgs) {
  if (a.startsWith('--')) {
    const eq = a.indexOf('=');
    if (eq > -1) flags[a.slice(2, eq)] = a.slice(eq + 1);
    else flags[a.slice(2)] = true;
  } else {
    positionals.push(a);
  }
}

const KNOWN_COMMANDS = new Set(['preview', 'capture', 'render', 'audio', 'doctor', 'manifest', 'clean']);
const cmd = KNOWN_COMMANDS.has(positionals[0]) ? positionals[0] : 'render';
const target = KNOWN_COMMANDS.has(positionals[0]) ? (positionals[1] || '01-trailer-90s') : (positionals[0] || '01-trailer-90s');

const listOpt = (v) => (typeof v === 'string' && v.trim() ? v.split(',').map((s) => s.trim()).filter(Boolean) : null);
const numOpt = (v) => (v !== undefined && v !== true && Number.isFinite(Number(v)) ? Number(v) : null);

if (cmd === 'manifest') {
  console.log('\n🎬 Bookzi 90s Master Trailer — 6 Acts (120 BPM):');
  for (const act of TRAILER_90S_ACTS) {
    console.log(`   [${act.startSec}s–${act.endSec}s] ${act.title} — ${act.style}`);
  }
  console.log('\n🎥 14 Proposal Feature Clips:');
  for (const f of FEATURE_CLIPS_14) {
    console.log(`   #${String(f.num).padStart(2, '0')} ${f.slug} (${f.durationSec}s) → ${f.title}`);
  }
  console.log('\n📐 Aspect Presets:', Object.keys(ASPECT_PRESETS).join(', '));
  console.log('💎 Quality Tiers:', Object.keys(QUALITY_PRESETS).join(', '));
  console.log('🎵 Audio Moods:', Object.keys(AUDIO_MOODS).join(', '));
  console.log('');
  process.exit(0);
}

if (cmd === 'doctor') {
  console.log('\n🩺 Bookzi Video Studio v3.0 — Environment Check\n');
  const check = (label, fn) => {
    try {
      const info = fn();
      console.log(`   ✓ ${label}: ${info}`);
    } catch (e) {
      console.log(`   ✗ ${label}: ${e?.message || e}`);
    }
  };
  check('Node.js', () => process.version);
  check('Chromium / Chrome', () => detectChromiumPath());
  check('FFmpeg', () => execFileSync('ffmpeg', ['-version'], { encoding: 'utf-8' }).split('\n')[0]);
  check('Python 3 (sfx.py)', () => execFileSync(detectPythonCmd(), ['--version'], { encoding: 'utf-8' }).trim());
  for (const [name, p] of [
    ['Vazirmatn Font', FONT_PATH],
    ['App Icon', ICON_PATH],
    ['Atomic Habits Cover', COVER_ATOMIC_PATH],
    ['Harry Potter Cover', COVER_HP_PATH],
    ['Cursor Normal', CURSOR_NORMAL_PATH],
    ['Cursor Click', CURSOR_CLICK_PATH],
  ]) {
    console.log(`   ${fs.existsSync(p) ? '✓' : '✗'} ${name}: ${fs.existsSync(p) ? path.relative(process.cwd(), p) : 'MISSING'}`);
  }
  console.log(`   ${fs.existsSync(CUSTOM_MUSIC_PATH) ? '✓' : '○'} Custom Music: ${fs.existsSync(CUSTOM_MUSIC_PATH) ? 'trailer-beat.mp3 detected' : 'using mastered studio score (optional: assets/music/trailer-beat.mp3)'}`);
  const plateCount = fs.existsSync(PLATES_DIR) ? fs.readdirSync(PLATES_DIR).filter((f) => /\.(jpg|png|webp)$/.test(f)).length : 0;
  const sliceCount = fs.existsSync(ELEMENTS_DIR) ? fs.readdirSync(ELEMENTS_DIR).filter((f) => /\.(png|webp)$/.test(f)).length : 0;
  console.log(`   ○ Cached Plates: ${plateCount} | Extracted Slices: ${sliceCount}`);
  console.log(`   ○ Output Dir: ${path.relative(process.cwd(), OUT_DIR)}\n`);
  process.exit(0);
}

if (cmd === 'clean') {
  const tmp = os.tmpdir();
  let removed = 0;
  for (const f of fs.readdirSync(tmp)) {
    if (f.startsWith('bookzi-raw-') || f.startsWith('bookzi-stage-') || f.startsWith('bookzi-events-') || f.startsWith('bookzi-audio-') || f.startsWith('bookzi-vs-')) {
      try {
        fs.rmSync(path.join(tmp, f), { recursive: true, force: true });
        removed++;
      } catch {}
    }
  }
  console.log(`🧹 Cleaned ${removed} temporary Video Studio artifact(s).`);
  process.exit(0);
}

if (cmd === 'preview') {
  const { startPreviewServer } = await import('./preview/server.mjs');
  startPreviewServer({ port: numOpt(flags.port) || 4173 });
} else if (cmd === 'capture') {
  const { extractPlatesAndElements } = await import('./capture/extract.mjs');
  await extractPlatesAndElements({
    baseUrl: typeof flags.url === 'string' ? flags.url : 'http://localhost:3000',
    force: Boolean(flags.force || flags.recapture),
    only: listOpt(flags.only),
    skip: listOpt(flags.skip) || [],
    includeElements: flags['no-elements'] ? false : true,
  });
} else if (cmd === 'audio') {
  const res = await remuxAudioOnly(target, {
    mood: typeof flags.mood === 'string' ? flags.mood : 'trailer',
    stems: Boolean(flags.stems),
  });
  console.log(`✅ Audio remuxed: ${res.outVideo}`);
} else {
  const renderOpts = {
    recapture: Boolean(flags.recapture),
    aspect: typeof flags.aspect === 'string' ? flags.aspect : '16:9',
    quality: typeof flags.quality === 'string' ? flags.quality : 'hd',
    fps: numOpt(flags.fps),
    mood: typeof flags.mood === 'string' ? flags.mood : undefined,
    act: flags.act !== undefined ? (Number.isFinite(Number(flags.act)) ? Number(flags.act) : String(flags.act)) : null,
    fromSec: numOpt(flags.from),
    toSec: numOpt(flags.to),
    stems: Boolean(flags.stems),
  };

  if (target.startsWith('feat-')) {
    const mod = await import(pathToFileURL(path.join(import.meta.dirname, 'videos', 'features.mjs')).href);
    await mod.runFeatureClip(target, renderOpts);
  } else if (target === 'all-features') {
    const mod = await import(pathToFileURL(path.join(import.meta.dirname, 'videos', 'features.mjs')).href);
    for (const f of FEATURE_CLIPS_14) {
      await mod.runFeatureClip(f.slug, { ...renderOpts, recapture: false });
    }
  } else {
    const videoFile = path.join(import.meta.dirname, 'videos', `${target}.mjs`);
    const mod = await import(pathToFileURL(videoFile).href);
    await mod.default(renderOpts);
  }
}
