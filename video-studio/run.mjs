/**
 * Bookzi Video Studio — CLI Runner
 *
 * Usage:
 *   node video-studio/run.mjs 01-trailer-90s
 *   node video-studio/run.mjs 01-trailer-90s --recapture
 *   node video-studio/run.mjs 02-showcase
 *   node video-studio/run.mjs feat-02-bilingual-reader
 *   node video-studio/run.mjs manifest
 */

import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { FEATURE_CLIPS_14, TRAILER_90S_ACTS } from './config/scenes.manifest.mjs';

const args = process.argv.slice(2);
const target = args.find((a) => !a.startsWith('--')) || '01-trailer-90s';
const recapture = args.includes('--recapture');

if (target === 'manifest') {
  console.log('\n🎬 Bookzi 90s Master Trailer — 6 Acts:');
  for (const act of TRAILER_90S_ACTS) {
    console.log(`   [${act.startSec}s–${act.endSec}s] ${act.title} (${act.style})`);
  }
  console.log('\n🎥 14 Proposal Feature Clips:');
  for (const f of FEATURE_CLIPS_14) {
    console.log(`   #${String(f.num).padStart(2, '0')} ${f.slug} (${f.durationSec}s) → ${f.title}`);
  }
  process.exit(0);
}

if (target.startsWith('feat-')) {
  const mod = await import(pathToFileURL(path.join(import.meta.dirname, 'videos', 'features.mjs')).href);
  await mod.runFeatureClip(target, { recapture });
} else if (target === 'all-features') {
  const mod = await import(pathToFileURL(path.join(import.meta.dirname, 'videos', 'features.mjs')).href);
  for (const f of FEATURE_CLIPS_14) {
    await mod.runFeatureClip(f.slug, { recapture: false });
  }
} else {
  const videoFile = path.join(import.meta.dirname, 'videos', `${target}.mjs`);
  const mod = await import(pathToFileURL(videoFile).href);
  await mod.default({ recapture });
}
