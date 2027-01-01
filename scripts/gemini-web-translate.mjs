#!/usr/bin/env node
/**
 * Gemini Web Automation (No API Key) via Personal Chrome CDP (port 9222)
 *
 * Usage:
 *   # Single prompt test:
 *   node scripts/gemini-web-translate.mjs --prompt ./prompt.txt --out ./out.json
 *
 *   # Multi-item / multi-tab queue:
 *   node scripts/gemini-web-translate.mjs --queue ./queue.json --tabs 2
 *
 * Queue JSON format:
 *   {
 *     "items": [
 *       { "id": "atomic-ch1", "prompt": "...", "out": "./out-ch1.json" },
 *       { "id": "atomic-ch2", "prompt": "...", "out": "./out-ch2.json" }
 *     ]
 *   }
 *
 * Requires personal Chrome running with:
 *   "C:\Program Files\Google\Chrome\Application\chrome.exe" --remote-debugging-port=9222
 */

import { readFile, writeFile, mkdir, access } from 'node:fs/promises';
import { dirname } from 'node:path';

const CDP_URL = process.env.CHROME_CDP_URL || 'http://127.0.0.1:9222';
const GEMINI_URL = 'https://gemini.google.com/app';

function parseArgs(argv) {
  const args = { tabs: 1, timeoutSec: 0 };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i];
    if (k === '--prompt') args.promptFile = argv[++i];
    else if (k === '--out') args.outFile = argv[++i];
    else if (k === '--queue') args.queueFile = argv[++i];
    else if (k === '--tabs') args.tabs = Math.max(1, Number(argv[++i] || 1));
    else if (k === '--timeout') args.timeoutSec = Number(argv[++i] ?? 0);
    else if (k === '--model') args.model = argv[++i];
    else if (k === '--images') args.images = (argv[++i] || '').split(',').map((s) => s.trim()).filter(Boolean);
    else if (k === '--new-tab') args.newTab = true;
    else if (k === '--tab-id') args.tabId = argv[++i];
    else if (k === '--prefer-adjacent-tab') args.preferAdjacentTab = true;
    else if (k === '--admin-url') args.adminUrl = argv[++i];
  }
  return args;
}

function isGeminiPage(target) {
  if (!target || target.type !== 'page') return false;
  return String(target.url || '').toLowerCase().includes('gemini.google.com');
}

function findAdjacentGeminiTab(targets, adminUrl) {
  const pages = targets.filter((t) => t.type === 'page');
  let adminIdx = -1;
  if (adminUrl) {
    const normalized = adminUrl.replace(/#.*$/, '');
    adminIdx = pages.findIndex((t) => String(t.url || '').replace(/#.*$/, '') === normalized);
    if (adminIdx === -1) {
      try {
        const u = new URL(adminUrl);
        const prefix = `${u.origin}${u.pathname}`;
        adminIdx = pages.findIndex((t) => String(t.url || '').startsWith(prefix));
      } catch {
        // ignore invalid URL
      }
    }
  }
  if (adminIdx === -1) {
    adminIdx = pages.findIndex((t) => String(t.url || '').includes('/admin'));
  }
  if (adminIdx === -1) return null;

  const nextTab = pages[adminIdx + 1];
  if (isGeminiPage(nextTab)) return nextTab;

  const prevTab = pages[adminIdx - 1];
  if (isGeminiPage(prevTab)) return prevTab;

  return null;
}

function extractJsonBlock(text) {
  const candidates = [];
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced) candidates.push(fenced[1].trim());
  candidates.push(text.trim());

  const firstObj = text.indexOf('{');
  const lastObj = text.lastIndexOf('}');
  if (firstObj !== -1 && lastObj > firstObj) {
    candidates.push(text.slice(firstObj, lastObj + 1).trim());
  }

  const firstArr = text.indexOf('[');
  const lastArr = text.lastIndexOf(']');
  if (firstArr !== -1 && lastArr > firstArr) {
    candidates.push(text.slice(firstArr, lastArr + 1).trim());
  }

  for (const candidate of candidates) {
    try {
      JSON.parse(candidate);
      return { ok: true, json: candidate };
    } catch {
      // try next candidate
    }
  }
  return { ok: false, json: text.trim() };
}

async function listTargets() {
  const res = await fetch(`${CDP_URL}/json/list`);
  if (!res.ok) throw new Error(`CDP returned ${res.status}`);
  return res.json();
}

async function openGeminiTab() {
  const res = await fetch(`${CDP_URL}/json/new?${encodeURIComponent(GEMINI_URL)}`, {
    method: 'PUT',
  });
  if (!res.ok) throw new Error(`Could not open Gemini tab (${res.status})`);
  return res.json();
}

function createCdpClient(wsUrl) {
  const ws = new WebSocket(wsUrl);
  let nextId = 1;
  const pending = new Map();

  const ready = new Promise((resolve, reject) => {
    ws.addEventListener('open', resolve, { once: true });
    ws.addEventListener('error', reject, { once: true });
  });

  ws.addEventListener('message', (ev) => {
    const msg = JSON.parse(String(ev.data));
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) reject(new Error(msg.error.message || JSON.stringify(msg.error)));
      else resolve(msg.result);
    }
  });

  async function send(method, params = {}) {
    await ready;
    const id = nextId++;
    ws.send(JSON.stringify({ id, method, params }));
    return new Promise((resolve, reject) => pending.set(id, { resolve, reject }));
  }

  async function evaluate(expression) {
    const res = await send('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise: true,
    });
    if (res.exceptionDetails) {
      const desc =
        res.exceptionDetails.exception?.description ||
        res.exceptionDetails.exception?.value ||
        res.exceptionDetails.text ||
        'Runtime evaluation error';
      throw new Error(String(desc));
    }
    return res.result?.value;
  }

  function close() {
    ws.close();
  }

  return { send, evaluate, close };
}

async function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

const SEND_BUTTON_SELECTORS = [
  'button[aria-label*="Send message" i]',
  'button[aria-label*="Send" i]',
  'button[aria-label*="ارسال"]',
  'button.send-button',
  '.send-button-container button',
  'button[mattooltip*="Send" i]',
];

const INPUT_SELECTOR = 'div[contenteditable="true"], textarea';

/** Click a real element with trusted CDP mouse events (Angular ignores DOM .click()). */
async function realClickSelector(client, selectors) {
  const found = await client.evaluate(`(() => {
    const selectors = ${JSON.stringify(selectors)};
    for (const sel of selectors) {
      const btn = document.querySelector(sel);
      if (!btn) continue;
      if (btn.disabled || btn.getAttribute('aria-disabled') === 'true') continue;
      btn.scrollIntoView({ block: 'center', inline: 'center' });
      const rect = btn.getBoundingClientRect();
      if (rect.width < 2 || rect.height < 2) continue;
      return { sel, x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
    }
    return null;
  })()`);
  if (!found) return '';
  await client.send('Input.dispatchMouseEvent', {
    type: 'mouseMoved',
    x: found.x,
    y: found.y,
  });
  await client.send('Input.dispatchMouseEvent', {
    type: 'mousePressed',
    x: found.x,
    y: found.y,
    button: 'left',
    buttons: 1,
    clickCount: 1,
  });
  await client.send('Input.dispatchMouseEvent', {
    type: 'mouseReleased',
    x: found.x,
    y: found.y,
    button: 'left',
    buttons: 0,
    clickCount: 1,
  });
  return found.sel;
}

/** Trusted Enter key press via CDP (no newline character injection). */
async function pressEnter(client) {
  await client.evaluate(`(() => {
    const el = document.querySelector(${JSON.stringify(INPUT_SELECTOR)});
    if (el) el.focus();
  })()`);
  await client.send('Input.dispatchKeyEvent', {
    type: 'rawKeyDown',
    key: 'Enter',
    code: 'Enter',
    windowsVirtualKeyCode: 13,
    nativeVirtualKeyCode: 13,
  });
  await client.send('Input.dispatchKeyEvent', {
    type: 'keyUp',
    key: 'Enter',
    code: 'Enter',
    windowsVirtualKeyCode: 13,
    nativeVirtualKeyCode: 13,
  });
}

async function runOnTab(tab, item, timeoutSec, modelName, imagePaths = []) {
  const client = createCdpClient(tab.webSocketDebuggerUrl);
  try {
    // Run in the background without stealing OS window focus or jumping the user's screen

    // Wait until Gemini input editor appears (bounded so a logged-out tab can't hang forever).
    let hasInput = false;
    const inputDeadline = Date.now() + 30_000;
    while (Date.now() < inputDeadline) {
      hasInput = await client
        .evaluate(`Boolean(document.querySelector(${JSON.stringify(INPUT_SELECTOR)}))`)
        .catch(() => false);
      if (hasInput) break;
      await sleep(1000);
    }
    if (!hasInput) {
      throw new Error('کادر ورودی جمنای پیدا نشد (مطمئن شوید لاگین هستید).');
    }

    if (modelName) {
      const targetModel = JSON.stringify(modelName.toLowerCase());
      const switched = await client.evaluate(`(async () => {
        const btn = document.querySelector('bard-mode-switcher gem-button button, bard-mode-switcher button');
        if (!btn) return 'no-button';
        if ((btn.innerText || '').toLowerCase().includes(${targetModel})) {
          return 'already-selected';
        }
        btn.click();
        await new Promise((r) => setTimeout(r, 400));
        const options = Array.from(document.querySelectorAll('.label-container, [role="menuitem"], [role="option"], mat-option, button'));
        const match = options.find((el) => (el.innerText || '').toLowerCase().includes(${targetModel}));
        if (match) {
          match.click();
          await new Promise((r) => setTimeout(r, 300));
          return 'switched';
        }
        document.body.click();
        return 'not-found';
      })()`);
      console.log(`[${item.id}] انتخاب مدل (${modelName}): ${switched}`);
    }

    const beforeCount = (await client.evaluate(`
      document.querySelectorAll('message-content').length
    `)) || 0;

    if (Array.isArray(imagePaths) && imagePaths.length > 0) {
      try {
        await client.send('DOM.enable');
        const { root } = await client.send('DOM.getDocument');
        const { nodeId } = await client.send('DOM.querySelector', {
          nodeId: root.nodeId,
          selector: 'input[type="file"]',
        });
        if (nodeId) {
          await client.send('DOM.setFileInputFiles', {
            files: imagePaths,
            nodeId,
          });
          console.log(`[${item.id}] ${imagePaths.length} تصویر پیوست شد.`);
          await sleep(1500);
        } else {
          console.log(`[${item.id}] input[type="file"] در صفحه پیدا نشد؛ بدون تصویر ادامه داده می‌شود.`);
        }
      } catch (imgErr) {
        console.log(`[${item.id}] خطا در پیوست تصویر:`, imgErr?.message || imgErr);
      }
    }

    // Insert prompt text via focus + execCommand (or value setter) and trigger Angular change detection
    const escaped = JSON.stringify(item.prompt);
    const inserted = await client.evaluate(`(async () => {
      const el = document.querySelector('div[contenteditable="true"], textarea');
      if (!el) return false;
      el.focus();
      if (el.tagName === 'TEXTAREA') {
        el.value = ${escaped};
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
      } else {
        document.execCommand('selectAll', false, null);
        document.execCommand('insertText', false, ${escaped});
        el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText' }));
      }
      return true;
    })()`);

    if (!inserted) throw new Error('درج متن پرامپت در کادر جمنای ناموفق بود.');

    // Send via trusted CDP mouse click on the real Send button. Angular ignores
    // plain DOM .click(), which previously left the prompt sitting in the editor.
    const readInputState = () =>
      client.evaluate(`(() => {
        const el = document.querySelector(${JSON.stringify(INPUT_SELECTOR)});
        const editorText = el ? ((el.tagName === 'TEXTAREA' ? el.value : el.innerText) || '') : '';
        const assistantCount = document.querySelectorAll('message-content').length;
        const stopBtn = Boolean(
          document.querySelector('button[aria-label*="Stop" i], button[aria-label*="توقف"]')
        );
        return { editorText, assistantCount, stopBtn, hasEditor: Boolean(el) };
      })()`);

    let sentMethod = '';
    let sent = false;
    for (let attempt = 0; attempt < 40 && !sent; attempt++) {
      const clicked = await realClickSelector(client, SEND_BUTTON_SELECTORS);
      await sleep(400);
      const st = await readInputState();
      const promptStillTyped =
        st.editorText.trim().length > 20 &&
        st.editorText.trim().slice(0, 80) === item.prompt.trim().slice(0, 80);
      if (st.assistantCount > beforeCount || st.stopBtn || !promptStillTyped) {
        if (clicked) sentMethod = `button:${clicked}`;
        sent = true;
        break;
      }
      if (!clicked && attempt % 4 === 3) {
        await pressEnter(client);
        await sleep(500);
        const st2 = await readInputState();
        const stillTyped2 =
          st2.editorText.trim().length > 20 &&
          st2.editorText.trim().slice(0, 80) === item.prompt.trim().slice(0, 80);
        if (st2.assistantCount > beforeCount || st2.stopBtn || !stillTyped2) {
          sentMethod = 'cdp-enter';
          sent = true;
          break;
        }
      }
      await sleep(250);
    }

    if (!sent) {
      throw new Error('ارسال پرامپت به جمنای ناموفق بود (دکمه ارسال پاسخ نداد).');
    }

    console.log(`[${item.id}] پرامپت ارسال شد (${sentMethod || 'send'})، منتظر پاسخ جمنای...`);

    // Never cut off a response mid-stream: wait until the message is no longer
    // busy/animating AND its text has been stable for a few consecutive ticks.
    const maxWaitMs = timeoutSec > 0 ? timeoutSec * 1000 : 20 * 60 * 1000;
    const deadline = Date.now() + maxWaitMs;
    let lastText = '';
    let stableTicks = 0;

    while (Date.now() < deadline) {
      await sleep(1500);
      const state = await client.evaluate(`(() => {
        try {
          const nodes = document.querySelectorAll('message-content');
          const count = nodes.length;
          const container = count > 0 ? nodes[count - 1] : null;
          let last = '';
          if (container) {
            const codeEl = container.querySelector('pre code, code-block code, code');
            last = codeEl && codeEl.innerText ? codeEl.innerText : (container.innerText || '');
          }
          const stopBtn = Boolean(
            document.querySelector('button[aria-label*="Stop" i], button[aria-label*="توقف"]')
          );
          const busy = Boolean(
            (container && container.querySelector('[aria-busy="true"], .animating, .typing')) ||
              document.querySelector('model-response [aria-busy="true"]')
          );
          return { count, last, stopBtn, busy };
        } catch (e) {
          return { count: 0, last: '', stopBtn: true, busy: true };
        }
      })()`);

      if (!state || state.count <= beforeCount || !state.last.trim()) continue;
      if (state.stopBtn || state.busy) {
        stableTicks = 0;
        lastText = state.last;
        continue;
      }
      if (state.last === lastText) {
        stableTicks++;
        // If the text looks like truncated JSON, keep waiting longer before
        // accepting it — Gemini can pause briefly while streaming code blocks.
        const parsed = extractJsonBlock(state.last);
        const needsMore = !parsed.ok;
        const neededTicks = needsMore ? 5 : 2;
        if (stableTicks >= neededTicks) break;
      } else {
        stableTicks = 0;
        lastText = state.last;
      }
    }

    if (!lastText.trim()) {
      throw new Error('پاسخی در زمان مجاز دریافت نشد.');
    }

    const extracted = extractJsonBlock(lastText);
    const outPath = item.out || `./gemini-out-${item.id}.json`;
    await mkdir(dirname(outPath), { recursive: true });
    await writeFile(outPath, extracted.ok ? extracted.json : lastText, 'utf8');

    console.log(
      `[${item.id}] ذخیره شد: ${outPath} (${extracted.ok ? 'JSON معتبر' : 'متن خام'})`,
    );
    return { id: item.id, ok: extracted.ok, out: outPath };
  } finally {
    client.close();
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  let items = [];

  if (args.queueFile) {
    const raw = JSON.parse(await readFile(args.queueFile, 'utf8'));
    items = Array.isArray(raw.items) ? raw.items : [];
  } else if (args.promptFile) {
    const prompt = await readFile(args.promptFile, 'utf8');
    items = [{ id: 'single', prompt, out: args.outFile || './gemini-output.json' }];
  } else {
    console.error('Usage: node scripts/gemini-web-translate.mjs --prompt <file> [--out <file>] | --queue <file> [--tabs N]');
    process.exit(1);
  }

  let targets = [];
  try {
    targets = await listTargets();
  } catch {
    console.error(`خطا: کروم روی ${CDP_URL} در دسترس نیست. لطفاً کروم شخصی را با --remote-debugging-port=9222 اجرا کنید.`);
    process.exit(1);
  }

  const queue = [];
  for (const item of items) {
    const outPath = item.out || `./gemini-out-${item.id}.json`;
    try {
      await access(outPath);
      const existing = await readFile(outPath, 'utf8');
      JSON.parse(existing);
      console.log(`[${item.id}] از قبل انجام شده (${outPath})، رد شد.`);
      continue;
    } catch {
      queue.push({ ...item, out: outPath });
    }
  }

  if (queue.length === 0) {
    console.log('همه موارد صف از قبل انجام شده‌اند؛ نیازی به ارسال مجدد نیست.');
    return;
  }

  const geminiTabs = [];
  const needed = Math.min(args.tabs, queue.length);
  if (args.preferAdjacentTab) {
    const adjacentTab = findAdjacentGeminiTab(targets, args.adminUrl);
    if (adjacentTab) {
      console.log(`استفاده از تب جمنایِ کنار ادمین: ${adjacentTab.id}`);
      geminiTabs.push(adjacentTab);
    }
  }
  if (geminiTabs.length === 0 && args.tabId) {
    const matchedTab = targets.find((t) => t.type === 'page' && t.id === args.tabId);
    if (matchedTab) {
      geminiTabs.push(matchedTab);
    }
  }
  if (geminiTabs.length === 0 && !args.newTab) {
    const existing = targets.filter((t) => isGeminiPage(t));
    geminiTabs.push(...existing);
  }
  while (geminiTabs.length < needed) {
    geminiTabs.push(await openGeminiTab());
    await sleep(2000);
  }

  for (const t of geminiTabs.slice(0, needed)) {
    if (t?.id) console.log(`TAB_ID:${t.id}`);
  }

  const workers = geminiTabs.slice(0, needed).map(async (tab) => {
    while (queue.length > 0) {
      const item = queue.shift();
      if (!item) break;
      await runOnTab(tab, item, args.timeoutSec, args.model, args.images || []);
    }
  });

  await Promise.all(workers);
  console.log('تمام موارد صف پردازش شدند.');
}

main().catch((err) => {
  console.error('خطا:', err.message || err);
  process.exit(1);
});
