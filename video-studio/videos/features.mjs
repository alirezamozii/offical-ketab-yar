/**
 * Bookzi — Reusable Dynamic Generator for ALL 14 Proposal Feature Clips
 * Usage:
 *   node video-studio/run.mjs feat-02-bilingual-reader
 *   node video-studio/run.mjs all-features
 */

import {
  createCompositor,
  clamp01,
  easeInOutCubic,
  easeOutExpo,
  springEase,
  bezierPoint,
  FPS,
} from '../engine.mjs';
import { FEATURE_CLIPS_14 } from '../config/scenes.manifest.mjs';

export async function runFeatureClip(slug, opts = {}) {
  const meta = FEATURE_CLIPS_14.find((f) => f.slug === slug);
  if (!meta) throw new Error(`Unknown feature clip: ${slug}`);

  const totalFrames = meta.durationSec * FPS;
  const s = await createCompositor(slug, {
    recapture: Boolean(opts.recapture),
    beatDropSec: 1.8,
    bpm: 120,
    energy: 'ambient',
  });

  const plateMap = {
    'feat-01-library': ['library-dark', 'book-detail-top'],
    'feat-02-bilingual-reader': ['reader-light', 'reader-dark'],
    'feat-03-themes': ['reader-light', 'reader-dark'],
    'feat-04-audio-sync': ['reader-dark', 'reader-dark'],
    'feat-05-dictionary': ['reader-dark', 'reader-dark'],
    'feat-06-ai-assistant': ['reader-dark', 'reader-dark'],
    'feat-07-vocabulary': ['vocab-dark', 'vocab-dark'],
    'feat-08-games': ['vocab-dark', 'vocab-dark'],
    'feat-09-gamification': ['dashboard-dark', 'dashboard-dark'],
    'feat-10-leaderboard': ['leaderboard-dark', 'leaderboard-dark'],
    'feat-11-stats': ['stats-dark', 'stats-dark'],
    'feat-12-quotes': ['quotes-dark', 'quotes-dark'],
    'feat-13-collections': ['library-dark', 'library-dark'],
    'feat-14-admin': ['library-dark', 'book-detail-top'],
  };
  const [pA, pB] = plateMap[slug] || ['library-dark', 'book-detail-top'];
  const plate1 = s.plates[pA] ? pA : Object.keys(s.plates)[0] || '';
  const plate2 = s.plates[pB] ? pB : plate1;

  s.sfxAt(0.2, 'whoosh', { dur: 0.45, amp: 0.11 });
  s.sfxAt(meta.durationSec * 0.42, 'click', { amp: 0.22 });
  if (slug === 'feat-03-themes') s.sfxAt(meta.durationSec * 0.42, 'theme', { amp: 0.15 });

  await s.frames(totalFrames, async (t, i) => {
    if (t < 0.16) {
      const p = springEase(clamp01(t / 0.12), 7.5, 0.78);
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
        window.BZ_API.setTitle(${JSON.stringify(html)}, 1);
        window.BZ_API.setCursor({ opacity: 0 });
      `);
    } else if (t > 0.86) {
      const op = easeOutExpo(clamp01((t - 0.86) / 0.08));
      const html = `
        <div dir="rtl" style="opacity:${op.toFixed(3)};display:flex;align-items:center;gap:42px;">
          <span style="font-size:46px;font-weight:900;color:#faf6f0;">بوکزی</span>
          <img src="${s.assets.icon}" style="width:116px;height:116px;border-radius:30px;box-shadow:0 24px 64px rgba(0,0,0,0.55);" />
          <span class="ltr" style="font-size:44px;font-weight:800;color:#dfcaa7;">Bookzi</span>
        </div>
      `;
      await s.eval(`
        window.BZ_API.setBg('radial-gradient(circle at 50% 42%, #261d15 0%, #14100c 60%, #0b0806 100%)', ${op.toFixed(3)});
        window.BZ_API.setTitle(${JSON.stringify(html)}, 1);
        window.BZ_API.setCaption('', 0);
        window.BZ_API.setCursor({ opacity: 0 });
      `);
    } else {
      const lt = (t - 0.16) / 0.7;
      const enter = springEase(clamp01(lt / 0.18), 7, 0.8);
      const wave = lt >= 0.36 ? easeInOutCubic(clamp01((lt - 0.36) / 0.25)) * 155 : 0;
      const cur = bezierPoint({ x: 640, y: 680 }, { x: 1120, y: 420 }, clamp01((lt - 0.1) / 0.65), 48);
      const clicking = lt >= 0.35 && lt <= 0.4;
      await s.eval(`
        window.BZ_API.setBg('', 0);
        window.BZ_API.setTitle('', 0);
        window.BZ_API.setBrowser({
          opacity: ${clamp01(enter).toFixed(3)},
          plate: ${JSON.stringify(plate1)},
          overlayPlate: ${JSON.stringify(plate2 !== plate1 ? plate2 : '')},
          overlayClip: 'circle(${wave.toFixed(1)}% at 18% 8%)',
          scale: ${(0.93 + 0.07 * enter + Math.sin(lt * Math.PI) * 0.03).toFixed(4)},
          ry: ${(-3 + lt * 6).toFixed(2)},
          rx: ${((1 - enter) * 8).toFixed(2)}
        });
        window.BZ_API.setCaption(${JSON.stringify(meta.title)}, 1, 0, false);
        window.BZ_API.setCursor({ x: ${cur.x.toFixed(1)}, y: ${cur.y.toFixed(1)}, opacity: 1, scale: ${clicking ? 0.84 : 1}, clicking: ${clicking}, mode: 'dark' });
      `);
      if (i === Math.round(totalFrames * 0.56)) await s.saveThumb();
    }
  });

  const result = await s.finish();
  console.log(`✅ Feature clip ready: ${result.outVideo} (${result.duration.toFixed(1)}s, ${result.sizeMB} MB)`);
  return result;
}
