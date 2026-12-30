import fs from 'node:fs';
import path from 'node:path';
import { encode } from 'next-auth/jwt';
import { createStudio, sleep, OUT_DIR } from '../video-studio/engine.mjs';

const BASE = 'http://localhost:3000';
const SHOTS = path.join(OUT_DIR, 'probe');
fs.mkdirSync(SHOTS, { recursive: true });

const secret = process.env.NEXTAUTH_SECRET;
if (!secret) throw new Error('NEXTAUTH_SECRET missing');

const token = await encode({
  token: {
    id: 'u_demo_alireza',
    name: 'علیرضا محمدی',
    email: 'alireza@bookzi.ir',
    role: 'OWNER',
    username: 'alireza',
    onboardingCompleted: true,
    englishLevel: 'B2',
    _lastDbCheck: 0,
  },
  secret,
});

const s = await createStudio('probe-interactions', BASE + '/');
const shot = async (name) => {
  const { data } = await s.cdp.send('Page.captureScreenshot', { format: 'png', fromSurface: true });
  fs.writeFileSync(path.join(SHOTS, `${name}.png`), Buffer.from(data, 'base64'));
  console.log('shot', name);
};
const waitFor = async (expr, timeout = 20000, step = 250) => {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) {
    try {
      if (await s.eval(`(() => { try { return Boolean(${expr}); } catch { return false; } })()`)) return true;
    } catch {}
    await sleep(step);
  }
  return false;
};
const findAndClick = async (label) => {
  const r = await s.eval(`(() => {
    const label = ${JSON.stringify(label)};
    const norm = (e) => ((e.getAttribute('aria-label') || '') + ' ' + (e.getAttribute('title') || '') + ' ' + (e.innerText || '')).replace(/\\s+/g, ' ').trim();
    const scopes = [document.querySelector('[role="dialog"]'), document].filter(Boolean);
    for (const sc of scopes) {
      const els = [...sc.querySelectorAll('button, a, [role="button"]')].filter((e) => e.getClientRects().length > 0);
      const el = els.find((e) => norm(e) === label) || els.find((e) => norm(e).includes(label));
      if (el) { el.click(); return norm(el).slice(0, 80); }
    }
    return null;
  })()`);
  console.log('click', JSON.stringify(label), '=>', JSON.stringify(r));
  return r;
};

const locate = async (needle) => {
  const r = await s.eval(`(() => {
    const needle = ${JSON.stringify(needle)};
    const root = document.querySelector('[role="article"]') || document.querySelector('main') || document.body;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const nodes = [];
    let full = '';
    let node;
    while ((node = walker.nextNode())) {
      const text = node.nodeValue || '';
      if (!text.trim()) continue;
      nodes.push({ node, start: full.length });
      full += text;
    }
    const idx = full.indexOf(needle);
    if (idx < 0) return { error: 'not found', sample: full.slice(0, 200) };
    const end = idx + needle.length;
    const locatePos = (offset) => {
      for (let i = nodes.length - 1; i >= 0; i--) {
        const n = nodes[i];
        if (offset >= n.start && offset <= n.start + (n.node.nodeValue || '').length) {
          return { node: n.node, offset: offset - n.start };
        }
      }
      return null;
    };
    const a = locatePos(idx);
    const b = locatePos(end);
    if (!a || !b) return { error: 'map failed' };
    const range = document.createRange();
    range.setStart(a.node, a.offset);
    range.setEnd(b.node, b.offset);
    const rect = range.getBoundingClientRect();
    if (rect.width < 2) return { error: 'zero rect' };
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
    const target = a.node.parentElement || root;
    target.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true, clientX: rect.left + rect.width / 2, clientY: rect.top + rect.height / 2 }));
    return { x: Math.round(rect.left), y: Math.round(rect.top), w: Math.round(rect.width), h: Math.round(rect.height) };
  })()`);
  console.log('locate', needle.slice(0, 30), '=>', JSON.stringify(r));
  return r;
};

try {
  await sleep(1200);
  await s.eval(`document.cookie = ${JSON.stringify(`next-auth.session-token=${token}; path=/; SameSite=Lax`)}; location.href = '/';`);
  await sleep(3000);
  await s.inject();
  await s.eval(`(() => {
    localStorage.setItem('theme', 'light');
    localStorage.removeItem('ky_hl_atomic-habits');
    localStorage.removeItem('ky_saved_quotes');
    localStorage.setItem('ky_reader_prefs', JSON.stringify({
      fontSize: 24, lineHeight: 1.85, letterSpacing: 0, theme: 'light', showSubtitles: false,
      translationMode: 'paragraph', language: 'english', autoScrollInterval: 15, columnWidth: 'wide',
      margin: 'normal', layout: 'continuous', fontFamily: 'vazirmatn', showParagraphNumbers: false, dropCaps: false,
    }));
    document.documentElement.classList.remove('dark');
    document.documentElement.style.colorScheme = 'light';
  })()`);

  await s.navigate(BASE + '/books/read/atomic-habits', 3500);
  const ready = await waitFor(`document.querySelector('[role="article"]') && document.body.innerText.includes('trajectory')`, 20000);
  console.log('reader ready', ready);
  const scrolled = await s.eval(`(() => {
    const root = document.querySelector('[role="article"]') || document.querySelector('main');
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) {
      if ((node.nodeValue || '').includes('trajectory')) { (node.parentElement || root).scrollIntoView({ block: 'center' }); return true; }
    }
    return false;
  })()`);
  console.log('scrolled to sentence', scrolled);
  await sleep(700);
  await shot('01-reader-subtitle-off');
  const sub = await s.eval(`(() => {
    const b = [...document.querySelectorAll('button')].find((x) => (x.getAttribute('aria-label') || '').includes('زیرنویس'));
    if (!b) return null;
    b.click();
    return (b.getAttribute('aria-label') || b.getAttribute('title') || 'ok');
  })()`);
  console.log('subtitle toggled', JSON.stringify(sub));
  const subOn = await waitFor(`document.body.innerText.includes('سرنوشت دوچرخه‌سواری')`, 8000);
  console.log('persian translation visible', subOn);
  await sleep(500);
  await shot('02-reader-subtitle-on');

  await locate('Brailsford had been hired to put British Cycling on a new trajectory.');
  await sleep(800);
  const menu = await s.eval(`(() => {
    const els = [...document.querySelectorAll('button, [role="button"]')].filter((e) => e.getClientRects().length > 0);
    return els.map((e) => ((e.getAttribute('aria-label') || '') + ' | ' + (e.getAttribute('title') || '') + ' | ' + (e.innerText || '')).replace(/\\s+/g, ' ').trim()).filter((t) => /هایلایت|دیکشنری|واژگان|کپی|اشتراک/.test(t)).slice(0, 12);
  })()`);
  console.log('selection menu buttons', JSON.stringify(menu));
  await shot('03-selection-menu');
  await findAndClick('هایلایت طلایی');
  await sleep(900);
  await shot('04-highlighted');

  await locate('trajectory');
  await sleep(600);
  await findAndClick('دیکشنری');
  const dlg = await waitFor(`!!document.querySelector('[role="dialog"]')`, 8000);
  console.log('dialog visible', dlg);
  const loaded = await waitFor(`(() => { const d = document.querySelector('[role="dialog"]'); if (!d) return false; const t = d.innerText || ''; return t.includes('trajectory') && !t.includes('در حال دریافت') && t.length > 120; })()`, 30000);
  console.log('dictionary loaded', loaded);
  const dlgText = await s.eval(`document.querySelector('[role="dialog"]')?.innerText?.slice(0, 700) || ''`);
  console.log('dialog text:', dlgText.replace(/\n/g, ' | '));
  await sleep(500);
  await shot('05-dictionary');

  await findAndClick('پخش تلفظ صوتی');
  await sleep(1000);
  await shot('06-dictionary-speak');

  await findAndClick('افزودن به واژگان');
  await sleep(2000);
  const addedState = await s.eval(`(() => { const d = document.querySelector('[role="dialog"]'); return d ? (d.innerText.includes('حذف از واژگان') ? 'saved' : d.innerText.slice(0,300)) : 'no-dialog'; })()`);
  console.log('vocab add state', JSON.stringify(addedState));
  await shot('07-vocabulary-added');
  await findAndClick('بستن پنجره');
  await waitFor(`!document.querySelector('[role="dialog"]')`, 5000);

  await s.navigate(BASE + '/vocabulary', 3000);
  await waitFor(`document.body.innerText.includes('trajectory')`, 20000);
  await shot('08-vocabulary-page');

  await s.navigate(BASE + '/vocabulary/match', 3500);
  await waitFor(`document.body.innerText.includes('شروع بازی')`, 15000);
  await shot('09-match-intro');
  await findAndClick('شروع بازی');
  await sleep(1800);
  await shot('10-match-playing');
  const cards = await s.eval(`(() => [...document.querySelectorAll('main button[aria-label]')].filter((b) => b.getClientRects().length > 0).map((b) => b.getAttribute('aria-label')))()`);
  console.log('match cards', JSON.stringify(cards));

  await s.eval(`(() => {
    localStorage.setItem('ky_hl_atomic-habits', JSON.stringify([{
      id: 'hl_probe_1', page: 0, text: 'Brailsford had been hired to put British Cycling on a new trajectory.',
      color: 'gold', pairIds: [], blockId: 'c04-b0005', itemIndex: 0,
      mirrorText: 'بریلسفورد استخدام شده بود تا دوچرخه‌سواری بریتانیا را در مسیر تازه‌ای قرار دهد.',
      bookTitle: 'Atomic Habits', bookAuthor: 'James Clear', pageNumber: 15, timestamp: Date.now()
    }]));
  })()`);
  await s.navigate(BASE + '/quotes', 3500);
  await waitFor(`document.body.innerText.includes('Brailsford')`, 15000);
  await shot('11-quotes-highlight');
  const studioBtns = await s.eval(`(() => [...document.querySelectorAll('main button, main a')].filter((b) => b.getClientRects().length > 0).map((b) => ((b.getAttribute('aria-label') || '') + ' | ' + (b.innerText || '')).replace(/\\s+/g, ' ').trim()).filter((t) => /کارت|استودیو|طراحی/.test(t)).slice(0, 12))()`);
  console.log('quote card buttons', JSON.stringify(studioBtns));
  const opened = await findAndClick('طراحی و دانلود کارت');
  console.log('studio opened', opened);
  const studioOpen = await waitFor(`document.body.innerText.includes('دانلود عکس با کیفیت بالا')`, 15000);
  console.log('quote studio open', studioOpen);
  await sleep(900);
  await shot('12-quote-studio');
  const controls = await s.eval(`(() => [...document.querySelectorAll('[role="dialog"] button')].filter((b) => b.getClientRects().length > 0).map((b) => ((b.getAttribute('aria-label') || '') + ' | ' + (b.getAttribute('title') || '') + ' | ' + (b.innerText || '')).replace(/\\s+/g, ' ').trim()).filter(Boolean).slice(0, 40))()`);
  console.log('studio controls', JSON.stringify(controls));
  await findAndClick('کاغذ سفید ابریشمی');
  await findAndClick('طلایی');
  await findAndClick('استوری');
  await sleep(900);
  await shot('13-quote-studio-styled');
  await findAndClick('دانلود عکس با کیفیت بالا');
  await sleep(2600);
  await shot('14-quote-studio-export');

  await s.navigate(BASE + '/leaderboard', 3500);
  await waitFor(`document.body.innerText.includes('محمود مرادی')`, 15000);
  await shot('15-leaderboard');
  console.log('leaderboard ok');

  await s.navigate(BASE + '/dashboard', 3000);
  await shot('16-dashboard');
} catch (err) {
  console.error('PROBE ERROR', err);
} finally {
  await s.frames(2, async () => {});
  await s.finish().catch((e) => console.warn('finish failed (ok for probe):', e.message));
  process.exit(0);
}
