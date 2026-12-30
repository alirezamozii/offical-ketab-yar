/**
 * Video Studio v22.0 — High-Sharpness 2.5K/120fps Premiere-Ready Codec Engine
 *
 *   - FFmpeg 7/8 compatible (`-fps_mode passthrough` with auto-fallback to `-vsync 0`).
 *   - Zero 4:2:0 loss in intermediate recordings (`libx264rgb -crf 0` / `yuv444p -crf 4` in .mkv).
 *   - Default Master (`mp4-master`): Visually-lossless High Profile CRF 10 Short-GOP (-g 30) BT.709 .mp4
 *     (~150-240 MB, instant RTX hardware scrubbing in Adobe Premiere Pro + VLC).
 *   - Also supports `prores422hq`, `prores4444`, and `lossless` via `--codec=...`.
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';

export function normalizeCodec(codec = 'mp4-master') {
  const c = String(codec || 'mp4-master').toLowerCase().trim();
  if (['preview-low', 'preview', 'fast', 'fast-preview', 'low', 'low-quality', 'preview-30'].includes(c)) return 'preview-low';
  if (['mp4-master', 'mp4', 'mp4-hq', 'h264', 'premiere', 'master'].includes(c)) return 'mp4-master';
  if (['prores422hq', 'prores-422hq', '422hq', 'prores'].includes(c)) return 'prores422hq';
  if (['prores4444', 'prores-4444', '4444', 'mov'].includes(c)) return 'prores4444';
  if (['lossless', 'rgb', 'mkv'].includes(c)) return 'lossless';
  return 'mp4-master';
}

export function getOutputExtension(codec = 'mp4-master') {
  const c = normalizeCodec(codec);
  if (c === 'lossless') return '.mkv';
  if (c === 'prores422hq' || c === 'prores4444') return '.mov';
  return '.mp4';
}

export function getCodecLabel(codec = 'mp4-master') {
  const c = normalizeCodec(codec);
  if (c === 'preview-low') return 'FAST PREVIEW H.264 Ultra-Low (ultrafast · CRF 34 · 30fps · tiny MP4)';
  if (c === 'prores4444') return 'Apple ProRes 4444 (10-bit 4:4:4 · .mov)';
  if (c === 'prores422hq') return 'Apple ProRes 422 HQ (10-bit 4:2:2 · .mov)';
  if (c === 'lossless') return 'Mathematically Lossless RGB 4:4:4 (libx264rgb CRF 0 · .mkv)';
  return 'Premiere Master H.264 Visually-Lossless (CRF 10 · Short-GOP -g 30 · BT.709 · .mp4)';
}

export function createIntermediatePipe({ outPath, fps = 120, inputCodec = 'png', fast = false }) {
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  const isPng = inputCodec === 'png';
  const args = [
    '-y', '-loglevel', 'error',
    '-f', 'image2pipe', '-vcodec', fast ? 'mjpeg' : (isPng ? 'png' : 'mjpeg'), '-r', String(fps), '-i', '-',
  ];

  if (fast) {
    args.push('-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '28', '-pix_fmt', 'yuv420p');
  } else if (isPng) {
    args.push('-c:v', 'libx264rgb', '-preset', 'ultrafast', '-crf', '0', '-pix_fmt', 'rgb24');
  } else {
    args.push('-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '4', '-pix_fmt', 'yuv444p');
  }
  args.push('-r', String(fps), outPath);

  const ff = spawn('ffmpeg', args, { stdio: ['pipe', 'ignore', 'pipe'] });
  let errLog = '';
  ff.stderr.on('data', (d) => { errLog += d.toString(); });

  const writeBuffer = async (buf) => {
    if (!ff.stdin.write(buf)) {
      await new Promise((r) => ff.stdin.once('drain', r));
    }
  };

  const finish = () => new Promise((resolve, reject) => {
    ff.on('close', (code) => {
      if (code === 0) resolve(outPath);
      else reject(new Error(`Intermediate FFmpeg failed (${code}): ${errLog}`));
    });
    try { ff.stdin.end(); } catch {}
  });

  return { ff, writeBuffer, finish };
}

export function createLosslessRgbPipe({ outPath, fps = 120 }) {
  return createIntermediatePipe({ outPath, fps, inputCodec: 'png' });
}

export function createMasterVideoPipe({ outPath, fps = 120, codec = 'mp4-master', inputFormat = 'png' }) {
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  const norm = normalizeCodec(codec);
  const isJpeg = inputFormat === 'jpeg' || inputFormat === 'mjpeg' || norm === 'preview-low';
  const args = [
    '-y', '-loglevel', 'error',
    '-f', 'image2pipe', '-vcodec', isJpeg ? 'mjpeg' : 'png', '-r', String(fps), '-i', '-',
  ];

  if (norm === 'preview-low') {
    args.push(
      '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '34', '-tune', 'zerolatency',
      '-g', '60', '-pix_fmt', 'yuv420p', '-movflags', '+faststart',
    );
  } else if (norm === 'prores4444') {
    args.push(
      '-c:v', 'prores_ks', '-profile:v', '4', '-pix_fmt', 'yuv444p10le',
      '-vendor', 'apl0', '-qscale:v', '4',
      '-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709',
      '-movflags', '+faststart',
    );
  } else if (norm === 'prores422hq') {
    args.push(
      '-c:v', 'prores_ks', '-profile:v', '3', '-pix_fmt', 'yuv422p10le',
      '-vendor', 'apl0', '-qscale:v', '5',
      '-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709',
      '-movflags', '+faststart',
    );
  } else if (norm === 'lossless') {
    args.push('-c:v', 'libx264rgb', '-preset', 'fast', '-crf', '0', '-pix_fmt', 'rgb24');
  } else {
    args.push(
      '-c:v', 'libx264', '-preset', 'fast', '-crf', '10',
      '-g', '30', '-bf', '2',
      '-profile:v', 'high', '-pix_fmt', 'yuv420p',
      '-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709',
      '-movflags', '+faststart',
    );
  }

  args.push('-r', String(fps), outPath);
  const ff = spawn('ffmpeg', args, { stdio: ['pipe', 'ignore', 'pipe'] });
  let errLog = '';
  ff.stderr.on('data', (d) => { errLog += d.toString(); });

  const writeBuffer = async (pngBuf) => {
    if (!ff.stdin.write(pngBuf)) {
      await new Promise((r) => ff.stdin.once('drain', r));
    }
  };

  const finish = () => new Promise((resolve, reject) => {
    ff.on('close', (code) => {
      if (code === 0) resolve(outPath);
      else reject(new Error(`Master FFmpeg encode (${norm}) failed (${code}): ${errLog}`));
    });
    try { ff.stdin.end(); } catch {}
  });

  return { ff, writeBuffer, finish, codec: norm };
}

export function extractFramesLossless(videoPath, outDir, { maxWidth = 0 } = {}) {
  fs.mkdirSync(outDir, { recursive: true });
  const outPattern = path.join(outDir, 'f_%05d.png');
  const scaleArgs = maxWidth > 0 ? ['-vf', `scale=${Math.round(maxWidth)}:-2`] : [];
  try {
    execFileSync('ffmpeg', [
      '-y', '-loglevel', 'error',
      '-i', videoPath,
      ...scaleArgs,
      '-fps_mode', 'passthrough',
      '-compression_level', '1',
      outPattern,
    ], { stdio: 'pipe' });
  } catch (err) {
    const stderr = String(err?.stderr || err?.message || '');
    if (stderr.includes('fps_mode')) {
      execFileSync('ffmpeg', [
        '-y', '-loglevel', 'error',
        '-i', videoPath,
        ...scaleArgs,
        '-vsync', '0',
        '-compression_level', '1',
        outPattern,
      ], { stdio: 'inherit' });
    } else {
      throw new Error(`FFmpeg frame extract failed: ${stderr || err.message}`);
    }
  }

  return fs.readdirSync(outDir)
    .filter((f) => f.startsWith('f_') && f.endsWith('.png'))
    .sort().length;
}

export async function transcodeLosslessToPremiereRaw(losslessMkvPath, outPath, fps = 120, codec = 'mp4-master') {
  if (!fs.existsSync(losslessMkvPath)) return null;
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  const norm = normalizeCodec(codec);
  const args = ['-y', '-loglevel', 'error', '-i', losslessMkvPath];

  if (norm === 'preview-low') {
    args.push('-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '34', '-tune', 'zerolatency', '-pix_fmt', 'yuv420p');
  } else if (norm === 'prores4444') {
    args.push('-c:v', 'prores_ks', '-profile:v', '4', '-pix_fmt', 'yuv444p10le', '-vendor', 'apl0', '-qscale:v', '4');
  } else if (norm === 'prores422hq') {
    args.push('-c:v', 'prores_ks', '-profile:v', '3', '-pix_fmt', 'yuv422p10le', '-vendor', 'apl0', '-qscale:v', '5');
  } else if (norm === 'lossless') {
    args.push('-c:v', 'copy');
  } else {
    args.push(
      '-c:v', 'libx264', '-preset', 'fast', '-crf', '10',
      '-g', '30', '-bf', '2',
      '-profile:v', 'high', '-pix_fmt', 'yuv420p',
    );
  }

  args.push(
    '-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709',
    '-r', String(fps), '-an',
  );
  if (norm !== 'lossless') args.push('-movflags', '+faststart');
  args.push(outPath);

  await new Promise((resolve, reject) => {
    const ff = spawn('ffmpeg', args, { stdio: ['ignore', 'ignore', 'pipe'] });
    let err = '';
    ff.stderr.on('data', (d) => { err += d.toString(); });
    ff.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`Raw Premiere export failed: ${err}`))));
  });
  return outPath;
}

export async function exportPreviewMp4(masterPath, outMp4Path, fps = 120) {
  if (!fs.existsSync(masterPath)) return null;
  await new Promise((resolve, reject) => {
    const ff = spawn('ffmpeg', [
      '-y', '-loglevel', 'error',
      '-i', masterPath,
      '-vf', 'scale=1920:1080:flags=lanczos',
      '-c:v', 'libx264', '-preset', 'fast', '-crf', '14',
      '-profile:v', 'high', '-pix_fmt', 'yuv420p',
      '-c:a', 'aac', '-b:a', '256k',
      '-r', String(Math.min(60, fps)),
      '-movflags', '+faststart',
      outMp4Path,
    ], { stdio: ['ignore', 'ignore', 'pipe'] });
    let err = '';
    ff.stderr.on('data', (d) => { err += d.toString(); });
    ff.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`Preview MP4 failed: ${err}`))));
  });
  return outMp4Path;
}
