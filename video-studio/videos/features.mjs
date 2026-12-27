/**
 * Bookzi — Bespoke Dynamic Generator for ALL 14 Proposal Feature Clips (v3.0)
 *
 * Uses 4 tailored editorial choreography templates (instead of 1 generic wipe!):
 *   • showcase — Library, Collections, Admin (3D hero tilt + floating covers)
 *   • reader   — Bilingual Reader, Themes, Audio, Dictionary, AI (Light→Dark bronze wavefront)
 *   • gamify   — Vocabulary, Games, Gamification, Leaderboard, Stats (kinetic beat pop)
 *   • quote    — Quote Studio (3D orbiting detached card cycling warm paper themes + shutter SFX)
 *
 * Zero base64 churn over CDP (uses data-bz-asset="icon").
 */

import { createCompositor } from '../engine.mjs';
import {
  clamp01,
  easeInOutCubic,
  easeOutExpo,
  springPreset,
  beatPulse,
  sampleCursorTrack,
  CAMERA_PRESETS,
  circleWaveClip,
  logoLockup,
  bookCover3D,
  audioWaveBars,
} from '../core/index.mjs';
import { FEATURE_CLIPS_14 } from '../config/scenes.manifest.mjs';
import { DEMO_QUOTE } from '../config/mock-data.mjs';

const STYLE_MAP = {
  'feat-01-library': { kind: 'showcase', plates: ['library-dark', 'book-detail-top'] },
  'feat-02-bilingual-reader': { kind: 'reader', plates: ['reader-light', 'reader-dark'] },
  'feat-03-themes': { kind: 'reader', plates: ['reader-light', 'reader-dark'] },
  'feat-04-audio-sync': { kind: 'reader', plates: ['reader-dark', 'reader-dark'], wave: true },
  'feat-05-dictionary': { kind: 'reader', plates: ['reader-dark', 'reader-dark'] },
  'feat-06-ai-assistant': { kind: 'reader', plates: ['reader-dark', 'reader-dark'] },
  'feat-07-vocabulary': { kind: 'gamify', plates: ['vocab-dark', 'vocab-dark'] },
  'feat-08-games': { kind: 'gamify', plates: ['vocab-dark', 'vocab-dark'] },
  'feat-09-gamification': { kind: 'gamify', plates: ['dashboard-dark', 'dashboard-dark'] },
  'feat-10-leaderboard': { kind: 'gamify', plates: ['leaderboard-dark', 'leaderboard-dark'] },
  'feat-11-stats': { kind: 'gamify', plates: ['stats-dark', 'stats-dark'] },
  'feat-12-quotes': { kind: 'quote', plates: ['quotes-dark', 'quotes-dark'] },
  'feat-13-collections': { kind: 'showcase', plates: ['library-dark', 'library-dark'] },
  'feat-14-admin': { kind: 'showcase', plates: ['library-dark', 'book-detail-top'] },
};

export async function runFeatureClip(slug, opts = {}) {
  const meta = FEATURE_CLIPS_14.find((f) => f.slug === slug);
  if (!meta) throw new Error(`Unknown feature clip: ${slug}`);

  const cfg = STYLE_MAP[slug] || { kind: 'showcase', plates: ['library-dark', 'book-detail-top'] };
  const mood = opts.mood || (cfg.kind === 'gamify' ? 'kinetic' : 'ambient');

  const s = await createCompositor(slug, {
    recapture: Boolean(opts.recapture),
    aspect: opts.aspect || '16:9',
    quality: opts.quality || 'hd',
    fps: opts.fps || null,
    beatDropSec: 1.8,
    bpm: cfg.kind === 'gamify' ? 126 : 120,
    energy: mood,
    stems: Boolean(opts.stems),
  });

  const totalFrames = Math.round(meta.durationSec * s.fps);
  const plate1 = s.plates[cfg.plates[0]] ? cfg.plates[0] : Object.keys(s.plates)[0] || '';
  const plate2 = s.plates[cfg.plates[1]] ? cfg.plates[1] : plate1;

  s.sfxAt(0.2, 'whoosh', { dur: 0.45, amp: 0.12 });
  s.sfxAt(meta.durationSec * 0.42, 'click', { amp: 0.22 });
  if (slug === 'feat-03-themes') s.sfxAt(meta.durationSec * 0.42, 'theme', { amp: 0.17 });
  if (cfg.kind === 'quote') {
    s.sfxAt(meta.durationSec * 0.45, 'shutter', { amp: 0.18 });
    s.sfxAt(meta.durationSec * 0.68, 'shutter', { amp: 0.18 });
  }
  if (cfg.kind === 'showcase') s.sfxAt(meta.durationSec * 0.16, 'page_flip', { amp: 0.16 });

  const cursorPlan = [
    { at: meta.durationSec * 0.18, x: 640, y: 680 },
    { at: meta.durationSec * 0.42, x: 1120, y: 420, click: true, arc: 48 },
    { at: meta.durationSec * 0.72, x: 860, y: 490, arc: -36 },
  ];

  await s.frames(totalFrames, async (t, i, sec) => {
    if (t < 0.16) {
      const p = springPreset(clamp01(t / 0.12), 'appleCard');
      const out = t > 0.12 ? easeInOutCubic((t - 0.12) / 0.04) : 0;
      const html = `
        <div dir="rtl" style="opacity:${(p * (1 - out)).toFixed(3)};text-align:center;max-width:1100px;padding:0 50px;">
          <div style="font-size:20px;font-weight:700;color:#875c27;margin-bottom:14px;">قابلیت ${meta.num} از ۱۴ · بوکزی</div>
          <div style="font-size:48px;font-weight:900;color:#2b2218;line-height:1.45;">${meta.title}</div>
        </div>
      `;
      await s.eval(`
        window.BZ_API.setBg('radial-gradient(circle at 50% 42%, #fbf9f5 0%, #f1ece3 62%, #e4dace 100%)', 1);
        window.BZ_API.setBrowser({ opacity: 0 });
        window.BZ_API.setUI('');
        window.BZ_API.setTitle(${JSON.stringify(html)}, 1);
        window.BZ_API.setCursor({ opacity: 0 });
        window.BZ_API.setCaption('', 0);
      `);
      return;
    }

    if (t > 0.86) {
      const op = easeOutExpo(clamp01((t - 0.86) / 0.08));
      const html = logoLockup({ opacity: op, scale: 0.92 + 0.08 * op, iconSize: 122, subtitle: 'بوکزی • bookzi.ir', mode: 'dark' });
      await s.eval(`
        window.BZ_API.setBg('radial-gradient(circle at 50% 42%, #261d15 0%, #14100c 60%, #0b0806 100%)', ${op.toFixed(3)});
        window.BZ_API.setUI('');
        window.BZ_API.setTitle(${JSON.stringify(html)}, 1);
        window.BZ_API.setCaption('', 0);
        window.BZ_API.setCursor({ opacity: 0 });
      `);
      return;
    }

    const lt = (t - 0.16) / 0.7;
    const pulse = beatPulse(sec, cfg.kind === 'gamify' ? 126 : 120, cfg.kind === 'gamify' ? 0.012 : 0.006, 1.8);

    if (cfg.kind === 'quote') {
      const qTheme = lt < 0.34 ? 0 : lt < 0.67 ? 1 : 2;
      const th = [
        { bg: 'linear-gradient(155deg,#faf7f1,#ece3d3)', fg: '#2b2218', sub: '#6d523a', border: 'rgba(135,92,39,0.28)', label: 'کاغذ کرم' },
        { bg: 'linear-gradient(155deg,#241c15,#120e0b)', fg: '#f6efe4', sub: '#d1a462', border: 'rgba(209,164,98,0.45)', label: 'شب لوکس' },
        { bg: 'linear-gradient(155deg,#dfd0b8,#ccb595)', fg: '#2a1f14', sub: '#5c4228', border: 'rgba(92,66,40,0.34)', label: 'سپیا عتیقه' },
      ][qTheme];
      const enter = springPreset(clamp01(lt / 0.22), 'appleCard');
      const uiHtml = `
        <div style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;perspective:1600px;">
          <div style="width:740px;padding:52px;border-radius:28px;background:${th.bg};color:${th.fg};border:1.5px solid ${th.border};box-shadow:0 44px 110px rgba(0,0,0,0.62);transform:scale(${(0.86 + 0.14 * enter + pulse).toFixed(4)}) rotateX(5deg) rotateY(${(-10 + lt * 20).toFixed(2)}deg);">
            <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:28px;">
              <div style="display:flex;align-items:center;gap:12px;"><img data-bz-asset="icon" src="" style="width:40px;height:40px;border-radius:10px;display:block;" alt="" /><span style="font-size:19px;font-weight:800;color:${th.sub};">بوکزی</span></div>
              <span style="font-size:14px;font-weight:600;color:${th.sub};">${th.label}</span>
            </div>
            <div class="ltr" style="font-size:30px;font-weight:700;line-height:1.55;margin-bottom:22px;">“${DEMO_QUOTE.en}”</div>
            <div style="font-size:25px;font-weight:600;line-height:1.78;color:${th.sub};">${DEMO_QUOTE.fa}</div>
          </div>
        </div>
      `;
      await s.eval(`
        window.BZ_API.setBrowser({ opacity: 0.14, plate: ${JSON.stringify(plate1)}, scale: 1.05 });
        window.BZ_API.setUI(${JSON.stringify(uiHtml)});
        window.BZ_API.setTitle('', 0);
        window.BZ_API.setCaption(${JSON.stringify(meta.title)}, 1, 0, false);
        window.BZ_API.setCursor({ opacity: 0 });
      `);
    } else {
      const cam = cfg.kind === 'showcase' ? CAMERA_PRESETS.heroTilt(lt, { sec, pulse }) : CAMERA_PRESETS.dollyDrift(lt, { pulse });
      const waveP = lt >= 0.36 ? clamp01((lt - 0.36) / 0.25) : 0;
      const cur = sampleCursorTrack(sec, cursorPlan, { defaultMode: 'dark' });
      const uiHtml =
        cfg.kind === 'showcase'
          ? `<div style="position:absolute;left:56px;bottom:146px;">${bookCover3D({ asset: 'coverHp', width: 148, rotateDeg: -6, opacity: clamp01(lt * 2.4) })}</div>
             <div style="position:absolute;right:56px;bottom:146px;">${bookCover3D({ asset: 'coverAtomic', width: 160, rotateDeg: 5, opacity: clamp01(lt * 2.4) })}</div>`
          : cfg.wave
            ? `<div style="position:absolute;left:50%;bottom:132px;transform:translateX(-50%);padding:12px 24px;border-radius:16px;background:rgba(24,19,15,0.88);border:1px solid rgba(205,184,154,0.3);">${audioWaveBars({ count: 22, phase: sec * 6 })}</div>`
            : '';
      await s.eval(`
        window.BZ_API.setBg('', 0);
        window.BZ_API.setTitle('', 0);
        window.BZ_API.setUI(${JSON.stringify(uiHtml)});
        window.BZ_API.setBrowser({
          opacity: ${clamp01(cam.opacity).toFixed(3)},
          plate: ${JSON.stringify(plate1)},
          overlayPlate: ${JSON.stringify(plate2 !== plate1 ? plate2 : '')},
          overlayClip: ${JSON.stringify(circleWaveClip(waveP, 18, 8))},
          scale: ${cam.scale.toFixed(4)},
          tx: ${cam.tx.toFixed(1)},
          ty: ${cam.ty.toFixed(1)},
          ry: ${cam.ry.toFixed(2)},
          rx: ${cam.rx.toFixed(2)}
        });
        window.BZ_API.setCaption(${JSON.stringify(meta.title)}, 1, 0, false);
        window.BZ_API.setCursor(${JSON.stringify({ x: cur.x, y: cur.y, opacity: cur.opacity, scale: cur.scale, tilt: cur.tilt, clicking: cur.clicking, mode: 'dark' })});
        window.BZ_API.setRipple(${cur.ripple ? cur.ripple.x : 0}, ${cur.ripple ? cur.ripple.y : 0}, ${cur.ripple ? cur.ripple.p.toFixed(3) : 0});
      `);
    }
    if (i === Math.round(totalFrames * 0.56)) await s.saveThumb();
  });

  const result = await s.finish();
  console.log(`✅ Feature clip ready: ${result.outVideo} (${result.resolution} @ ${result.fps}fps · ${result.duration.toFixed(1)}s · ${result.sizeMB} MB)`);
  return result;
}
