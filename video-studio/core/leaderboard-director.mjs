/**
 * Video Studio v22.0 — Unified #100 -> #3 True-120fps Leaderboard FLIP Climb Director
 *
 *   - Real JS function serialization (`(${installLbFlipEngine.toString()})()`) -> ZERO regex bugs!
 *   - ALWAYS starts at #100 and swaps 1-by-1 up to #3 Podium on ONE unified continuous C2 curve.
 *   - Deterministic 120.000fps lossless 2.5K native vector capture!
 */
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { NativeFrameRecorder } from './native-capture.mjs';
import { transcodeLosslessToPremiereRaw, getOutputExtension, normalizeCodec } from './media-codec.mjs';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const clamp01 = (v) => Math.max(0, Math.min(1, v));
const smootherstep = (t) => {
  const x = clamp01(t);
  return x * x * x * (x * (x * 6 - 15) + 10);
};

function buildUnifiedClimbProfile(samples = 4000) {
  const cum = new Float64Array(samples + 1);
  const vel = new Float64Array(samples + 1);

  for (let i = 0; i <= samples; i++) {
    const u = i / samples;
    // Normal start -> smooth ease-in to fast -> smooth ease-out back to calm at podium.
    const accel = smootherstep(u / 0.24);
    const decel = smootherstep((u - 0.30) / 0.70);
    const v = 0.56 + 0.44 * accel - 0.54 * decel;
    vel[i] = Math.max(0.02, v);
    if (i > 0) {
      cum[i] = cum[i - 1] + 0.5 * (vel[i - 1] + vel[i]) / samples;
    }
  }

  const totalArea = cum[samples] || 1;
  let maxV = 0;
  for (let i = 0; i <= samples; i++) {
    cum[i] /= totalArea;
    if (vel[i] > maxV) maxV = vel[i];
  }
  if (maxV > 0) {
    for (let i = 0; i <= samples; i++) vel[i] /= maxV;
  }

  return {
    sample(u) {
      const f = clamp01(u) * samples;
      const i0 = Math.floor(f);
      const i1 = Math.min(samples, i0 + 1);
      const frac = f - i0;
      return {
        s: cum[i0] + (cum[i1] - cum[i0]) * frac,
        v: vel[i0] + (vel[i1] - vel[i0]) * frac,
      };
    },
  };
}

function installLbFlipEngine() {
  const toFa = (n) => {
    try { return Number(n).toLocaleString('fa-IR'); } catch { return Number(n).toLocaleString('en-US').replace(/[0-9]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]); }
  };
  const toFaPlain = (n) => String(Math.round(n)).replace(/[0-9]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const normText = (t) => String(t || '').replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '').trim();
  const paintAvatar = (container, initial, dataUrl) => {
    if (!container || !dataUrl) return;
    // Real Bookzi AvatarImage already renders the editor photo — never overlay it.
    const existingImg = container.querySelector('img[data-slot="avatar-image"], [data-slot="avatar"] img');
    if (existingImg) {
      existingImg.style.objectFit = 'cover';
      existingImg.style.width = '100%';
      existingImg.style.height = '100%';
      return;
    }
    const all = Array.from(container.querySelectorAll('span, div')).filter((el) => el.children.length === 0);
    let target = initial ? all.find((el) => normText(el.textContent) === initial) : null;
    if (!target) target = all.find((el) => /rounded-full/.test(String(el.className || '')) && normText(el.textContent).length <= 2);
    if (!target) return;
    target.style.backgroundImage = 'url("' + dataUrl + '")';
    target.style.backgroundSize = 'cover';
    target.style.backgroundPosition = 'center';
    target.style.backgroundRepeat = 'no-repeat';
    target.style.color = 'transparent';
  };

  const swapEase = (t) => {
    const x = clamp(t, 0, 1);
    if (x < 0.5) return 4 * x * x * x;
    const inv = -2 * x + 2;
    return 1 - (inv * inv * inv) / 2;
  };

  if (!document.getElementById('__vs-lb-flip-style')) {
    const st = document.createElement('style');
    st.id = '__vs-lb-flip-style';
    st.textContent = [
      '.scroll-brand { scroll-behavior: auto !important; }',
      '[data-vs-lb-row="1"] { will-change: transform, box-shadow, opacity; transition: none !important; }',
      '[data-vs-lb-me="1"] {',
      '  position: relative !important;',
      '  z-index: 30 !important;',
      '  border-color: rgba(212, 179, 137, 0.78) !important;',
      '  background: linear-gradient(90deg, rgba(212,179,137,0.11) 0%, rgba(184,140,88,0.07) 55%, rgba(212,179,137,0.12) 100%) !important;',
      '  border-radius: 14px !important;',
      '  overflow: hidden !important;',
      '}',
      '[data-vs-lb-rival="1"] { position: relative !important; z-index: 8 !important; }',
      '.vs-lb-calm [class*="border-emerald-400/75"], .vs-lb-calm [class*="bg-emerald-400/45"], .vs-lb-calm [class*="bg-muted/40"] { opacity: 0 !important; }',
    ].join('\n');
    document.head.appendChild(st);
  }

  window.__VS_LB = {
    init(config) {
      const meName = config.meName || 'علیرضا کارگر';
      const meInitial = config.meInitial || 'ع';
      const meAvatar = config.meAvatar || '';
      const rootScope = document.querySelector('.scroll-brand') || document.querySelector('main') || document.body;

      let rowParent = null;
      let rows = [];
      let myRow = null;

      const allEls = Array.from(rootScope.querySelectorAll('*'));
      const nameNodes = allEls.filter((el) => {
        if (el.children.length > 0) return false;
        return (el.textContent || '').trim().includes(meName);
      });

      for (const leaf of nameNodes) {
        let cur = leaf;
        for (let depth = 0; depth < 12 && cur && cur.parentElement; depth++) {
          const parent = cur.parentElement;
          const kids = Array.from(parent.children).filter((ch) => {
            const r = ch.getBoundingClientRect();
            return r.height >= 32 && r.height <= 190 && r.width > 220;
          });
          if (kids.length >= 10 && kids.includes(cur)) {
            rowParent = parent;
            rows = kids;
            myRow = cur;
            break;
          }
          cur = parent;
        }
        if (myRow) break;
      }

      if (!myRow) {
        const containers = [rootScope, ...Array.from(rootScope.querySelectorAll('div, ul, ol, section, tbody'))];
        for (const container of containers) {
          const kids = Array.from(container.children).filter((ch) => {
            const r = ch.getBoundingClientRect();
            return r.height >= 32 && r.height <= 190 && r.width > 220;
          });
          if (kids.length >= 10) {
            const hit = kids.find((ch) => (ch.textContent || '').includes(meName));
            if (hit) {
              rowParent = container;
              rows = kids;
              myRow = hit;
              break;
            }
          }
        }
      }

      if (!rowParent || !myRow || rows.length < 10) {
        return { ok: false, reason: 'rows-not-found', count: rows.length, hasName: nameNodes.length };
      }

      let sc = document.querySelector('.scroll-brand');
      if (!sc || sc.scrollHeight <= sc.clientHeight + 20) {
        let p = rowParent;
        while (p && p !== document.body && p !== document.documentElement) {
          const cs = getComputedStyle(p);
          if (/(auto|scroll|overlay)/.test(cs.overflowY) && p.scrollHeight > p.clientHeight + 20) {
            sc = p;
            break;
          }
          p = p.parentElement;
        }
      }

      rows.forEach((el) => {
        el.setAttribute('data-vs-lb-row', '1');
        el.style.transform = '';
        el.style.opacity = '';
        el.style.boxShadow = '';
      });
      myRow.setAttribute('data-vs-lb-me', '1');

      const r0 = rows[0].getBoundingClientRect();
      const r1 = rows[1].getBoundingClientRect();
      const pitch = Math.max(44, Math.round((r1.top - r0.top) * 10) / 10);

      const scRect = sc ? sc.getBoundingClientRect() : { top: 0 };
      const firstRowTopInSc = sc
        ? (rows[0].getBoundingClientRect().top - scRect.top) + sc.scrollTop
        : (rows[0].getBoundingClientRect().top + window.scrollY);

      const rowParts = new Map();
      const findRankEl = (rowEl) => {
        const leaves = Array.from(rowEl.querySelectorAll('div, span')).filter((el) => el.children.length === 0);
        let best = null;
        let bestLeft = Infinity;
        for (const el of leaves) {
          const t = normText(el.textContent);
          if (!/^#?\s*[۰-۹٠-٩0-9]{1,3}$/.test(t)) continue;
          const r = el.getBoundingClientRect();
          if (r.width <= 0 || r.width > 110) continue;
          if (r.left < bestLeft) { bestLeft = r.left; best = el; }
        }
        return best;
      };
      const getRowParts = (rowEl) => {
        let parts = rowParts.get(rowEl);
        if (parts && parts.rankEl && rowEl.contains(parts.rankEl) && parts.xpEl && rowEl.contains(parts.xpEl) && parts.pagesEl && rowEl.contains(parts.pagesEl)) return parts;
        parts = parts || { rankEl: null, xpEl: null, pagesEl: null };
        if (!parts.rankEl || !rowEl.contains(parts.rankEl)) parts.rankEl = findRankEl(rowEl);
        const leaves = Array.from(rowEl.querySelectorAll('span, div, p')).filter((el) => el.children.length === 0);
        for (const el of leaves) {
          const t = normText(el.textContent);
          if (!t) continue;
          const parent = el.parentElement;
          const directSvg = parent ? parent.querySelector(':scope > svg') : null;
          const svgClass = directSvg ? String(directSvg.getAttribute('class') || '') : '';
          if (!parts.pagesEl && (/trending-up/i.test(svgClass) || (/صفحه/.test(t) && t.length < 16))) parts.pagesEl = el;
          if (!parts.xpEl && (/lucide-zap/i.test(svgClass) || /^[۰-۹٠-٩0-9,٬]+\s*XP$/i.test(t))) parts.xpEl = el;
        }
        if (!parts.xpEl && parts.pagesEl && parts.pagesEl.parentElement) {
          const prev = parts.pagesEl.parentElement.previousElementSibling;
          if (prev) parts.xpEl = Array.from(prev.querySelectorAll('span, div')).find((el) => el.children.length === 0) || null;
        }
        rowParts.set(rowEl, parts);
        return parts;
      };

      const setRowRankText = (rowEl, rankNum) => {
        const faRank = toFaPlain(rankNum);
        const parts = getRowParts(rowEl);
        if (parts.rankEl) {
          const hasHash = normText(parts.rankEl.textContent).includes('#');
          parts.rankEl.textContent = (hasHash ? '#' : '') + faRank;
          return true;
        }
        const spans = Array.from(rowEl.querySelectorAll('span, div'));
        for (const sp of spans) {
          if (sp.children.length > 0) continue;
          const t = normText(sp.textContent);
          const rect = sp.getBoundingClientRect();
          if (rect.width <= 90 && /^#?\s*[۰-۹٠-٩0-9]{1,3}$/.test(t)) {
            const hasHash = t.startsWith('#');
            sp.textContent = (hasHash ? '#' : '') + faRank;
            return true;
          }
        }
        return false;
      };

      const setMyStats = (rankNum, totalClimbed, xpVal, pagesVal) => {
        setRowRankText(myRow, rankNum);
        const parts = getRowParts(myRow);
        if (parts.xpEl) parts.xpEl.textContent = toFa(xpVal);
        if (parts.pagesEl) parts.pagesEl.textContent = toFa(pagesVal) + ' صفحه';
      };

      paintAvatar(myRow, meInitial, meAvatar);

      this._ctx = {
        sc,
        rowParent,
        myRow,
        pitch,
        firstRowTopInSc,
        startRank: config.startRank,
        minListRank: config.minListRank || 4,
        xpStart: config.xpStart,
        xpEnd: config.xpEnd,
        pagesStart: config.pagesStart,
        pagesEnd: config.pagesEnd,
        anchorsXp: config.anchorsXp || {},
        anchorsPages: config.anchorsPages || {},
        meName,
        meInitial,
        meAvatar,
        completedSwaps: 0,
        lastRival: null,
        setRowRankText,
        setMyStats,
      };

      this.applyFrame(0, 0, 0, config.baseWinScrollY ?? 300);
      return { ok: true, rowCount: rows.length, pitch, firstRowTopInSc, hasInnerScroll: Boolean(sc) };
    },

    applyFrame(completedSwaps, swapFrac, normVel, winScrollY) {
      const ctx = this._ctx;
      if (!ctx) return false;
      const { sc, rowParent, myRow, pitch, firstRowTopInSc, startRank, setRowRankText, setMyStats } = ctx;

      if (ctx.lastRival) {
        ctx.lastRival.style.transform = '';
        ctx.lastRival.style.opacity = '';
        ctx.lastRival.removeAttribute('data-vs-lb-rival');
        ctx.lastRival = null;
      }

      while (ctx.completedSwaps < completedSwaps) {
        const prevEl = myRow.previousElementSibling;
        if (!prevEl) break;
        const overtakenNewRank = startRank - ctx.completedSwaps;
        rowParent.insertBefore(myRow, prevEl);
        setRowRankText(prevEl, overtakenNewRank);
        ctx.completedSwaps++;
      }

      const currentRank = Math.max(ctx.minListRank, startRank - ctx.completedSwaps);
      const totalClimbed = Math.max(0, startRank - currentRank);
      const baseXp = Number(ctx.anchorsXp[currentRank] ?? ctx.xpStart);
      const basePages = Number(ctx.anchorsPages[currentRank] ?? ctx.pagesStart);
      let xpNow = baseXp;
      let pagesNow = basePages;
      if (currentRank > ctx.minListRank && swapFrac > 0) {
        const nextRank = currentRank - 1;
        const nextXp = Number(ctx.anchorsXp[nextRank] ?? ctx.xpEnd);
        const nextPages = Number(ctx.anchorsPages[nextRank] ?? ctx.pagesEnd);
        const e = swapEase(swapFrac);
        xpNow = Math.round(baseXp + (nextXp - baseXp) * e);
        pagesNow = Math.round(basePages + (nextPages - basePages) * e);
      }
      setMyStats(currentRank, totalClimbed, xpNow, pagesNow);

      const rival = myRow.previousElementSibling;
      const eSwap = swapEase(swapFrac);
      const liftArc = Math.sin(clamp(swapFrac, 0, 1) * Math.PI);

      if (rival && swapFrac > 0.0005 && currentRank > ctx.minListRank) {
        const dyMe = -eSwap * pitch;
        const dyRival = eSwap * pitch;
        // No scale pop and no rectangular glow: only a clean vertical swap so rows never overlap or clip.
        myRow.style.transform = 'translate3d(0,' + dyMe.toFixed(2) + 'px,0)';
        myRow.style.boxShadow = '0 6px 16px rgba(0,0,0,0.28)';

        rival.setAttribute('data-vs-lb-rival', '1');
        rival.style.transform = 'translate3d(0,' + dyRival.toFixed(2) + 'px,0)';
        rival.style.opacity = '1';
        ctx.lastRival = rival;
      } else {
        myRow.style.transform = 'translate3d(0,0,0)';
        myRow.style.boxShadow = '0 4px 12px rgba(0,0,0,0.22)';
      }

      const listIdx = Math.max(0, (currentRank - ctx.minListRank) - eSwap);
      const myContinuousTop = firstRowTopInSc + listIdx * pitch;
      if (sc) {
        const desiredScTop = myContinuousTop - (sc.clientHeight * 0.48 - pitch * 0.5);
        const maxSc = Math.max(0, sc.scrollHeight - sc.clientHeight);
        sc.scrollTop = clamp(desiredScTop, 0, maxSc);
        window.scrollTo({ top: Math.max(0, winScrollY), behavior: 'instant' });
      } else {
        const desiredWin = Math.max(0, myContinuousTop - (window.innerHeight * 0.48 - pitch * 0.5));
        window.scrollTo({ top: desiredWin, behavior: 'instant' });
      }
      return true;
    },

    resetTransforms() {
      const ctx = this._ctx;
      if (!ctx) return;
      if (ctx.lastRival) {
        ctx.lastRival.style.transform = '';
        ctx.lastRival.style.opacity = '';
        ctx.lastRival.removeAttribute('data-vs-lb-rival');
        ctx.lastRival = null;
      }
      if (ctx.myRow) {
        ctx.myRow.style.transform = '';
        ctx.myRow.style.boxShadow = '';
      }
    },

    setupSwap(oldRects, rivalName) {
      const ctx = this._ctx;
      if (!ctx || !oldRects) return false;
      const main = document.querySelector('main') || document.body;
      const meName = ctx.meName;
      const isVisibleCard = (el) => {
        const r = el.getBoundingClientRect();
        return r.width > 80 && r.height > 36 && r.width < 560 && r.height < 460;
      };
      const findCardByName = (name) => {
        const cards = Array.from(main.querySelectorAll('div, article, section')).filter((el) => {
          if (!isVisibleCard(el)) return false;
          const r = el.getBoundingClientRect();
          if (!(r.top < 620 && r.width > 120 && r.width < 480 && r.height < 440)) return false;
          const txt = el.textContent || '';
          if (!txt.includes(name)) return false;
          return (r.width * r.height) < 160000;
        });
        if (!cards.length) return null;
        let best = null;
        let bestArea = Infinity;
        for (const el of cards) {
          const r = el.getBoundingClientRect();
          const area = r.width * r.height;
          if (area < bestArea) { bestArea = area; best = el; }
        }
        return best;
      };
      const findRowByName = (name) => {
        const scope = document.querySelector('.scroll-brand') || main;
        const rows = Array.from(scope.querySelectorAll('div')).filter((el) => {
          const r = el.getBoundingClientRect();
          if (!(r.height >= 40 && r.height <= 170 && r.width >= 240 && r.width <= 1100)) return false;
          const txt = el.textContent || '';
          if (!txt.includes(name)) return false;
          // A row contains the name once and not a whole list of names.
          return txt.split('\n').join(' ').length < 420;
        });
        if (!rows.length) return null;
        let best = null;
        let bestArea = Infinity;
        for (const el of rows) {
          const r = el.getBoundingClientRect();
          const area = r.width * r.height;
          if (area < bestArea) { bestArea = area; best = el; }
        }
        return best;
      };
      const meCard = findCardByName(meName);
      const rivalRow = findRowByName(rivalName);
      if (!meCard || !rivalRow) {
        ctx.swapAnim = null;
        return { ok: false, hasMe: Boolean(meCard), hasRival: Boolean(rivalRow) };
      }
      paintAvatar(meCard, ctx.meInitial, ctx.meAvatar);
      // Keep the "+97" climb badge hidden until the 4 -> 3 swap has finished.
      const badgeSpans = Array.from(meCard.querySelectorAll('span')).filter((sp) => {
        const cls = String(sp.className || '');
        const t = normText(sp.textContent);
        return /emerald/.test(cls) && (/^\+?\s*[۰-۹0-9]+$/.test(t) || t.includes('+'));
      });
      for (const sp of badgeSpans) {
        // Use visibility (not opacity) so framer-motion's inline opacity animation cannot reveal it mid-swap.
        sp.style.setProperty('visibility', 'hidden', 'important');
        delete sp.dataset.vsShown;
      }
      const mr = meCard.getBoundingClientRect();
      const rr = rivalRow.getBoundingClientRect();
      ctx.swapAnim = {
        meCard,
        rivalRow,
        badgeSpans,
        me: { dx: oldRects.me.left - mr.left, dy: oldRects.me.top - mr.top },
        rival: { dx: oldRects.rival.left - rr.left, dy: oldRects.rival.top - rr.top },
      };
      meCard.style.position = 'relative';
      meCard.style.zIndex = '40';
      meCard.style.willChange = 'transform';
      rivalRow.style.position = 'relative';
      rivalRow.style.zIndex = '35';
      rivalRow.style.willChange = 'transform';
      return { ok: true, me: ctx.swapAnim.me, rival: ctx.swapAnim.rival, badgeCount: badgeSpans.length };
    },

    applySwap(p) {
      const ctx = this._ctx;
      const s = ctx?.swapAnim;
      if (!s) return false;
      const x = clamp(p, 0, 1);
      const e = x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
      const rem = 1 - e;
      s.meCard.style.transform = 'translate3d(' + (s.me.dx * rem).toFixed(2) + 'px,' + (s.me.dy * rem).toFixed(2) + 'px,0)';
      s.rivalRow.style.transform = 'translate3d(' + (s.rival.dx * rem).toFixed(2) + 'px,' + (s.rival.dy * rem).toFixed(2) + 'px,0)';
      // Fade in over the first ~18% so the shape change from row <-> podium card never pops.
      const fade = clamp(x / 0.18, 0, 1);
      s.meCard.style.opacity = fade.toFixed(3);
      s.rivalRow.style.opacity = fade.toFixed(3);
      return true;
    },

    clearSwap() {
      const ctx = this._ctx;
      const s = ctx?.swapAnim;
      if (!s) return;
      for (const el of [s.meCard, s.rivalRow]) {
        if (!el) continue;
        el.style.transform = '';
        el.style.opacity = '';
        el.style.zIndex = '';
        el.style.willChange = '';
        el.style.position = '';
      }
      ctx.swapAnim = null;
    },

    applyPodiumGlide(scTop, winY, totalClimbed, highlightP) {
      const ctx = this._ctx;
      const sc = ctx?.sc || document.querySelector('.scroll-brand');
      if (sc) sc.scrollTop = Math.max(0, scTop);
      window.scrollTo({ top: Math.max(0, winY), behavior: 'instant' });

      const meName = ctx?.meName || 'علیرضا کارگر';
      const meInitial = ctx?.meInitial || 'ع';
      const meAvatar = ctx?.meAvatar || '';
      const fa = toFaPlain(totalClimbed);
      const main = document.querySelector('main') || document.body;

      const myCard = (() => {
        const cards = Array.from(main.querySelectorAll('div, article, section')).filter((el) => {
          const r = el.getBoundingClientRect();
          if (!(r.top < 560 && r.height > 100 && r.height < 440 && r.width > 140 && r.width < 460)) return false;
          const txt = el.textContent || '';
          if (!txt.includes(meName)) return false;
          // Avoid matching the whole leaderboard card / page wrapper: prefer the tightest card.
          const area = r.width * r.height;
          return area < 140000;
        });
        if (!cards.length) return null;
        let best = cards[0];
        let bestArea = Infinity;
        for (const el of cards) {
          const r = el.getBoundingClientRect();
          const area = r.width * r.height;
          if (area < bestArea) { bestArea = area; best = el; }
        }
        return best;
      })();

      if (myCard) {
        paintAvatar(myCard, meInitial, meAvatar);
        const spans = Array.from(myCard.querySelectorAll('span')).filter((sp) => {
          const cls = String(sp.className || '');
          const t = normText(sp.textContent);
          return /emerald/.test(cls) && (/^\+?\s*[۰-۹0-9]+$/.test(t) || t.includes('+'));
        });
        for (const sp of spans) {
          const svg = sp.querySelector('svg');
          sp.textContent = '+' + fa;
          if (svg) sp.prepend(svg);
          // Keep "+97" hidden for the WHOLE swap (also for nodes re-rendered by React/effects),
          // then reveal it only once the podium glide starts (highlightP > 0) with a small pop-in.
          if (highlightP <= 0.001) {
            sp.style.setProperty('visibility', 'hidden', 'important');
            continue;
          }
          if (sp.dataset.vsShown !== '1') {
            sp.dataset.vsShown = '1';
            sp.style.setProperty('visibility', 'visible', 'important');
            try {
              sp.animate(
                [
                  { opacity: 0, transform: 'scale(0.55) translateY(4px)' },
                  { opacity: 1, transform: 'scale(1) translateY(0)' },
                ],
                { duration: 260, easing: 'cubic-bezier(0.2,0.9,0.25,1)' },
              );
            } catch {
              sp.style.opacity = '1';
            }
          }
        }
        // Circular halo ONLY around the round avatar — never a square glow around the whole card/row box.
        const avatarEl = Array.from(myCard.querySelectorAll('span, div')).find((el) =>
          /rounded-full/.test(String(el.className || '')) && el.querySelector('img') === null && el.getBoundingClientRect().width >= 32
        ) || null;
        if (avatarEl) {
          const glow = highlightP > 0 ? Math.sin(clamp(highlightP, 0, 1) * Math.PI) * 0.55 : 0;
          avatarEl.style.boxShadow = glow > 0.02
            ? '0 0 0 2px rgba(212,179,137,0.85), 0 0 26px rgba(212,179,137,' + glow.toFixed(3) + ')'
            : '';
        }
      }
    },
  };
  return true;
}

export async function recordNativeLeaderboardClimb({
  cdp,
  director,
  projectDir,
  cacheDir,
  rawOutDir,
  baseUrl,
  fps = 120,
  rawCodec = 'mp4-master',
  setLiveLeaderboardOverride,
}) {
  const mockModUrl = pathToFileURL(path.join(projectDir, 'mock-data.mjs')).href + `?t=${Date.now()}`;
  const mockMod = await import(mockModUrl);
  const fullLb = Array.isArray(mockMod.LEADERBOARD_ENTRIES) ? mockMod.LEADERBOARD_ENTRIES : [];
  const meBase = fullLb.find((u) => u.isCurrentUser);

  if (fullLb.length < 10 || !meBase) {
    console.warn('   ⚠️ داده‌ی کافی برای ضبط صعود لیدربورد در mock-data.mjs پیدا نشد.');
    return null;
  }

  const others = fullLb.filter((u) => !u.isCurrentUser);
  const targetFinalRank = fullLb.findIndex((u) => u.isCurrentUser) + 1;
  const startRank = fullLb.length;
  const minListRank = 4;
  const totalClimbedAll = Math.max(1, startRank - targetFinalRank);

  // Start just below the real #100 entry from DB/mock, keeping the climb coherent with real rows.
  const lowest = others[others.length - 1] || {};
  const startXp = Math.max(1, (Number(lowest.xpGained) || 240) - 15);
  const startPages = Math.max(1, (Number(lowest.pagesRead) || 13) - 1);

  // Value of the current user when sitting at a given list rank (between the real neighbors).
  const anchorForRank = (rank) => {
    if (rank >= startRank) return { xp: startXp, pages: startPages };
    const safeRank = Math.max(1, Math.min(others.length, rank));
    const below = others[safeRank - 1];
    const above = others[safeRank - 2];
    if (!below) return { xp: startXp, pages: startPages };
    const bx = Math.max(1, Number(below.xpGained) || 0);
    const ax = above ? Math.max(bx, Number(above.xpGained) || bx) : bx;
    const bp = Math.max(0, Number(below.pagesRead) || 0);
    const ap = above ? Math.max(bp, Number(above.pagesRead) || bp) : bp;
    const gapX = ax - bx;
    const gapP = ap - bp;
    const marginX = gapX > 0 ? Math.min(gapX, Math.max(1, Math.round(gapX * 0.08))) : 0;
    const marginP = gapP > 0 ? Math.min(gapP, Math.max(1, Math.round(gapP * 0.08))) : 0;
    return { xp: bx + marginX, pages: bp + marginP };
  };

  const anchorsXp = {};
  const anchorsPages = {};
  for (let r = 1; r <= startRank; r++) {
    const a = anchorForRank(r);
    anchorsXp[r] = a.xp;
    anchorsPages[r] = a.pages;
  }

  const buildSnapshot = (rank) => {
    const clamped = Math.max(1, Math.min(fullLb.length, rank));
    const idx = clamped - 1;
    let xp;
    let pages;
    if (clamped === targetFinalRank) {
      xp = Number(meBase.xpGained) || startXp;
      pages = Number(meBase.pagesRead) || startPages;
    } else {
      const a = anchorForRank(clamped);
      xp = a.xp;
      pages = a.pages;
    }
    const climbed = Math.max(0, startRank - clamped);
    const meLive = { ...meBase, xpGained: xp, pagesRead: pages, rankChange: climbed };
    const ordered = [...others.slice(0, idx), meLive, ...others.slice(idx)].map((u, i) => ({
      ...u,
      rank: i + 1,
    }));
    return {
      period: 'monthly',
      entries: ordered,
      currentUserRank: clamped,
      currentUserRankChange: climbed,
      totalUsers: mockMod.SEEDED_LEADERBOARD?.totalUsers || 1240,
      xp,
      pages,
    };
  };

  const startSnap = buildSnapshot(startRank);
  const finalSnap = buildSnapshot(targetFinalRank);
  setLiveLeaderboardOverride(startSnap);

  await cdp.send('Page.navigate', { url: new URL('/leaderboard', baseUrl).href });
  await sleep(1400);
  await director.eval(`(() => {
    document.documentElement.classList.add('dark');
    document.documentElement.style.colorScheme = 'dark';
    const tabs = Array.from(document.querySelectorAll('button'));
    const mTab = tabs.find((b) => (b.innerText || '').trim() === 'ماه');
    if (mTab) mTab.click();
  })()`);
  await director.waitForText(meBase.name, 5500);
  await sleep(1000);
  await director.eval('window.__VS && window.__VS.upgradeHeaderAuthPill()');

  const installed = await director.eval(`(${installLbFlipEngine.toString()})()`);
  if (!installed) {
    console.warn('   ⚠️ نصب موتور FLIP روی صفحه لیدربورد ناموفق بود.');
    setLiveLeaderboardOverride(null);
    return null;
  }

  const baseWinScrollY = 300;
  const initRes = await director.eval(`window.__VS_LB.init(${JSON.stringify({
    startRank,
    minListRank,
    xpStart: startSnap.xp,
    xpEnd: Number(meBase.xpGained) || startSnap.xp,
    pagesStart: startSnap.pages,
    pagesEnd: Number(meBase.pagesRead) || startSnap.pages,
    anchorsXp,
    anchorsPages,
    meName: meBase.name,
    meInitial: meBase.avatar || 'ع',
    meAvatar: meBase.avatarImage || meBase.image || '',
    baseWinScrollY,
  })})`);

  if (!initRes?.ok) {
    console.warn('   ⚠️ راه‌اندازی موتور FLIP لیدربورد ناموفق بود:', JSON.stringify(initRes));
    setLiveLeaderboardOverride(null);
    return null;
  }
  console.log(`   ✅ موتور FLIP روی ${initRes.rowCount} ردیف واقعی لیدربورد آماده شد (pitch=${initRes.pitch}px)!`);

  const startHoldFrames = Math.round(0.35 * fps);
  const climbFrames = Math.round(5.20 * fps);
  const swapFrames = Math.round(0.42 * fps);
  const podiumGlideFrames = Math.round(0.65 * fps);
  const podiumHoldFrames = Math.round(1.30 * fps);
  const totalFrames = startHoldFrames + climbFrames + swapFrames + podiumGlideFrames + podiumHoldFrames;
  const totalListSwaps = Math.max(1, startRank - minListRank);

  const profile = buildUnifiedClimbProfile(4000);
  const velocityTrack = [];

  const lbLosslessPath = path.join(cacheDir, 'leaderboard-climb.mkv');
  console.log(`\n🏆 ضبط نیتیو 2.5K (وکتور) و ${fps}fps واقعی صعود لیدربورد (#${startRank} -> #${targetFinalRank} · ${totalFrames} فریم دقیق)...`);

  const fastCapture = normalizeCodec(rawCodec) === 'preview-low';
  const rec = new NativeFrameRecorder(cdp, { outPath: lbLosslessPath, fps, fast: fastCapture });
  await rec.start();
  const tWall0 = Date.now();

  const logProgress = (f) => {
    if (f % 30 === 0 || f === totalFrames - 1) {
      const pct = (((f + 1) / totalFrames) * 100).toFixed(1);
      const el = Math.max(0.1, (Date.now() - tWall0) / 1000);
      const rate = (f + 1) / el;
      const eta = Math.max(0, Math.round((totalFrames - f - 1) / Math.max(0.1, rate)));
      process.stdout.write(`\r   🏆 ضبط نیتیو لیدربورد ${fps}fps: ${pct}% (${f + 1}/${totalFrames}) · ${rate.toFixed(1)} f/s · باقی‌مانده: ${eta}s   `);
    }
  };

  let frameIdx = 0;

  await director.eval(`window.__VS_LB.applyFrame(0, 0, 0, ${baseWinScrollY})`);
  await director.eval('new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))');
  await rec.stepFreshFrame(startHoldFrames);
  for (let i = 0; i < startHoldFrames; i++) {
    velocityTrack.push(0);
    logProgress(frameIdx++);
  }

  for (let k = 0; k < climbFrames; k++) {
    const u = k / Math.max(1, climbFrames - 1);
    const { s, v } = profile.sample(u);
    const continuousSwaps = s * totalListSwaps;
    const completedSwaps = Math.min(totalListSwaps, Math.floor(continuousSwaps));
    const swapFrac = completedSwaps >= totalListSwaps ? 0 : (continuousSwaps - completedSwaps);

    const preLift = u > 0.88 ? smootherstep((u - 0.88) / 0.12) : 0;
    const winY = Math.round(baseWinScrollY * (1 - 0.35 * preLift));

    await director.eval(`window.__VS_LB.applyFrame(${completedSwaps}, ${swapFrac.toFixed(5)}, ${v.toFixed(4)}, ${winY})`);
    await director.eval('new Promise((r) => requestAnimationFrame(r))');
    await rec.stepFreshFrame(1);
    velocityTrack.push(Number(v.toFixed(4)));
    logProgress(frameIdx++);
  }

  await director.eval('window.__VS_LB.resetTransforms()');
  const swapRivalName = others[Math.max(0, Math.min(others.length - 1, targetFinalRank - 1))]?.name || '';
  const oldSwapPos = await director.eval(`(() => {
    const sc = document.querySelector('.scroll-brand');
    const rectOf = (el) => { const r = el.getBoundingClientRect(); return { left: r.left, top: r.top, width: r.width, height: r.height }; };
    const meEl = document.querySelector('[data-vs-lb-me="1"]');
    const rivalName = ${JSON.stringify(swapRivalName)};
    const main = document.querySelector('main') || document.body;
    let rivalEl = null;
    if (rivalName) {
      const cards = Array.from(main.querySelectorAll('div, article, section')).filter((el) => {
        const r = el.getBoundingClientRect();
        if (!(r.top < 620 && r.width > 120 && r.width < 480 && r.height > 36 && r.height < 440)) return false;
        const txt = el.textContent || '';
        if (!txt.includes(rivalName)) return false;
        return (r.width * r.height) < 160000;
      });
      cards.sort((a, b) => {
        const ra = a.getBoundingClientRect(); const rb = b.getBoundingClientRect();
        return (ra.width * ra.height) - (rb.width * rb.height);
      });
      rivalEl = cards[0] || null;
    }
    return {
      scTop: sc ? sc.scrollTop : 0,
      winY: window.scrollY,
      me: meEl ? rectOf(meEl) : null,
      rival: rivalEl ? rectOf(rivalEl) : null,
    };
  })()`) || null;

  setLiveLeaderboardOverride(finalSnap);
  // Dispatch refresh AND apply the swap start position in the SAME animation frame (before paint!)
  // so the final podium never flashes first / jumps down before sliding up.
  const swapInit = await director.eval(`(async () => {
    const keep = ${JSON.stringify(oldSwapPos ? { scTop: oldSwapPos.scTop, winY: oldSwapPos.winY } : null)};
    const oldR = ${JSON.stringify(oldSwapPos ? { me: oldSwapPos.me, rival: oldSwapPos.rival } : null)};
    const rivalName = ${JSON.stringify(swapRivalName)};
    const sc = document.querySelector('.scroll-brand');
    const restore = () => {
      if (!keep) return;
      if (sc) sc.scrollTop = Math.max(0, keep.scTop);
      window.scrollTo({ top: Math.max(0, keep.winY), behavior: 'instant' });
    };
    document.documentElement.classList.add('vs-lb-calm');
    if (!oldR || !oldR.me || !oldR.rival) {
      return { ok: false, scTop: sc ? sc.scrollTop : 0, winY: window.scrollY, last: 'no-old-rects' };
    }
    // Install a MutationObserver so the final React commit is caught in the same microtask
    // (BEFORE the first paint) and immediately transformed back to the old positions.
    // This removes the \"podium flashes final -> jumps down -> slides up\" glitch entirely.
    return await new Promise((resolve) => {
      let done = false;
      let tries = 0;
      let obs = null;
      let timer = null;
      let iv = null;
      const finish = (res) => {
        if (done) return;
        done = true;
        try { obs && obs.disconnect(); } catch {}
        if (timer) clearTimeout(timer);
        if (iv) clearInterval(iv);
        resolve({ ...res, scTop: sc ? sc.scrollTop : 0, winY: window.scrollY, tries });
      };
      let last = null;
      const trySetup = () => {
        if (done) return;
        restore();
        const res = window.__VS_LB.setupSwap(oldR, rivalName);
        last = res;
        if (res && res.ok) {
          window.__VS_LB.applySwap(0);
          finish({ ok: true, last: res });
        }
      };
      obs = new MutationObserver(() => { trySetup(); });
      obs.observe(document.body, { childList: true, subtree: true, attributes: false });
      iv = setInterval(() => { tries++; if (!done) trySetup(); }, 24);
      timer = setTimeout(() => {
        trySetup();
        if (!done) finish({ ok: false, last: last || 'timeout' });
      }, 4000);
      window.dispatchEvent(new CustomEvent('bookzi:lb-refresh'));
    });
  })()`) || { ok: false, scTop: 0, winY: Math.round(baseWinScrollY * 0.65) };

  console.log('   🔁 swapInit:', JSON.stringify(swapInit));
  const glideStartPos = { scTop: swapInit.scTop, winY: swapInit.winY };
  if (swapInit.ok) {
    for (let k = 0; k < swapFrames; k++) {
      const p = smootherstep(k / Math.max(1, swapFrames - 1));
      await director.eval(`window.__VS_LB.applyPodiumGlide(${Math.round(glideStartPos.scTop)}, ${Math.round(glideStartPos.winY)}, 0, 0)`);
      await director.eval(`window.__VS_LB.applySwap(${p.toFixed(5)})`);
      await director.eval('new Promise((r) => requestAnimationFrame(r))');
      await rec.stepFreshFrame(1);
      velocityTrack.push(Number((Math.sin(p * Math.PI) * 0.18).toFixed(4)));
      logProgress(frameIdx++);
    }
  } else {
    console.warn('   ⚠️ انیمیشن سواپ ۴ به ۳ آماده نشد:', JSON.stringify(swapInit));
  }
  await director.eval('window.__VS_LB.clearSwap()');

  for (let k = 0; k < podiumGlideFrames; k++) {
    const p = smootherstep(k / Math.max(1, podiumGlideFrames - 1));
    const scTop = Math.round(glideStartPos.scTop * (1 - p));
    const winY = Math.round(glideStartPos.winY * (1 - p));
    const vGlide = Math.sin(p * Math.PI) * 0.28;
    await director.eval(`window.__VS_LB.applyPodiumGlide(${scTop}, ${winY}, ${totalClimbedAll}, ${(p * 0.5).toFixed(4)})`);
    await director.eval('new Promise((r) => requestAnimationFrame(r))');
    await rec.stepFreshFrame(1);
    velocityTrack.push(Number(vGlide.toFixed(4)));
    logProgress(frameIdx++);
  }

  for (let k = 0; k < podiumHoldFrames; k++) {
    const p = k / Math.max(1, podiumHoldFrames - 1);
    const shimmer = p < 0.45 ? (0.5 + (p / 0.45) * 0.5) : 0;
    if (k === 0 || shimmer > 0 || k === Math.ceil(podiumHoldFrames * 0.46)) {
      await director.eval(`window.__VS_LB.applyPodiumGlide(0, 0, ${totalClimbedAll}, ${shimmer.toFixed(4)})`);
      await director.eval('new Promise((r) => requestAnimationFrame(r))');
      await rec.stepFreshFrame(1);
    } else {
      await rec.repeatCurrentFrames(1);
    }
    velocityTrack.push(0);
    logProgress(frameIdx++);
  }

  console.log('');
  const recRes = await rec.stop();
  setLiveLeaderboardOverride(null);

  let rawPremierePath = null;
  if (rawOutDir) {
    const ext = getOutputExtension(rawCodec);
    rawPremierePath = path.join(rawOutDir, `leaderboard-raw-native-${fps}fps${ext}`);
    console.log(`   🎞️ ذخیره نسخه RAW لیدربورد برای Adobe Premiere: ${path.basename(rawPremierePath)} ...`);
    await transcodeLosslessToPremiereRaw(lbLosslessPath, rawPremierePath, fps, rawCodec);
  }

  const meta = {
    file: 'leaderboard-climb.mkv',
    rawPremiereFile: rawPremierePath ? path.relative(projectDir, rawPremierePath).replace(/\\/g, '/') : null,
    duration: recRes.duration,
    fps,
    frames: recRes.frames,
    uniqueCaptures: recRes.uniqueCaptures,
    startRank,
    endRank: targetFinalRank,
    totalClimbed: totalClimbedAll,
    steps: totalClimbedAll,
    podiumReachRatio: Number(((startHoldFrames + climbFrames + swapFrames + podiumGlideFrames * 0.72) / totalFrames).toFixed(4)),
    velocityTrack,
  };
  console.log(`✅ لیدربورد نیتیو ${fps}fps ذخیره شد! (${meta.duration}s · ${meta.frames} فریم · ${meta.uniqueCaptures} فریم یکتا · #${startRank} -> #${targetFinalRank} · +${totalClimbedAll}${fastCapture ? ' · FAST PREVIEW' : ''})`);
  return meta;
}
