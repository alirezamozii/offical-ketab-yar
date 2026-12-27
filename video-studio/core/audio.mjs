/**
 * Bookzi Video Studio — Audio Engine (v5.0)
 * 1. Downloads YouTube soundtrack via yt-dlp into assets/music/trailer-music.mp3
 * 2. Generates organic 48kHz stereo SFX via core/sfx.py (ZERO synthetic drone!)
 * 3. Mixes SFX + real music + captured in-app audio clips with smooth fades,
 *    auto-ducking, and soft master limiter in FFmpeg.
 */
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const STUDIO_ROOT = path.resolve(__dirname, '..');
export const MUSIC_DIR = path.join(STUDIO_ROOT, 'assets', 'music');
export const SFX_SCRIPT = path.join(__dirname, 'sfx.py');
export const DEFAULT_MUSIC_URL = 'https://youtu.be/SgmuplXU2iY';

export function findPythonCmd() {
  for (const cmd of ['python', 'python3', 'py']) {
    const r = spawnSync(cmd, ['--version'], { stdio: 'pipe' });
    if (r.status === 0) return cmd;
  }
  return 'python';
}

export function findYtDlp() {
  const candidates = [
    { cmd: 'yt-dlp', prefix: [] },
    { cmd: 'python', prefix: ['-m', 'yt_dlp'] },
    { cmd: 'python3', prefix: ['-m', 'yt_dlp'] },
    { cmd: 'py', prefix: ['-m', 'yt_dlp'] },
  ];
  for (const c of candidates) {
    const r = spawnSync(c.cmd, [...c.prefix, '--version'], { stdio: 'pipe' });
    if (r.status === 0) return c;
  }
  return null;
}

export function findMusicFile(explicitPath) {
  if (explicitPath && fs.existsSync(explicitPath)) return explicitPath;
  if (process.env.MUSIC_PATH && fs.existsSync(process.env.MUSIC_PATH)) return process.env.MUSIC_PATH;
  const names = ['trailer-music.mp3', 'trailer-music.wav', 'trailer-music.m4a', 'trailer-beat.mp3'];
  for (const n of names) {
    const p = path.join(MUSIC_DIR, n);
    if (fs.existsSync(p)) return p;
  }
  return null;
}

export function downloadMusic(url = DEFAULT_MUSIC_URL, outName = 'trailer-music.mp3') {
  fs.mkdirSync(MUSIC_DIR, { recursive: true });
  const outFile = path.isAbsolute(outName) ? outName : path.join(MUSIC_DIR, outName);
  const outTemplate = outFile.replace(/\.[^.]+$/, '') + '.%(ext)s';

  const ytdlp = findYtDlp();
  if (!ytdlp) {
    console.error('❌ yt-dlp روی سیستم نصب نیست.');
    console.error('   برای نصب سریع یکی از دستورات زیر را بزن:');
    console.error('   • ویندوز:      winget install yt-dlp.yt-dlp   یا   pip install yt-dlp');
    console.error('   • مک/لینوکس:   pip install yt-dlp');
    console.error(`   یا دستی فایل MP3 را اینجا بگذار: ${outFile}`);
    process.exit(1);
  }

  console.log(`🎵 در حال دانلود موزیک از: ${url}`);
  if (fs.existsSync(outFile)) fs.unlinkSync(outFile);

  const dl = spawnSync(
    ytdlp.cmd,
    [
      ...ytdlp.prefix,
      '--no-playlist',
      '--extract-audio',
      '--audio-format', 'mp3',
      '--audio-quality', '0',
      '--postprocessor-args', 'ffmpeg:-ar 48000 -ac 2',
      '-o', outTemplate,
      url,
    ],
    { stdio: 'inherit' },
  );

  if (dl.status !== 0 || !fs.existsSync(outFile)) {
    console.error('❌ دانلود موزیک با خطا مواجه شد. اتصال اینترنت/فیلترشکن و FFmpeg را چک کن.');
    process.exit(dl.status || 1);
  }

  const sizeMB = (fs.statSync(outFile).size / (1024 * 1024)).toFixed(2);
  console.log(`✅ موزیک آماده شد: ${outFile} (${sizeMB} MB)`);
  return outFile;
}

/**
 * Generates organic SFX WAV and muxes video + SFX + real music + optional app audio clips.
 */
export async function masterAndMux({
  rawVideoPath,
  outVideoPath,
  duration,
  sfxEvents = [],
  appAudioClips = [],
  musicPath = null,
  useMusic = true,
  musicVolume = 0.42,
  musicStart = 0,
  musicDelaySec = 0,
}) {
  const id = `${Date.now()}-${Math.floor(Math.random() * 1e5)}`;
  const eventsPath = path.join(os.tmpdir(), `vs-events-${id}.json`);
  const sfxWavPath = path.join(os.tmpdir(), `vs-sfx-${id}.wav`);
  const filterPath = path.join(os.tmpdir(), `vs-mix-${id}.txt`);

  fs.writeFileSync(eventsPath, JSON.stringify({ duration, events: sfxEvents }, null, 2));

  const pythonCmd = findPythonCmd();
  await new Promise((resolve, reject) => {
    const py = spawn(pythonCmd, [SFX_SCRIPT, eventsPath, sfxWavPath], { stdio: 'inherit' });
    py.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`sfx.py failed (${code})`))));
  });

  const musicFile = useMusic && process.env.NO_MUSIC !== '1' ? findMusicFile(musicPath) : null;
  if (useMusic && !musicFile) {
    console.log('ℹ️  موزیک در assets/music/trailer-music.mp3 پیدا نشد — فقط با ساندافکت ارگانیک میکس می‌شود.');
    console.log('    برای دانلود خودکار موزیک یوتیوب بزن: node video-studio/cli.mjs music');
  } else if (musicFile) {
    console.log(`🎵 میکس با موزیک واقعی: ${path.basename(musicFile)} (vol=${musicVolume})`);
  }

  const muxArgs = ['-y', '-i', rawVideoPath, '-i', sfxWavPath];
  let idx = 2;

  let musicIdx = -1;
  if (musicFile) {
    muxArgs.push('-stream_loop', '-1');
    if (musicStart > 0) muxArgs.push('-ss', String(musicStart));
    muxArgs.push('-i', musicFile);
    musicIdx = idx++;
  }

  const clipInputs = [];
  for (const clip of appAudioClips) {
    if (clip?.filePath && fs.existsSync(clip.filePath)) {
      muxArgs.push('-i', clip.filePath);
      clipInputs.push({ idx: idx++, clip });
    }
  }

  const filters = [`[1:a]volume=0.95[asfx]`];
  const mixLabels = ['[asfx]'];

  if (musicIdx >= 0) {
    const delayMs = Math.max(0, Math.round(musicDelaySec * 1000));
    const musicPlayDur = Math.max(0.5, duration - musicDelaySec);
    const fadeOutStart = Math.max(0, musicPlayDur - 2.4).toFixed(2);
    const duckExpr = clipInputs.length
      ? clipInputs.map(({ clip }) => `between(t,${Math.max(0, clip.timeSec - musicDelaySec - 0.15).toFixed(2)},${Math.max(0, clip.timeSec - musicDelaySec + 2.2).toFixed(2)})`).join('+')
      : '';
    const volFilter = duckExpr
      ? `volume='if(${duckExpr},${(musicVolume * 0.30).toFixed(3)},${musicVolume.toFixed(3)})':eval=frame`
      : `volume=${musicVolume.toFixed(3)}`;
    const delayFilter = delayMs > 0 ? `,adelay=${delayMs}|${delayMs}` : '';

    filters.push(
      `[${musicIdx}:a]atrim=0:${musicPlayDur.toFixed(3)},asetpts=PTS-STARTPTS,` +
        `afade=t=in:st=0:d=0.35,afade=t=out:st=${fadeOutStart}:d=2.4,${volFilter}${delayFilter}[amusic]`,
    );
    mixLabels.push('[amusic]');
  }

  for (let i = 0; i < clipInputs.length; i++) {
    const { idx: cIdx, clip } = clipInputs[i];
    const delayMs = Math.max(0, Math.round(clip.timeSec * 1000));
    filters.push(`[${cIdx}:a]adelay=${delayMs}|${delayMs},volume=1.08[aapp${i}]`);
    mixLabels.push(`[aapp${i}]`);
  }

  if (mixLabels.length > 1) {
    filters.push(`${mixLabels.join('')}amix=inputs=${mixLabels.length}:duration=first:dropout_transition=0:normalize=0,alimiter=limit=0.95[aout]`);
  } else {
    filters.push(`[asfx]alimiter=limit=0.95[aout]`);
  }

  muxArgs.push(
    '-filter_complex', filters.join(';'),
    '-map', '0:v', '-map', '[aout]',
    '-c:v', 'copy',
    '-c:a', 'aac', '-b:a', '256k',
    '-shortest', '-movflags', '+faststart',
    outVideoPath,
  );

  await new Promise((resolve, reject) => {
    const ff = spawn('ffmpeg', muxArgs, { stdio: ['ignore', 'ignore', 'pipe'] });
    let err = '';
    ff.stderr.on('data', (d) => { err += d.toString(); });
    ff.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg mux failed: ${err}`))));
  });

  return { musicUsed: musicFile ? path.basename(musicFile) : null };
}
