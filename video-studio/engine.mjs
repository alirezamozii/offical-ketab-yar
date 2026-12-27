import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const PROJECT_ROOT = path.resolve(import.meta.dirname, '..');
export const OUT_DIR = path.join(import.meta.dirname, 'output');
export const ICON_PATH = path.join(PROJECT_ROOT, 'public', 'icons', 'icon-512.png');
export const FONT_PATH = path.join(PROJECT_ROOT, 'public', 'fonts', 'Vazirmatn[wght].woff2');
export const CURSOR_NORMAL_PATH = path.join(import.meta.dirname, 'assets', 'cursor-normal.png');
export const CURSOR_CLICK_PATH = path.join(import.meta.dirname, 'assets', 'cursor-click.png');
export const SFX_SCRIPT = path.join(import.meta.dirname, 'sfx.py');
export const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';

export const W = 1920;
export const H = 1080;
export const FPS = Number(process.env.FPS) || 120;

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const clamp01 = (v) => Math.max(0, Math.min(1, v));
export const easeInOutCubic = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
export const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);
export const easeOutExpo = (t) => (t === 1 ? 1 : 1 - Math.pow(2, -10 * t));

// Exact Bookzi matte-black rounded pointer matching user reference + soft neutral glow/shadow
const CURSOR_SVG = `
<svg width="46" height="46" viewBox="0 0 46 46" fill="none" xmlns="http://www.w3.org/2000/svg"
  style="filter: drop-shadow(0 6px 14px rgba(18,15,12,0.28)) drop-shadow(0 0 6px rgba(184,149,106,0.22));">
  <g transform="rotate(-12 10 10)">
    <path d="M9.5 6.8C9.5 4.9 11.6 3.7 13.2 4.7L34.4 17.5C36.1 18.5 35.8 21.1 33.9 21.7L24.2 24.9C23.6 25.1 23.1 25.6 22.9 26.2L19.7 35.8C19.1 37.7 16.4 37.9 15.5 36.2L9.8 24.2C9.6 23.8 9.5 23.4 9.5 22.9V6.8Z"
      fill="#ffffff" stroke="#ffffff" stroke-width="5.5" stroke-linejoin="round" stroke-linecap="round"/>
    <path d="M9.5 6.8C9.5 4.9 11.6 3.7 13.2 4.7L34.4 17.5C36.1 18.5 35.8 21.1 33.9 21.7L24.2 24.9C23.6 25.1 23.1 25.6 22.9 26.2L19.7 35.8C19.1 37.7 16.4 37.9 15.5 36.2L9.8 24.2C9.6 23.8 9.5 23.4 9.5 22.9V6.8Z"
      fill="#d8d5ce" stroke="#d8d5ce" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round"/>
    <path d="M9.5 6.8C9.5 4.9 11.6 3.7 13.2 4.7L34.4 17.5C36.1 18.5 35.8 21.1 33.9 21.7L24.2 24.9C23.6 25.1 23.1 25.6 22.9 26.2L19.7 35.8C19.1 37.7 16.4 37.9 15.5 36.2L9.8 24.2C9.6 23.8 9.5 23.4 9.5 22.9V6.8Z"
      fill="#0d0b09"/>
  </g>
</svg>`.trim();

export function buildOverlayJs(iconB64, fontB64, cursorNormalB64, cursorClickB64) {
  const iconUri = `data:image/png;base64,${iconB64}`;
  const fontUri = `data:font/woff2;base64,${fontB64}`;
  const curNormalUri = `data:image/png;base64,${cursorNormalB64}`;
  const curClickUri = `data:image/png;base64,${cursorClickB64}`;
  return `
(() => {
  // Always hide Next.js dev indicator badge & overlays
  if (!document.getElementById('__bz_hide_dev')) {
    const st = document.createElement('style');
    st.id = '__bz_hide_dev';
    st.textContent = \`
      @font-face {
        font-family: 'BookziVazir';
        src: url('${fontUri}') format('woff2');
        font-weight: 100 900;
        font-display: block;
      }
      nextjs-portal,
      #__next-build-watcher,
      [data-nextjs-toast],
      [data-nextjs-dialog-overlay],
      [data-next-badge-root],
      [data-nextjs-dev-tools-button] {
        display: none !important;
        opacity: 0 !important;
        visibility: hidden !important;
        pointer-events: none !important;
      }
    \`;
    document.head.appendChild(st);
  }

  if (document.getElementById('__bz_overlay_root')) return;

  const root = document.createElement('div');
  root.id = '__bz_overlay_root';
  root.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:2147483647;overflow:hidden;font-family:"BookziVazir",system-ui,sans-serif;';

  // Soft warm bottom gradient caption band (NO clunky floating box!)
  const gradBand = document.createElement('div');
  gradBand.id = '__bz_grad_band';
  gradBand.dir = 'rtl';
  gradBand.style.cssText = \`
    position:fixed;left:0;right:0;bottom:0;height:210px;
    background:linear-gradient(to top, rgba(18,15,12,0.72) 0%, rgba(18,15,12,0.32) 52%, rgba(18,15,12,0) 100%);
    display:flex;align-items:flex-end;justify-content:center;padding-bottom:46px;
    opacity:0;
  \`;
  const gradText = document.createElement('div');
  gradText.id = '__bz_grad_text';
  gradText.style.cssText = \`
    font-family:"BookziVazir",system-ui,sans-serif;
    font-size:30px;font-weight:700;color:#faf6f0;
    letter-spacing:-0.015em;text-shadow:0 2px 18px rgba(0,0,0,0.45);
    display:flex;align-items:center;gap:14px;
  \`;
  gradBand.appendChild(gradText);
  root.appendChild(gradBand);

  // Subtle warm bronze-gold click ripple (ZERO blue!)
  const ripple = document.createElement('div');
  ripple.id = '__bz_ripple';
  ripple.style.cssText = \`
    position:fixed;top:0;left:0;width:62px;height:62px;border-radius:50%;
    border:2.5px solid rgba(184,149,106,0.92);
    background:rgba(184,149,106,0.16);
    transform:translate3d(-200px,-200px,0) translate(-50%,-50%) scale(0.2);
    opacity:0;
  \`;
  root.appendChild(ripple);

  // Custom matte-black rounded PNG cursor with strong soft white edge + warm bronze glow
  const cursor = document.createElement('div');
  cursor.id = '__bz_cursor';
  cursor.style.cssText = \`
    position:fixed;top:0;left:0;width:54px;height:54px;
    transform:translate3d(-200px,-200px,0) translate(-21.1px,-17.6px) scale(1);
    transform-origin:21.1px 17.6px;
    filter:drop-shadow(0 0 2.5px rgba(255,255,255,0.95)) drop-shadow(0 0 12px rgba(205,184,154,0.68)) drop-shadow(0 8px 18px rgba(0,0,0,0.42));
    opacity:0;
  \`;
  cursor.innerHTML = \`<img id="__bz_cursor_img" src="${curNormalUri}" data-normal="${curNormalUri}" data-click="${curClickUri}" style="width:100%;height:100%;object-fit:contain;display:block;pointer-events:none;" />\`;
  root.appendChild(cursor);

  // Fullscreen editorial Intro / Outro card (Addx Studio warm paper & dark sepia)
  const card = document.createElement('div');
  card.id = '__bz_card';
  card.dir = 'rtl';
  card.style.cssText = \`
    position:fixed;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;
    background:#f5f2ed;color:#1f1914;opacity:0;z-index:2147483647;
    font-family:"BookziVazir",system-ui,sans-serif;
  \`;
  card.innerHTML = \`
    <div id="__bz_card_split" style="display:flex;align-items:center;justify-content:center;gap:56px;">
      <div id="__bz_card_right" style="font-size:38px;font-weight:700;opacity:0.92;white-space:nowrap;"></div>
      <div id="__bz_card_icon_wrap" style="position:relative;width:136px;height:136px;border-radius:34px;overflow:hidden;box-shadow:0 26px 64px rgba(58,43,32,0.22), 0 0 0 1px rgba(184,149,106,0.28);">
        <img src="${iconUri}" style="width:100%;height:100%;object-fit:cover;display:block;" />
      </div>
      <div id="__bz_card_left" style="font-size:38px;font-weight:700;opacity:0.92;white-space:nowrap;"></div>
    </div>
    <div id="__bz_card_sub" style="margin-top:34px;font-size:24px;font-weight:500;color:#6d523a;letter-spacing:-0.01em;"></div>
  \`;
  root.appendChild(card);

  document.documentElement.appendChild(root);

  window.__bz = {
    setCursor(x, y, opacity = 1, scale = 1, clicking = false) {
      const img = document.getElementById('__bz_cursor_img');
      if (img) {
        const useClick = clicking || scale < 0.95;
        const target = useClick ? img.dataset.click : img.dataset.normal;
        if (img.getAttribute('src') !== target) img.setAttribute('src', target);
      }
      cursor.style.opacity = String(opacity);
      cursor.style.transform = \`translate3d(\${x}px,\${y}px,0) translate(-21.1px,-17.6px) scale(\${scale})\`;
    },
    setRipple(x, y, p) {
      if (p <= 0 || p >= 1) { ripple.style.opacity = '0'; return; }
      const s = 0.25 + p * 1.15;
      ripple.style.opacity = String((1 - p) * 0.9);
      ripple.style.transform = \`translate3d(\${x}px,\${y}px,0) translate(-50%,-50%) scale(\${s})\`;
    },
    setCaption(text, opacity, yOffset = 0, accentColor = '#cdb89a') {
      if (!text || opacity <= 0.001) {
        gradBand.style.opacity = '0';
        return;
      }
      gradText.innerHTML = \`<span style="width:9px;height:9px;border-radius:50%;background:\${accentColor};display:inline-block;"></span><span>\${text}</span>\`;
      gradBand.style.opacity = String(opacity);
      gradText.style.transform = \`translateY(\${yOffset}px)\`;
    },
    setCard({ opacity = 0, mode = 'light', right = '', left = '', sub = '', spread = 0, scale = 1 }) {
      card.style.opacity = String(opacity);
      if (mode === 'dark') {
        card.style.background = 'radial-gradient(circle at 50% 42%, #261d15 0%, #14100c 60%, #0d0a07 100%)';
        card.style.color = '#faf6f0';
        document.getElementById('__bz_card_sub').style.color = '#cdb89a';
        document.getElementById('__bz_card_icon_wrap').style.boxShadow = '0 26px 70px rgba(0,0,0,0.55), 0 0 0 1px rgba(184,149,106,0.38)';
      } else {
        card.style.background = 'radial-gradient(circle at 50% 42%, #fdfcfa 0%, #f5f2ed 62%, #ebe4d9 100%)';
        card.style.color = '#1f1914';
        document.getElementById('__bz_card_sub').style.color = '#6d523a';
        document.getElementById('__bz_card_icon_wrap').style.boxShadow = '0 26px 64px rgba(58,43,32,0.18), 0 0 0 1px rgba(184,149,106,0.28)';
      }
      document.getElementById('__bz_card_right').textContent = right;
      document.getElementById('__bz_card_left').textContent = left;
      document.getElementById('__bz_card_sub').textContent = sub;
      document.getElementById('__bz_card_right').style.transform = \`translateX(\${spread}px)\`;
      document.getElementById('__bz_card_left').style.transform = \`translateX(\${-spread}px)\`;
      document.getElementById('__bz_card_icon_wrap').style.transform = \`scale(\${scale})\`;
    }
  };
})();
`;
}

class CDP {
  constructor(ws) {
    this.ws = ws;
    this.id = 0;
    this.pending = new Map();
    ws.onmessage = (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(JSON.stringify(msg.error)));
        else resolve(msg.result);
      }
    };
  }
  send(method, params = {}) {
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
}

export async function createStudio(slug, startUrl = 'http://localhost:3000/') {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const outVideo = path.join(OUT_DIR, `${slug}.mp4`);
  const outRaw = path.join(os.tmpdir(), `bookzi-raw-${slug}.mp4`);
  const outEvents = path.join(os.tmpdir(), `bookzi-events-${slug}.json`);
  const outWav = path.join(os.tmpdir(), `bookzi-audio-${slug}.wav`);
  const outThumb = path.join(OUT_DIR, `${slug}-thumb.png`);

  const iconB64 = fs.readFileSync(ICON_PATH).toString('base64');
  const fontB64 = fs.readFileSync(FONT_PATH).toString('base64');
  const cursorNormalB64 = fs.readFileSync(CURSOR_NORMAL_PATH).toString('base64');
  const cursorClickB64 = fs.readFileSync(CURSOR_CLICK_PATH).toString('base64');
  const overlayJs = buildOverlayJs(iconB64, fontB64, cursorNormalB64, cursorClickB64);

  const port = 9224;
  const userData = path.join(os.tmpdir(), `bookzi-studio-${slug}`);
  fs.mkdirSync(userData, { recursive: true });

  const chrome = spawn(CHROME_PATH, [
    '--headless=new',
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${userData}`,
    `--window-size=${W},${H}`,
    '--disable-gpu-sandbox',
    '--no-first-run',
    '--no-default-browser-check',
    '--hide-scrollbars',
    '--force-device-scale-factor=1',
    startUrl
  ], { stdio: 'ignore' });

  let wsUrl;
  for (let i = 0; i < 40; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json/list`);
      const list = await res.json();
      const page = list.find((t) => t.type === 'page');
      if (page?.webSocketDebuggerUrl) { wsUrl = page.webSocketDebuggerUrl; break; }
    } catch {}
    await sleep(250);
  }
  if (!wsUrl) { chrome.kill(); throw new Error('Could not connect to Chrome CDP'); }

  const ws = new WebSocket(wsUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  const cdp = new CDP(ws);
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false });
  await sleep(2400);

  const ff = spawn('ffmpeg', [
    '-y',
    '-f', 'image2pipe',
    '-vcodec', 'mjpeg',
    '-framerate', String(FPS),
    '-i', '-',
    '-c:v', 'libx264',
    '-preset', 'medium',
    '-crf', '18',
    '-pix_fmt', 'yuv420p',
    outRaw
  ], { stdio: ['pipe', 'ignore', 'pipe'] });
  let ffErr = '';
  ff.stderr.on('data', (d) => { ffErr += d.toString(); });

  const events = [];
  const audioCues = [];
  let frameCount = 0;

  const studio = {
    cdp,
    outVideo,
    outThumb,
    get currentTime() { return frameCount / FPS; },
    sfx(type, extra = {}) {
      events.push({ type, time: this.currentTime, ...extra });
    },
    recordAudio(url, time = this.currentTime) {
      if (url && typeof url === 'string') {
        audioCues.push({ url, time });
      }
    },
    async inject() {
      await cdp.send('Runtime.evaluate', { expression: overlayJs });
      await cdp.send('Runtime.evaluate', {
        expression: `(() => {
          if (window.__bz_audio_hooked) return;
          window.__bz_audio_hooked = true;
          window.__bz_audio_log = [];
          const origPlay = HTMLMediaElement.prototype.play;
          HTMLMediaElement.prototype.play = function (...args) {
            try {
              const src = this.currentSrc || this.src || '';
              if (src) window.__bz_audio_log.push({ url: src, t: performance.now() });
            } catch {}
            return origPlay.apply(this, args);
          };
        })()`,
      });
    },
    async collectAudio() {
      try {
        const list = await this.eval(`(() => { const a = window.__bz_audio_log || []; window.__bz_audio_log = []; return a; })()`);
        if (Array.isArray(list)) {
          for (const item of list) {
            if (item?.url) audioCues.push({ url: item.url, time: this.currentTime });
          }
        }
      } catch {}
    },
    async eval(expr) {
      const r = await cdp.send('Runtime.evaluate', { expression: expr, returnByValue: true });
      return r?.result?.value;
    },
    async navigate(url, waitMs = 2000) {
      await cdp.send('Page.navigate', { url });
      await sleep(waitMs);
      await this.inject();
    },
    async saveThumb() {
      const { data } = await cdp.send('Page.captureScreenshot', { format: 'png', fromSurface: true });
      fs.writeFileSync(outThumb, Buffer.from(data, 'base64'));
    },
    async frame() {
      const { data } = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 92, fromSurface: true });
      const buf = Buffer.from(data, 'base64');
      if (!ff.stdin.write(buf)) await new Promise((r) => ff.stdin.once('drain', r));
      frameCount++;
    },
    async frames(count, fn) {
      for (let i = 0; i < count; i++) {
        const t = count <= 1 ? 1 : i / (count - 1);
        await fn(t, i);
        await this.frame();
      }
    },
    async finish() {
      await this.collectAudio();
      ff.stdin.end();
      await new Promise((resolve, reject) => {
        ff.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg raw failed: ${ffErr}`))));
      });
      ws.close();
      chrome.kill();

      const duration = frameCount / FPS;
      fs.writeFileSync(outEvents, JSON.stringify({ duration, events, audioCues }, null, 2));

      // Generate warm pitch-varied SFX + ambient bed
      await new Promise((resolve, reject) => {
        const py = spawn('python', [SFX_SCRIPT, outEvents, outWav], { stdio: 'inherit' });
        py.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`sfx.py failed (${code})`))));
      });

      // Download any captured real app audio clips so we can mix them at their exact timestamps
      const extraAudio = [];
      for (let i = 0; i < audioCues.length; i++) {
        const cue = audioCues[i];
        try {
          if (cue.url.startsWith('http://') || cue.url.startsWith('https://')) {
            const res = await fetch(cue.url);
            if (!res.ok) continue;
            const buf = Buffer.from(await res.arrayBuffer());
            const ext = cue.url.includes('.wav') ? 'wav' : 'mp3';
            const filePath = path.join(os.tmpdir(), `bookzi-cue-${slug}-${i}.${ext}`);
            fs.writeFileSync(filePath, buf);
            extraAudio.push({ filePath, delayMs: Math.max(0, Math.round(cue.time * 1000)) });
          } else if (cue.url.startsWith('data:audio/')) {
            const b64 = cue.url.split(',')[1];
            if (!b64) continue;
            const filePath = path.join(os.tmpdir(), `bookzi-cue-${slug}-${i}.mp3`);
            fs.writeFileSync(filePath, Buffer.from(b64, 'base64'));
            extraAudio.push({ filePath, delayMs: Math.max(0, Math.round(cue.time * 1000)) });
          }
        } catch (err) {
          console.warn('audio cue fetch failed:', cue.url.slice(0, 60), err.message);
        }
      }

      // Mux crisp video + warm SFX bed + real captured app audio clips into final MP4
      const muxArgs = ['-y', '-i', outRaw, '-i', outWav];
      for (const clip of extraAudio) muxArgs.push('-i', clip.filePath);

      if (extraAudio.length > 0) {
        const filters = extraAudio.map((c, idx) => `[${idx + 2}:a]adelay=${c.delayMs}|${c.delayMs},volume=1.0[a${idx}]`);
        const mixInputs = ['[1:a]', ...extraAudio.map((_, idx) => `[a${idx}]`)].join('');
        filters.push(`${mixInputs}amix=inputs=${extraAudio.length + 1}:duration=first:dropout_transition=0[aout]`);
        muxArgs.push('-filter_complex', filters.join(';'), '-map', '0:v', '-map', '[aout]');
      }

      muxArgs.push('-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-shortest', '-movflags', '+faststart', outVideo);

      await new Promise((resolve, reject) => {
        const mx = spawn('ffmpeg', muxArgs, { stdio: ['ignore', 'ignore', 'pipe'] });
        let err = '';
        mx.stderr.on('data', (d) => { err += d.toString(); });
        mx.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg mux failed: ${err}`))));
      });

      return { frames: frameCount, duration, outVideo, outThumb, audioClips: extraAudio.length };
    }
  };

  await studio.inject();
  return studio;
}
