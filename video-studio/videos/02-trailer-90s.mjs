import { createStudio, clamp01, easeInOutCubic, easeOutCubic, easeOutExpo, sleep } from '../engine.mjs';

export default async function runTrailer90s() {
  const s = await createStudio('02-trailer-90s', 'http://localhost:3000/');

  // Start in warm cream Light Mode
  await s.eval(`
    document.documentElement.classList.remove('dark');
    try { localStorage.setItem('theme', 'light'); } catch {}
  `);
  await sleep(250);

  const hc = JSON.parse(await s.eval(`JSON.stringify((() => {
    const pt = (el, fb) => {
      if (!el) return fb;
      const r = el.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    };
    const startBtn = [...document.querySelectorAll('a')].find(a => (a.innerText || '').includes('شروع رایگان'));
    const libNav = [...document.querySelectorAll('header a, nav a')].find(a => (a.innerText || '').trim() === 'کتابخانه');
    const themeBtn = [...document.querySelectorAll('header button')].find(b => {
      const al = (b.getAttribute('aria-label') || '') + ' ' + (b.getAttribute('title') || '');
      return /تم|حالت|تاریک|روشن|theme|dark|light|شب|روز/i.test(al);
    }) || [...document.querySelectorAll('header button')].find(b => {
      const r = b.getBoundingClientRect();
      return r.left > 60 && r.left < 220 && r.width > 24 && r.width < 56;
    });
    return {
      start: pt(startBtn, { x: 1495, y: 596 }),
      libNav: pt(libNav, { x: 1217, y: 39 }),
      theme: pt(themeBtn, { x: 138, y: 39 })
    };
  })())`));

  // ---- 1) INTRO (3.0s = 90f) ----
  s.sfx('whoosh', { dur: 0.55 });
  await s.frames(90, async (t) => {
    const inP = easeOutExpo(clamp01(t / 0.35));
    const outP = easeInOutCubic(clamp01((t - 0.74) / 0.26));
    const op = t < 0.74 ? inP : 1 - outP;
    const spread = (1 - inP) * 58;
    const sc = 0.9 + 0.1 * inP;
    await s.eval(`window.__bz.setCard({ opacity: ${op.toFixed(3)}, mode: 'light', right: 'بوکزی', left: 'Bookzi', sub: 'پلتفرم کتاب‌خوانی انگلیسی با زیرنویس فارسی', spread: ${spread.toFixed(1)}, scale: ${sc.toFixed(3)} }); window.__bz.setCursor(960,540,0,1); window.__bz.setCaption('',0);`);
  });
  await s.eval(`window.__bz.setCard({ opacity: 0 });`);

  // ---- 2) HOME HERO LIGHT MODE + LIVE THEME SWITCH (7.0s = 210f) ----
  let themeSwitched = false;
  await s.frames(210, async (t) => {
    let cx = 960, cy = 620, curOp = 1, curScale = 1, clickP = 0;
    if (t < 0.42) {
      const p = easeInOutCubic(t / 0.42);
      cx = 920 + (hc.start.x - 920) * p;
      cy = 680 + (hc.start.y - 680) * p;
      curOp = clamp01(t / 0.1);
    } else {
      const p = easeInOutCubic(clamp01((t - 0.42) / 0.26));
      cx = hc.start.x + (hc.theme.x - hc.start.x) * p;
      cy = hc.start.y + (hc.theme.y - hc.start.y) * p;
      clickP = t >= 0.7 ? clamp01((t - 0.7) / 0.18) : 0;
      curScale = t >= 0.68 && t <= 0.75 ? 0.84 : 1;
      if (t >= 0.71 && !themeSwitched) {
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
    }
    const text = t < 0.44 ? 'ورود سریع و بدون ثبت‌نام اجباری' : 'تم گرم کاغذی و دارک‌مود لوکس';
    const capOp = t < 0.08 ? easeOutCubic(t / 0.08) : t > 0.92 ? 1 - easeInOutCubic((t - 0.92) / 0.08) : 1;
    await s.eval(`window.__bz.setCursor(${cx.toFixed(1)}, ${cy.toFixed(1)}, ${curOp.toFixed(3)}, ${curScale}); window.__bz.setRipple(${hc.theme.x.toFixed(1)}, ${hc.theme.y.toFixed(1)}, ${clickP.toFixed(3)}); window.__bz.setCaption('${text}', ${capOp.toFixed(3)}, ${((1 - capOp) * 14).toFixed(1)});`);
  });

  // ---- 3) HOME SCROLL SHOWCASE (6.0s = 180f) ----
  s.sfx('whoosh', { dur: 0.48 });
  await s.frames(180, async (t) => {
    const sp = easeInOutCubic(clamp01(t / 0.86));
    const sy = Math.round(sp * 1550);
    const cx = hc.theme.x + (1280 - hc.theme.x) * sp;
    const cy = hc.theme.y + (500 - hc.theme.y) * sp;
    const capOp = t < 0.1 ? easeOutCubic(t / 0.1) : t > 0.9 ? 1 - easeInOutCubic((t - 0.9) / 0.1) : 1;
    await s.eval(`window.scrollTo(0, ${sy}); window.__bz.setCursor(${cx.toFixed(1)}, ${cy.toFixed(1)}, 1, 1); window.__bz.setCaption('کتاب‌های پرفروش دنیا، یکجا در بوکزی', ${capOp.toFixed(3)}, ${((1 - capOp) * 14).toFixed(1)});`);
  });

  // ---- 4) LIBRARY (/library) (8.0s = 240f) ----
  s.sfx('click');
  s.sfx('whoosh', { dur: 0.42 });
  await s.navigate('http://localhost:3000/library', 1800);
  await s.eval(`document.documentElement.classList.add('dark');`);
  await sleep(200);
  await s.saveThumb();

  const libInfo = JSON.parse(await s.eval(`JSON.stringify((() => {
    const card = [...document.querySelectorAll('a[href*="/books/"]')].find(a => (a.getAttribute('href') || '').includes('atomic-habits')) || document.querySelector('a[href*="/books/"]');
    const r = card ? card.getBoundingClientRect() : { left: 1320, top: 430, width: 180, height: 280 };
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, maxScroll: Math.max(0, document.documentElement.scrollHeight - window.innerHeight) };
  })())`));

  await s.frames(240, async (t) => {
    let sy = 0, cx = 1280, cy = 440, clickP = 0, curScale = 1;
    if (t < 0.55) {
      const p = easeInOutCubic(t / 0.55);
      sy = Math.round(p * Math.min(420, libInfo.maxScroll));
      cx = 1220 - p * 420;
      cy = 420 + Math.sin(p * Math.PI) * 60;
    } else {
      const p = easeInOutCubic((t - 0.55) / 0.3);
      sy = Math.round((1 - p) * Math.min(420, libInfo.maxScroll));
      cx = 800 + (libInfo.x - 800) * p;
      cy = 420 + (libInfo.y - 420) * p;
      clickP = t >= 0.88 ? clamp01((t - 0.88) / 0.12) : 0;
      curScale = t >= 0.86 && t <= 0.93 ? 0.84 : 1;
    }
    const capOp = t < 0.08 ? easeOutCubic(t / 0.08) : t > 0.9 ? 1 - easeInOutCubic((t - 0.9) / 0.1) : 1;
    await s.eval(`window.scrollTo(0, ${sy}); window.__bz.setCursor(${cx.toFixed(1)}, ${cy.toFixed(1)}, 1, ${curScale}); window.__bz.setRipple(${libInfo.x.toFixed(1)}, ${libInfo.y.toFixed(1)}, ${clickP.toFixed(3)}); window.__bz.setCaption('کتابخانه سطح‌بندی‌شده A1 تا C2 با جست‌وجو و فیلتر ژانر', ${capOp.toFixed(3)}, ${((1 - capOp) * 14).toFixed(1)});`);
  });

  // ---- 5) BOOK DETAILS PAGE (/books/atomic-habits) (10.0s = 300f) ----
  s.sfx('click');
  s.sfx('whoosh', { dur: 0.45 });
  await s.navigate('http://localhost:3000/books/atomic-habits', 1800);
  await s.eval(`document.documentElement.classList.add('dark');`);
  await sleep(180);

  const detailInfo = JSON.parse(await s.eval(`JSON.stringify((() => {
    const readBtn = [...document.querySelectorAll('a, button')].find(el => /شروع مطالعه|ادامه مطالعه|خواندن/.test(el.innerText || ''));
    const r = readBtn ? readBtn.getBoundingClientRect() : { left: 1180, top: 460, width: 160, height: 48 };
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, maxScroll: Math.max(0, document.documentElement.scrollHeight - window.innerHeight) };
  })())`));

  await s.frames(300, async (t) => {
    let sy = 0, cx = 1100, cy = 440, clickP = 0, curScale = 1;
    if (t < 0.56) {
      const p = easeInOutCubic(t / 0.56);
      sy = Math.round(p * Math.min(820, detailInfo.maxScroll));
      cx = 1180 - p * 260;
      cy = 480 + Math.sin(p * Math.PI) * -50;
    } else {
      const p = easeInOutCubic(clamp01((t - 0.56) / 0.3));
      sy = Math.round((1 - p) * Math.min(820, detailInfo.maxScroll));
      cx = 920 + (detailInfo.x - 920) * p;
      cy = 480 + (detailInfo.y - 480) * p;
      clickP = t >= 0.88 ? clamp01((t - 0.88) / 0.12) : 0;
      curScale = t >= 0.86 && t <= 0.93 ? 0.84 : 1;
    }
    const text = t < 0.55 ? 'صفحه جزئیات کتاب — سطح، معرفی و فهرست فصل‌ها' : 'ورود فوری به کتاب‌خوان دوزبانه';
    const capOp = t < 0.08 ? easeOutCubic(t / 0.08) : t > 0.9 ? 1 - easeInOutCubic((t - 0.9) / 0.1) : 1;
    await s.eval(`window.scrollTo(0, ${sy}); window.__bz.setCursor(${cx.toFixed(1)}, ${cy.toFixed(1)}, 1, ${curScale}); window.__bz.setRipple(${detailInfo.x.toFixed(1)}, ${detailInfo.y.toFixed(1)}, ${clickP.toFixed(3)}); window.__bz.setCaption('${text}', ${capOp.toFixed(3)}, ${((1 - capOp) * 14).toFixed(1)});`);
  });

  // ---- 6) BILINGUAL READER (/books/read/atomic-habits) (15.0s = 450f) ----
  s.sfx('click');
  s.sfx('whoosh', { dur: 0.48 });
  await s.navigate('http://localhost:3000/books/read/atomic-habits', 2200);
  await s.eval(`document.documentElement.classList.add('dark');`);
  await sleep(220);

  const readerMax = Number(await s.eval(`Math.max(300, document.documentElement.scrollHeight - window.innerHeight)`));
  await s.frames(450, async (t) => {
    const sp = easeInOutCubic(clamp01((t - 0.06) / 0.86));
    const sy = Math.round(sp * Math.min(1150, readerMax));
    const cx = 1040 + Math.sin(t * Math.PI * 2) * 140;
    const cy = 460 + Math.cos(t * Math.PI * 1.5) * 70;
    const text = t < 0.34 ? 'متن انگلیسی کنار زیرنویس فارسی روان' : t < 0.67 ? 'معنی و تلفظ فوری با یک کلیک وسط متن' : 'پخش صوت طبیعی هماهنگ و دستیار هوش مصنوعی';
    const capOp = t < 0.06 ? easeOutCubic(t / 0.06) : t > 0.92 ? 1 - easeInOutCubic((t - 0.92) / 0.08) : 1;
    await s.eval(`window.scrollTo(0, ${sy}); window.__bz.setCursor(${cx.toFixed(1)}, ${cy.toFixed(1)}, 1, 1); window.__bz.setCaption('${text}', ${capOp.toFixed(3)}, ${((1 - capOp) * 14).toFixed(1)});`);
  });

  // ---- 7) VOCABULARY & LEITNER (/vocabulary) (9.0s = 270f) ----
  s.sfx('click');
  s.sfx('whoosh', { dur: 0.42 });
  await s.navigate('http://localhost:3000/vocabulary', 1800);
  await s.eval(`document.documentElement.classList.add('dark');`);
  await s.frames(270, async (t) => {
    const sp = easeInOutCubic(clamp01((t - 0.1) / 0.75));
    const sy = Math.round(sp * 380);
    const cx = 1150 - sp * 340;
    const cy = 430 + Math.sin(sp * Math.PI) * 50;
    const capOp = t < 0.08 ? easeOutCubic(t / 0.08) : t > 0.9 ? 1 - easeInOutCubic((t - 0.9) / 0.1) : 1;
    await s.eval(`window.scrollTo(0, ${sy}); window.__bz.setCursor(${cx.toFixed(1)}, ${cy.toFixed(1)}, 1, 1); window.__bz.setCaption('دفترچه واژگان، لایتنر هوشمند و ۶ بازی تعاملی', ${capOp.toFixed(3)}, ${((1 - capOp) * 14).toFixed(1)});`);
  });

  // ---- 8) QUOTES STUDIO (/quotes) (9.0s = 270f) ----
  s.sfx('click');
  s.sfx('whoosh', { dur: 0.42 });
  await s.navigate('http://localhost:3000/quotes', 1800);
  await s.eval(`document.documentElement.classList.add('dark');`);
  await s.frames(270, async (t) => {
    const sp = easeInOutCubic(clamp01((t - 0.1) / 0.75));
    const sy = Math.round(sp * 420);
    const cx = 860 + sp * 320;
    const cy = 440 + Math.sin(sp * Math.PI) * -45;
    const capOp = t < 0.08 ? easeOutCubic(t / 0.08) : t > 0.9 ? 1 - easeInOutCubic((t - 0.9) / 0.1) : 1;
    await s.eval(`window.scrollTo(0, ${sy}); window.__bz.setCursor(${cx.toFixed(1)}, ${cy.toFixed(1)}, 1, 1); window.__bz.setCaption('استودیوی ساخت کارت نقل‌قول آماده استوری', ${capOp.toFixed(3)}, ${((1 - capOp) * 14).toFixed(1)});`);
  });

  // ---- 9) LEADERBOARD (/leaderboard) (9.0s = 270f) ----
  s.sfx('click');
  s.sfx('whoosh', { dur: 0.42 });
  await s.navigate('http://localhost:3000/leaderboard', 1800);
  await s.eval(`document.documentElement.classList.add('dark');`);
  await s.frames(270, async (t) => {
    const sp = easeInOutCubic(clamp01((t - 0.1) / 0.75));
    const sy = Math.round(sp * 380);
    const cx = 1080 - sp * 260;
    const cy = 460 + Math.sin(sp * Math.PI) * 35;
    const capOp = t < 0.08 ? easeOutCubic(t / 0.08) : t > 0.9 ? 1 - easeInOutCubic((t - 0.9) / 0.1) : 1;
    await s.eval(`window.scrollTo(0, ${sy}); window.__bz.setCursor(${cx.toFixed(1)}, ${cy.toFixed(1)}, 1, 1); window.__bz.setCaption('رقابت، لیدربورد، رکورد روزانه و ۲۲ دستاورد', ${capOp.toFixed(3)}, ${((1 - capOp) * 14).toFixed(1)});`);
  });

  // ---- 10) DASHBOARD (/dashboard) (10.0s = 300f) ----
  s.sfx('click');
  s.sfx('whoosh', { dur: 0.42 });
  await s.navigate('http://localhost:3000/dashboard', 1800);
  await s.eval(`document.documentElement.classList.add('dark');`);
  await s.frames(300, async (t) => {
    const sp = easeInOutCubic(clamp01((t - 0.1) / 0.78));
    const sy = Math.round(sp * 450);
    const cx = 980 + Math.sin(t * Math.PI) * 180;
    const cy = 440 + Math.cos(t * Math.PI) * 40;
    const capOp = t < 0.08 ? easeOutCubic(t / 0.08) : t > 0.9 ? 1 - easeInOutCubic((t - 0.9) / 0.1) : 1;
    await s.eval(`window.scrollTo(0, ${sy}); window.__bz.setCursor(${cx.toFixed(1)}, ${cy.toFixed(1)}, 1, 1); window.__bz.setCaption('داشبورد مطالعه و آمار پیشرفت روزانه', ${capOp.toFixed(3)}, ${((1 - capOp) * 14).toFixed(1)});`);
  });

  // ---- 11) OUTRO (4.0s = 120f) ----
  s.sfx('whoosh', { dur: 0.6 });
  await s.frames(120, async (t) => {
    const op = easeInOutCubic(clamp01(t / 0.28));
    const spread = (1 - easeOutExpo(clamp01(t / 0.45))) * 52;
    const sc = 0.9 + 0.1 * easeOutExpo(clamp01(t / 0.5));
    await s.eval(`window.__bz.setCard({ opacity: ${op.toFixed(3)}, mode: 'dark', right: 'بوکزی', left: 'Bookzi', sub: 'مطالعه کتاب‌های انگلیسی با زیرنویس فارسی', spread: ${spread.toFixed(1)}, scale: ${sc.toFixed(3)} }); window.__bz.setCaption('', 0); window.__bz.setCursor(0,0,0,1);`);
  });

  const result = await s.finish();
  console.log(`✅ Trailer 90s ready!`);
  console.log(`   Duration: ${result.duration.toFixed(1)}s (${result.frames} frames)`);
  console.log(`   Video: ${result.outVideo}`);
  console.log(`   Thumb: ${result.outThumb}`);
}
