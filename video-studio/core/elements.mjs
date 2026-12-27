/**
 * Bookzi Video Studio v3.0 — UI Element Isolator, Cropper & Device Mockups
 *
 * Lets you break out of flat screen recordings (LangEase / Apple Keynote formula):
 *   • cropPlateRegion() — slice ANY pixel rect from a real app screenshot into a floating 3D card!
 *   • browserFrame()    — sleek glass-bordered browser window with optional subtle URL bar
 *   • phoneMockup()     — bezel-less modern mobile frame for multi-device shots
 *   • bookCover3D()     — tactile 3D book cover with spine depth & bronze rim highlight
 *   • floatingStack()   — fan multiple separated UI elements in 3D parallax space
 *   • spotlightMask()   — dim full page & carve a warm glowing focus hole on a real button/section
 *   • audioWaveBars()   — pure CSS waveform bars synced to narration progress
 *   • toastBanner()     — animated micro-feedback banner (+15 XP, word saved, etc.)
 */

import { clamp01 } from './motion.mjs';
import { cameraToCssTransform, renderSheenOverlay } from './camera.mjs';
import { esc } from './typography.mjs';

/**
 * Slice any region `{ x, y, w, h }` out of a real captured 1920x1080 plate
 * and render it as a standalone floating, tilted, shadowed 3D UI card!
 */
export function cropPlateRegion({
  plate,
  rect,
  plateWidth = 1920,
  plateHeight = 1080,
  displayWidth = null,
  radius = 20,
  scale = 1,
  rx = 0,
  ry = 0,
  rz = 0,
  tx = 0,
  ty = 0,
  opacity = 1,
  borderColor = 'rgba(205,184,154,0.34)',
  glow = false,
  label = '',
} = {}) {
  const safeRect = rect || { x: 0, y: 0, w: 480, h: 320 };
  const targetW = displayWidth || safeRect.w;
  const ratio = targetW / Math.max(1, safeRect.w);
  const targetH = safeRect.h * ratio;
  const imgW = plateWidth * ratio;
  const imgH = plateHeight * ratio;
  const offsetX = -safeRect.x * ratio;
  const offsetY = -safeRect.y * ratio;
  const shadow = glow
    ? '0 34px 86px rgba(0,0,0,0.62), 0 0 42px rgba(205,184,154,0.22)'
    : '0 30px 76px rgba(0,0,0,0.56)';

  return `
    <div style="display:inline-flex;flex-direction:column;align-items:center;gap:12px;opacity:${clamp01(opacity).toFixed(3)};transform:translate3d(${tx.toFixed(1)}px,${ty.toFixed(1)}px,0) rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg) rotateZ(${rz.toFixed(2)}deg) scale(${scale.toFixed(4)});">
      <div style="position:relative;width:${Math.round(targetW)}px;height:${Math.round(targetH)}px;border-radius:${radius}px;overflow:hidden;border:1.5px solid ${borderColor};box-shadow:${shadow};background:#16120f;">
        <img data-bz-plate="${esc(plate)}" src="" style="position:absolute;left:${offsetX.toFixed(1)}px;top:${offsetY.toFixed(1)}px;width:${imgW.toFixed(1)}px;height:${imgH.toFixed(1)}px;max-width:none;display:block;" alt="" />
      </div>
      ${label ? `<span style="font-size:16px;font-weight:700;color:#dfcaa7;text-shadow:0 2px 12px rgba(0,0,0,0.55);">${esc(label)}</span>` : ''}
    </div>
  `;
}

/**
 * Clean 3D glass-bordered browser frame with optional minimalist address bar.
 */
export function browserFrame({
  contentHtml = '',
  plate = '',
  width = 1680,
  height = 945,
  radius = 26,
  cam = {},
  url = '',
  dark = true,
  borderAlpha = 0.28,
} = {}) {
  const barH = url ? 40 : 0;
  const bodyH = height - barH;
  const barBg = dark ? 'rgba(26,21,17,0.96)' : 'rgba(246,241,233,0.96)';
  const barFg = dark ? 'rgba(218,205,186,0.72)' : 'rgba(92,74,56,0.76)';
  const dotColor = dark ? 'rgba(205,184,154,0.28)' : 'rgba(135,92,39,0.24)';

  const chrome = url
    ? `<div style="height:${barH}px;background:${barBg};border-bottom:1px solid ${dark ? 'rgba(205,184,154,0.14)' : 'rgba(135,92,39,0.14)'};display:flex;align-items:center;justify-content:space-between;padding:0 18px;">
        <div style="display:flex;gap:7px;">
          <span style="width:10px;height:10px;border-radius:50%;background:${dotColor};"></span>
          <span style="width:10px;height:10px;border-radius:50%;background:${dotColor};"></span>
          <span style="width:10px;height:10px;border-radius:50%;background:${dotColor};"></span>
        </div>
        <span class="ltr" style="font-size:13px;font-weight:600;color:${barFg};letter-spacing:0.02em;">${esc(url)}</span>
        <span style="width:42px;"></span>
      </div>`
    : '';

  const inner = plate
    ? `<img data-bz-plate="${esc(plate)}" src="" style="width:100%;height:100%;object-fit:cover;object-position:top center;display:block;transform-origin:${cam.innerX ?? 50}% ${cam.innerY ?? 50}%;transform:scale(${(cam.innerScale ?? 1).toFixed(4)});" alt="" />`
    : contentHtml;

  return `
    <div style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;perspective:1850px;opacity:${clamp01(cam.opacity ?? 1).toFixed(3)};">
      <div style="position:relative;width:${width}px;height:${height}px;border-radius:${radius}px;overflow:hidden;border:1px solid rgba(205,184,154,${borderAlpha});background:${dark ? '#15110e' : '#f4efe6'};box-shadow:0 44px 116px rgba(0,0,0,0.64),0 14px 36px rgba(0,0,0,0.38),inset 0 1px 0 rgba(255,250,240,0.16);transform:${cameraToCssTransform({ ...cam, opacity: 1 })};">
        ${chrome}
        <div style="position:relative;width:100%;height:${bodyH}px;overflow:hidden;">
          ${inner}
        </div>
        ${renderSheenOverlay(cam)}
      </div>
    </div>
  `;
}

/**
 * Sleek modern bezel-less phone mockup (responsive mobile showcase alongside desktop!).
 */
export function phoneMockup({
  contentHtml = '',
  plate = '',
  width = 340,
  height = 700,
  rx = 0,
  ry = -10,
  rz = 0,
  tx = 0,
  ty = 0,
  scale = 1,
  opacity = 1,
  dark = true,
} = {}) {
  const inner = plate
    ? `<img data-bz-plate="${esc(plate)}" src="" style="width:100%;height:100%;object-fit:cover;object-position:top center;display:block;" alt="" />`
    : contentHtml;
  return `
    <div style="position:relative;width:${width}px;height:${height}px;border-radius:48px;padding:12px;background:linear-gradient(155deg,#332a22,#14100d);border:1.5px solid rgba(213,168,100,0.36);box-shadow:0 42px 100px rgba(0,0,0,0.66),inset 0 1px 0 rgba(255,250,240,0.22);opacity:${clamp01(opacity).toFixed(3)};transform:translate3d(${tx.toFixed(1)}px,${ty.toFixed(1)}px,0) rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg) rotateZ(${rz.toFixed(2)}deg) scale(${scale.toFixed(4)});">
      <div style="position:absolute;top:20px;left:50%;transform:translateX(-50%);width:88px;height:22px;border-radius:99px;background:#0a0806;z-index:20;"></div>
      <div style="position:relative;width:100%;height:100%;border-radius:38px;overflow:hidden;background:${dark ? '#16120f' : '#f4efe6'};">
        ${inner}
      </div>
    </div>
  `;
}

/**
 * Tactile 3D Book Cover with subtle spine edge & warm bronze shadow.
 */
export function bookCover3D({
  asset = 'coverAtomic',
  width = 166,
  rotateDeg = 5,
  tx = 0,
  ty = 0,
  opacity = 1,
  scale = 1,
} = {}) {
  return `
    <div style="width:${width}px;border-radius:14px;overflow:hidden;opacity:${clamp01(opacity).toFixed(3)};transform:translate3d(${tx.toFixed(1)}px,${ty.toFixed(1)}px,0) rotate(${rotateDeg.toFixed(2)}deg) scale(${scale.toFixed(4)});box-shadow:0 28px 68px rgba(0,0,0,0.64),-6px 0 14px rgba(0,0,0,0.38),0 0 0 1px rgba(205,184,154,0.42);position:relative;">
      <img data-bz-asset="${esc(asset)}" src="" style="width:100%;display:block;" alt="" />
      <div style="position:absolute;top:0;bottom:0;left:0;width:8px;background:linear-gradient(to right,rgba(0,0,0,0.42),rgba(255,248,236,0.14),transparent);pointer-events:none;"></div>
    </div>
  `;
}

/**
 * Fan an array of separated HTML UI elements in 3D space with automatic stagger depth.
 */
export function floatingStack(itemsHtml = [], { gap = 36, spreadAngle = 6, progress = 1 } = {}) {
  const p = clamp01(progress);
  const mid = (itemsHtml.length - 1) * 0.5;
  return `<div style="display:flex;align-items:center;justify-content:center;gap:${gap}px;perspective:1700px;">${itemsHtml
    .map((html, i) => {
      const offset = i - mid;
      const ry = -offset * spreadAngle * p;
      const ty = Math.abs(offset) * 14 + (1 - p) * 56;
      return `<div style="opacity:${p.toFixed(3)};transform:translate3d(0,${ty.toFixed(1)}px,${(-Math.abs(offset) * 40).toFixed(0)}px) rotateY(${ry.toFixed(2)}deg);">${html}</div>`;
    })
    .join('')}</div>`;
}

/**
 * Dim full frame except a crisp glowing warm spotlight around a real UI target rect.
 */
export function spotlightMask({ rect, dimOpacity = 0.62, radius = 18, borderColor = 'rgba(213,168,100,0.75)' } = {}) {
  if (!rect) return '';
  return `<div style="position:absolute;left:${rect.x}px;top:${rect.y}px;width:${rect.w}px;height:${rect.h}px;border-radius:${radius}px;box-shadow:0 0 0 4000px rgba(10,8,6,${dimOpacity}),0 0 36px rgba(213,168,100,0.34);border:2px solid ${borderColor};pointer-events:none;z-index:28;"></div>`;
}

/** Pure CSS animated audio waveform bars (no custom SVG needed!) */
export function audioWaveBars({ count = 20, phase = 0, color = '#d5a864', tipColor = '#edd8b7', maxHeight = 26, barWidth = 4 } = {}) {
  return `<div style="display:flex;align-items:center;gap:6px;height:${maxHeight}px;">${Array.from({ length: count })
    .map((_, i) => {
      const h = 6 + Math.round(Math.abs(Math.sin(phase * 0.72 + i * 0.52)) * (maxHeight - 6));
      const op = 0.55 + 0.45 * Math.abs(Math.cos(i * 0.38 + phase));
      return `<span style="width:${barWidth}px;height:${h}px;border-radius:99px;background:linear-gradient(to top,${color},${tipColor});opacity:${op.toFixed(2)};"></span>`;
    })
    .join('')}</div>`;
}

/** Micro-feedback toast banner (saved word, +15 XP, streak unlocked) */
export function toastBanner(text, progress = 1, { tone = 'success', bottomPx = 36 } = {}) {
  const p = clamp01(progress);
  const bg = tone === 'success' ? 'linear-gradient(135deg,#3e6f4f,#2f563c)' : 'linear-gradient(135deg,#875c27,#5e401b)';
  const bd = tone === 'success' ? 'rgba(142,214,167,0.45)' : 'rgba(223,202,167,0.48)';
  return `<div style="position:absolute;left:50%;bottom:${bottomPx}px;transform:translate(-50%,${((1 - p) * 24).toFixed(1)}px);opacity:${p.toFixed(3)};padding:11px 22px;border-radius:14px;background:${bg};border:1px solid ${bd};color:#faf6f0;font-size:16px;font-weight:700;box-shadow:0 16px 40px rgba(0,0,0,0.45);z-index:38;">${esc(text)}</div>`;
}
