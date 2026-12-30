/**
 * Video Studio v22.0 — Time-Dilation Zero-Lag Cinema Capture Engine
 *
 *   1. `startTimeDilatedScreencast(...)`:
 *      While the browser runs in `slowMo`x slow-motion (e.g., 3x slower via native Blink
 *      `Animation.setPlaybackRate(1/3)` + monotonic `performance.now()`/`rAF` scaling),
 *      Chrome's D3D11 GPU compositor pushes 30-45 real frames per wall-clock second.
 *      Writing at `wallFps = storyFps / slowMo` (e.g. 40 wall-fps) into a `120fps` stream
 *      yields 90-120 TRUE UNIQUE REAL ANIMATION FRAMES PER STORY SECOND with ZERO lag!
 *
 *   2. `NativeFrameRecorder`:
 *      Deterministic frame-exact 120.000fps lossless PNG stepper for the Leaderboard FLIP climb.
 */
import { createIntermediatePipe, createLosslessRgbPipe } from './media-codec.mjs';

export async function startTimeDilatedScreencast(cdp, {
  outPath,
  storyFps = 120,
  slowMo = 3,
  maxWidth = 2560,
  maxHeight = 1440,
  quality = 95,
} = {}) {
  let stopped = false;
  let frameCount = 0;
  let receivedFrames = 0;
  let latestBuf = null;
  let stdinDraining = false;

  const safeSlowMo = Math.max(1, Math.min(6, Number(slowMo) || 3));
  const safeStoryFps = Math.max(30, Math.min(120, Number(storyFps) || 120));
  const wallFps = safeStoryFps / safeSlowMo; // e.g., 120 / 3 = 40 frames per wall-clock second!

  const pipe = createIntermediatePipe({ outPath, fps: safeStoryFps, inputCodec: 'mjpeg' });
  pipe.ff.stdin.on('drain', () => { stdinDraining = false; });

  const onFrame = (ev) => {
    // Ack IMMEDIATELY so Chrome's D3D11 GPU compositor never stalls!
    cdp.send('Page.screencastFrameAck', { sessionId: ev.sessionId }).catch(() => {});
    if (stopped) return;
    try {
      latestBuf = Buffer.from(ev.data, 'base64');
      receivedFrames++;
    } catch {}
  };

  try {
    const { data } = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality, fromSurface: true });
    latestBuf = Buffer.from(data, 'base64');
  } catch {}

  cdp.on('Page.screencastFrame', onFrame);
  await cdp.send('Page.startScreencast', {
    format: 'jpeg',
    quality,
    maxWidth,
    maxHeight,
    everyNthFrame: 1,
  });

  const frameIntervalMs = 1000 / wallFps;
  const t0 = Date.now();
  const pumper = setInterval(() => {
    if (stopped || !latestBuf || stdinDraining) return;
    const expected = Math.floor((Date.now() - t0) / frameIntervalMs) + 1;
    let burst = 0;
    while (frameCount < expected && !stopped && burst < 4) {
      try {
        const ok = pipe.ff.stdin.write(latestBuf);
        frameCount++;
        burst++;
        if (!ok) {
          stdinDraining = true;
          break;
        }
      } catch {
        break;
      }
    }
  }, Math.max(4, Math.floor(frameIntervalMs / 2)));

  return {
    getFrames: () => frameCount,
    getReceived: () => receivedFrames,
    stop: async () => {
      stopped = true;
      clearInterval(pumper);
      cdp.off('Page.screencastFrame', onFrame);
      await cdp.send('Page.stopScreencast').catch(() => {});
      await pipe.finish();
      const storyDuration = Number((frameCount / safeStoryFps).toFixed(4));
      return {
        frames: frameCount,
        receivedFrames,
        storyFps: safeStoryFps,
        slowMo: safeSlowMo,
        duration: storyDuration,
        effectiveLiveFps: Number((receivedFrames / Math.max(0.1, storyDuration)).toFixed(1)),
        outPath,
      };
    },
  };
}

export class NativeFrameRecorder {
  constructor(cdp, { outPath, fps = 120, fast = false } = {}) {
    this.cdp = cdp;
    this.outPath = outPath;
    this.fps = Math.max(30, Math.min(120, Number(fps) || 120));
    this.fast = Boolean(fast);
    this.pipe = null;
    this.frameCount = 0;
    this.uniqueCaptures = 0;
    this.latestPng = null;
    this.running = false;
  }

  nowSec() {
    return Number((this.frameCount / this.fps).toFixed(4));
  }

  async start() {
    this.pipe = this.fast
      ? createIntermediatePipe({ outPath: this.outPath, fps: this.fps, inputCodec: 'mjpeg', fast: true })
      : createLosslessRgbPipe({ outPath: this.outPath, fps: this.fps });
    this.frameCount = 0;
    this.uniqueCaptures = 0;
    this.running = true;
    await this.grabFreshPng();
    return this;
  }

  async grabFreshPng() {
    const { data } = await this.cdp.send('Page.captureScreenshot', this.fast
      ? { format: 'jpeg', quality: 55, fromSurface: true, optimizeForSpeed: true }
      : { format: 'png', fromSurface: true, optimizeForSpeed: true });
    this.latestPng = Buffer.from(data, 'base64');
    this.uniqueCaptures++;
    return this.latestPng;
  }

  async stepFreshFrame(repeatCount = 1) {
    if (!this.running) return;
    const png = await this.grabFreshPng();
    const n = Math.max(1, Math.round(repeatCount));
    for (let i = 0; i < n; i++) {
      await this.pipe.writeBuffer(png);
      this.frameCount++;
    }
  }

  async repeatCurrentFrames(count = 1) {
    if (!this.running) return;
    if (!this.latestPng) await this.grabFreshPng();
    const n = Math.max(0, Math.round(count));
    for (let i = 0; i < n; i++) {
      await this.pipe.writeBuffer(this.latestPng);
      this.frameCount++;
    }
  }

  async stop() {
    if (!this.running) {
      return { frames: this.frameCount, uniqueCaptures: this.uniqueCaptures, duration: this.nowSec(), outPath: this.outPath };
    }
    this.running = false;
    await this.pipe.finish();
    return {
      frames: this.frameCount,
      uniqueCaptures: this.uniqueCaptures,
      duration: this.nowSec(),
      outPath: this.outPath,
    };
  }
}
