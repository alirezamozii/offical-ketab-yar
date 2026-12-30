/**
 * Video Studio v22.0 — Cinema Audio Engine (24-bit PCM / 320k Studio Master)
 *  - Bookzi's official en-US-AvaMultilingualNeural voice first via POST/GET /api/tts -> edge-tts -> web -> Windows SAPI.
 *  - Cinematic dive low-pass sweep (`diveWindow`) during half-chapter plunge, snapping wide open on "If you want it!".
 *  - Smooth underwater low-pass + lush reverb ducking around the Dictionary vocal ("Like we do it.").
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

export function probeAudioDuration(filePath, fallbackSec = 1.40) {
  if (!filePath || !fs.existsSync(filePath)) return fallbackSec;
  try {
    const r = spawnSync(
      'ffprobe',
      ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=noprint_wrappers=1:nokey=1', filePath],
      { stdio: ['ignore', 'pipe', 'ignore'], encoding: 'utf8' },
    );
    const val = parseFloat(String(r.stdout || '').trim());
    if (Number.isFinite(val) && val > 0.15 && val < 30) return Number(val.toFixed(3));
  } catch {}
  return fallbackSec;
}

async function tryFetchAudioToFile(url, outPath, timeoutMs = 18000, fetchInit = {}) {
  try {
    const res = await fetch(url, {
      signal: AbortSignal.timeout(timeoutMs),
      headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)', ...(fetchInit.headers || {}) },
      ...fetchInit,
    });
    if (!res.ok) return null;
    const ct = (res.headers.get('content-type') || '').toLowerCase();
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length < 1500) return null;
    if (ct.includes('text/html') || ct.includes('application/json') || !ct.includes('audio')) return null;
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, buf);
    return outPath;
  } catch {
    return null;
  }
}

export async function resolveWordPronunciation(phrase, outDir, localBaseUrl = 'http://localhost:3000') {
  fs.mkdirSync(outDir, { recursive: true });
  const slug = String(phrase || 'phrase').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
  const mp3Path = path.join(outDir, `${slug}_bookzi_ava.mp3`);
  const wavPath = path.join(outDir, `${slug}_bookzi_ava.wav`);

  if (fs.existsSync(mp3Path) && fs.statSync(mp3Path).size > 2000) return mp3Path;
  if (fs.existsSync(wavPath) && fs.statSync(wavPath).size > 4000) return wavPath;

  const q = encodeURIComponent(phrase);

  const postOk = await tryFetchAudioToFile(`${localBaseUrl}/api/tts`, mp3Path, 20000, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text: phrase, lang: 'en', voice: 'en-US-AvaMultilingualNeural', speed: 1.0 }),
  });
  if (postOk) {
    console.log(`   🎙️ تلفظ [${phrase}] مستقیم با صدای رسمی بوکزی (POST /api/tts · Ava) ساخته شد.`);
    return postOk;
  }

  // Keep female English pronunciation voice (Ava) in video-studio even if main app changes default
  const getOk = await tryFetchAudioToFile(`${localBaseUrl}/api/tts?text=${q}&lang=en&voice=en-US-AvaMultilingualNeural`, mp3Path, 20000);
  if (getOk) {
    console.log(`   🎙️ تلفظ [${phrase}] مستقیم از GET /api/tts بوکزی (صدای زنانه Ava) گرفته شد.`);
    return getOk;
  }

  const py = findPythonCmd();
  const rEdge = spawnSync(
    py,
    ['-m', 'edge_tts', '--voice', 'en-US-AvaMultilingualNeural', '--text', phrase, '--write-media', mp3Path],
    { stdio: 'pipe', timeout: 18000 },
  );
  if (rEdge.status === 0 && fs.existsSync(mp3Path) && fs.statSync(mp3Path).size > 2000) {
    console.log(`   🎙️ تلفظ [${phrase}] با موتور edge-tts (صدای Ava بوکزی) ساخته شد.`);
    return mp3Path;
  }

  const webCandidates = [
    `https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=en-US&q=${q}`,
    `https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=en-GB&q=${q}`,
  ];
  if (!phrase.trim().includes(' ')) {
    webCandidates.unshift(
      `https://api.dictionaryapi.dev/media/pronunciations/en/${slug}-us.mp3`,
      `https://api.dictionaryapi.dev/media/pronunciations/en/${slug}-uk.mp3`,
    );
  }
  for (const u of webCandidates) {
    const ok = await tryFetchAudioToFile(u, mp3Path, 7000);
    if (ok) {
      console.log(`   🎙️ تلفظ [${phrase}] دانلود شد.`);
      return ok;
    }
  }

  if (process.platform === 'win32') {
    const safePhrase = String(phrase).replace(/'/g, '');
    const safeOut = wavPath.replace(/'/g, "''");
    const ps = `Add-Type -AssemblyName System.Speech; $s = New-Object System.Speech.Synthesis.SpeechSynthesizer; $s.Rate = -1; $s.SetOutputToWaveFile('${safeOut}'); $s.Speak('${safePhrase}'); $s.Dispose();`;
    const rWin = spawnSync('powershell', ['-NoProfile', '-Command', ps], { stdio: 'pipe', timeout: 12000 });
    if (rWin.status === 0 && fs.existsSync(wavPath) && fs.statSync(wavPath).size > 4000) {
      console.log(`   🎙️ تلفظ [${phrase}] با موتور صوتی ویندوز (آفلاین) ساخته شد.`);
      return wavPath;
    }
  }

  return null;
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
    console.error('❌ دانلود موزیک با خطا مواجه شد.');
    process.exit(dl.status || 1);
  }

  const sizeMB = (fs.statSync(outFile).size / (1024 * 1024)).toFixed(2);
  console.log(`✅ موزیک آماده شد: ${outFile} (${sizeMB} MB)`);
  return outFile;
}

export async function masterAndMux({
  rawVideoPath,
  outVideoPath,
  duration,
  sfxEvents = [],
  appAudioClips = [],
  diveWindow = null,
  musicPath = null,
  useMusic = true,
  musicVolume = 0.45,
  musicStart = 0,
  musicDelaySec = 0,
  musicRampSec = 0,
}) {
  const id = `${Date.now()}-${Math.floor(Math.random() * 1e5)}`;
  const eventsPath = path.join(os.tmpdir(), `vs-events-${id}.json`);
  const sfxWavPath = path.join(os.tmpdir(), `vs-sfx-${id}.wav`);

  fs.writeFileSync(eventsPath, JSON.stringify({ duration, events: sfxEvents }, null, 2));

  const pythonCmd = findPythonCmd();
  await new Promise((resolve, reject) => {
    const py = spawn(pythonCmd, [SFX_SCRIPT, eventsPath, sfxWavPath], { stdio: 'inherit' });
    py.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`sfx.py failed (${code})`))));
  });

  const musicFile = useMusic && process.env.NO_MUSIC !== '1' ? findMusicFile(musicPath) : null;
  if (useMusic && !musicFile) {
    console.log('ℹ️  موزیک در assets/music/trailer-music.mp3 پیدا نشد — فقط با ساندافکت میکس می‌شود.');
  } else if (musicFile) {
    console.log(`🎵 میکس سینمایی با موزیک واقعی: ${path.basename(musicFile)} (vol=${musicVolume}, start=${musicStart}s)`);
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
    const fadeOutStart = Math.max(0, musicPlayDur - 1.8).toFixed(2);
    const ramp = Number(musicRampSec) || 0;
    const rampStart = Math.max(0.4, ramp - 1.5);
    const baseVolExpr = ramp > rampStart + 0.35
      ? `(${musicVolume.toFixed(3)}*(if(lt(t,${rampStart.toFixed(2)}),0.20,if(lt(t,${ramp.toFixed(2)}),0.20+0.80*pow((t-${rampStart.toFixed(2)})/${(ramp - rampStart).toFixed(2)},1.35),1.0))))`
      : `${musicVolume.toFixed(3)}`;
    const delayFilter = delayMs > 0 ? `,adelay=${delayMs}|${delayMs}` : '';

    const envExprs = [];
    if (diveWindow && diveWindow.end > diveWindow.start + 0.3) {
      const ds = Math.max(0, diveWindow.start - musicDelaySec).toFixed(3);
      const dm1 = Math.max(0.05, diveWindow.start + 0.38 - musicDelaySec).toFixed(3);
      const dm2 = Math.max(0.1, diveWindow.end - 0.30 - musicDelaySec).toFixed(3);
      const de = Math.max(0.15, diveWindow.end - musicDelaySec).toFixed(3);
      envExprs.push(
        `0.64*(if(between(t,${ds},${dm1}),(t-${ds})/0.38,` +
        `if(between(t,${dm1},${dm2}),1.0,` +
        `if(between(t,${dm2},${de}),1.0-(t-${dm2})/0.30,0.0))))`,
      );
    }
    for (const { clip } of clipInputs) {
      const d = Math.max(1.05, Number(clip.durationSec) || 1.35);
      const t0 = Math.max(0.45, clip.timeSec - musicDelaySec);
      const inS = Math.max(0, t0 - 0.36).toFixed(3);
      const holdS = Math.max(0.05, t0 - 0.04).toFixed(3);
      const holdE = (t0 + d + 0.16).toFixed(3);
      const outE = (t0 + d + 0.72).toFixed(3);
      envExprs.push(
        `if(between(t,${inS},${holdS}),(t-${inS})/0.32,` +
        `if(between(t,${holdS},${holdE}),1.0,` +
        `if(between(t,${holdE},${outE}),1.0-(t-${holdE})/0.56,0.0)))`,
      );
    }

    if (envExprs.length > 0) {
      const duckAmt = envExprs.length === 1 ? envExprs[0] : `min(1.0,${envExprs.join('+')})`;
      filters.push(
        `[${musicIdx}:a]atrim=0:${musicPlayDur.toFixed(3)},asetpts=PTS-STARTPTS,` +
        `afade=t=in:st=0:d=0.45:curve=qsin,afade=t=out:st=${fadeOutStart}:d=1.7,asplit=2[mbase_dry][mbase_wet]`,
      );
      filters.push(
        `[mbase_dry]volume='${baseVolExpr}*(1.0-0.96*(${duckAmt}))':eval=frame${delayFilter}[amusic_dry]`,
      );
      filters.push(
        `[mbase_wet]lowpass=f=420:p=2,aecho=0.80:0.82:44|88:0.28|0.16,` +
        `volume='${baseVolExpr}*(0.15*(${duckAmt}))':eval=frame${delayFilter}[amusic_wet]`,
      );
      mixLabels.push('[amusic_dry]', '[amusic_wet]');
    } else {
      const volFilter = ramp > 0.2 ? `volume='${baseVolExpr}':eval=frame` : `volume=${musicVolume.toFixed(3)}`;
      filters.push(
        `[${musicIdx}:a]atrim=0:${musicPlayDur.toFixed(3)},asetpts=PTS-STARTPTS,` +
        `afade=t=in:st=0:d=0.45:curve=qsin,afade=t=out:st=${fadeOutStart}:d=1.7,${volFilter}${delayFilter}[amusic]`,
      );
      mixLabels.push('[amusic]');
    }
  }

  for (let i = 0; i < clipInputs.length; i++) {
    const { idx: cIdx, clip } = clipInputs[i];
    const delayMs = Math.max(0, Math.round(clip.timeSec * 1000));
    filters.push(
      `[${cIdx}:a]aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo,` +
      `highpass=f=85,equalizer=f=2800:t=q:w=1.2:g=4.2,` +
      `acompressor=threshold=-18dB:ratio=3.5:attack=4:release=85:makeup=6dB,` +
      `aecho=0.85:0.55:22:0.10,` +
      `volume=2.4,alimiter=limit=0.93:attack=2:release=40,adelay=${delayMs}|${delayMs}[aapp${i}]`,
    );
    mixLabels.push(`[aapp${i}]`);
  }

  if (mixLabels.length > 1) {
    filters.push(`${mixLabels.join('')}amix=inputs=${mixLabels.length}:duration=first:dropout_transition=0:normalize=0,alimiter=limit=0.95:attack=2:release=40[aout]`);
  } else {
    filters.push(`[asfx]alimiter=limit=0.95:attack=2:release=40[aout]`);
  }

  const outExt = path.extname(outVideoPath || '').toLowerCase();
  const isStudioMaster = outExt === '.mov' || outExt === '.mkv';
  muxArgs.push(
    '-filter_complex', filters.join(';'),
    '-map', '0:v', '-map', '[aout]',
    '-c:v', 'copy',
  );
  if (isStudioMaster) {
    muxArgs.push('-c:a', 'pcm_s24le', '-ar', '48000');
  } else {
    muxArgs.push('-c:a', 'aac', '-b:a', '320k', '-ar', '48000');
  }
  if (outExt === '.mov' || outExt === '.mp4') {
    muxArgs.push('-movflags', '+faststart');
  }
  muxArgs.push('-shortest', outVideoPath);

  await new Promise((resolve, reject) => {
    const ff = spawn('ffmpeg', muxArgs, { stdio: ['ignore', 'ignore', 'pipe'] });
    let err = '';
    ff.stderr.on('data', (d) => { err += d.toString(); });
    ff.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg mux failed: ${err}`))));
  });

  try { fs.unlinkSync(eventsPath); } catch {}
  try { fs.unlinkSync(sfxWavPath); } catch {}

  return { musicUsed: musicFile ? path.basename(musicFile) : null };
}
