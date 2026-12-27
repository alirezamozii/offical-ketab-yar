/**
 * Bookzi — Flagship 90-Second Master Trailer (v2.0)
 *
 * Hybrid Direction:
 *   • Addx Studio warmth, warm paper hook, organic typewriter & pitch-varied SFX
 *   • LangEase 120 BPM kinetic rhythm, 3D perspective tilts & isolated UI cards
 *   • Apple keynote clarity, live Light→Dark circular wave & zero-jitter springs
 *
 * Total duration: 90.0s (2700 frames @ 30fps, 1920×1080)
 *
 * Run:
 *   node video-studio/run.mjs 01-trailer-90s
 *   node video-studio/run.mjs 01-trailer-90s --recapture
 */

import {
  createCompositor,
  clamp01,
  lerp,
  easeInOutCubic,
  easeOutCubic,
  easeOutExpo,
  springEase,
  bezierPoint,
  FPS,
} from '../engine.mjs';
import {
  DEMO_USER,
  DEMO_LEADERBOARD,
  DEMO_AI_CHAT_QA,
  DEMO_READER_PASSAGE,
  DEMO_QUOTE,
} from '../config/mock-data.mjs';

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Typewriter reveal helper returning visible substring + blinking caret */
function typed(text, p, showCaret = true) {
  const n = Math.floor(clamp01(p) * text.length);
  const caret = showCaret && p < 1.0 ? `<span style="display:inline-block;width:3px;height:0.92em;background:#875c27;vertical-align:middle;margin-right:6px;border-radius:2px;"></span>` : '';
  return esc(text.slice(0, n)) + caret;
}

/** Graceful helper to choose best available plate */
function pickPlate(plates, primary, fallback = '') {
  if (plates[primary]) return primary;
  if (fallback && plates[fallback]) return fallback;
  return Object.keys(plates)[0] || '';
}

/** Subtle fallback backdrop card for the browser frame if live plate is unavailable */
function buildReaderMockOverlay({ dark = true, highlightSentence = false, showSubtitles = true, audioActiveIdx = -1, dictPopup = null, aiPanel = null, themeNote = '' }) {
  const bg = dark ? '#16120f' : '#f4efe6';
  const cardBg = dark ? '#1e1915' : '#fbf8f2';
  const fg = dark ? '#ece6db' : '#2d241b';
  const subFg = dark ? '#c2b6a4' : '#5e5042';
  const muted = dark ? '#9a8e7f' : '#7b6c5c';
  const border = dark ? 'rgba(205,184,154,0.22)' : 'rgba(135,92,39,0.20)';
  const accent = dark ? '#d1a462' : '#875c27';

  const words = DEMO_READER_PASSAGE.enWords.split(' ');
  const enHtml = words.map((w, idx) => {
    const clean = w.replace(/[^a-zA-Z]/g, '').toLowerCase();
    const isKaraoke = idx === audioActiveIdx;
    const isDictTarget = dictPopup && clean === 'compound' && idx === 3;
    const bgChip = isKaraoke
      ? `background:rgba(202,158,93,0.34);color:${dark ? '#fff7e8' : '#2a1d0f'};box-shadow:0 0 0 4px rgba(202,158,93,0.22);border-radius:6px;padding:0 3px;`
      : isDictTarget
        ? `background:rgba(202,158,93,0.28);border-bottom:2.5px solid ${accent};border-radius:4px;padding:0 2px;`
        : '';
    return `<span style="${bgChip}">${esc(w)}</span>`;
  }).join(' ');

  const hlFirst = highlightSentence
    ? `background:${dark ? 'rgba(184,149,106,0.16)' : 'rgba(184,149,106,0.18)'};border-radius:14px;padding:16px 20px;margin:-16px -20px;box-shadow:inset 0 0 0 1px rgba(184,149,106,0.38);`
    : '';

  const waveBars = audioActiveIdx >= 0
    ? `<div style="display:flex;align-items:center;gap:6px;margin-top:24px;height:28px;">
        ${Array.from({ length: 18 }).map((_, i) => {
          const h = 8 + Math.round(Math.abs(Math.sin(audioActiveIdx * 0.8 + i * 0.55)) * 20);
          return `<span style="width:4px;height:${h}px;border-radius:99px;background:linear-gradient(to top,${accent},#e7d2b0);opacity:${0.55 + 0.45 * Math.abs(Math.cos(i * 0.4 + audioActiveIdx))};"></span>`;
        }).join('')}
        <span style="font-size:15px;font-weight:600;color:${accent};margin-right:12px;">پخش صوت طبیعی • ۱.۲۵×</span>
      </div>`
    : '';

  const dictCard = dictPopup ? `
    <div style="position:absolute;left:50%;top:50%;transform:translate(-50%,-42%) scale(${dictPopup.scale.toFixed(3)});opacity:${dictPopup.opacity.toFixed(3)};width:520px;padding:28px 30px;border-radius:24px;background:${dark ? 'linear-gradient(155deg,#2a231c,#1c1712)' : 'linear-gradient(155deg,#fffdfa,#f3ede3)'};border:1px solid ${border};box-shadow:0 36px 90px rgba(0,0,0,0.52);z-index:20;">
      <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:14px;">
        <div class="ltr" style="display:flex;align-items:baseline;gap:12px;">
          <span style="font-size:34px;font-weight:800;color:${fg};letter-spacing:-0.02em;">compound</span>
          <span style="font-size:17px;color:${muted};">${DEMO_READER_PASSAGE.focusWord.ipa}</span>
        </div>
        <span style="font-size:15px;font-weight:700;color:${accent};background:${dark ? 'rgba(202,158,93,0.16)' : 'rgba(135,92,39,0.12)'};padding:5px 12px;border-radius:9px;">B2</span>
      </div>
      <div style="font-size:25px;font-weight:700;color:${accent};margin-bottom:10px;">${DEMO_READER_PASSAGE.focusWord.meaning}</div>
      <div class="ltr" style="font-size:16px;color:${muted};margin-bottom:18px;line-height:1.5;">${DEMO_READER_PASSAGE.focusWord.example}</div>
      <div style="display:flex;align-items:center;justify-content:space-between;padding-top:14px;border-top:1px solid ${border};">
        <span class="ltr" style="font-size:14px;color:${muted};">accumulate · multiply · layered</span>
        <div style="padding:10px 22px;border-radius:12px;font-size:16px;font-weight:700;background:${dictPopup.saved ? '#4e8a62' : accent};color:${dictPopup.saved ? '#faf6f0' : (dark ? '#18120c' : '#fdfaf5')};box-shadow:0 8px 20px rgba(0,0,0,0.2);">
          ${dictPopup.saved ? 'ذخیره شد ✓' : 'ذخیره لغت'}
        </div>
      </div>
    </div>` : '';

  const aiDrawer = aiPanel ? `
    <div style="position:absolute;top:76px;bottom:28px;left:28px;width:440px;transform:translateX(${aiPanel.tx.toFixed(1)}px);opacity:${aiPanel.opacity.toFixed(3)};border-radius:22px;background:${dark ? 'linear-gradient(170deg,#251f19,#17130f)' : 'linear-gradient(170deg,#fffdf9,#f3ede2)'};border:1px solid ${border};box-shadow:0 28px 70px rgba(0,0,0,0.48);padding:24px;display:flex;flex-direction:column;gap:16px;z-index:25;">
      <div style="display:flex;align-items:center;justify-content:space-between;padding-bottom:12px;border-bottom:1px solid ${border};">
        <span style="font-size:19px;font-weight:800;color:${fg};">دستیار هوشمندِ صفحه</span>
        <span style="font-size:13px;color:${accent};font-weight:600;">متصل به فصل ۱</span>
      </div>
      <div style="align-self:flex-start;max-width:92%;padding:13px 16px;border-radius:16px;background:${dark ? 'rgba(202,158,93,0.16)' : 'rgba(135,92,39,0.11)'};border:1px solid ${border};font-size:16px;font-weight:600;color:${fg};line-height:1.6;">
        ${typed(DEMO_AI_CHAT_QA.question, aiPanel.qProg, aiPanel.qProg < 1)}
      </div>
      ${aiPanel.aProg > 0 ? `
      <div style="align-self:flex-end;max-width:96%;padding:16px 18px;border-radius:16px;background:${dark ? '#2f2821' : '#ffffff'};border:1px solid ${border};font-size:16px;color:${subFg};line-height:1.85;box-shadow:0 8px 24px rgba(0,0,0,0.12);">
        ${typed(DEMO_AI_CHAT_QA.answer, aiPanel.aProg, aiPanel.aProg < 1)}
      </div>` : ''}
      <div style="margin-top:auto;padding:12px 16px;border-radius:14px;border:1px solid ${border};font-size:14px;color:${muted};">سؤالت درباره این صفحه را بپرس…</div>
    </div>` : '';

  return `
    <div style="position:absolute;inset:0;background:${bg};color:${fg};overflow:hidden;font-family:'BookziVazir',system-ui,sans-serif;">
      <!-- Clean Reader Top Bar -->
      <div style="height:68px;padding:0 36px;display:flex;align-items:center;justify-content:space-between;border-bottom:1px solid ${border};background:${cardBg};">
        <div style="display:flex;align-items:center;gap:18px;">
          <span style="font-size:18px;font-weight:800;color:${fg};">${DEMO_READER_PASSAGE.bookTitleFa}</span>
          <span style="font-size:14px;color:${muted};">${DEMO_READER_PASSAGE.chapter}</span>
        </div>
        <div style="display:flex;align-items:center;gap:18px;font-size:15px;font-weight:600;color:${muted};">
          <span style="color:${showSubtitles ? accent : muted};">زیرنویس: ${showSubtitles ? 'روشن' : 'خاموش'}</span>
          <span style="color:${accent};">${themeNote || (dark ? 'حالت شب' : 'حالت روز')}</span>
          <span style="padding:5px 12px;border-radius:8px;border:1px solid ${border};color:${fg};">دستیار AI</span>
        </div>
      </div>

      <!-- Reader Page Body -->
      <div style="position:absolute;top:68px;bottom:0;right:${aiPanel ? 42 : 0}px;left:${aiPanel ? 490 : 0}px;display:flex;align-items:center;justify-content:center;padding:48px 96px;">
        <div style="max-width:960px;width:100%;">
          <div style="font-size:14px;font-weight:600;color:${accent};margin-bottom:26px;letter-spacing:0.01em;">صفحه ۱۴ از ۳۲۰ · فصل ۱</div>
          <div style="${hlFirst}">
            <div class="ltr" style="font-size:32px;line-height:1.62;font-weight:500;color:${fg};margin-bottom:${showSubtitles ? 18 : 8}px;">
              ${enHtml}
            </div>
            <div style="font-size:24px;line-height:1.85;color:${subFg};opacity:${showSubtitles ? 1 : 0};max-height:${showSubtitles ? 200 : 0}px;overflow:hidden;">
              ${DEMO_READER_PASSAGE.faFirst}
            </div>
          </div>
          <div style="margin-top:34px;opacity:${highlightSentence || audioActiveIdx >= 0 ? 0.55 : 0.92};">
            <div class="ltr" style="font-size:28px;line-height:1.62;font-weight:400;color:${fg};margin-bottom:${showSubtitles ? 14 : 0}px;">
              ${DEMO_READER_PASSAGE.enSecond}
            </div>
            <div style="font-size:22px;line-height:1.85;color:${muted};opacity:${showSubtitles ? 1 : 0};">
              ${DEMO_READER_PASSAGE.faSecond}
            </div>
          </div>
          ${waveBars}
        </div>
      </div>
      ${dictCard}
      ${aiDrawer}
    </div>
  `;
}

export default async function runTrailer90s(opts = {}) {
  console.log('\n🎬 Starting Bookzi 90s Master Trailer (v2.0 — Addx × LangEase × Apple)...\n');

  const s = await createCompositor('01-trailer-90s', {
    recapture: Boolean(opts.recapture),
    beatDropSec: 10.0,
    bpm: 120,
    energy: 'trailer',
  });

  const pLib = pickPlate(s.plates, 'library-dark', 'home-dark');
  const pDetailTop = pickPlate(s.plates, 'book-detail-top', pLib);
  const pDetailScroll = pickPlate(s.plates, 'book-detail-scroll', pDetailTop);
  const pQuotes = pickPlate(s.plates, 'quotes-dark', pLib);
  const pLeader = pickPlate(s.plates, 'leaderboard-dark', pLib);
  const pDash = pickPlate(s.plates, 'dashboard-dark', pLib);

  // =========================================================================
  // ACT 1 — WARM PAPER HOOK (00:00 → 00:10 = 300 frames) | Addx Studio Style
  // =========================================================================
  const hook1 = 'آخرین بار کِی یه کتاب انگلیسی رو…';
  const hook2 = 'بدون سرگردونی بین دیکشنری و ترنسلیت';
  const hook3 = 'تا آخر خوندی؟';

  // Subtle organic typewriter SFX schedule (every ~2.3 chars with natural cadence!)
  for (let i = 0; i < 16; i++) s.sfxAt(0.45 + i * 0.135, 'type', { amp: 0.12 });
  for (let i = 0; i < 14; i++) s.sfxAt(2.85 + i * 0.125, 'type', { amp: 0.13 });
  for (let i = 0; i < 7; i++) s.sfxAt(5.05 + i * 0.115, 'type', { amp: 0.15 });
  s.sfxAt(6.65, 'whoosh', { dur: 0.55, amp: 0.12 });
  s.sfxAt(10.0, 'pop', { pitch: 0.88, amp: 0.24 });

  await s.frames(300, async (t, i, sec) => {
    const p1 = clamp01((sec - 0.35) / 2.15);
    const p2 = clamp01((sec - 2.75) / 1.95);
    const p3 = clamp01((sec - 4.95) / 1.05);

    const fadeQuestions = sec < 6.4 ? 1 : 1 - easeInOutCubic(clamp01((sec - 6.4) / 0.55));
    const logoIn = sec >= 6.8 ? springEase(clamp01((sec - 6.8) / 0.95), 7.2, 0.72) : 0;
    const logoOut = sec >= 9.3 ? easeInOutCubic(clamp01((sec - 9.3) / 0.7)) : 0;
    const spread = (1 - easeOutExpo(clamp01((sec - 6.8) / 1.1))) * 88;
    const bgOp = sec < 9.25 ? 1 : 1 - easeInOutCubic(clamp01((sec - 9.25) / 0.75));
    const flash = sec >= 9.8 ? clamp01(1 - Math.abs(sec - 10.0) / 0.22) * 0.55 : 0;

    let titleHtml = '';
    if (fadeQuestions > 0.01) {
      titleHtml = `
        <div dir="rtl" style="opacity:${fadeQuestions.toFixed(3)};transform:translateY(${((1 - fadeQuestions) * -28).toFixed(1)}px);text-align:center;max-width:1280px;padding:0 60px;">
          <div style="font-size:48px;font-weight:700;color:#2f251b;line-height:1.5;margin-bottom:18px;letter-spacing:-0.018em;">
            ${typed(hook1, p1, p1 > 0 && p1 < 1)}
          </div>
          ${p2 > 0 ? `<div style="font-size:38px;font-weight:500;color:#6d523a;line-height:1.55;margin-bottom:26px;">
            ${typed(hook2, p2, p2 > 0 && p2 < 1)}
          </div>` : ''}
          ${p3 > 0 ? `<div style="font-size:66px;font-weight:900;color:#875c27;letter-spacing:-0.025em;">
            ${typed(hook3, p3, p3 > 0 && p3 < 1)}
          </div>` : ''}
        </div>
      `;
    } else if (logoIn > 0.005) {
      const op = clamp01(logoIn) * (1 - logoOut);
      const sc = (0.84 + 0.16 * logoIn) * (1 + logoOut * 0.14);
      titleHtml = `
        <div dir="rtl" style="opacity:${op.toFixed(3)};display:flex;flex-direction:column;align-items:center;">
          <div style="display:flex;align-items:center;justify-content:center;gap:64px;">
            <div style="font-size:56px;font-weight:900;color:#2a2118;transform:translateX(${spread.toFixed(1)}px);letter-spacing:-0.025em;">بوکزی</div>
            <div style="width:168px;height:168px;border-radius:42px;overflow:hidden;transform:scale(${sc.toFixed(3)});box-shadow:0 32px 84px rgba(58,43,32,0.26),0 0 0 1px rgba(184,149,106,0.34);">
              <img src="${s.assets.icon}" style="width:100%;height:100%;object-fit:cover;display:block;" />
            </div>
            <div class="ltr" style="font-size:54px;font-weight:800;color:#875c27;transform:translateX(${(-spread).toFixed(1)}px);letter-spacing:-0.03em;">Bookzi</div>
          </div>
          <div style="margin-top:34px;font-size:26px;font-weight:600;color:#6d523a;opacity:${clamp01((sec - 7.35) / 0.5).toFixed(3)};">
            تمام ابزارهای مطالعه زبان اصلی، در یک صفحه زنده
          </div>
        </div>
      `;
    }

    await s.eval(`
      window.BZ_API.setBg('radial-gradient(circle at 50% 42%, #fbf9f5 0%, #f1ece3 60%, #e3d9cc 100%)', ${bgOp.toFixed(3)});
      window.BZ_API.setGlow(0.35, 0, 0);
      window.BZ_API.setBrowser({ opacity: 0 });
      window.BZ_API.setUI('');
      window.BZ_API.setTitle(${JSON.stringify(titleHtml)}, 1);
      window.BZ_API.setCaption('', 0);
      window.BZ_API.setKicker('', 0);
      window.BZ_API.setCursor({ opacity: 0 });
      window.BZ_API.setRipple(0, 0, 0);
      window.BZ_API.setBeatFlash(${flash.toFixed(3)});
    `);
  });

  // =========================================================================
  // ACT 2 — LIBRARY 3D ENTRANCE & BOOK DETAIL (00:10 → 00:25 = 450 frames)
  // =========================================================================
  s.sfx('whoosh', { dur: 0.5, amp: 0.13 });
  const libCardTarget = { x: 1270, y: 470 };
  const detailStartTarget = { x: 1185, y: 485 };

  await s.frames(450, async (t, i, sec) => {
    const isDetail = t >= 0.44;
    const lt = isDetail ? (t - 0.44) / 0.56 : t / 0.44;

    if (!isDetail) {
      // 2a) Library 3D perspective tilt reveal + smooth cursor click on Atomic Habits
      const enter = springEase(clamp01(lt / 0.34), 6.8, 0.8);
      const rx = (1 - enter) * 14 + Math.sin(lt * Math.PI) * 1.8;
      const ry = (1 - enter) * -12 + lerp(4, -2.5, lt);
      const sc = 0.88 + 0.12 * enter + (lt > 0.78 ? easeInOutCubic((lt - 0.78) / 0.22) * 0.06 : 0);
      const curPos = bezierPoint({ x: 960, y: 740 }, libCardTarget, clamp01((lt - 0.14) / 0.54), 70);
      const clickDown = lt >= 0.74 && lt <= 0.82;
      const rip = lt >= 0.75 ? clamp01((lt - 0.75) / 0.22) : 0;
      const capOp = lt < 0.14 ? easeOutCubic(lt / 0.14) : lt > 0.86 ? 1 - (lt - 0.86) / 0.14 : 1;

      if (i === Math.round(0.44 * 450 * 0.75)) s.sfx('click', { amp: 0.25 });
      if (i === Math.round(0.44 * 450 * 0.96)) s.sfx('whoosh', { dur: 0.42, amp: 0.11 });

      // Floating book cover depth accents on sides (LangEase separated UI energy!)
      const cardPop = springEase(clamp01((lt - 0.22) / 0.3), 7.5, 0.75);
      const uiHtml = `
        <div style="position:absolute;left:58px;bottom:145px;width:150px;border-radius:14px;overflow:hidden;transform:rotate(-6deg) translateY(${((1 - cardPop) * 80).toFixed(1)}px);opacity:${(cardPop * 0.96).toFixed(3)};box-shadow:0 24px 60px rgba(0,0,0,0.6),0 0 0 1px rgba(205,184,154,0.34);">
          <img src="${s.assets.coverHp}" style="width:100%;display:block;" />
        </div>
        <div style="position:absolute;right:58px;bottom:145px;width:162px;border-radius:14px;overflow:hidden;transform:rotate(5deg) translateY(${((1 - cardPop) * 70).toFixed(1)}px);opacity:${(cardPop * 0.98).toFixed(3)};box-shadow:0 28px 68px rgba(0,0,0,0.64),0 0 0 1px rgba(205,184,154,0.42);">
          <img src="${s.assets.coverAtomic}" style="width:100%;display:block;" />
        </div>
      `;

      await s.eval(`
        window.BZ_API.setBg('', 0);
        window.BZ_API.setGlow(0.95, ${(lt * 20).toFixed(1)}, 0);
        window.BZ_API.setTitle('', 0);
        window.BZ_API.setUI(${JSON.stringify(uiHtml)});
        window.BZ_API.setBrowser({ opacity: ${clamp01(enter).toFixed(3)}, plate: ${JSON.stringify(pLib)}, scale: ${sc.toFixed(4)}, rx: ${rx.toFixed(2)}, ry: ${ry.toFixed(2)}, scrollPct: 0 });
        window.BZ_API.setKicker('کتابخانه سطح‌بندی‌شده A1 تا C2', ${clamp01(capOp * 0.9).toFixed(3)}, true);
        window.BZ_API.setCaption('ورود ۲ ثانیه‌ای به کتابخانه — بدون ثبت‌نام اجباری', ${capOp.toFixed(3)}, ${((1 - capOp) * 14).toFixed(1)}, false);
        window.BZ_API.setCursor({ x: ${curPos.x.toFixed(1)}, y: ${curPos.y.toFixed(1)}, opacity: ${clamp01(lt / 0.14).toFixed(3)}, scale: ${clickDown ? 0.84 : 1}, clicking: ${clickDown}, mode: 'dark' });
        window.BZ_API.setRipple(${libCardTarget.x}, ${libCardTarget.y}, ${rip.toFixed(3)});
        window.BZ_API.setBeatFlash(0);
      `);
    } else {
      // 2b) Book Detail Page (/books/atomic-habits) — smooth scroll + zoom onto "شروع مطالعه"
      const enter = easeOutExpo(clamp01(lt / 0.2));
      const scrollP = lt < 0.56 ? easeInOutCubic(lt / 0.56) : 1 - easeInOutCubic(clamp01((lt - 0.56) / 0.28));
      const useScrolled = scrollP > 0.42;
      const zoomToCta = lt >= 0.72 ? springEase(clamp01((lt - 0.72) / 0.25), 6.5, 0.82) : 0;
      const curPos = bezierPoint(libCardTarget, detailStartTarget, clamp01((lt - 0.52) / 0.34), -48);
      const clickDown = lt >= 0.87 && lt <= 0.94;
      const rip = lt >= 0.88 ? clamp01((lt - 0.88) / 0.12) : 0;
      const capText = lt < 0.52 ? 'سطح CEFR، معرفی، امتیاز و فهرست فصل‌ها' : 'یک کلیک تا شروع مطالعه دوزبانه';
      const capOp = lt < 0.1 ? lt / 0.1 : lt > 0.92 ? (1 - lt) / 0.08 : 1;

      if (i === Math.round((0.44 + 0.56 * 0.88) * 450)) s.sfx('click', { amp: 0.26 });

      await s.eval(`
        window.BZ_API.setUI('');
        window.BZ_API.setBrowser({
          opacity: ${enter.toFixed(3)},
          plate: ${JSON.stringify(useScrolled ? pDetailScroll : pDetailTop)},
          scale: ${(0.97 + zoomToCta * 0.09).toFixed(4)},
          rx: ${((1 - enter) * 5).toFixed(2)},
          ry: ${(lerp(-2.5, 1.5, lt)).toFixed(2)},
          innerScale: ${(1 + zoomToCta * 0.14).toFixed(4)},
          innerX: 62,
          innerY: 44
        });
        window.BZ_API.setKicker('صفحه جزئیات کتاب • Atomic Habits', ${capOp.toFixed(3)}, true);
        window.BZ_API.setCaption(${JSON.stringify(capText)}, ${capOp.toFixed(3)}, ${((1 - capOp) * 14).toFixed(1)}, false);
        window.BZ_API.setCursor({ x: ${curPos.x.toFixed(1)}, y: ${curPos.y.toFixed(1)}, opacity: 1, scale: ${clickDown ? 0.84 : 1}, clicking: ${clickDown}, mode: 'dark' });
        window.BZ_API.setRipple(${detailStartTarget.x}, ${detailStartTarget.y}, ${rip.toFixed(3)});
      `);
    }
  });

  // =========================================================================
  // ACT 3 — BILINGUAL READER + LIGHT→DARK WAVE + ONE-CLICK DICT (00:25 → 00:45 = 600f)
  // =========================================================================
  s.sfx('whoosh', { dur: 0.45, amp: 0.12 });
  const subBtn = { x: 465, y: 108 };
  const themeBtn = { x: 345, y: 108 };
  const compoundWord = { x: 1070, y: 392 };
  const saveWordBtn = { x: 775, y: 616 };

  await s.frames(600, async (t, i, sec) => {
    // Sub-beats inside Act 3:
    //  0.00–0.28: Light mode bilingual hover + subtitle toggle off/on
    //  0.28–0.52: GOLDEN MOMENT — Light → Dark circular wave wipe!
    //  0.52–1.00: One-click Dictionary Popup on "compound" + Save Word!
    const darkWaveP = clamp01((t - 0.37) / 0.16);
    const waveR = easeInOutCubic(darkWaveP) * 155;
    const isDarkNow = darkWaveP > 0.55;
    const showSub = !(t >= 0.19 && t <= 0.27);
    const highlightOn = t >= 0.08 && t < 0.56;

    // Cursor path
    let cur = { x: 1120, y: 420 };
    let clickDown = false;
    let ripPt = { x: 0, y: 0, p: 0 };

    if (t < 0.19) {
      cur = bezierPoint({ x: 1185, y: 485 }, subBtn, clamp01(t / 0.18), -36);
    } else if (t < 0.36) {
      cur = bezierPoint(subBtn, themeBtn, clamp01((t - 0.21) / 0.14), 18);
      if (t >= 0.19 && t <= 0.215) clickDown = true;
      if (t >= 0.19 && t <= 0.25) ripPt = { x: subBtn.x, y: subBtn.y, p: (t - 0.19) / 0.06 };
    } else if (t < 0.62) {
      cur = bezierPoint(themeBtn, compoundWord, clamp01((t - 0.42) / 0.18), -40);
      if (t >= 0.36 && t <= 0.388) clickDown = true;
      if (t >= 0.365 && t <= 0.43) ripPt = { x: themeBtn.x, y: themeBtn.y, p: (t - 0.365) / 0.065 };
    } else {
      cur = bezierPoint(compoundWord, saveWordBtn, clamp01((t - 0.72) / 0.16), 34);
      if (t >= 0.62 && t <= 0.648) clickDown = true;
      if (t >= 0.625 && t <= 0.69) ripPt = { x: compoundWord.x, y: compoundWord.y, p: (t - 0.625) / 0.065 };
      if (t >= 0.88 && t <= 0.915) clickDown = true;
      if (t >= 0.885 && t <= 0.955) ripPt = { x: saveWordBtn.x, y: saveWordBtn.y, p: (t - 0.885) / 0.07 };
    }

    if (i === Math.round(0.19 * 600)) s.sfx('click', { amp: 0.22 });
    if (i === Math.round(0.27 * 600)) s.sfx('click', { amp: 0.20 });
    if (i === Math.round(0.365 * 600)) { s.sfx('click', { amp: 0.26 }); s.sfx('theme', { amp: 0.16 }); }
    if (i === Math.round(0.625 * 600)) s.sfx('pop', { pitch: 0.96, amp: 0.24 });
    if (i === Math.round(0.885 * 600)) s.sfx('pop', { pitch: 1.18, amp: 0.26 });

    const dictOpen = t >= 0.62;
    const dictP = dictOpen ? springEase(clamp01((t - 0.62) / 0.12), 8.2, 0.74) : 0;
    const dictSaved = t >= 0.89;

    const camZoom = t >= 0.6 ? 1 + springEase(clamp01((t - 0.6) / 0.22), 6.2, 0.84) * 0.045 : 1;
    const ry = Math.sin(t * Math.PI * 1.4) * 2.2;

    const readerBase = buildReaderMockOverlay({
      dark: false,
      highlightSentence: highlightOn,
      showSubtitles: showSub,
      themeNote: 'حالت روز',
    });
    const readerDark = buildReaderMockOverlay({
      dark: true,
      highlightSentence: highlightOn,
      showSubtitles: showSub,
      themeNote: 'حالت شب',
      dictPopup: dictOpen ? { scale: 0.88 + 0.12 * dictP, opacity: clamp01(dictP), saved: dictSaved } : null,
    });

    const stageHtml = `
      <div style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;perspective:1850px;">
        <div style="position:relative;width:1680px;height:945px;border-radius:26px;overflow:hidden;border:1px solid rgba(205,184,154,0.28);box-shadow:0 42px 110px rgba(0,0,0,0.62);transform:scale(${camZoom.toFixed(4)}) rotateY(${ry.toFixed(2)}deg);">
          ${readerBase}
          <div style="position:absolute;inset:0;clip-path:circle(${waveR.toFixed(2)}% at 13.5% 4%);">
            ${readerDark}
          </div>
        </div>
      </div>
    `;

    // Save the crisp peak thumbnail of our dark-mode dictionary popup!
    const isPeakThumbFrame = i === Math.round(0.92 * 600);

    const capText = t < 0.34
      ? 'زیرنویس فارسی روان — هر وقت بخوای خاموش و روشن'
      : t < 0.60
        ? 'چهار تم حرفه‌ای: تبدیل نرم حالت روز به شب'
        : 'معنی، تلفظ و ذخیره لغت با یک کلیک وسط متن';

    await s.eval(`
      window.BZ_API.setBg(${JSON.stringify(isDarkNow ? '#120e0b' : '#ebe4d9')}, 0.18);
      window.BZ_API.setGlow(0.9, 0, 0);
      window.BZ_API.setBrowser({ opacity: 0 });
      window.BZ_API.setTitle('', 0);
      window.BZ_API.setUI(${JSON.stringify(stageHtml)});
      window.BZ_API.setKicker(${JSON.stringify(t < 0.6 ? 'کتاب‌خوان دوزبانه بوکزی' : 'دیکشنری آفلاین ۵۰ هزار لغتی')}, 0.92, true);
      window.BZ_API.setCaption(${JSON.stringify(capText)}, 1, 0, false);
      window.BZ_API.setCursor({ x: ${cur.x.toFixed(1)}, y: ${cur.y.toFixed(1)}, opacity: 1, scale: ${clickDown ? 0.84 : 1}, clicking: ${clickDown}, mode: ${JSON.stringify(isDarkNow ? 'dark' : 'light')} });
      window.BZ_API.setRipple(${ripPt.x}, ${ripPt.y}, ${ripPt.p.toFixed(3)});
    `);
    if (isPeakThumbFrame) {
      await s.saveThumb();
      console.log('   ★ Saved peak thumbnail (reader dark + dictionary popup)!');
    }
  });

  // =========================================================================
  // ACT 4 — SYNCED AUDIO KARAOKE + LIVE STREAMED AI (00:45 → 01:02 = 510f)
  // =========================================================================
  s.sfx('whoosh', { dur: 0.44, amp: 0.11 });
  const wordsCount = DEMO_READER_PASSAGE.enWords.split(' ').length;
  for (let i = 0; i < 14; i++) s.sfxAt(53.4 + i * 0.125, 'type', { amp: 0.11 });
  s.sfxAt(55.4, 'ai', { dur: 3.4, amp: 0.08 });

  await s.frames(510, async (t, i, sec) => {
    const showAi = t >= 0.42;
    const activeWordIdx = showAi ? -1 : Math.floor(clamp01(t / 0.4) * Math.min(16, wordsCount));
    const aiSlideP = showAi ? springEase(clamp01((t - 0.42) / 0.14), 7.6, 0.8) : 0;
    const qProg = showAi ? clamp01((t - 0.49) / 0.16) : 0;
    const aProg = showAi ? clamp01((t - 0.66) / 0.30) : 0;

    if (i === Math.round(0.42 * 510)) s.sfx('click', { amp: 0.24 });

    const readerHtml = buildReaderMockOverlay({
      dark: true,
      showSubtitles: true,
      audioActiveIdx: activeWordIdx,
      themeNote: 'حالت شب',
      aiPanel: showAi ? { tx: (1 - aiSlideP) * -490, opacity: clamp01(aiSlideP), qProg, aProg } : null,
    });

    const stageHtml = `
      <div style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;perspective:1850px;">
        <div style="position:relative;width:1680px;height:945px;border-radius:26px;overflow:hidden;border:1px solid rgba(205,184,154,0.28);box-shadow:0 42px 110px rgba(0,0,0,0.62);transform:scale(${(1.01 + (showAi ? 0 : 0.03 * Math.sin(t * Math.PI))).toFixed(4)}) rotateX(${(1.5 * Math.sin(t * Math.PI)).toFixed(2)}deg);">
          ${readerHtml}
        </div>
      </div>
    `;

    const capText = !showAi
      ? '۴ گوینده طبیعی با رنگ‌شدن زنده کلمات هنگام پخش'
      : 'دستیار هوش مصنوعی مسلط به متن همان صفحه — پاسخ فوری به فارسی';

    await s.eval(`
      window.BZ_API.setUI(${JSON.stringify(stageHtml)});
      window.BZ_API.setKicker(${JSON.stringify(!showAi ? 'صوت طبیعی هماهنگ با متن' : 'هوش مصنوعی متصل به صفحه')}, 0.92, true);
      window.BZ_API.setCaption(${JSON.stringify(capText)}, 1, 0, false);
      window.BZ_API.setCursor({ x: ${showAi ? 340 : 1240}, y: ${showAi ? 210 : 720}, opacity: ${showAi ? 0.9 : 0.65}, scale: 1, clicking: false, mode: 'dark' });
      window.BZ_API.setRipple(0, 0, 0);
    `);
  });

  // =========================================================================
  // ACT 5 — RAPID BEAT CUTS (01:02 → 01:20 = 540f) | LangEase Energy Engine
  // =========================================================================
  // 5a: Interactive Word Match Game (0–180f = 6s)
  // 5b: Habit Dashboard + Leaderboard (180–360f = 6s)
  // 5c: 3D Quote Studio Card detaching & flipping paper themes (360–540f = 6s)
  s.sfxAt(62.0, 'whoosh', { dur: 0.35, amp: 0.13 });
  s.sfxAt(63.4, 'success', { pitch: 1.0, amp: 0.20 });
  s.sfxAt(65.0, 'success', { pitch: 1.12, amp: 0.21 });
  s.sfxAt(66.5, 'success', { pitch: 1.25, amp: 0.22 });
  s.sfxAt(68.0, 'whoosh', { dur: 0.35, amp: 0.13 });
  s.sfxAt(71.0, 'pop', { pitch: 1.05, amp: 0.18 });
  s.sfxAt(74.0, 'whoosh', { dur: 0.38, amp: 0.14 });
  s.sfxAt(76.0, 'click', { amp: 0.22 });
  s.sfxAt(77.8, 'click', { amp: 0.22 });

  await s.frames(540, async (t, i) => {
    const seg = i < 180 ? 0 : i < 360 ? 1 : 2;
    const st = (i % 180) / 180;
    const beatPulse = Math.max(0, 1 - ((i % 15) / 6)) * 0.012; // subtle 120 BPM camera breathe!

    if (seg === 0) {
      // 5a: Floating Interactive Word Match Game
      const enter = springEase(clamp01(st / 0.22), 7.8, 0.74);
      const m1 = st >= 0.23;
      const m2 = st >= 0.50;
      const m3 = st >= 0.75;
      const pairs = [
        ['compounding', 'اثر مرکب', m1],
        ['trajectory', 'مسیر حرکت', m2],
        ['resilient', 'تاب‌آور', m3],
      ];
      const uiHtml = `
        <div style="position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:24px;transform:scale(${(0.92 + 0.08 * enter + beatPulse).toFixed(4)});opacity:${clamp01(enter).toFixed(3)};">
          <div style="font-size:36px;font-weight:900;color:#faf6f0;margin-bottom:8px;">۶ بازی تعاملی برای تثبیت لغات کتاب</div>
          <div style="display:grid;grid-template-columns:340px 340px;gap:18px 42px;">
            ${pairs.map(([en, fa, ok]) => `
              <div class="ltr" style="padding:26px 28px;border-radius:20px;font-size:28px;font-weight:700;text-align:center;background:${ok ? 'rgba(78,138,98,0.28)' : 'rgba(35,29,24,0.95)'};border:1.5px solid ${ok ? '#68b684' : 'rgba(205,184,154,0.26)'};color:${ok ? '#e8f7ed' : '#ece6db'};box-shadow:0 20px 50px rgba(0,0,0,0.42);">
                ${en}
              </div>
              <div style="padding:26px 28px;border-radius:20px;font-size:26px;font-weight:700;text-align:center;background:${ok ? 'rgba(78,138,98,0.28)' : 'rgba(35,29,24,0.95)'};border:1.5px solid ${ok ? '#68b684' : 'rgba(205,184,154,0.26)'};color:${ok ? '#e8f7ed' : '#d8b989'};box-shadow:0 20px 50px rgba(0,0,0,0.42);">
                ${fa}${ok ? '  ✓' : ''}
              </div>
            `).join('')}
          </div>
          <div style="font-size:19px;color:#cdb89a;font-weight:600;margin-top:8px;">لایتنر ۷ جعبه مهربان · مرور هوشمند · ۴۵ لغت آماده</div>
        </div>
      `;
      await s.eval(`
        window.BZ_API.setBrowser({ opacity: 0 });
        window.BZ_API.setUI(${JSON.stringify(uiHtml)});
        window.BZ_API.setKicker('بازی تطبیق سریع • واژگان', 0.9, true);
        window.BZ_API.setCaption('یادگیری لغات خودِ کتاب — بدون تکرار خسته‌کننده', 1, 0, false);
        window.BZ_API.setCursor({ opacity: 0 });
      `);
    } else if (seg === 1) {
      // 5b: Populated User Profile + Streak + Leaderboard (split-screen isolated cards over blurred real backdrop)
      const enter = springEase(clamp01(st / 0.24), 7.5, 0.78);
      const showRank = st >= 0.45;
      const heatCells = Array.from({ length: 28 }).map((_, d) => {
        const lvl = (d * 7) % 4;
        const c = ['#2c251f', '#5c462d', '#9e7849', '#d1a462'][lvl];
        return `<span style="width:26px;height:26px;border-radius:7px;background:${c};display:block;"></span>`;
      }).join('');

      const uiHtml = `
        <div style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;gap:40px;padding:0 90px;transform:scale(${(0.95 + 0.05 * enter + beatPulse).toFixed(4)});opacity:${clamp01(enter).toFixed(3)};">
          <!-- Profile & Streak Card -->
          <div class="bz-card" style="width:620px;padding:34px 36px;transform:rotateY(6deg);">
            <div style="display:flex;align-items:center;gap:20px;margin-bottom:24px;">
              <div style="width:74px;height:74px;border-radius:22px;background:linear-gradient(135deg,#d1a462,#8a6847);display:flex;align-items:center;justify-content:center;font-size:32px;font-weight:900;color:#1a140f;">ع</div>
              <div>
                <div style="font-size:28px;font-weight:800;color:#faf6f0;">${DEMO_USER.name}</div>
                <div style="font-size:17px;color:#cdb89a;font-weight:600;">سطح ${DEMO_USER.level} · ${DEMO_USER.levelTitle}</div>
              </div>
            </div>
            <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:14px;margin-bottom:24px;">
              <div style="padding:16px;border-radius:16px;background:rgba(202,158,93,0.12);border:1px solid rgba(202,158,93,0.22);text-align:center;">
                <div style="font-size:30px;font-weight:900;color:#dfcaa7;">${DEMO_USER.streakDays}</div>
                <div style="font-size:14px;color:#b8ad9f;">روز پیوسته</div>
              </div>
              <div style="padding:16px;border-radius:16px;background:rgba(255,250,240,0.04);border:1px solid rgba(205,184,154,0.14);text-align:center;">
                <div style="font-size:30px;font-weight:900;color:#faf6f0;">۳,۴۲۰</div>
                <div style="font-size:14px;color:#b8ad9f;">امتیاز XP</div>
              </div>
              <div style="padding:16px;border-radius:16px;background:rgba(255,250,240,0.04);border:1px solid rgba(205,184,154,0.14);text-align:center;">
                <div style="font-size:30px;font-weight:900;color:#faf6f0;">${DEMO_USER.pagesRead}</div>
                <div style="font-size:14px;color:#b8ad9f;">صفحه خوانده</div>
              </div>
            </div>
            <div style="font-size:15px;color:#b8ad9f;margin-bottom:12px;">تقویم فعالیت شمسی (ثبات ${DEMO_USER.consistencyScore}٪)</div>
            <div style="display:grid;grid-template-columns:repeat(14,1fr);gap:7px;">${heatCells}</div>
          </div>

          <!-- Leaderboard Card -->
          <div class="bz-card" style="width:580px;padding:30px 32px;transform:rotateY(-6deg) translateY(${showRank ? 0 : 18}px);">
            <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:18px;">
              <span style="font-size:24px;font-weight:800;color:#faf6f0;">جدول رتبه‌بندی هفتگی</span>
              <span style="font-size:14px;color:#d1a462;font-weight:700;">۴۱۸ کتاب‌خوان فعال</span>
            </div>
            <div style="display:flex;flex-direction:column;gap:12px;">
              ${DEMO_LEADERBOARD.entries.slice(0, 5).map((e) => `
                <div style="display:flex;align-items:center;justify-content:space-between;padding:13px 18px;border-radius:15px;background:${e.isCurrentUser ? 'rgba(202,158,93,0.22)' : 'rgba(255,250,240,0.04)'};border:1px solid ${e.isCurrentUser ? 'rgba(202,158,93,0.58)' : 'rgba(205,184,154,0.12)'};">
                  <div style="display:flex;align-items:center;gap:14px;">
                    <span style="width:28px;font-size:19px;font-weight:900;color:${e.rank <= 3 ? '#dfcaa7' : '#9a8e7f'};">#${e.rank}</span>
                    <div style="width:38px;height:38px;border-radius:12px;background:${e.isCurrentUser ? '#ca9e5d' : '#3a3027'};color:${e.isCurrentUser ? '#17120c' : '#ece6db'};display:flex;align-items:center;justify-content:center;font-weight:800;">${e.avatar}</div>
                    <div>
                      <div style="font-size:18px;font-weight:700;color:#faf6f0;">${e.name}</div>
                      <div style="font-size:13px;color:#a89c8e;">سطح ${e.level} · ${e.levelTitle}</div>
                    </div>
                  </div>
                  <div style="text-align:left;">
                    <div style="font-size:18px;font-weight:800;color:#dfcaa7;">${e.xpGained} XP</div>
                    ${e.isCurrentUser ? `<div style="font-size:12px;color:#7ed19a;font-weight:700;">▲ صعود ۲ رتبه</div>` : ''}
                  </div>
                </div>
              `).join('')}
            </div>
          </div>
        </div>
      `;
      await s.eval(`
        window.BZ_API.setBrowser({ opacity: 0.14, plate: ${JSON.stringify(st < 0.5 ? pDash : pLeader)}, scale: 1.06 });
        window.BZ_API.setUI(${JSON.stringify(uiHtml)});
        window.BZ_API.setKicker('موتور عادت‌سازی و رقابت روزانه', 0.9, true);
        window.BZ_API.setCaption('استریک، لیدربورد ۵ دوره‌ای، آمار شمسی و ۲۲ دستاورد', 1, 0, false);
      `);
    } else {
      // 5c: 3D Detached Quote Studio Card cycling warm paper themes!
      const enter = springEase(clamp01(st / 0.24), 7.2, 0.74);
      const qTheme = st < 0.36 ? 0 : st < 0.68 ? 1 : 2;
      const themes = [
        { bg: 'linear-gradient(155deg,#faf7f1,#ece3d3)', fg: '#2b2218', sub: '#6d523a', border: 'rgba(135,92,39,0.28)', label: 'کاغذ کرم کلاسیک' },
        { bg: 'linear-gradient(155deg,#241c15,#120e0b)', fg: '#f6efe4', sub: '#d1a462', border: 'rgba(209,164,98,0.45)', label: 'شبِ لوکس بوکزی' },
        { bg: 'linear-gradient(155deg,#dfd0b8,#ccb595)', fg: '#2a1f14', sub: '#5c4228', border: 'rgba(92,66,40,0.34)', label: 'سپیا عتیقه' },
      ][qTheme];
      const tiltY = lerp(-12, 10, st);
      const uiHtml = `
        <div style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;perspective:1600px;">
          <div style="width:760px;padding:58px 54px;border-radius:30px;background:${themes.bg};color:${themes.fg};border:1.5px solid ${themes.border};box-shadow:0 48px 120px rgba(0,0,0,0.62);transform:scale(${(0.86 + 0.14 * enter + beatPulse).toFixed(4)}) rotateX(5deg) rotateY(${tiltY.toFixed(2)}deg);">
            <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:34px;">
              <div style="display:flex;align-items:center;gap:12px;">
                <img src="${s.assets.icon}" style="width:42px;height:42px;border-radius:11px;display:block;" />
                <span style="font-size:20px;font-weight:800;color:${themes.sub};">بوکزی</span>
              </div>
              <span style="font-size:15px;font-weight:600;color:${themes.sub};opacity:0.85;">${themes.label} · استوری</span>
            </div>
            <div class="ltr" style="font-size:32px;font-weight:700;line-height:1.55;margin-bottom:26px;letter-spacing:-0.015em;">
              “${DEMO_QUOTE.en}”
            </div>
            <div style="font-size:27px;font-weight:600;line-height:1.78;color:${themes.sub};margin-bottom:34px;">
              ${DEMO_QUOTE.fa}
            </div>
            <div class="ltr" style="display:flex;align-items:center;justify-content:space-between;padding-top:20px;border-top:1px solid ${themes.border};font-size:16px;font-weight:600;opacity:0.78;">
              <span>${DEMO_QUOTE.book} — ${DEMO_QUOTE.author}</span>
              <span>bookzi.ir</span>
            </div>
          </div>
        </div>
      `;
      await s.eval(`
        window.BZ_API.setBrowser({ opacity: 0.16, plate: ${JSON.stringify(pQuotes)}, scale: 1.05 });
        window.BZ_API.setUI(${JSON.stringify(uiHtml)});
        window.BZ_API.setKicker('استودیوی کارت نقل‌قول', 0.9, true);
        window.BZ_API.setCaption('ساخت کارت دوزبانه آماده استوری در ۲ کلیک', 1, 0, false);
      `);
    }
  });

  // =========================================================================
  // ACT 6 — KINETIC TRI-WORD FINALE & OUTRO (01:20 → 01:30 = 300 frames)
  // =========================================================================
  s.sfxAt(80.0, 'pop', { pitch: 0.92, amp: 0.24 });
  s.sfxAt(81.2, 'pop', { pitch: 1.05, amp: 0.25 });
  s.sfxAt(82.4, 'pop', { pitch: 1.18, amp: 0.27 });
  s.sfxAt(83.8, 'whoosh', { dur: 0.65, amp: 0.14 });

  await s.frames(300, async (t, i, sec) => {
    const lt = sec - 80.0;
    const isOutro = lt >= 4.0;

    if (!isOutro) {
      const w1 = lt >= 0.0 ? springEase(clamp01(lt / 0.55), 8, 0.72) : 0;
      const w2 = lt >= 1.2 ? springEase(clamp01((lt - 1.2) / 0.55), 8, 0.72) : 0;
      const w3 = lt >= 2.4 ? springEase(clamp01((lt - 2.4) / 0.55), 8, 0.72) : 0;
      const fade = lt >= 3.4 ? 1 - easeInOutCubic((lt - 3.4) / 0.6) : 1;

      const html = `
        <div dir="rtl" style="opacity:${fade.toFixed(3)};display:flex;align-items:center;justify-content:center;gap:54px;">
          <span style="font-size:84px;font-weight:900;color:#faf6f0;opacity:${clamp01(w1).toFixed(3)};transform:translateY(${((1 - w1) * 44).toFixed(1)}px);">بخوان.</span>
          <span style="font-size:84px;font-weight:900;color:#dfcaa7;opacity:${clamp01(w2).toFixed(3)};transform:translateY(${((1 - w2) * 44).toFixed(1)}px);">بشنو.</span>
          <span style="font-size:84px;font-weight:900;color:#b8956a;opacity:${clamp01(w3).toFixed(3)};transform:translateY(${((1 - w3) * 44).toFixed(1)}px);">مسلط شو.</span>
        </div>
      `;
      await s.eval(`
        window.BZ_API.setBg('radial-gradient(circle at 50% 42%, #2a2118 0%, #14100c 58%, #0b0806 100%)', 1);
        window.BZ_API.setBrowser({ opacity: 0 });
        window.BZ_API.setUI('');
        window.BZ_API.setKicker('', 0);
        window.BZ_API.setCaption('', 0);
        window.BZ_API.setCursor({ opacity: 0 });
        window.BZ_API.setTitle(${JSON.stringify(html)}, 1);
      `);
    } else {
      const op = clamp01((lt - 4.0) / 0.75);
      const sc = 0.88 + 0.12 * springEase(clamp01((lt - 4.0) / 0.9), 7.0, 0.78);
      const spread = (1 - easeOutExpo(clamp01((lt - 4.0) / 1.1))) * 58;
      const tailFade = lt >= 8.7 ? 1 - easeInOutCubic((lt - 8.7) / 1.3) : 1;

      const html = `
        <div dir="rtl" style="opacity:${(op * tailFade).toFixed(3)};display:flex;flex-direction:column;align-items:center;">
          <div style="display:flex;align-items:center;justify-content:center;gap:64px;">
            <span style="font-size:60px;font-weight:900;color:#faf6f0;transform:translateX(${spread.toFixed(1)}px);">بوکزی</span>
            <div style="width:176px;height:176px;border-radius:44px;overflow:hidden;transform:scale(${sc.toFixed(3)});box-shadow:0 36px 96px rgba(0,0,0,0.65),0 0 0 1px rgba(205,184,154,0.42);">
              <img src="${s.assets.icon}" style="width:100%;height:100%;object-fit:cover;display:block;" />
            </div>
            <span class="ltr" style="font-size:56px;font-weight:800;color:#dfcaa7;transform:translateX(${(-spread).toFixed(1)}px);letter-spacing:-0.03em;">Bookzi</span>
          </div>
          <div style="margin-top:36px;font-size:28px;font-weight:600;color:#cdb89a;">کتاب‌های انگلیسی، با زیرنویس فارسی</div>
          <div class="ltr" style="margin-top:16px;font-size:22px;font-weight:600;color:#9f8c73;letter-spacing:0.06em;">bookzi.ir</div>
        </div>
      `;
      await s.eval(`
        window.BZ_API.setTitle(${JSON.stringify(html)}, 1);
      `);
    }
  });

  const result = await s.finish();
  console.log(`\n✅ Bookzi 90s Master Trailer ready!`);
  console.log(`   Duration : ${result.duration.toFixed(1)}s (${result.frames} frames @ ${FPS}fps)`);
  console.log(`   Size     : ${result.sizeMB} MB`);
  console.log(`   Music    : ${result.usedCustomMusic ? 'Custom assets/music/trailer-beat.mp3' : 'Mastered 120 BPM Studio Score'}`);
  console.log(`   Video    : ${result.outVideo}`);
  console.log(`   Thumb    : ${result.outThumbWebp} / ${result.outThumbPng}\n`);
  return result;
}
