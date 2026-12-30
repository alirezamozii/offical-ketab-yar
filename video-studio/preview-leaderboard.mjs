/**
 * Leaderboard-only fast preview.
 * After editing any entry/photo in the Leaderboard Editor:
 *   1) re-records ONLY the leaderboard climb from the latest leaderboard-custom.json
 *   2) renders the fast preview (existing journey + new leaderboard)
 *   3) cuts ONLY the leaderboard section (Act 3 leaderboard hero) into
 *      output/leaderboard-preview.mp4 + final frame screenshot leaderboard-preview.png
 *
 * Usage: node video-studio/preview-leaderboard.mjs
 */
import { spawnSync, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.join(__dirname, 'projects', 'bookzi', 'output');
const cli = path.join(__dirname, 'cli.mjs');

function run(label, cmd, args) {
  console.log(`\n▶ ${label}...`);
  const r = spawnSync(cmd, args, { cwd: __dirname, stdio: 'inherit', shell: false });
  if (r.status !== 0) {
    console.error(`❌ ${label} failed (exit ${r.status})`);
    process.exit(r.status || 1);
  }
}

run('ضبط مجدد فقط لیدربورد (از leaderboard-custom.json)', process.execPath, [
  cli, 'leaderboard', '--fast', '--dpr=1', '--lb-fps=30', '--codec=preview-low',
]);
run('رندر سریع پیش‌نمایش', process.execPath, [
  cli, 'render', '--fast', '--fps=30', '--out-dpr=1', '--codec=preview-low',
]);

const full = path.join(outDir, 'bookzi-trailer-v22-FASTPREVIEW-FAST-960x540-30fps-LOW.mp4');
if (!fs.existsSync(full)) {
  console.error('❌ Fast preview not found:', full);
  process.exit(1);
}

// Act 3 starts at 4.17 + 33.096 = 37.266s; bento 2.08 + 5 cards*0.88 = 6.48s;
// leaderboard hero runs 43.746s -> 50.296s (ends before Act 4 Chorus #2).
const startSec = 43.35;
const durSec = 7.15;
const clipOut = path.join(outDir, 'leaderboard-preview.mp4');
const shotOut = path.join(outDir, 'leaderboard-preview.png');

console.log('\n✂️ برش فقط بخش لیدربورد از ویدیوی رندر شده...');
execFileSync('ffmpeg', [
  '-y', '-v', 'error',
  '-ss', String(startSec), '-i', full, '-t', String(durSec),
  '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18', '-pix_fmt', 'yuv420p',
  '-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart',
  clipOut,
], { stdio: 'inherit' });

// Final settled podium screenshot (~6.5s into the 7.15s clip).
execFileSync('ffmpeg', [
  '-y', '-v', 'error', '-ss', '6.5', '-i', clipOut,
  '-frames:v', '1', shotOut,
], { stdio: 'inherit' });

const mb = (fs.statSync(clipOut).size / (1024 * 1024)).toFixed(1);
console.log(`\n✅ پیش‌نمایش فقط بخش لیدربورد آماده شد (${mb} MB):\n   🎬 ${clipOut}\n   🖼️ ${shotOut}`);
