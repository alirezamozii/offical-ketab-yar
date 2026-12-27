/**
 * Bookzi — Flagship 90-Second Master Trailer (v3.0 — Modular Core Engine)
 *
 * Hybrid Direction:
 *   • Addx Studio warmth, breathing cream paper hook, organic typewriter & tactile SFX
 *   • LangEase 120 BPM beat-locked rhythm, 3D perspective tilts & isolated floating UI cards
 *   • Apple keynote clarity, glowing Light→Dark bronze wavefront & zero-jitter springs
 *
 * Built entirely on video-studio/core/* primitives — supports:
 *   --aspect=16:9 | 9:16 | 1:1 | 4:5
 *   --quality=draft | hd | master | 4k
 *   --act=1..6  (or --from=sec --to=sec) for instant range re-renders!
 *   --mood=trailer | ambient | kinetic | minimal | none
 *   --stems     to also export music.wav & sfx.wav for Premiere / DaVinci / CapCut
 */

import { createCompositor } from '../engine.mjs';
import {
  clamp01,
  lerp,
  easeInOutCubic,
  easeOutCubic,
  easeOutExpo,
  springPreset,
  beatPulse,
  floatDrift,
  sampleCursorTrack,
  createTimeline,
  createAudioCueSheet,
  CAMERA_PRESETS,
  circleWaveClip,
  beatFlashEnvelope,
  typewriter,
  counterRoll,
  triWordFinale,
  logoLockup,
  esc,
  faNum,
  bookCover3D,
  audioWaveBars,
  toastBanner,
} from '../core/index.mjs';
import {
  DEMO_USER,
  DEMO_LEADERBOARD,
  DEMO_AI_CHAT_QA,
  DEMO_READER_PASSAGE,
  DEMO_QUOTE,
} from '../config/mock-data.mjs';

function pickPlate(plates, primary, fallback = '') {
  if (plates[primary]) return primary;
  if (fallback && plates[fallback]) return fallback;
  return Object.keys(plates)[0] || '';
}

function buildReaderStage({
  dark = true,
  highlightSentence = false,
  showSubtitles = true,
  audioActiveIdx = -1,
  audioProgress = 0,
  dictPopup = null,
  aiPanel = null,
  hoverSub = false,
  hoverTheme = false,
  hoverAi = false,
  themeNote = '',
}) {
  const bg = dark ? '#16120f' : '#f4efe6';
  const cardBg = dark ? '#1d1814' : '#fbf8f2';
  const fg = dark ? '#ece6db' : '#2d241b';
  const subFg = dark ? '#c9bca8' : '#5b4d3e';
  const muted = dark ? '#9a8e7f' : '#7b6c5c';
  const border = dark ? 'rgba(205,184,154,0.22)' : 'rgba(135,92,39,0.20)';
  const accent = dark ? '#d5a864' : '#875c27';
  const accentSoft = dark ? 'rgba(213,168,100,0.16)' : 'rgba(135,92,39,0.11)';

  const words = DEMO_READER_PASSAGE.enWords.split(' ');
  const enHtml = words
    .map((w, idx) => {
      const clean = w.replace(/[^a-zA-Z]/g, '').toLowerCase();
      const isKaraoke = audioActiveIdx >= 0 && idx === audioActiveIdx;
      const isRead = audioActiveIdx >= 0 && idx < audioActiveIdx;
      const isDictTarget = dictPopup && clean === 'compound' && idx === 3;
      const style = isKaraoke
        ? `background:rgba(202,158,93,0.38);color:${dark ? '#fff8eb' : '#2a1d0f'};box-shadow:0 0 0 5px rgba(202,158,93,0.20);border-radius:7px;padding:0 4px;`
        : isDictTarget
          ? `background:rgba(202,158,93,0.30);border-bottom:2.5px solid ${accent};border-radius:5px;padding:0 3px;`
          : isRead
            ? `color:${dark ? '#f6efe2' : '#241a10'};`
            : audioActiveIdx >= 0
              ? 'opacity:0.62;'
              : '';
      return `<span style="${style}">${esc(w)}</span>`;
    })
    .join(' ');

  const hlFirst = highlightSentence
    ? `background:${dark ? 'rgba(184,149,106,0.14)' : 'rgba(184,149,106,0.16)'};border-radius:16px;padding:18px 22px;margin:-18px -22px;box-shadow:inset 0 0 0 1px rgba(184,149,106,0.38);`
    : '';

  const narrators = ['آریا', 'سارا', 'مهرناز', 'پویا'];
  const audioBar =
    audioActiveIdx >= 0
      ? `<div style="margin-top:34px;padding:18px 22px;border-radius:18px;background:${dark ? 'rgba(255,250,240,0.04)' : 'rgba(135,92,39,0.06)'};border:1px solid ${border};">
          <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:14px;">
            <div style="display:flex;align-items:center;gap:14px;">
              ${audioWaveBars({ count: 20, phase: audioActiveIdx, color: accent, tipColor: '#edd8b7' })}
              <span style="font-size:15px;font-weight:700;color:${accent};">۱.۲۵× · همگام با کلمات</span>
            </div>
            <div style="display:flex;align-items:center;gap:8px;font-size:14px;font-weight:600;">
              ${narrators
                .map(
                  (name, ni) =>
                    `<span style="padding:5px 12px;border-radius:9px;background:${ni === 0 ? accentSoft : 'transparent'};border:1px solid ${ni === 0 ? accent : 'transparent'};color:${ni === 0 ? accent : muted};">${name}</span>`,
                )
                .join('')}
            </div>
          </div>
          <div style="height:5px;border-radius:99px;background:${dark ? 'rgba(255,250,240,0.1)' : 'rgba(58,43,32,0.12)'};overflow:hidden;">
            <div style="width:${(clamp01(audioProgress) * 100).toFixed(1)}%;height:100%;border-radius:99px;background:linear-gradient(to left,${accent},#f0dec0);"></div>
          </div>
        </div>`
      : '';

  const dictCard = dictPopup
    ? `<div style="position:absolute;left:50%;top:51%;transform:translate(-50%,-44%) scale(${dictPopup.scale.toFixed(3)});opacity:${dictPopup.opacity.toFixed(3)};width:540px;padding:30px 32px;border-radius:26px;background:${dark ? 'linear-gradient(155deg,#2c241c,#1b1611)' : 'linear-gradient(155deg,#fffdfa,#f2ebe0)'};border:1px solid ${dark ? 'rgba(213,168,100,0.34)' : border};box-shadow:0 40px 100px rgba(0,0,0,0.56),0 0 0 1px rgba(255,250,240,0.06) inset;z-index:20;">
        <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:14px;">
          <div class="ltr" style="display:flex;align-items:baseline;gap:12px;">
            <span style="font-size:36px;font-weight:800;color:${fg};letter-spacing:-0.02em;">compound</span>
            <span style="font-size:17px;color:${muted};">${DEMO_READER_PASSAGE.focusWord.ipa}</span>
          </div>
          <div style="display:flex;align-items:center;gap:10px;">
            ${audioWaveBars({ count: 3, phase: 1.5, color: accent, tipColor: accent, maxHeight: 16, barWidth: 3 })}
            <span style="font-size:15px;font-weight:800;color:${accent};background:${accentSoft};padding:5px 12px;border-radius:9px;">B2</span>
          </div>
        </div>
        <div style="font-size:26px;font-weight:700;color:${accent};margin-bottom:10px;">${DEMO_READER_PASSAGE.focusWord.meaning}</div>
        <div class="ltr" style="font-size:17px;color:${muted};margin-bottom:20px;line-height:1.55;">${DEMO_READER_PASSAGE.focusWord.example}</div>
        <div style="display:flex;align-items:center;justify-content:space-between;padding-top:16px;border-top:1px solid ${border};">
          <span class="ltr" style="font-size:14px;color:${muted};">accumulate · multiply · layered</span>
          <div style="padding:11px 24px;border-radius:13px;font-size:16px;font-weight:800;transform:scale(${dictPopup.btnScale ? dictPopup.btnScale.toFixed(3) : '1'});background:${dictPopup.saved ? '#4e8a62' : accent};color:${dictPopup.saved ? '#faf6f0' : dark ? '#18120c' : '#fdfaf5'};box-shadow:0 10px 26px rgba(0,0,0,0.28);">
            ${dictPopup.saved ? 'ذخیره شد ✓' : 'ذخیره لغت'}
          </div>
        </div>
      </div>`
    : '';

  const aiDrawer = aiPanel
    ? `<div style="position:absolute;top:82px;bottom:28px;left:28px;width:452px;transform:translateX(${aiPanel.tx.toFixed(1)}px);opacity:${aiPanel.opacity.toFixed(3)};border-radius:24px;background:${dark ? 'linear-gradient(170deg,#261f18,#16120e)' : 'linear-gradient(170deg,#fffdf9,#f3ede2)'};border:1px solid ${dark ? 'rgba(213,168,100,0.28)' : border};box-shadow:0 32px 80px rgba(0,0,0,0.52);padding:24px;display:flex;flex-direction:column;gap:16px;z-index:25;">
        <div style="display:flex;align-items:center;justify-content:space-between;padding-bottom:14px;border-bottom:1px solid ${border};">
          <span style="font-size:20px;font-weight:800;color:${fg};">دستیار هوشمندِ صفحه</span>
          <span style="display:flex;align-items:center;gap:7px;font-size:13px;color:${accent};font-weight:700;">
            <span style="width:7px;height:7px;border-radius:50%;background:${accent};opacity:${(aiPanel.pulse ?? 1).toFixed(2)};"></span>
            متصل به فصل ۱
          </span>
        </div>
        <div style="align-self:flex-start;max-width:92%;padding:14px 17px;border-radius:16px;background:${accentSoft};border:1px solid ${border};font-size:16px;font-weight:600;color:${fg};line-height:1.65;">
          ${typewriter(DEMO_AI_CHAT_QA.question, aiPanel.qProg, { caretColor: accent })}
        </div>
        ${
          aiPanel.aProg > 0
            ? `<div style="align-self:flex-end;max-width:96%;padding:17px 19px;border-radius:16px;background:${dark ? '#2d261f' : '#ffffff'};border:1px solid ${border};font-size:16px;color:${subFg};line-height:1.88;box-shadow:0 8px 24px rgba(0,0,0,0.16);">
                ${typewriter(DEMO_AI_CHAT_QA.answer, aiPanel.aProg, { caretColor: accent })}
              </div>`
            : aiPanel.qProg >= 1
              ? `<div style="align-self:flex-end;padding:12px 18px;border-radius:14px;background:${dark ? '#2d261f' : '#ffffff'};border:1px solid ${border};font-size:15px;color:${accent};font-weight:600;">در حال تحلیل این پاراگراف…</div>`
              : ''
        }
        <div style="margin-top:auto;padding:13px 16px;border-radius:14px;border:1px solid ${border};font-size:14px;color:${muted};">سؤالت درباره این صفحه را بپرس…</div>
      </div>`
    : '';

  return `
    <div style="position:absolute;inset:0;background:${bg};color:${fg};overflow:hidden;font-family:'BookziVazir',system-ui,sans-serif;">
      <div style="height:70px;padding:0 36px;display:flex;align-items:center;justify-content:space-between;border-bottom:1px solid ${border};background:${cardBg};">
        <div style="display:flex;align-items:center;gap:18px;">
          <span style="font-size:19px;font-weight:800;color:${fg};">${DEMO_READER_PASSAGE.bookTitleFa}</span>
          <span style="font-size:14px;color:${muted};">${DEMO_READER_PASSAGE.chapter}</span>
        </div>
        <div style="display:flex;align-items:center;gap:16px;font-size:15px;font-weight:600;color:${muted};">
          <span style="padding:6px 14px;border-radius:10px;background:${hoverSub ? accentSoft : 'transparent'};border:1px solid ${hoverSub ? accent : 'transparent'};color:${showSubtitles ? accent : muted};">زیرنویس: ${showSubtitles ? 'روشن' : 'خاموش'}</span>
          <span style="padding:6px 14px;border-radius:10px;background:${hoverTheme ? accentSoft : 'transparent'};border:1px solid ${hoverTheme ? accent : 'transparent'};color:${accent};">${themeNote || (dark ? 'حالت شب' : 'حالت روز')}</span>
          <span style="padding:6px 14px;border-radius:10px;background:${hoverAi || aiPanel ? accentSoft : 'transparent'};border:1px solid ${hoverAi || aiPanel ? accent : border};color:${hoverAi || aiPanel ? accent : fg};">دستیار AI</span>
        </div>
      </div>
      <div style="position:absolute;top:70px;bottom:0;right:${aiPanel ? 44 : 0}px;left:${aiPanel ? 496 : 0}px;display:flex;align-items:center;justify-content:center;padding:42px 92px;">
        <div style="max-width:960px;width:100%;">
          <div style="font-size:14px;font-weight:700;color:${accent};margin-bottom:24px;">صفحه ۱۴ از ۳۲۰ · فصل ۱</div>
          <div style="${hlFirst}">
            <div class="ltr" style="font-size:32px;line-height:1.64;font-weight:500;color:${fg};margin-bottom:${showSubtitles ? 18 : 8}px;">${enHtml}</div>
            <div style="font-size:24px;line-height:1.88;color:${subFg};opacity:${showSubtitles ? 1 : 0};max-height:${showSubtitles ? 220 : 0}px;overflow:hidden;">${DEMO_READER_PASSAGE.faFirst}</div>
          </div>
          <div style="margin-top:34px;opacity:${highlightSentence || audioActiveIdx >= 0 ? 0.52 : 0.9};">
            <div class="ltr" style="font-size:28px;line-height:1.62;font-weight:400;color:${fg};margin-bottom:${showSubtitles ? 14 : 0}px;">${DEMO_READER_PASSAGE.enSecond}</div>
            <div style="font-size:22px;line-height:1.85;color:${muted};opacity:${showSubtitles ? 1 : 0};">${DEMO_READER_PASSAGE.faSecond}</div>
          </div>
          ${audioBar}
        </div>
      </div>
      ${dictCard}
      ${dictPopup?.saved ? toastBanner('+۱ لغت به جعبه لایتنر اضافه شد ✓', dictPopup.toastP || 0) : ''}
      ${aiDrawer}
    </div>
  `;
}

/** Build the declarative 6-act 90s Master Trailer timeline (reusable by renderers & previews!) */
export function buildTrailerTimeline({ fps = 30, bpm = 120, beatDropSec = 10.0, plates = {}, frame = { width: 1680, height: 945, radius: 26 } } = {}) {
  const tl = createTimeline({ fps, bpm, beatDropSec });
  const cues = createAudioCueSheet();

  const pLib = pickPlate(plates, 'library-dark', 'home-dark');
  const pDetailTop = pickPlate(plates, 'book-detail-top', pLib);
  const pDetailScroll = pickPlate(plates, 'book-detail-scroll', pDetailTop);
  const pQuotes = pickPlate(plates, 'quotes-dark', pLib);
  const pLeader = pickPlate(plates, 'leaderboard-dark', pLib);
  const pDash = pickPlate(plates, 'dashboard-dark', pLib);

  const hook1 = 'آخرین بار کِی یه کتاب انگلیسی رو…';
  const hook2 = 'بدون سرگردونی بین دیکشنری و ترنسلیت';
  const hook3 = 'تا آخر خوندی؟';

  // --- Sound design score sheet (auto-sliced for --act/--from/--to!) ---
  cues.typePhrase(hook1, 0.45, 2.0, { charsPerTick: 2.0, amp: 0.12 });
  cues.typePhrase(hook2, 2.85, 1.85, { charsPerTick: 2.3, amp: 0.13 });
  cues.typePhrase(hook3, 5.05, 0.9, { charsPerTick: 1.8, amp: 0.15 });
  cues.whoosh(6.65, 0.55, 0.12);
  cues.impact(10.0, 0.28);

  cues.whooshDeep(10.0, 0.55, 0.14);
  cues.click(14.95, 0.25);
  cues.pageFlip(16.6, 0.17);
  cues.click(23.98, 0.26);

  cues.whoosh(25.0, 0.45, 0.12);
  cues.click(28.8, 0.22);
  cues.click(30.4, 0.20);
  cues.click(32.3, 0.26);
  cues.themeWave(32.3, 0.17);
  cues.pop(37.5, 0.24, 0.96);
  cues.pop(42.7, 0.26, 1.18);

  cues.whoosh(45.0, 0.44, 0.11);
  cues.click(52.14, 0.24);
  cues.typePhrase(DEMO_AI_CHAT_QA.question, 53.35, 2.2, { charsPerTick: 2.8, amp: 0.11 });
  cues.aiStream(55.6, 3.4, 0.08);

  cues.whooshDeep(62.0, 0.38, 0.14);
  cues.success(63.44, 0.20, 1.0);
  cues.success(65.0, 0.21, 1.12);
  cues.success(66.5, 0.22, 1.25);
  cues.whoosh(68.0, 0.35, 0.13);
  cues.pop(71.0, 0.18, 1.05);
  cues.whoosh(74.0, 0.38, 0.14);
  cues.shutter(76.16, 0.18);
  cues.shutter(78.08, 0.18);

  cues.pop(80.0, 0.24, 0.92);
  cues.pop(81.2, 0.25, 1.05);
  cues.pop(82.4, 0.27, 1.18);
  cues.whoosh(83.8, 0.65, 0.14);

  // ACT 1 — WARM PAPER HOOK (0–10s)
  tl.addScene({
    id: 'act-1-hook',
    label: 'قلاب و معرفی درد',
    style: 'Addx Studio — warm paper & organic typing',
    durationSec: 10,
    async render(s, { localSec: sec }) {
      const p1 = clamp01((sec - 0.35) / 2.15);
      const p2 = clamp01((sec - 2.75) / 1.95);
      const p3 = clamp01((sec - 4.95) / 1.05);
      const fadeQuestions = sec < 6.4 ? 1 : 1 - easeInOutCubic(clamp01((sec - 6.4) / 0.55));
      const logoIn = sec >= 6.8 ? springPreset(clamp01((sec - 6.8) / 0.95), 'appleCard') : 0;
      const logoOut = sec >= 9.3 ? easeInOutCubic(clamp01((sec - 9.3) / 0.7)) : 0;
      const spread = (1 - easeOutExpo(clamp01((sec - 6.8) / 1.1))) * 92;
      const bgOp = sec < 9.25 ? 1 : 1 - easeInOutCubic(clamp01((sec - 9.25) / 0.75));
      const flash = sec >= 9.8 ? clamp01(1 - Math.abs(sec - 10.0) / 0.22) * 0.58 : 0;
      const ringP = sec >= 6.95 ? clamp01((sec - 6.95) / 1.7) : 0;
      const drift = floatDrift(sec, 0.55, 26, 18);

      const titleHtml =
        fadeQuestions > 0.01
          ? `<div dir="rtl" style="opacity:${fadeQuestions.toFixed(3)};transform:translateY(${((1 - fadeQuestions) * -32).toFixed(1)}px);text-align:center;max-width:1320px;padding:0 60px;">
              <div style="font-size:50px;font-weight:700;color:#2f251b;line-height:1.5;margin-bottom:20px;">${typewriter(hook1, p1)}</div>
              ${p2 > 0 ? `<div style="font-size:40px;font-weight:500;color:#6d523a;line-height:1.55;margin-bottom:28px;">${typewriter(hook2, p2)}</div>` : ''}
              ${p3 > 0 ? `<div style="font-size:72px;font-weight:900;color:#875c27;">${typewriter(hook3, p3)}</div>` : ''}
            </div>`
          : logoIn > 0.005
            ? logoLockup({
                opacity: clamp01(logoIn) * (1 - logoOut),
                scale: (0.84 + 0.16 * logoIn) * (1 + logoOut * 0.14),
                spread,
                mode: 'light',
                subtitle: 'تمام ابزارهای مطالعه زبان اصلی، در یک صفحه زنده',
                subOpacity: clamp01((sec - 7.35) / 0.5),
                ringProgress: ringP,
              })
            : '';

      await s.eval(`
        window.BZ_API.setBg('radial-gradient(circle at ${(50 + drift.x * 0.14).toFixed(1)}% ${(42 + drift.y * 0.14).toFixed(1)}%, #fbf9f5 0%, #f1ece3 60%, #e3d9cc 100%)', ${bgOp.toFixed(3)});
        window.BZ_API.setGlow(0.32, ${drift.x.toFixed(1)}, ${drift.y.toFixed(1)});
        window.BZ_API.setBrowser({ opacity: 0 });
        window.BZ_API.setUI('');
        window.BZ_API.setTitle(${JSON.stringify(titleHtml)}, 1);
        window.BZ_API.setCaption('', 0);
        window.BZ_API.setKicker('', 0);
        window.BZ_API.setCursor({ opacity: 0 });
        window.BZ_API.setRipple(0, 0, 0);
        window.BZ_API.setBeatFlash(${flash.toFixed(3)});
      `);
    },
  });

  // ACT 2 — LIBRARY 3D ENTRANCE & BOOK DETAIL (10–25s)
  const act2Cursor = [
    { at: 10.6, x: 960, y: 740 },
    { at: 14.95, x: 1270, y: 470, click: true, arc: 70 },
    { at: 23.98, x: 1185, y: 485, click: true, arc: -48 },
  ];
  tl.addScene({
    id: 'act-2-library-detail',
    label: 'کتابخانه و دیتیل کتاب',
    style: 'LangEase — 3D tilt, floating covers & scroll zoom',
    durationSec: 15,
    async render(s, { t, globalSec }) {
      const isDetail = t >= 0.44;
      const lt = isDetail ? (t - 0.44) / 0.56 : t / 0.44;
      const pulse = beatPulse(globalSec, bpm, 0.008, beatDropSec);
      const cur = sampleCursorTrack(globalSec, act2Cursor, { defaultMode: 'dark' });

      if (!isDetail) {
        const cam = CAMERA_PRESETS.heroTilt(lt, { sec: globalSec, pulse });
        const cardPop = springPreset(clamp01((lt - 0.2) / 0.3), 'snappy');
        const capOp = lt < 0.14 ? easeOutCubic(lt / 0.14) : lt > 0.86 ? 1 - (lt - 0.86) / 0.14 : 1;
        const uiHtml = `
          <div style="position:absolute;left:56px;bottom:146px;">${bookCover3D({ asset: 'coverHp', width: 154, rotateDeg: -6, ty: (1 - cardPop) * 86 + Math.sin(lt * Math.PI * 2) * 6, opacity: cardPop * 0.97 })}</div>
          <div style="position:absolute;right:56px;bottom:146px;">${bookCover3D({ asset: 'coverAtomic', width: 166, rotateDeg: 5, ty: (1 - cardPop) * 76 - Math.sin(lt * Math.PI * 2) * 6, opacity: cardPop * 0.99 })}</div>
        `;
        await s.eval(`
          window.BZ_API.setBg('', 0);
          window.BZ_API.setGlow(0.95, ${(lt * 24).toFixed(1)}, 0);
          window.BZ_API.setTitle('', 0);
          window.BZ_API.setUI(${JSON.stringify(uiHtml)});
          window.BZ_API.setBrowser({ opacity: ${cam.opacity.toFixed(3)}, plate: ${JSON.stringify(pLib)}, scale: ${cam.scale.toFixed(4)}, rx: ${cam.rx.toFixed(2)}, ry: ${cam.ry.toFixed(2)}, tx: ${cam.tx.toFixed(1)}, ty: ${cam.ty.toFixed(1)} });
          window.BZ_API.setKicker('کتابخانه سطح‌بندی‌شده A1 تا C2', ${clamp01(capOp * 0.92).toFixed(3)}, true);
          window.BZ_API.setCaption('ورود ۲ ثانیه‌ای به کتابخانه — بدون ثبت‌نام اجباری', ${capOp.toFixed(3)}, ${((1 - capOp) * 14).toFixed(1)}, false);
          window.BZ_API.setCursor(${JSON.stringify({ x: cur.x, y: cur.y, opacity: cur.opacity, scale: cur.scale, tilt: cur.tilt, clicking: cur.clicking, mode: cur.mode })});
          window.BZ_API.setRipple(${cur.ripple ? cur.ripple.x : 0}, ${cur.ripple ? cur.ripple.y : 0}, ${cur.ripple ? cur.ripple.p.toFixed(3) : 0});
          window.BZ_API.setBeatFlash(${beatFlashEnvelope(globalSec - 10.0, 0.35, 0.3).toFixed(3)});
        `);
      } else {
        const useScrolled = lt >= 0.24 && lt <= 0.68;
        const zoomToCta = lt >= 0.72 ? springPreset(clamp01((lt - 0.72) / 0.25), 'gentle') : 0;
        const capOp = lt < 0.1 ? lt / 0.1 : lt > 0.92 ? (1 - lt) / 0.08 : 1;
        await s.eval(`
          window.BZ_API.setUI('');
          window.BZ_API.setBrowser({ opacity: ${easeOutExpo(clamp01(lt / 0.2)).toFixed(3)}, plate: ${JSON.stringify(useScrolled ? pDetailScroll : pDetailTop)}, scale: ${(0.97 + zoomToCta * 0.09 + pulse).toFixed(4)}, rx: ${((1 - easeOutExpo(clamp01(lt / 0.2))) * 5).toFixed(2)}, ry: ${lerp(-2.5, 1.5, lt).toFixed(2)}, innerScale: ${(1 + zoomToCta * 0.14).toFixed(4)}, innerX: 62, innerY: 44 });
          window.BZ_API.setKicker('صفحه جزئیات کتاب • Atomic Habits', ${capOp.toFixed(3)}, true);
          window.BZ_API.setCaption(${JSON.stringify(lt < 0.52 ? 'سطح CEFR، معرفی، امتیاز و فهرست فصل‌ها' : 'یک کلیک تا شروع مطالعه دوزبانه')}, ${capOp.toFixed(3)}, ${((1 - capOp) * 14).toFixed(1)}, false);
          window.BZ_API.setCursor(${JSON.stringify({ x: cur.x, y: cur.y, opacity: 1, scale: cur.scale, tilt: cur.tilt, clicking: cur.clicking, mode: 'dark' })});
          window.BZ_API.setRipple(${cur.ripple ? cur.ripple.x : 0}, ${cur.ripple ? cur.ripple.y : 0}, ${cur.ripple ? cur.ripple.p.toFixed(3) : 0});
          window.BZ_API.setBeatFlash(0);
        `);
      }
    },
  });

  // ACT 3 — BILINGUAL READER + LIGHT→DARK BRONZE WAVE + DICTIONARY (25–45s)
  const act3Cursor = [
    { at: 25.0, x: 1185, y: 485, mode: 'light' },
    { at: 28.8, x: 472, y: 103, click: true, arc: -36, mode: 'light' },
    { at: 32.3, x: 356, y: 103, click: true, arc: 18, mode: 'light' },
    { at: 37.5, x: 1072, y: 392, click: true, arc: -40, mode: 'dark' },
    { at: 42.7, x: 775, y: 616, click: true, arc: 34, mode: 'dark' },
  ];
  tl.addScene({
    id: 'act-3-bilingual-theme-dict',
    label: 'دوزبانه + موج لایت→دارک + دیکشنری',
    style: 'Apple keynote focus — circular bronze wavefront',
    durationSec: 20,
    async render(s, { t, i, globalSec }) {
      const darkWaveP = clamp01((t - 0.37) / 0.16);
      const isDarkNow = darkWaveP > 0.55;
      const showSub = !(t >= 0.19 && t <= 0.27);
      const highlightOn = t >= 0.08 && t < 0.56;
      const dictOpen = t >= 0.62;
      const dictP = dictOpen ? springPreset(clamp01((t - 0.62) / 0.12), 'snappy') : 0;
      const dictSaved = t >= 0.89;
      const toastP = dictSaved ? springPreset(clamp01((t - 0.89) / 0.07), 'snappy') : 0;
      const btnScale = dictSaved && t < 0.935 ? 1 + Math.sin(((t - 0.89) / 0.045) * Math.PI) * 0.09 : 1;
      const cur = sampleCursorTrack(globalSec, act3Cursor, { defaultMode: isDarkNow ? 'dark' : 'light' });

      const camZoom = t >= 0.6 ? 1 + springPreset(clamp01((t - 0.6) / 0.22), 'gentle') * 0.045 : 1;
      const ry = Math.sin(t * Math.PI * 1.4) * 2.2;
      const wavePct = easeInOutCubic(darkWaveP) * 155;
      const ring =
        darkWaveP > 0.01 && darkWaveP < 0.98
          ? `<div style="position:absolute;left:13.5%;top:4%;width:${(wavePct * 23).toFixed(0)}px;height:${(wavePct * 23).toFixed(0)}px;transform:translate(-50%,-50%);border-radius:50%;border:3px solid rgba(213,168,100,${((1 - darkWaveP) * 0.85).toFixed(3)});box-shadow:0 0 42px rgba(213,168,100,${((1 - darkWaveP) * 0.45).toFixed(3)});pointer-events:none;z-index:30;"></div>`
          : '';

      const stageHtml = `
        <div style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;perspective:1850px;">
          <div style="position:relative;width:${frame.width}px;height:${frame.height}px;border-radius:${frame.radius}px;overflow:hidden;border:1px solid rgba(205,184,154,0.3);box-shadow:0 42px 110px rgba(0,0,0,0.62);transform:scale(${camZoom.toFixed(4)}) rotateY(${ry.toFixed(2)}deg);">
            ${buildReaderStage({ dark: false, highlightSentence: highlightOn, showSubtitles: showSub, hoverSub: t >= 0.16 && t <= 0.29, hoverTheme: t >= 0.32 && t <= 0.41, themeNote: 'حالت روز' })}
            <div style="position:absolute;inset:0;clip-path:${circleWaveClip(darkWaveP, 13.5, 4)};">
              ${buildReaderStage({ dark: true, highlightSentence: highlightOn, showSubtitles: showSub, hoverSub: t >= 0.16 && t <= 0.29, hoverTheme: t >= 0.32 && t <= 0.41, themeNote: 'حالت شب', dictPopup: dictOpen ? { scale: 0.88 + 0.12 * dictP, opacity: clamp01(dictP), saved: dictSaved, btnScale, toastP } : null })}
            </div>
            ${ring}
          </div>
        </div>
      `;

      const capText = t < 0.34 ? 'زیرنویس فارسی روان — هر وقت بخوای خاموش و روشن' : t < 0.6 ? 'چهار تم حرفه‌ای: تبدیل نرم حالت روز به شب' : 'معنی، تلفظ و ذخیره لغت با یک کلیک وسط متن';
      await s.eval(`
        window.BZ_API.setBg(${JSON.stringify(isDarkNow ? '#120e0b' : '#ebe4d9')}, 0.18);
        window.BZ_API.setGlow(0.92, 0, 0);
        window.BZ_API.setBrowser({ opacity: 0 });
        window.BZ_API.setTitle('', 0);
        window.BZ_API.setUI(${JSON.stringify(stageHtml)});
        window.BZ_API.setKicker(${JSON.stringify(t < 0.6 ? 'کتاب‌خوان دوزبانه بوکزی' : 'دیکشنری آفلاین ۵۰ هزار لغتی')}, 0.92, true);
        window.BZ_API.setCaption(${JSON.stringify(capText)}, 1, 0, false);
        window.BZ_API.setCursor(${JSON.stringify({ x: cur.x, y: cur.y, opacity: 1, scale: cur.scale, tilt: cur.tilt, clicking: cur.clicking, mode: isDarkNow ? 'dark' : 'light' })});
        window.BZ_API.setRipple(${cur.ripple ? cur.ripple.x : 0}, ${cur.ripple ? cur.ripple.y : 0}, ${cur.ripple ? cur.ripple.p.toFixed(3) : 0});
      `);
      if (Math.abs(t - 0.92) < 0.5 / (20 * fps) && i > 0) {
        await s.saveThumb();
        console.log('   ★ Saved peak thumbnail!');
      }
    },
  });

  // ACT 4 — SYNCED AUDIO KARAOKE + AI ASSISTANT (45–62s)
  const wordsCount = DEMO_READER_PASSAGE.enWords.split(' ').length;
  const act4Cursor = [
    { at: 49.0, x: 960, y: 540 },
    { at: 52.14, x: 222, y: 103, click: true, arc: -34 },
    { at: 56.0, x: 340, y: 260, arc: 20 },
  ];
  tl.addScene({
    id: 'act-4-audio-ai',
    label: 'صوت ۴ گوینده و هوش مصنوعی صفحه',
    style: 'Karaoke highlight + live streamed AI drawer',
    durationSec: 17,
    async render(s, { t, globalSec }) {
      const showAi = t >= 0.42;
      const audioP = clamp01(t / 0.41);
      const activeWordIdx = showAi ? -1 : Math.floor(audioP * Math.min(18, wordsCount));
      const aiSlideP = showAi ? springPreset(clamp01((t - 0.42) / 0.14), 'appleCard') : 0;
      const cur = sampleCursorTrack(globalSec, act4Cursor, { defaultMode: 'dark' });

      const stageHtml = `
        <div style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;perspective:1850px;">
          <div style="position:relative;width:${frame.width}px;height:${frame.height}px;border-radius:${frame.radius}px;overflow:hidden;border:1px solid rgba(205,184,154,0.28);box-shadow:0 42px 110px rgba(0,0,0,0.62);transform:scale(${(1.01 + (showAi ? 0 : 0.025 * Math.sin(t * Math.PI))).toFixed(4)}) rotateX(${(1.4 * Math.sin(t * Math.PI)).toFixed(2)}deg);">
            ${buildReaderStage({
              dark: true,
              showSubtitles: true,
              audioActiveIdx: activeWordIdx,
              audioProgress: audioP,
              hoverAi: t >= 0.36 && t <= 0.44,
              themeNote: 'حالت شب',
              aiPanel: showAi ? { tx: (1 - aiSlideP) * -495, opacity: clamp01(aiSlideP), qProg: clamp01((t - 0.49) / 0.15), aProg: clamp01((t - 0.67) / 0.29), pulse: 0.5 + 0.5 * Math.sin(t * 24) } : null,
            })}
          </div>
        </div>
      `;
      await s.eval(`
        window.BZ_API.setUI(${JSON.stringify(stageHtml)});
        window.BZ_API.setKicker(${JSON.stringify(!showAi ? 'صوت طبیعی هماهنگ با متن' : 'هوش مصنوعی متصل به صفحه')}, 0.92, true);
        window.BZ_API.setCaption(${JSON.stringify(!showAi ? '۴ گوینده طبیعی با رنگ‌شدن زنده کلمات هنگام پخش' : 'دستیار هوش مصنوعی مسلط به متن همان صفحه — پاسخ فوری به فارسی')}, 1, 0, false);
        window.BZ_API.setCursor(${JSON.stringify({ x: cur.x, y: cur.y, opacity: cur.opacity, scale: cur.scale, tilt: cur.tilt, clicking: cur.clicking, mode: 'dark' })});
        window.BZ_API.setRipple(${cur.ripple ? cur.ripple.x : 0}, ${cur.ripple ? cur.ripple.y : 0}, ${cur.ripple ? cur.ripple.p.toFixed(3) : 0});
      `);
    },
  });

  // ACT 5 — RAPID BEAT CUTS (62–80s)
  const gameCursor = [
    { at: 62.1, x: 1120, y: 740 },
    { at: 63.44, x: 760, y: 458, click: true, arc: -24 },
    { at: 65.0, x: 760, y: 562, click: true, arc: 18 },
    { at: 66.5, x: 760, y: 666, click: true, arc: -18 },
  ];
  tl.addScene({
    id: 'act-5-games-gamification-quote',
    label: 'بازی لغت، لیدربورد و استودیوی نقل‌قول',
    style: 'LangEase rapid beat cuts (120 BPM)',
    durationSec: 18,
    async render(s, { localSec, globalSec }) {
      const seg = localSec < 6 ? 0 : localSec < 12 ? 1 : 2;
      const st = (localSec % 6) / 6;
      const pulse = beatPulse(globalSec, bpm, 0.012, beatDropSec);
      const cutFlash = beatFlashEnvelope(localSec % 6, 0.28, 0.3);

      if (seg === 0) {
        const enter = springPreset(clamp01(st / 0.22), 'snappy');
        const m1 = st >= 0.24; const m2 = st >= 0.5; const m3 = st >= 0.75;
        const xpTotal = (m1 ? 15 : 0) + (m2 ? 15 : 0) + (m3 ? 15 : 0);
        const cur = sampleCursorTrack(globalSec, gameCursor, { defaultMode: 'dark' });
        const pairs = [['compounding', 'اثر مرکب', m1, st - 0.24], ['trajectory', 'مسیر حرکت', m2, st - 0.5], ['resilient', 'تاب‌آور', m3, st - 0.75]];
        const uiHtml = `
          <div style="position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:22px;transform:scale(${(0.92 + 0.08 * enter + pulse).toFixed(4)});opacity:${clamp01(enter).toFixed(3)};">
            <div style="display:flex;align-items:center;gap:22px;margin-bottom:6px;">
              <span style="font-size:38px;font-weight:900;color:#faf6f0;">۶ بازی تعاملی برای تثبیت لغات کتاب</span>
              ${xpTotal > 0 ? `<span style="font-size:22px;font-weight:900;color:#82d69f;background:rgba(78,138,98,0.22);border:1px solid rgba(104,182,132,0.5);padding:6px 16px;border-radius:12px;">+${faNum(xpTotal)} XP</span>` : ''}
            </div>
            <div style="display:grid;grid-template-columns:360px 360px;gap:18px 44px;">
              ${pairs.map(([en, fa, ok, age]) => {
                const popSc = ok && age >= 0 && age < 0.16 ? 1 + Math.sin((age / 0.16) * Math.PI) * 0.06 : 1;
                return `<div class="ltr" style="padding:26px 28px;border-radius:20px;font-size:28px;font-weight:700;text-align:center;transform:scale(${popSc.toFixed(3)});background:${ok ? 'rgba(78,138,98,0.28)' : 'rgba(35,29,24,0.95)'};border:1.5px solid ${ok ? '#68b684' : 'rgba(205,184,154,0.26)'};color:${ok ? '#eefaf2' : '#ece6db'};box-shadow:0 20px 50px rgba(0,0,0,0.42);">${en}</div>
                <div style="padding:26px 28px;border-radius:20px;font-size:26px;font-weight:700;text-align:center;transform:scale(${popSc.toFixed(3)});background:${ok ? 'rgba(78,138,98,0.28)' : 'rgba(35,29,24,0.95)'};border:1.5px solid ${ok ? '#68b684' : 'rgba(205,184,154,0.26)'};color:${ok ? '#eefaf2' : '#d8b989'};box-shadow:0 20px 50px rgba(0,0,0,0.42);">${fa}${ok ? '  ✓' : ''}</div>`;
              }).join('')}
            </div>
            <div style="font-size:19px;color:#cdb89a;font-weight:600;margin-top:8px;">لایتنر ۷ جعبه مهربان · مرور هوشمند · ۴۵ لغت آماده</div>
          </div>
        `;
        await s.eval(`
          window.BZ_API.setBrowser({ opacity: 0 });
          window.BZ_API.setUI(${JSON.stringify(uiHtml)});
          window.BZ_API.setKicker('بازی تطبیق سریع • واژگان', 0.9, true);
          window.BZ_API.setCaption('یادگیری لغات خودِ کتاب — بدون تکرار خسته‌کننده', 1, 0, false);
          window.BZ_API.setCursor(${JSON.stringify({ x: cur.x, y: cur.y, opacity: cur.opacity, scale: cur.scale, tilt: cur.tilt, clicking: cur.clicking, mode: 'dark' })});
          window.BZ_API.setRipple(${cur.ripple ? cur.ripple.x : 0}, ${cur.ripple ? cur.ripple.y : 0}, ${cur.ripple ? cur.ripple.p.toFixed(3) : 0});
          window.BZ_API.setBeatFlash(${cutFlash.toFixed(3)});
        `);
      } else if (seg === 1) {
        const enter = springPreset(clamp01(st / 0.24), 'appleCard');
        const countP = clamp01((st - 0.08) / 0.52);
        const rankLift = springPreset(clamp01((st - 0.42) / 0.24), 'snappy');
        const heatShown = Math.floor(clamp01((st - 0.1) / 0.55) * 28);
        const heatCells = Array.from({ length: 28 }).map((_, d) => `<span style="width:26px;height:26px;border-radius:7px;background:${d < heatShown ? ['#2c251f', '#5c462d', '#9e7849', '#d1a462'][(d * 7) % 4] : '#211c17'};display:block;"></span>`).join('');
        const uiHtml = `
          <div style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;gap:40px;padding:0 90px;transform:scale(${(0.95 + 0.05 * enter + pulse).toFixed(4)});opacity:${clamp01(enter).toFixed(3)};">
            <div class="bz-card" style="width:620px;padding:34px 36px;transform:rotateY(6deg);">
              <div style="display:flex;align-items:center;gap:20px;margin-bottom:24px;">
                <div style="width:74px;height:74px;border-radius:22px;background:linear-gradient(135deg,#d1a462,#8a6847);display:flex;align-items:center;justify-content:center;font-size:32px;font-weight:900;color:#1a140f;">ع</div>
                <div><div style="font-size:28px;font-weight:800;color:#faf6f0;">${DEMO_USER.name}</div><div style="font-size:17px;color:#cdb89a;font-weight:600;">سطح ${faNum(DEMO_USER.level)} · ${DEMO_USER.levelTitle}</div></div>
              </div>
              <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:14px;margin-bottom:24px;">
                <div style="padding:16px;border-radius:16px;background:rgba(202,158,93,0.12);border:1px solid rgba(202,158,93,0.22);text-align:center;"><div style="font-size:30px;font-weight:900;color:#dfcaa7;">${counterRoll(DEMO_USER.streakDays, countP)}</div><div style="font-size:14px;color:#b8ad9f;">روز پیوسته</div></div>
                <div style="padding:16px;border-radius:16px;background:rgba(255,250,240,0.04);border:1px solid rgba(205,184,154,0.14);text-align:center;"><div style="font-size:30px;font-weight:900;color:#faf6f0;">${counterRoll(3420, countP, { comma: true })}</div><div style="font-size:14px;color:#b8ad9f;">امتیاز XP</div></div>
                <div style="padding:16px;border-radius:16px;background:rgba(255,250,240,0.04);border:1px solid rgba(205,184,154,0.14);text-align:center;"><div style="font-size:30px;font-weight:900;color:#faf6f0;">${counterRoll(DEMO_USER.pagesRead, countP)}</div><div style="font-size:14px;color:#b8ad9f;">صفحه خوانده</div></div>
              </div>
              <div style="font-size:15px;color:#b8ad9f;margin-bottom:12px;">تقویم فعالیت شمسی (ثبات ${faNum(DEMO_USER.consistencyScore)}٪)</div>
              <div style="display:grid;grid-template-columns:repeat(14,1fr);gap:7px;">${heatCells}</div>
            </div>
            <div class="bz-card" style="width:580px;padding:30px 32px;transform:rotateY(-6deg);">
              <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:18px;"><span style="font-size:24px;font-weight:800;color:#faf6f0;">جدول رتبه‌بندی هفتگی</span><span style="font-size:14px;color:#d1a462;font-weight:700;">۴۱۸ کتاب‌خوان فعال</span></div>
              <div style="display:flex;flex-direction:column;gap:12px;">
                ${DEMO_LEADERBOARD.entries.slice(0, 5).map((e) => `<div style="display:flex;align-items:center;justify-content:space-between;padding:13px 18px;border-radius:15px;transform:translateY(${(e.isCurrentUser ? (1 - rankLift) * 28 : 0).toFixed(1)}px);background:${e.isCurrentUser ? 'rgba(202,158,93,0.22)' : 'rgba(255,250,240,0.04)'};border:1px solid ${e.isCurrentUser ? 'rgba(202,158,93,0.58)' : 'rgba(205,184,154,0.12)'};"><div style="display:flex;align-items:center;gap:14px;"><span style="width:28px;font-size:19px;font-weight:900;color:${e.rank <= 3 ? '#dfcaa7' : '#9a8e7f'};">#${e.rank}</span><div style="width:38px;height:38px;border-radius:12px;background:${e.isCurrentUser ? '#ca9e5d' : '#3a3027'};color:${e.isCurrentUser ? '#17120c' : '#ece6db'};display:flex;align-items:center;justify-content:center;font-weight:800;">${e.avatar}</div><div><div style="font-size:18px;font-weight:700;color:#faf6f0;">${e.name}</div><div style="font-size:13px;color:#a89c8e;">سطح ${faNum(e.level)} · ${e.levelTitle}</div></div></div><div style="text-align:left;"><div style="font-size:18px;font-weight:800;color:#dfcaa7;">${e.xpGained} XP</div>${e.isCurrentUser ? '<div style="font-size:12px;color:#7ed19a;font-weight:700;">▲ صعود ۲ رتبه</div>' : ''}</div></div>`).join('')}
              </div>
            </div>
          </div>
        `;
        await s.eval(`
          window.BZ_API.setBrowser({ opacity: 0.14, plate: ${JSON.stringify(st < 0.5 ? pDash : pLeader)}, scale: 1.06 });
          window.BZ_API.setUI(${JSON.stringify(uiHtml)});
          window.BZ_API.setKicker('موتور عادت‌سازی و رقابت روزانه', 0.9, true);
          window.BZ_API.setCaption('استریک، لیدربورد ۵ دوره‌ای، آمار شمسی و ۲۲ دستاورد', 1, 0, false);
          window.BZ_API.setCursor({ opacity: 0 });
          window.BZ_API.setRipple(0, 0, 0);
          window.BZ_API.setBeatFlash(${cutFlash.toFixed(3)});
        `);
      } else {
        const enter = springPreset(clamp01(st / 0.24), 'appleCard');
        const qTheme = st < 0.36 ? 0 : st < 0.68 ? 1 : 2;
        const themes = [
          { bg: 'linear-gradient(155deg,#faf7f1,#ece3d3)', fg: '#2b2218', sub: '#6d523a', border: 'rgba(135,92,39,0.28)', label: 'کاغذ کرم کلاسیک', dot: '#ece3d3' },
          { bg: 'linear-gradient(155deg,#241c15,#120e0b)', fg: '#f6efe4', sub: '#d1a462', border: 'rgba(209,164,98,0.45)', label: 'شبِ لوکس بوکزی', dot: '#1e1711' },
          { bg: 'linear-gradient(155deg,#dfd0b8,#ccb595)', fg: '#2a1f14', sub: '#5c4228', border: 'rgba(92,66,40,0.34)', label: 'سپیا عتیقه', dot: '#d2bd9e' },
        ];
        const th = themes[qTheme];
        const uiHtml = `
          <div style="position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:28px;perspective:1600px;">
            <div style="width:760px;padding:56px 54px;border-radius:30px;background:${th.bg};color:${th.fg};border:1.5px solid ${th.border};box-shadow:0 48px 120px rgba(0,0,0,0.62);transform:scale(${(0.86 + 0.14 * enter + pulse).toFixed(4)}) rotateX(5deg) rotateY(${lerp(-12, 10, st).toFixed(2)}deg);">
              <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:34px;">
                <div style="display:flex;align-items:center;gap:12px;"><img data-bz-asset="icon" src="" style="width:42px;height:42px;border-radius:11px;display:block;" alt="" /><span style="font-size:20px;font-weight:800;color:${th.sub};">بوکزی</span></div>
                <span style="font-size:15px;font-weight:600;color:${th.sub};opacity:0.86;">${th.label} · استوری</span>
              </div>
              <div class="ltr" style="font-size:32px;font-weight:700;line-height:1.55;margin-bottom:26px;">“${DEMO_QUOTE.en}”</div>
              <div style="font-size:27px;font-weight:600;line-height:1.78;color:${th.sub};margin-bottom:34px;">${DEMO_QUOTE.fa}</div>
              <div class="ltr" style="display:flex;align-items:center;justify-content:space-between;padding-top:20px;border-top:1px solid ${th.border};font-size:16px;font-weight:600;opacity:0.8;"><span>${DEMO_QUOTE.book} — ${DEMO_QUOTE.author}</span><span>bookzi.ir</span></div>
            </div>
            <div style="display:flex;align-items:center;gap:14px;">${themes.map((item, idx) => `<span style="width:${idx === qTheme ? 28 : 14}px;height:14px;border-radius:99px;background:${item.dot};border:2px solid ${idx === qTheme ? '#d5a864' : 'rgba(205,184,154,0.35)'};"></span>`).join('')}</div>
          </div>
        `;
        await s.eval(`
          window.BZ_API.setBrowser({ opacity: 0.16, plate: ${JSON.stringify(pQuotes)}, scale: 1.05 });
          window.BZ_API.setUI(${JSON.stringify(uiHtml)});
          window.BZ_API.setKicker('استودیوی کارت نقل‌قول', 0.9, true);
          window.BZ_API.setCaption('ساخت کارت دوزبانه آماده استوری در ۲ کلیک', 1, 0, false);
          window.BZ_API.setBeatFlash(${cutFlash.toFixed(3)});
        `);
      }
    },
  });

  // ACT 6 — KINETIC TRI-WORD FINALE & OUTRO (80–90s)
  tl.addScene({
    id: 'act-6-outro',
    label: 'بخوان. بشنو. مسلط شو.',
    style: 'Beat-locked kinetic finale → Bookzi logo',
    durationSec: 10,
    async render(s, { localSec: lt }) {
      const isOutro = lt >= 4.0;
      const html = !isOutro
        ? triWordFinale(['بخوان.', 'بشنو.', 'مسلط شو.'], lt, {
            fadeOut: lt >= 3.4 ? 1 - easeInOutCubic((lt - 3.4) / 0.6) : 1,
          })
        : logoLockup({
            opacity: clamp01((lt - 4.0) / 0.75) * (lt >= 8.7 ? 1 - easeInOutCubic((lt - 8.7) / 1.3) : 1),
            scale: 0.88 + 0.12 * springPreset(clamp01((lt - 4.0) / 0.9), 'appleCard'),
            spread: (1 - easeOutExpo(clamp01((lt - 4.0) / 1.1))) * 60,
            mode: 'dark',
            subtitle: 'کتاب‌های انگلیسی، با زیرنویس فارسی',
            url: 'bookzi.ir',
          });

      await s.eval(`
        window.BZ_API.setBg('radial-gradient(circle at 50% 42%, #2a2118 0%, #14100c 58%, #0b0806 100%)', 1);
        window.BZ_API.setBrowser({ opacity: 0 });
        window.BZ_API.setUI('');
        window.BZ_API.setKicker('', 0);
        window.BZ_API.setCaption('', 0);
        window.BZ_API.setCursor({ opacity: 0 });
        window.BZ_API.setBeatFlash(0);
        window.BZ_API.setTitle(${JSON.stringify(html)}, 1);
      `);
    },
  });

  return { timeline: tl, cues };
}

export default async function runTrailer90s(opts = {}) {
  const aspect = opts.aspect || '16:9';
  const quality = opts.quality || 'hd';
  const mood = opts.mood || 'trailer';
  const rangeAct = opts.act ?? null;
  const fromSec = opts.fromSec ?? null;
  const toSec = opts.toSec ?? null;

  const s = await createCompositor('01-trailer-90s', {
    recapture: Boolean(opts.recapture),
    aspect,
    quality,
    fps: opts.fps || null,
    energy: mood,
    beatDropSec: 10.0,
    bpm: 120,
    stems: Boolean(opts.stems),
    suffix: rangeAct ? `act${rangeAct}` : '',
  });

  const { timeline, cues } = buildTrailerTimeline({
    fps: s.fps,
    bpm: 120,
    beatDropSec: 10.0,
    plates: s.plates,
    frame: s.profile.stageFrame,
  });

  const range = timeline.resolveFrameRange({ fromSec, toSec, act: rangeAct });
  console.log(`\n🎬 Rendering Bookzi 90s Master Trailer v3.0 [${aspect} · ${quality} · ${s.fps}fps]`);
  console.log(`   Range: ${range.startSec.toFixed(1)}s → ${range.endSec.toFixed(1)}s (${range.frameCount} frames)\n`);

  s.pushSfxEvents(cues.sorted(range.startSec, range.endSec));

  for (let f = range.startFrame; f < range.endFrame; f++) {
    const globalSec = f / s.fps;
    const hit = timeline.at(globalSec);
    if (hit) {
      await hit.scene.render(s, {
        t: hit.t,
        i: f - range.startFrame,
        localSec: hit.localSec,
        globalSec,
      });
    }
    await s.frame();
  }

  const result = await s.finish();
  console.log(`\n✅ Ready: ${result.outVideo} (${result.resolution} @ ${result.fps}fps · ${result.duration.toFixed(1)}s · ${result.sizeMB} MB)\n`);
  return result;
}
