/**
 * Bookzi Web Encoder — Master -> crisp 1080p60 web MP4 (70-85 MB for ~60s).
 *
 * Usage:
 *   node video-studio/encode-web.mjs [inputMaster] [outputWeb] [targetMbps]
 *
 * Defaults: 9.5 Mbps 2-pass H.264 (avg ~72 MB/min + audio), maxrate 18M / bufsize 24M
 * so fast scroll/leaderboard motion gets extra bits while static scenes don't waste any.
 */
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectOut = path.join(__dirname, 'projects', 'bookzi', 'output');
const input = process.argv[2] || path.join(projectOut, 'bookzi-trailer-v22-1080p-HQ-60fps-MASTER.mp4');
const output = process.argv[3] || path.join(projectOut, 'bookzi-trailer-v22-WEB-1080p60.mp4');
const mbps = Number(process.argv[4]) || 9.5;

if (!fs.existsSync(input)) {
  console.error('Master not found:', input);
  process.exit(1);
}

let duration = 60;
try {
  const out = execFileSync('ffprobe', [
    '-v', 'error', '-show_entries', 'format=duration',
    '-of', 'default=noprint_wrappers=1:nokey=1', input,
  ], { encoding: 'utf8' });
  duration = Number(out.trim()) || 60;
} catch {}

const passLog = path.join(os.tmpdir(), `bookzi-web-pass-${Date.now()}`);
const nullOut = process.platform === 'win32' ? 'NUL' : '/dev/null';
const videoKbps = Math.round(mbps * 1000);
const maxrate = `${Math.round(mbps * 1.9)}M`;
const bufsize = `${Math.round(mbps * 2.6)}M`;

const base = [
  '-c:v', 'libx264',
  '-preset', 'slow',
  '-profile:v', 'high',
  '-level', '4.2',
  '-pix_fmt', 'yuv420p',
  '-b:v', `${videoKbps}k`,
  '-maxrate', maxrate,
  '-bufsize', bufsize,
  '-g', '120',
  '-keyint_min', '60',
  '-bf', '3',
  '-refs', '4',
  // AQ mode 3 + slightly higher qcomp gives more bits to fast-motion/high-detail
  // scenes (scroll, leaderboard climb) and fewer to static sections.
  '-x264-params', 'aq-mode=3:qcomp=0.7',
];

const run = (args) => new Promise((resolve, reject) => {
  const ff = spawn('ffmpeg', args, { stdio: ['ignore', 'ignore', 'pipe'] });
  let err = '';
  ff.stderr.on('data', (d) => { err += d.toString(); });
  ff.on('close', (code) => code === 0 ? resolve() : reject(new Error(err.slice(-1500))));
});

console.log(`🎬 Web encode: ${path.basename(input)} -> ${path.basename(output)}`);
console.log(`   ${mbps} Mbps 2-pass · maxrate ${maxrate} · bufsize ${bufsize} · AAC 192k · duration ${duration.toFixed(1)}s`);
console.log(`   Estimated size: ~${((videoKbps + 192) * duration / 8 / 1024).toFixed(1)} MB`);

await run([
  '-y', '-i', input,
  ...base,
  '-pass', '1', '-passlogfile', passLog,
  '-an', '-f', 'null', nullOut,
]);
await run([
  '-y', '-i', input,
  ...base,
  '-pass', '2', '-passlogfile', passLog,
  '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-ac', '2',
  '-movflags', '+faststart',
  '-max_muxing_queue_size', '2048',
  output,
]);

for (const suffix of ['-0.log', '-0.log.mbtree']) {
  try { fs.unlinkSync(passLog + suffix); } catch {}
}
const sizeMB = (fs.statSync(output).size / (1024 * 1024)).toFixed(1);
console.log(`✅ Web file ready: ${output} (${sizeMB} MB)`);
