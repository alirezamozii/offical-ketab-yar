/**
 * Bookzi Video Studio v3.0 — Zero-Dependency Local Preview & Crop Inspector Server
 * Usage: node video-studio/run.mjs preview [--port=4173]
 */

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { TRAILER_90S_ACTS, FEATURE_CLIPS_14 } from '../config/scenes.manifest.mjs';
import { ASPECT_PRESETS, QUALITY_PRESETS, AUDIO_MOODS } from '../config/presets.mjs';
import { BRAND } from '../config/brand.mjs';

const PREVIEW_DIR = path.dirname(fileURLToPath(import.meta.url));
const STUDIO_DIR = path.resolve(PREVIEW_DIR, '..');
const PLATES_DIR = path.join(STUDIO_DIR, '.plates');
const ELEMENTS_DIR = path.join(STUDIO_DIR, '.elements');
const OUTPUT_DIR = path.join(STUDIO_DIR, 'output');
const HTML_PATH = path.join(PREVIEW_DIR, 'studio.html');

function listMedia(dir, exts) {
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((f) => exts.some((e) => f.toLowerCase().endsWith(e)))
    .map((f) => ({
      name: f,
      key: f.replace(/\.[^.]+$/, ''),
      sizeKB: Math.round(fs.statSync(path.join(dir, f)).size / 1024),
    }));
}

function sendFileSafe(res, baseDir, relName, contentType) {
  const safeName = path.basename(decodeURIComponent(relName));
  const full = path.join(baseDir, safeName);
  if (!full.startsWith(baseDir) || !fs.existsSync(full)) {
    res.writeHead(404);
    res.end('Not found');
    return;
  }
  res.writeHead(200, { 'Content-Type': contentType });
  fs.createReadStream(full).pipe(res);
}

export function startPreviewServer({ port = 4173 } = {}) {
  const server = http.createServer((req, res) => {
    const url = new URL(req.url || '/', `http://localhost:${port}`);

    if (url.pathname === '/') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(fs.readFileSync(HTML_PATH, 'utf-8'));
      return;
    }

    if (url.pathname === '/api/state') {
      const elementsJsonPath = path.join(PLATES_DIR, 'elements.json');
      let elements = {};
      if (fs.existsSync(elementsJsonPath)) {
        try { elements = JSON.parse(fs.readFileSync(elementsJsonPath, 'utf-8')); } catch {}
      }
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(
        JSON.stringify({
          brand: BRAND,
          acts: TRAILER_90S_ACTS,
          features: FEATURE_CLIPS_14,
          aspects: ASPECT_PRESETS,
          qualities: QUALITY_PRESETS,
          moods: AUDIO_MOODS,
          plates: listMedia(PLATES_DIR, ['.jpg', '.png', '.webp']),
          slices: listMedia(ELEMENTS_DIR, ['.png', '.webp']),
          outputs: listMedia(OUTPUT_DIR, ['.mp4', '.webp', '.png']),
          elements,
        }),
      );
      return;
    }

    if (url.pathname.startsWith('/plates/')) {
      const name = url.pathname.slice('/plates/'.length);
      const ext = path.extname(name).toLowerCase();
      const ct = ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
      sendFileSafe(res, PLATES_DIR, name, ct);
      return;
    }

    if (url.pathname.startsWith('/slices/')) {
      const name = url.pathname.slice('/slices/'.length);
      const ext = path.extname(name).toLowerCase();
      sendFileSafe(res, ELEMENTS_DIR, name, ext === '.webp' ? 'image/webp' : 'image/png');
      return;
    }

    if (url.pathname.startsWith('/output/')) {
      const name = url.pathname.slice('/output/'.length);
      const ext = path.extname(name).toLowerCase();
      const ct = ext === '.mp4' ? 'video/mp4' : ext === '.webp' ? 'image/webp' : 'image/png';
      sendFileSafe(res, OUTPUT_DIR, name, ct);
      return;
    }

    res.writeHead(404);
    res.end('Not found');
  });

  server.listen(port, '127.0.0.1', () => {
    console.log(`\n🎬 Bookzi Video Studio Preview running at: http://localhost:${port}`);
    console.log('   • Hover any plate to inspect exact {x, y} cursor coords');
    console.log('   • Click + drag to copy exact cropPlateRegion({ rect }) snippets');
    console.log('   • Scrub the 90s 120-BPM timeline & preview organic SFX cues live\n');
  });

  return server;
}
