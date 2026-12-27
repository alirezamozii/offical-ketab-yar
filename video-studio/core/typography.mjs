/**
 * Bookzi Video Studio v3.0 — Kinetic Typography & Borderless Persian Captions
 * Uses Vazirmatn variable font, crisp RTL/LTR bidi isolation, zero clunky boxes.
 */

import { clamp01, easeOutCubic, easeOutExpo, springPreset, stagger } from './motion.mjs';

export const esc = (s) =>
  String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const PERSIAN_DIGITS = '۰۱۲۳۴۵۶۷۸۹';

export const faNum = (n) =>
  String(Math.round(n)).replace(/\d/g, (d) => PERSIAN_DIGITS[Number(d)]);

export const faNumComma = (n) =>
  Math.round(n).toLocaleString('en-US').replace(/\d/g, (d) => PERSIAN_DIGITS[Number(d)]);

/** Animated Persian numeric counter roll */
export function counterRoll(target, progress, { comma = false, ease = easeOutCubic } = {}) {
  const val = target * ease(clamp01(progress));
  return comma ? faNumComma(val) : faNum(val);
}

/** Organic typewriter reveal with optional blinking caret */
export function typewriter(text, progress, { showCaret = true, caretColor = '#875c27', blinkOn = true } = {}) {
  const str = String(text);
  const p = clamp01(progress);
  const n = Math.floor(p * str.length);
  const caret =
    showCaret && p > 0 && p < 1.0 && blinkOn
      ? `<span style="display:inline-block;width:3px;height:0.9em;background:${caretColor};vertical-align:middle;margin-right:6px;border-radius:2px;"></span>`
      : '';
  return esc(str.slice(0, n)) + caret;
}

/** Compute natural SFX timestamps for a typewriter phrase so every ~2.3 chars clicks softly */
export function typewriterSfxTimes(text, startSec, durationSec, { charsPerTick = 2.4, amp = 0.12 } = {}) {
  const len = String(text).replace(/\s+/g, '').length;
  const ticks = Math.max(1, Math.round(len / charsPerTick));
  const out = [];
  for (let i = 0; i < ticks; i++) {
    const t = startSec + (i / Math.max(1, ticks - 1)) * durationSec * 0.96;
    out.push({ time: Number(t.toFixed(3)), type: 'type', amp });
  }
  return out;
}

/** Split-word kinetic slide-up + fade reveal (Apple Keynote / Addx Studio feel) */
export function splitWordReveal(text, progress, {
  fontSize = 54,
  fontWeight = 800,
  color = '#faf6f0',
  accentWords = [],
  accentColor = '#dfcaa7',
  overlap = 0.55,
  yOffset = 34,
  gap = 16,
  dir = 'rtl',
} = {}) {
  const words = String(text).trim().split(/\s+/);
  const accentSet = new Set(accentWords);
  return `<div dir="${dir}" style="display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:${gap}px;font-size:${fontSize}px;font-weight:${fontWeight};line-height:1.35;letter-spacing:-0.02em;">${words
    .map((word, idx) => {
      const wp = stagger(progress, idx, words.length, overlap, easeOutExpo);
      const isAccent = accentSet.has(word);
      const ty = (1 - wp) * yOffset;
      return `<span style="display:inline-block;color:${isAccent ? accentColor : color};opacity:${clamp01(wp).toFixed(3)};transform:translate3d(0,${ty.toFixed(1)}px,0);">${esc(word)}</span>`;
    })
    .join('')}</div>`;
}

/** Masked editorial line reveal (clips cleanly inside overflow-hidden frame) */
export function maskSlideUp(htmlContent, progress, { yPx = 68, ease = easeOutExpo } = {}) {
  const p = ease(clamp01(progress));
  return `<div style="overflow:hidden;display:inline-block;"><div style="transform:translate3d(0,${((1 - p) * yPx).toFixed(1)}px,0);opacity:${clamp01(p * 1.25).toFixed(3)};">${htmlContent}</div></div>`;
}

/** Soft focus-pull blur-in typography */
export function blurIn(text, progress, { fontSize = 48, color = '#faf6f0', fontWeight = 800 } = {}) {
  const p = easeOutCubic(clamp01(progress));
  const blur = (1 - p) * 14;
  return `<div style="font-size:${fontSize}px;font-weight:${fontWeight};color:${color};opacity:${p.toFixed(3)};filter:blur(${blur.toFixed(1)}px);transform:scale(${(0.95 + 0.05 * p).toFixed(3)});letter-spacing:-0.02em;">${esc(text)}</div>`;
}

/** Warm marker-pen highlight sweep behind key Persian phrase */
export function highlightSweep(text, progress, { color = 'rgba(202,158,93,0.34)', textColor = 'inherit' } = {}) {
  const p = easeOutExpo(clamp01(progress));
  return `<span style="position:relative;display:inline-block;padding:0 10px;color:${textColor};"><span style="position:absolute;right:0;bottom:8%;height:42%;width:${(p * 100).toFixed(1)}%;background:${color};border-radius:6px;z-index:-1;"></span>${esc(text)}</span>`;
}

/** Kinetic 3-word climax finale: بخوان. بشنو. مسلط شو. */
export function triWordFinale(words, localSec, {
  colors = ['#faf6f0', '#dfcaa7', '#b8956a'],
  stepSec = 1.2,
  fontSize = 88,
  glowColor = 'rgba(213,168,100',
  fadeOut = 1,
} = {}) {
  return `<div dir="rtl" style="opacity:${clamp01(fadeOut).toFixed(3)};display:flex;align-items:center;justify-content:center;gap:56px;flex-wrap:wrap;">${words
    .map((word, idx) => {
      const start = idx * stepSec;
      const wp = localSec >= start ? springPreset(clamp01((localSec - start) / 0.55), 'bouncy') : 0;
      const isCurrent = localSec >= start && localSec < start + stepSec;
      const glowAlpha = isCurrent ? 0.45 : 0.1;
      return `<span style="font-size:${fontSize}px;font-weight:900;color:${colors[idx % colors.length]};opacity:${clamp01(wp).toFixed(3)};transform:translateY(${((1 - wp) * 44).toFixed(1)}px);text-shadow:0 0 46px ${glowColor},${glowAlpha.toFixed(2)});letter-spacing:-0.025em;">${esc(word)}</span>`;
    })
    .join('')}</div>`;
}

/** Signature Bookzi Logo Lockup (uses data-bz-asset="icon" — zero base64 payload!) */
export function logoLockup({
  opacity = 1,
  scale = 1,
  spread = 0,
  subtitle = 'کتاب‌های انگلیسی، با زیرنویس فارسی',
  url = '',
  mode = 'dark',
  ringProgress = 0,
  iconSize = 172,
  subOpacity = 1,
} = {}) {
  const isLight = mode === 'light';
  const faColor = isLight ? '#2a2118' : '#faf6f0';
  const enColor = isLight ? '#875c27' : '#dfcaa7';
  const subColor = isLight ? '#6d523a' : '#cdb89a';
  const ringBorder = isLight ? 'rgba(135,92,39' : 'rgba(205,184,154';
  const ringHtml =
    ringProgress > 0 && ringProgress < 1
      ? `<div style="position:absolute;width:${(iconSize + 36 + ringProgress * 440).toFixed(0)}px;height:${(iconSize + 36 + ringProgress * 440).toFixed(0)}px;top:${(-18 - ringProgress * 220).toFixed(0)}px;border-radius:50%;border:2px solid ${ringBorder},${((1 - ringProgress) * 0.36).toFixed(3)});pointer-events:none;"></div>`
      : '';
  return `
    <div dir="rtl" style="position:relative;opacity:${clamp01(opacity).toFixed(3)};display:flex;flex-direction:column;align-items:center;">
      ${ringHtml}
      <div style="display:flex;align-items:center;justify-content:center;gap:62px;">
        <div style="font-size:58px;font-weight:900;color:${faColor};transform:translateX(${spread.toFixed(1)}px);letter-spacing:-0.025em;">بوکزی</div>
        <div style="width:${iconSize}px;height:${iconSize}px;border-radius:${Math.round(iconSize * 0.26)}px;overflow:hidden;transform:scale(${scale.toFixed(3)});box-shadow:0 34px 92px ${isLight ? 'rgba(58,43,32,0.28)' : 'rgba(0,0,0,0.68),0 0 60px rgba(205,184,154,0.2)'},0 0 0 1px ${ringBorder},0.4);">
          <img data-bz-asset="icon" src="" style="width:100%;height:100%;object-fit:cover;display:block;" alt="" />
        </div>
        <div class="ltr" style="font-size:56px;font-weight:800;color:${enColor};transform:translateX(${(-spread).toFixed(1)}px);letter-spacing:-0.03em;">Bookzi</div>
      </div>
      ${subtitle ? `<div style="margin-top:36px;font-size:28px;font-weight:600;color:${subColor};opacity:${clamp01(subOpacity).toFixed(3)};">${esc(subtitle)}</div>` : ''}
      ${url ? `<div class="ltr" style="margin-top:14px;font-size:22px;font-weight:600;color:${isLight ? '#8a6847' : '#9f8c73'};letter-spacing:0.06em;opacity:${clamp01(subOpacity).toFixed(3)};">${esc(url)}</div>` : ''}
    </div>
  `;
}
