import { createStudio, clamp01, easeInOutCubic, easeOutCubic, easeOutExpo, sleep } from '../engine.mjs';

export default async function runShowcase01() {
  const s = await createStudio('01-showcase', 'http://localhost:3000/');

  // Ensure we start in LIGHT MODE (warm cream paper!) so we can switch to DARK MODE live!
  await s.eval(`
    document.documentElement.classList.remove('dark');
    try { localStorage.setItem('theme', 'light'); } catch {}
  `);
  await sleep(300);

  // Measure real coordinates on Home
  const homeCoords = JSON.parse(await s.eval(`JSON.stringify((() => {
    const startBtn = [...document.querySelectorAll('a')].find(a => (a.innerText || '').includes('شروع رایگان'));
    const libNav = [...document.querySelectorAll('header a, nav a')].find(a => (a.innerText || '').trim() === 'کتابخانه');
    const themeBtn = [...document.querySelectorAll('header button')].find(b => {
      const al = (b.getAttribute('aria-label') || '') + ' ' + (b.getAttribute('title') || '');
      return /تم|حالت|تاریک|روشن|theme|dark|light|شب|روز/i.test(al);
    }) || [...document.querySelectorAll('header button')].find(b => {
      const r = b.getBoundingClientRect();
      return r.left > 60 && r.left < 220 && r.width > 24 && r.width < 56;
    });
    const pt = (el, fallback) => {
      if (!el) return fallback;
      const r = el.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    };
    return {
      start: pt(startBtn, { x: 1495, y: 596 }),
      libNav: pt(libNav, { x: 1217, y: 39 }),
      theme: pt(themeBtn, { x: 138, y: 39 })
    };
  })())`));

  // ---- 1) INTRO: Warm cream editorial split-text reveal (Addx Studio vibe) — 2.2s ----
  s.sfx('whoosh', { dur: 0.55 });
  await s.frames(66, async (t) => {
    const inP = easeOutExpo(clamp01(t / 0.35));
    const outP = easeInOutCubic(clamp01((t - 0.72) / 0.28));
    const op = t < 0.72 ? inP : 1 - outP;
    const spread = (1 - inP) * 52;
    const iconScale = 0.9 + 0.1 * inP;
    await s.eval(`window.__bz.setCard({ opacity: ${op.toFixed(3)}, mode: 'light', right: 'بوکزی', left: 'Bookzi', sub: 'کتاب‌های انگلیسی، با زیرنویس فارسی', spread: ${spread.toFixed(1)}, scale: ${iconScale.toFixed(3)} }); window.__bz.setCursor(960,540,0,1); window.__bz.setCaption('',0);`);
  });
  await s.eval(`window.__bz.setCard({ opacity: 0 });`);

  // ---- 2) LIGHT MODE HOME HERO: Glide cursor to "شروع رایگان" — 2.8s ----
  await s.frames(84, async (t) => {
    const curIn = clamp01((t - 0.08) / 0.22);
    const mp = easeInOutCubic(clamp01((t - 0.12) / 0.58));
    const cx = 920 + (homeCoords.start.x - 920) * mp;
    const cy = 660 + (homeCoords.start.y - 660) * mp;
    const capOp = t < 0.18 ? easeOutCubic(t / 0.18) : t > 0.82 ? 1 - easeInOutCubic((t - 0.82) / 0.18) : 1;
    await s.eval(`window.__bz.setCursor(${cx.toFixed(1)}, ${cy.toFixed(1)}, ${curIn.toFixed(3)}, 1); window.__bz.setCaption('شروع رایگان و بدون ثبت‌نام اجباری', ${capOp.toFixed(3)}, ${((1 - capOp) * 14).toFixed(1)});`);
  });

  // ---- 3) LIVE THEME SWITCH: Light Mode → Dark Mode! — 2.6s ----
  s.sfx('whoosh', { dur: 0.4 });
  let themeSwitched = false;
  await s.frames(78, async (t) => {
    const mp = easeInOutCubic(clamp01(t / 0.45));
    const cx = homeCoords.start.x + (homeCoords.theme.x - homeCoords.start.x) * mp;
    const cy = homeCoords.start.y + (homeCoords.theme.y - homeCoords.start.y) * mp;
    const clickP = t >= 0.48 ? clamp01((t - 0.48) / 0.3) : 0;
    const curScale = t >= 0.46 && t <= 0.56 ? 0.84 : 1;
    if (t >= 0.5 && !themeSwitched) {
      themeSwitched = true;
      s.sfx('click');
      s.sfx('theme');
      await s.eval(`
        const btn = [...document.querySelectorAll('header button')].find(b => {
          const al = (b.getAttribute('aria-label') || '') + ' ' + (b.getAttribute('title') || '');
          return /تم|حالت|تاریک|روشن|theme|dark|light|شب|روز/i.test(al);
        });
        if (btn) btn.click();
        else document.documentElement.classList.add('dark');
      `);
    }
    const capOp = t < 0.18 ? easeOutCubic(t / 0.18) : t > 0.84 ? 1 - easeInOutCubic((t - 0.84) / 0.16) : 1;
    await s.eval(`window.__bz.setCursor(${cx.toFixed(1)}, ${cy.toFixed(1)}, 1, ${curScale}); window.__bz.setRipple(${homeCoords.theme.x.toFixed(1)}, ${homeCoords.theme.y.toFixed(1)}, ${clickP.toFixed(3)}); window.__bz.setCaption('حالت روز و شب — مناسب مطالعه طولانی', ${capOp.toFixed(3)}, ${((1 - capOp) * 14).toFixed(1)});`);
  });

  // ---- 4) SMOOTH SCROLL DOWN TO FEATURED BOOKS (Dark Mode) — 3.4s ----
  s.sfx('whoosh', { dur: 0.5 });
  await s.frames(102, async (t) => {
    const sp = easeInOutCubic(clamp01(t / 0.85));
    const sy = Math.round(sp * 1380);
    const cx = homeCoords.theme.x + (1280 - homeCoords.theme.x) * sp;
    const cy = homeCoords.theme.y + (540 - homeCoords.theme.y) * sp;
    const capOp = t < 0.15 ? easeOutCubic(t / 0.15) : t > 0.85 ? 1 - easeInOutCubic((t - 0.85) / 0.15) : 1;
    await s.eval(`window.scrollTo(0, ${sy}); window.__bz.setCursor(${cx.toFixed(1)}, ${cy.toFixed(1)}, 1, 1); window.__bz.setCaption('کتاب‌های پرفروش دنیا با ترجمه و صوت طبیعی', ${capOp.toFixed(3)}, ${((1 - capOp) * 14).toFixed(1)});`);
  });

  // ---- 5) RETURN TO TOP & CLICK "کتابخانه" — 2.2s ----
  await s.frames(66, async (t) => {
    const sp = easeInOutCubic(clamp01(t / 0.55));
    const sy = Math.round(1380 * (1 - sp));
    const mp = easeInOutCubic(clamp01((t - 0.15) / 0.5));
    const cx = 1280 + (homeCoords.libNav.x - 1280) * mp;
    const cy = 540 + (homeCoords.libNav.y - 540) * mp;
    const clickP = t >= 0.7 ? clamp01((t - 0.7) / 0.28) : 0;
    const curScale = t >= 0.68 && t <= 0.78 ? 0.84 : 1;
    await s.eval(`window.scrollTo(0, ${sy}); window.__bz.setCursor(${cx.toFixed(1)}, ${cy.toFixed(1)}, 1, ${curScale}); window.__bz.setRipple(${homeCoords.libNav.x.toFixed(1)}, ${homeCoords.libNav.y.toFixed(1)}, ${clickP.toFixed(3)}); window.__bz.setCaption('', 0);`);
  });
  s.sfx('click');
  s.sfx('whoosh', { dur: 0.42 });

  // ---- 6) LIBRARY SHOWCASE (/library) — 3.6s ----
  await s.navigate('http://localhost:3000/library', 2000);
  await s.eval(`document.documentElement.classList.add('dark');`);
  await sleep(250);
  // Save crisp clean thumbnail with zero dev badge and zero cursor clutter!
  await s.saveThumb();

  const libTarget = JSON.parse(await s.eval(`JSON.stringify((() => {
    const card = [...document.querySelectorAll('a[href*="/books/"]')].find(a => (a.getAttribute('href') || '').includes('atomic-habits')) || document.querySelector('a[href*="/books/"]');
    const r = card ? card.getBoundingClientRect() : { left: 1320, top: 430, width: 180, height: 280 };
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, href: card ? card.getAttribute('href') : '/books/atomic-habits' };
  })())`));

  await s.frames(108, async (t) => {
    const mp = easeInOutCubic(clamp01(t / 0.45));
    const cx = homeCoords.libNav.x + (libTarget.x - homeCoords.libNav.x) * mp;
    const cy = homeCoords.libNav.y + (libTarget.y - homeCoords.libNav.y) * mp;
    const clickP = t >= 0.78 ? clamp01((t - 0.78) / 0.22) : 0;
    const curScale = t >= 0.76 && t <= 0.85 ? 0.84 : 1;
    const capOp = t < 0.14 ? easeOutCubic(t / 0.14) : t > 0.84 ? 1 - easeInOutCubic((t - 0.84) / 0.16) : 1;
    await s.eval(`window.__bz.setCursor(${cx.toFixed(1)}, ${cy.toFixed(1)}, 1, ${curScale}); window.__bz.setRipple(${libTarget.x.toFixed(1)}, ${libTarget.y.toFixed(1)}, ${clickP.toFixed(3)}); window.__bz.setCaption('کتابخانه سطح‌بندی‌شده A1 تا C2', ${capOp.toFixed(3)}, ${((1 - capOp) * 14).toFixed(1)});`);
  });
  s.sfx('click');
  s.sfx('whoosh', { dur: 0.45 });

  // ---- 7) READER PEEK (/books/read/atomic-habits) — 3.4s ----
  await s.navigate('http://localhost:3000/books/read/atomic-habits', 2200);
  await s.eval(`document.documentElement.classList.add('dark');`);
  await s.frames(102, async (t) => {
    const sp = easeInOutCubic(clamp01((t - 0.2) / 0.68));
    const sy = Math.round(sp * 380);
    const cx = 1100 - sp * 160;
    const cy = 500 + Math.sin(sp * Math.PI) * -40;
    const capOp = t < 0.16 ? easeOutCubic(t / 0.16) : t > 0.84 ? 1 - easeInOutCubic((t - 0.84) / 0.16) : 1;
    await s.eval(`window.scrollTo(0, ${sy}); window.__bz.setCursor(${cx.toFixed(1)}, ${cy.toFixed(1)}, 1, 1); window.__bz.setCaption('کتاب‌خوان دوزبانه با زیرنویس فارسی قابل کنترل', ${capOp.toFixed(3)}, ${((1 - capOp) * 14).toFixed(1)});`);
  });

  // ---- 8) OUTRO: Warm Dark Sepia editorial finish — 2.2s ----
  s.sfx('whoosh', { dur: 0.55 });
  await s.frames(66, async (t) => {
    const op = easeInOutCubic(clamp01(t / 0.34));
    const spread = (1 - easeOutExpo(clamp01(t / 0.5))) * 46;
    const iconScale = 0.92 + 0.08 * easeOutExpo(clamp01(t / 0.55));
    await s.eval(`window.__bz.setCard({ opacity: ${op.toFixed(3)}, mode: 'dark', right: 'بوکزی', left: 'Bookzi', sub: 'مطالعه کتاب‌های انگلیسی با زیرنویس فارسی', spread: ${spread.toFixed(1)}, scale: ${iconScale.toFixed(3)} }); window.__bz.setCaption('', 0); window.__bz.setCursor(0,0,0,1);`);
  });

  const result = await s.finish();
  console.log(`✅ Showcase 01 ready!`);
  console.log(`   Duration: ${result.duration.toFixed(1)}s (${result.frames} frames)`);
  console.log(`   Video: ${result.outVideo}`);
  console.log(`   Thumb: ${result.outThumb}`);
}
