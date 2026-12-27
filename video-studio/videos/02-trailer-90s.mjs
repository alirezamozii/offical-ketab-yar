import { encode } from 'next-auth/jwt';
import fs from 'node:fs';
import path from 'node:path';
import { OUT_DIR,
  createStudio,
  clamp01,
  easeInOutCubic,
  easeOutCubic,
  easeOutExpo,
  sleep,
} from '../engine.mjs';

const BASE = 'http://localhost:3000';
const BOOK = 'atomic-habits';
const SENTENCE = 'Brailsford had been hired to put British Cycling on a new trajectory.';
const MIRROR = 'بریلسفورد استخدام شده بود تا دوچرخه‌سواری بریتانیا را در مسیر تازه‌ای قرار دهد.';

const secret = process.env.NEXTAUTH_SECRET;
if (!secret) throw new Error('NEXTAUTH_SECRET is required');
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
const cookieHeader = `next-auth.session-token=${token}`;

// Real vocabulary list -> english/persian pairs used to play the match game.
let vocabPairs = [];
try {
  const res = await fetch(`${BASE}/api/vocabulary`, { headers: { cookie: cookieHeader } });
  const list = await res.json();
  if (Array.isArray(list)) {
    vocabPairs = list
      .filter((v) => v && v.word && v.translation)
      .map((v) => ({ word: String(v.word).trim().toLowerCase(), translation: String(v.translation) }));
  }
} catch (err) {
  console.warn('vocab prefetch failed', err.message);
}

const s = await createStudio('02-trailer-90s', `${BASE}/`);
const sfx = (type, extra) => s.sfx(type, extra);

// ---------- overlay / cursor helpers ----------
let pos = { x: 1240, y: 720 };
let caption = '';
let capOpacity = 0;
let frameTotal = 0;

async function draw({ cursor, scale = 1, opacity = 1, capText, capOp, ripple } = {}) {
  const c = cursor || pos;
  if (cursor) pos = { x: c.x, y: c.y };
  const cap = capText === undefined ? caption : capText;
  if (capText !== undefined) caption = capText;
  const op = capOp === undefined ? capOpacity : capOp;
  capOpacity = op;
  await s.eval(
    `window.__bz.setCursor(${c.x.toFixed(1)}, ${c.y.toFixed(1)}, ${opacity.toFixed(3)}, ${scale.toFixed(3)});` +
      `window.__bz.setCaption(${JSON.stringify(cap)}, ${op.toFixed(3)}, ${((1 - op) * 14).toFixed(1)});` +
      (ripple ? `window.__bz.setRipple(${ripple.x.toFixed(1)}, ${ripple.y.toFixed(1)}, ${ripple.p.toFixed(3)});` : ''),
  );
}

async function show(n, { capText, capOp = 1, cursor, scale = 1, opacity = 1 } = {}) {
  for (let i = 0; i < n; i++) {
    await draw({ capText, capOp, cursor, scale, opacity });
    await s.frame();
    frameTotal++;
  }
}

async function glide(n, x, y, { capText, capOp = 1, opacity = 1, click = false, from } = {}) {
  const a = from || pos;
  for (let i = 0; i < n; i++) {
    const t = n <= 1 ? 1 : i / (n - 1);
    const e = easeInOutCubic(t);
    const cx = a.x + (x - a.x) * e;
    const cy = a.y + (y - a.y) * e;
    const press = click && t > 0.84 ? 0.86 : 1;
    await draw({
      cursor: { x: cx, y: cy },
      scale: press,
      opacity,
      capText,
      capOp,
      ripple: click && t > 0.88 ? { x, y, p: clamp01((t - 0.88) / 0.12) } : null,
    });
    await s.frame();
    frameTotal++;
  }
  pos = { x, y };
  await draw({ cursor: pos, scale: 1, opacity, capText, capOp });
}

async function pickByLabel(label, scope = 'document') {
  return s.eval(`(() => {
    const label = ${JSON.stringify(label)};
    const root = ${scope};
    if (!root) return null;
    const norm = (e) => ((e.getAttribute('aria-label') || '') + ' ' + (e.getAttribute('title') || '') + ' ' + (e.innerText || '')).replace(/\\s+/g, ' ').trim();
    const els = [...root.querySelectorAll('button, a, [role="button"]')].filter((e) => e.getClientRects().length > 0);
    const el = els.find((e) => norm(e) === label) || els.find((e) => norm(e).includes(label));
    if (!el) return null;
    window.__bz_target = el;
    const b = el.getBoundingClientRect();
    return { x: Math.round(b.left + b.width / 2), y: Math.round(b.top + b.height / 2), label: norm(el).slice(0, 90) };
  })()`);
}

const revealEl = async (expr) => {
  await s.eval(`(() => { const el = (${expr}); if (el) el.scrollIntoView({ block: 'center' }); return !!el; })()`);
  await sleep(400);
};

async function pickByExpr(expr) {
  return s.eval(`(() => {
    const el = (${expr});
    if (!el) return null;
    window.__bz_target = el;
    const b = el.getBoundingClientRect();
    return { x: Math.round(b.left + b.width / 2), y: Math.round(b.top + b.height / 2), label: ((el.getAttribute('aria-label') || '') + ' ' + (el.innerText || '')).replace(/\\s+/g, ' ').trim().slice(0, 90) };
  })()`);
}

async function clickTarget(target, frames = 18, opts = {}) {
  if (!target) {
    console.warn('target missing', opts.what || '');
    return false;
  }
  await glide(frames, target.x, target.y, {
    capText: opts.capText,
    capOp: opts.capOp,
    click: true,
  });
  sfx('click');
  await s.eval(`window.__bz_target?.click()`);
  await sleep(opts.settle ?? 120);
  return true;
}

async function clickLabel(label, frames = 18, opts = {}) {
  const t = await pickByLabel(label, opts.scope);
  if (!t) console.warn('label not found:', label);
  return clickTarget(t, frames, { ...opts, what: label });
}

const QA = process.env.QA === '1';
const QA_DIR = path.join(OUT_DIR, 'qa');
if (QA) fs.mkdirSync(QA_DIR, { recursive: true });
const qa = async (name) => {
  if (!QA) return;
  const { data } = await s.cdp.send('Page.captureScreenshot', { format: 'png', fromSurface: true });
  fs.writeFileSync(path.join(QA_DIR, `${name}.png`), Buffer.from(data, 'base64'));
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

// Select real text in the reader + trigger the selection menu.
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
    if (idx < 0) return { error: 'not found' };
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
    return { x: Math.round(rect.left + rect.width / 2), y: Math.round(rect.top + rect.height / 2), w: Math.round(rect.width), h: Math.round(rect.height) };
  })()`);
  if (!r || r.error) console.warn('locate failed:', needle.slice(0, 24), r?.error);
  return r;
};

const scrollToText = async (needle, block = 'center') => {
  return s.eval(`(() => {
    const needle = ${JSON.stringify(needle)};
    const root = document.querySelector('[role="article"]') || document.querySelector('main') || document.body;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) {
      if ((node.nodeValue || '').includes(needle)) {
        (node.parentElement || root).scrollIntoView({ block: '${block}' });
        return true;
      }
    }
    return false;
  })()`);
};

const installAiMock = async () => {
  await s.eval(`(() => {
    if (window.__bz_ai_mocked) return;
    window.__bz_ai_mocked = true;
    const origFetch = window.fetch.bind(window);
    window.fetch = async (input, init) => {
      const url = typeof input === 'string' ? input : (input?.url || '');
      if (/\\/api\\/(ai|explain|chat|translate|assistant)/i.test(url)) {
        const payload = {
          ok: true,
          reply: '«trajectory» یعنی مسیر یا جهت حرکت؛ در این جمله به معنای تغییر مسیر و جهت‌گیری تازه‌ی تیم دوچرخه‌سواری بریتانیا به‌کار رفته است.',
          explanation: 'بریلسفورد برای تغییر مسیر حرکت تیم (put ... on a new trajectory) استخدام شده بود. این اصطلاح در متن‌های مدیریتی و ورزشی خیلی رایج است.',
          translation: 'بریلسفورد استخدام شده بود تا دوچرخه‌سواری بریتانیا را در مسیر تازه‌ای قرار دهد.',
          examples: ['The company is on a strong growth trajectory.'],
        };
        return new Response(JSON.stringify(payload), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return origFetch(input, init);
    };
  })()`);
};

const revealOverlay = async () => {
  await s.inject();
  await installAiMock();
  await s.eval(`window.__bz.setCursor(${pos.x}, ${pos.y}, 1, 1); window.__bz.setCaption(${JSON.stringify(caption)}, ${capOpacity});`);
};

const prepReader = async () => {
  await s.eval(`(() => {
    document.documentElement.classList.remove('dark');
    document.documentElement.style.colorScheme = 'light';
    localStorage.setItem('theme', 'light');
    localStorage.setItem('ky_reader_prefs', JSON.stringify({
      fontSize: 24, lineHeight: 1.85, letterSpacing: 0, theme: 'light', showSubtitles: false,
      translationMode: 'paragraph', language: 'english', autoScrollInterval: 15, columnWidth: 'wide',
      margin: 'normal', layout: 'continuous', fontFamily: 'vazirmatn', showParagraphNumbers: false, dropCaps: false,
    }));
  })()`);
};

// ---------- boot ----------
await sleep(1200);
await s.eval(`document.cookie = ${JSON.stringify(`${cookieHeader}; path=/; SameSite=Lax`)}; location.href = '/';`);
await sleep(3000);
await revealOverlay();
await prepReader();
await s.navigate(`${BASE}/`, 2200);
await revealOverlay();
await s.saveThumb();

// ---------- 1) INTRO (54f = 1.8s) ----------
sfx('whoosh', { dur: 0.45 });
for (let i = 0; i < 54; i++) {
  const t = i / 53;
  const inP = easeOutExpo(clamp01(t / 0.32));
  const outP = easeInOutCubic(clamp01((t - 0.74) / 0.26));
  const op = t < 0.74 ? inP : 1 - outP;
  const spread = (1 - inP) * 60;
  const sc = 0.92 + 0.08 * inP;
  await s.eval(
    `window.__bz.setCard({ opacity: ${op.toFixed(3)}, mode: 'light', right: 'بوکزی', left: 'Bookzi', sub: 'کتاب انگلیسی بخوان، فارسی بفهم — bookzi.ir', spread: ${spread.toFixed(1)}, scale: ${sc.toFixed(3)} });` +
      `window.__bz.setCursor(960, 540, 0, 1); window.__bz.setCaption('', 0);`,
  );
  await s.frame();
  frameTotal++;
}
await s.eval(`window.__bz.setCard({ opacity: 0 });`);
caption = '';
capOpacity = 0;

// ---------- 2) HOME -> LIBRARY ----------
await glide(16, 1210, 760, { capText: 'بوکزی؛ کتاب انگلیسی، با فهم فارسی', opacity: 1 });
const libNav = (await pickByLabel('کتابخانه', 'document.querySelector("header, nav")')) || { x: 1217, y: 39 };
await glide(26, libNav.x, libNav.y, { capText: 'بوکزی؛ کتاب انگلیسی، با فهم فارسی', click: true });
sfx('click');
await s.eval(`window.__bz_target?.click()`);
await sleep(900);
await s.navigate(`${BASE}/library`, 1600);
await revealOverlay();
sfx('whoosh', { dur: 0.35 });
await show(18, { capText: 'کتابخانه‌ی سطح‌بندی‌شده، از A1 تا C2', capOp: 1, cursor: { x: 1320, y: 420 } });

// ---------- 3) LIBRARY -> BOOK DETAIL ----------
const bookFinder = `[...document.querySelectorAll('a[href*="/books/"]')].find((a) => (a.getAttribute('href') || '').includes('atomic-habits'))`;
await revealEl(bookFinder);
const bookCard = (await pickByExpr(bookFinder)) || { x: 1200, y: 520 };
await glide(24, bookCard.x, bookCard.y, { capText: 'کتابخانه‌ی سطح‌بندی‌شده، از A1 تا C2', click: true });
sfx('click');
await s.eval(`window.__bz_target?.click()`);
await sleep(900);
await s.navigate(`${BASE}/books/${BOOK}`, 1800);
await revealOverlay();
sfx('whoosh', { dur: 0.35 });
await show(28, { capText: 'هر کتاب، یک تجربه‌ی دوزبانه', capOp: 1, cursor: { x: 1400, y: 470 } });

// ---------- 4) DETAIL -> READER ----------
const readFinder = `[...document.querySelectorAll('a, button')].find((el) => /شروع مطالعه|ادامه مطالعه|خواندن/.test(el.innerText || '') && el.getClientRects().length > 0)`;
await revealEl(readFinder);
const readCta = (await pickByExpr(readFinder)) || { x: 1360, y: 470 };
await glide(22, readCta.x, readCta.y, { capText: 'سطح، معرفی، فهرست — همه‌چیز روشن', click: true });
sfx('click');
await s.eval(`window.__bz_target?.click()`);
await sleep(900);
await prepReader();
await s.navigate(`${BASE}/books/read/${BOOK}`, 2400);
await revealOverlay();
await waitFor(`!!document.querySelector('[role="article"]')`, 20000);
for (let i = 0; i < 20; i++) {
  if (await scrollToText('trajectory', 'center')) break;
  await sleep(400);
}
await sleep(400);
sfx('whoosh', { dur: 0.35 });
await show(42, { capText: 'متن انگلیسی، صفحه‌به‌صفحه', capOp: 1, cursor: { x: 980, y: 640 } });

// ---------- 5) SUBTITLES OFF -> ON ----------
const subBtn = await pickByExpr(
  `[...document.querySelectorAll('button')].find((b) => (b.getAttribute('aria-label') || '').includes('زیرنویس') && b.getClientRects().length > 0)`,
);
await glide(20, subBtn ? subBtn.x : 1790, subBtn ? subBtn.y : 96, { capText: 'زیرنویس خاموش است…', click: true });
sfx('click');
await s.eval(`window.__bz_target?.click()`);
const subOn = await waitFor(`document.body.innerText.includes('بریلسفورد') || document.body.innerText.includes('سرنوشت دوچرخه‌سواری')`, 8000);
if (!subOn) console.warn('subtitle translation not detected');
await sleep(300);
await scrollToText('Brailsford had been hired', 'center');
await sleep(200);
sfx('theme');
await show(34, { capText: 'یک کلیک… فارسی زیر هر پاراگراف', capOp: 1, cursor: { x: 1180, y: 640 } });

// gentle cinematic scroll down/up
const baseY = Number(await s.eval('window.scrollY')) || 0;
for (let i = 0; i < 42; i++) {
  const t = i / 41;
  const dy = Math.sin(t * Math.PI) * 200;
  await s.eval(`window.scrollTo(0, ${(baseY + dy).toFixed(1)})`);
  await draw({ cursor: { x: 1180 + Math.sin(t * Math.PI) * 50, y: 640 }, capText: 'یک کلیک… فارسی زیر هر پاراگراف', capOp: 1 });
  await s.frame();
  frameTotal++;
}
await scrollToText('Brailsford had been hired', 'center');
await show(30, { capText: 'بخوان، بفهم، بدون توقف', capOp: 1, cursor: { x: 1050, y: 700 } });

// ---------- 6) HIGHLIGHT ----------
sfx('whoosh', { dur: 0.3 });
const sel = await locate(SENTENCE);
await sleep(300);
await show(16, { capText: 'جمله‌ای که دوست داری، برای همیشه بماند', capOp: 1, cursor: { x: sel?.x ?? 1000, y: (sel?.y ?? 600) + 160 } });
const gold = await pickByLabel('هایلایت طلایی');
await clickTarget(gold, 22, { capText: 'جمله‌ای که دوست داری، برای همیشه بماند', settle: 200 });
await sleep(400);
sfx('theme');
await show(28, { capText: 'هایلایت طلایی، مثل نشانه‌گذاری روی کاغذ', capOp: 1, cursor: { x: (sel?.x ?? 1000) + 180, y: sel?.y ?? 600 } });

// ---------- 7) WORD -> DICTIONARY ----------
sfx('whoosh', { dur: 0.3 });
const wordSel = await locate('trajectory');
await sleep(250);
await show(14, { capText: 'روی واژه‌ی سخت بزن', capOp: 1, cursor: { x: wordSel?.x ?? 900, y: wordSel?.y ?? 700 } });
const dictBtn = await pickByExpr(
  `[...document.querySelectorAll('button, [role="button"]')].filter((b) => ((b.getAttribute('aria-label') || b.getAttribute('title') || '') === 'دیکشنری') && b.getClientRects().length > 0).pop()`,
);
await clickTarget(dictBtn, 20, { capText: 'روی واژه‌ی سخت بزن', settle: 150 });
const dialogUp = await waitFor(`!!document.querySelector('[role="dialog"]')`, 8000);
const dictLoaded = dialogUp
  ? await waitFor(
      `(() => { const d = document.querySelector('[role="dialog"]'); if (!d) return false; const t = d.innerText || ''; return t.includes('trajectory') && !t.includes('در حال دریافت') && t.length > 120; })()`,
      25000,
    )
  : false;
if (!dictLoaded) console.warn('dictionary did not fully load');
await sleep(200);
await show(56, { capText: 'معنی، همان‌جا؛ بدون ترک صفحه', capOp: 1, cursor: { x: 1060, y: 600 } });

// ---------- 8) PRONUNCIATION + ADD TO VOCAB ----------
const speak = await pickByLabel('پخش تلفظ صوتی', `document.querySelector('[role="dialog"]')`);
await clickTarget(speak, 18, { capText: 'تلفظ را بشنو', settle: 250 });
await s.collectAudio();
sfx('theme');
await show(26, { capText: 'تلفظ را بشنو، درست بگو', capOp: 1, cursor: { x: (speak?.x ?? 900) + 80, y: speak?.y ?? 600 } });
const addBtn = await pickByLabel('افزودن به واژگان', `document.querySelector('[role="dialog"]')`);
await clickTarget(addBtn, 20, { capText: 'و واژه را برای خودت نگه دار', settle: 150 });
await sleep(700);
sfx('theme');
await show(30, { capText: 'واژه ذخیره شد؛ حالا بخشی از توست', capOp: 1, cursor: { x: (addBtn?.x ?? 1100) + 60, y: addBtn?.y ?? 700 } });

const closeBtn = await pickByLabel('بستن پنجره', `document.querySelector('[role="dialog"]')`);
if (closeBtn) {
  await s.eval(`window.__bz_target?.click()`);
} else {
  await s.eval(`document.querySelector('[role="dialog"] button[aria-label="بستن پنجره"]')?.click()`);
}
await waitFor(`!document.querySelector('[role="dialog"]')`, 4000);

// ---------- 9) VOCABULARY (150f = 5s) ----------
sfx('whoosh', { dur: 0.42 });
await s.navigate(`${BASE}/vocabulary`, 2600);
await revealOverlay();
await waitFor(`document.body.innerText.includes('trajectory')`, 15000);
await sleep(400);
await scrollToText('trajectory', 'center');
await show(1, { capText: 'دفترچه‌ی واژگانت، زنده و در حال رشد', cursor: { x: 1250, y: 520 } });
await show(149, { capText: 'دفترچه‌ی واژگانت، زنده و در حال رشد', capOp: 1, cursor: { x: 1110, y: 560 } });

// ---------- 10) MATCH GAME (240f = 8s) ----------
sfx('whoosh', { dur: 0.42 });
await s.navigate(`${BASE}/vocabulary/match`, 2600);
await revealOverlay();
await waitFor(`document.body.innerText.includes('شروع بازی')`, 12000);
await sleep(300);
await show(56, { capText: 'با بازی، واژه‌ها را تثبیت کن', capOp: 1, cursor: { x: 980, y: 640 } });
await clickLabel('شروع بازی', 28, { capText: 'با بازی، واژه‌ها را تثبیت کن', settle: 900 });
await sleep(1200);

// Build a guaranteed-correct pair from the live board + real vocabulary list.
const board = await s.eval(`(() => [...document.querySelectorAll('main button[aria-label]')]
  .filter((b) => b.getClientRects().length > 0)
  .map((b) => { const r = b.getBoundingClientRect(); return { label: b.getAttribute('aria-label') || '', x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }; }))()`);
const enCards = (board || []).filter((c) => c.label.startsWith('کلمه انگلیسی'));
const faCards = (board || []).filter((c) => c.label.startsWith('ترجمه فارسی'));
const normFa = (v) => String(v).replace(/[\u200c\s()،.,:;«»"'-]/g, '');
const findPair = () => {
  for (const en of enCards) {
    const word = en.label.replace('کلمه انگلیسی', '').trim().toLowerCase();
    const hit = vocabPairs.find((p) => p.word === word);
    if (!hit) continue;
    const key = normFa(hit.translation).slice(0, 6);
    const fa = faCards.find((c) => normFa(c.label.replace('ترجمه فارسی', '')).includes(key));
    if (fa) return { en, fa };
  }
  return null;
};
const pair = findPair();
if (pair) {
  await clickTarget(pair.en, 26, { capText: 'کلمه را به معنی‌اش وصل کن', settle: 250 });
  await clickTarget(pair.fa, 26, { capText: 'کلمه را به معنی‌اش وصل کن', settle: 700 });
  sfx('theme');
} else {
  console.warn('no match pair found in board', board?.length);
}
await sleep(500);
await show(76, { capText: 'هر جفت درست، XP و پیشرفت', capOp: 1, cursor: { x: 1000, y: 700 } });

// ---------- 11) QUOTES + CARD EXPORT (270f = 9s) ----------
sfx('whoosh', { dur: 0.42 });
await s.eval(`localStorage.setItem('ky_hl_atomic-habits', JSON.stringify([{
  id: 'hl_trailer_trajectory',
  page: 0,
  text: ${JSON.stringify(SENTENCE)},
  color: 'gold',
  pairIds: [],
  blockId: 'c04-b0005',
  itemIndex: 0,
  mirrorText: ${JSON.stringify(MIRROR)},
  bookTitle: 'Atomic Habits',
  bookAuthor: 'James Clear',
  pageNumber: 15,
  timestamp: Date.now()
}]))`);
await s.navigate(`${BASE}/quotes`, 2800);
await revealOverlay();
await waitFor(`document.body.innerText.includes('Brailsford')`, 15000);
await sleep(300);
await show(44, { capText: 'هایلایتت، حالا یک کارت کوت است', capOp: 1, cursor: { x: 1180, y: 560 } });
const studioBtn = await pickByLabel('طراحی و دانلود کارت');
await clickTarget(studioBtn, 40, { capText: 'هایلایتت، حالا یک کارت کوت است', settle: 400 });
const studioOpen = await waitFor(`document.body.innerText.includes('دانلود عکس با کیفیت بالا')`, 12000);
if (!studioOpen) console.warn('quote studio did not open');
await sleep(700);
await show(40, { capText: 'کاغذ، رنگ، اندازه — با سلیقه‌ی تو', capOp: 1, cursor: { x: 540, y: 620 } });
await clickLabel('کاغذ سفید ابریشمی', 14, { capText: 'کاغذ، رنگ، اندازه — با سلیقه‌ی تو', scope: `document.querySelector('[role="dialog"]')`, settle: 300 });
sfx('theme');
await clickLabel('زرد طلایی', 14, { capText: 'کاغذ، رنگ، اندازه — با سلیقه‌ی تو', scope: `document.querySelector('[role="dialog"]')`, settle: 300 });
await clickLabel('استوری', 14, { capText: 'کاغذ، رنگ، اندازه — با سلیقه‌ی تو', scope: `document.querySelector('[role="dialog"]')`, settle: 300 });
await sleep(700);
await show(1, { capText: 'و خروجی HD، آماده‌ی استوری', cursor: { x: 1250, y: 720 } });
await show(37, { capText: 'و خروجی HD، آماده‌ی استوری', capOp: 1, cursor: { x: 1250, y: 720 } });
await clickLabel('دانلود عکس با کیفیت بالا', 30, { capText: 'و خروجی HD، آماده‌ی استوری', scope: `document.querySelector('[role="dialog"]')`, settle: 300 });
await sleep(1600);
await show(50, { capText: 'کارتت آماده است', capOp: 1, cursor: { x: 1000, y: 800 } });

// ---------- 12) RAPID FEATURE CUTS (6 x 38f = 7.6s) ----------
const cuts = [
  { url: '/leaderboard', cap: 'لیدربورد هفتگی: ۱ محمود، ۲ ندا، ۳ تو', wait: 'محمود مرادی', cur: { x: 1080, y: 520 } },
  { url: '/collections', cap: 'پلی‌لیست‌های شخصی، کتاب‌به‌کتاب', wait: 'پلی‌لیست', cur: { x: 1150, y: 480 } },
  { url: '/dashboard', cap: 'داشبورد، ضربان مطالعه‌ی تو', wait: 'داشبورد', cur: { x: 1200, y: 430 } },
  { url: '/stats', cap: 'آمار دقیق: صفحه، دقیقه، زنجیره', wait: 'آمار', cur: { x: 1000, y: 520 } },
  { url: '/achievements', cap: 'دستاوردها، سوخت انگیزه', wait: 'دستاورد', cur: { x: 1180, y: 500 } },
  { url: '/goals', cap: 'هدف بگذار، هر روز یک قدم', wait: 'هدف', cur: { x: 1060, y: 540 } },
];
for (const cut of cuts) {
  sfx('whoosh', { dur: 0.25 });
  await s.navigate(`${BASE}${cut.url}`, 1600);
  await revealOverlay();
  await waitFor(`document.body.innerText.includes(${JSON.stringify(cut.wait)})`, 12000);
  await sleep(180);
  const sy = await s.eval(`Math.max(0, Math.min(160, document.documentElement.scrollHeight - innerHeight))`);
  for (let i = 0; i < 38; i++) {
    const t = i / 37;
    const out = t > 0.78 ? 1 - easeOutCubic((t - 0.78) / 0.22) : 1;
    await s.eval(`window.scrollTo(0, ${(easeOutCubic(clamp01(t / 0.85)) * sy).toFixed(1)})`);
    await draw({
      cursor: { x: cut.cur.x + Math.sin(t * Math.PI) * 36, y: cut.cur.y },
      capText: cut.cap,
      capOp: out,
    });
    await s.frame();
    frameTotal++;
  }
}

// ---------- 13) OUTRO (54f = 1.8s) ----------
sfx('whoosh', { dur: 0.45 });
for (let i = 0; i < 54; i++) {
  const t = i / 53;
  const op = easeInOutCubic(clamp01(t / 0.28));
  const spread = (1 - easeOutExpo(clamp01(t / 0.55))) * 54;
  const sc = 0.92 + 0.08 * easeOutExpo(clamp01(t / 0.6));
  await s.eval(
    `window.__bz.setCard({ opacity: ${op.toFixed(3)}, mode: 'dark', right: 'بوکزی', left: 'Bookzi', sub: 'مطالعه‌ی دوزبانه، از همین امروز — bookzi.ir', spread: ${spread.toFixed(1)}, scale: ${sc.toFixed(3)} });` +
      `window.__bz.setCaption('', 0); window.__bz.setCursor(0, 0, 0, 1);`,
  );
  await s.frame();
  frameTotal++;
}

const result = await s.finish();
console.log(`✅ Trailer ready: ${result.duration.toFixed(1)}s / ${result.frames} frames`);
console.log(`   ${result.outVideo}`);
