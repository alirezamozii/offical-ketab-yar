/**
 * Bookzi Video Studio v3.0 — Real-App Plate Capture & UI Element Extractor
 *
 * Designed to run on the user's own computer against http://localhost:3000:
 *   • Captures clean 1920×1080 plates (no cursor, no Next.js dev badge)
 *   • Supports --only=key1,key2 and --skip=key1,key2 and safe per-route timeouts
 *   • Extracts exact DOM element rects -> .plates/elements.json
 *   • Clips standalone PNG element slices -> .elements/<key>.png for 3D floating cards!
 */

import fs from 'node:fs';
import path from 'node:path';
import {
  PLATES_DIR,
  ELEMENTS_DIR,
  DEFAULT_PLATES_LIST,
  launchBrowser,
  isServerUp,
  sleep,
  loadPlates,
} from '../engine.mjs';
import { buildLocalStorageSeedScript } from '../config/mock-data.mjs';
import { DEFAULT_ELEMENT_SELECTORS } from '../config/presets.mjs';

const CLEAN_CSS =
  'html, body { scroll-behavior: auto !important; } ' +
  '* { cursor: none !important; transition-duration: 0s !important; } ' +
  'nextjs-portal, #__next-build-watcher, [data-nextjs-toast], [data-nextjs-dialog-overlay], ' +
  '[data-next-badge-root], [data-nextjs-dev-tools-button], button[aria-label*="Next.js"] ' +
  '{ display: none !important; visibility: hidden !important; opacity: 0 !important; pointer-events: none !important; }';

export function loadElementsManifest() {
  const file = path.join(PLATES_DIR, 'elements.json');
  if (!fs.existsSync(file)) return {};
  try {
    return JSON.parse(fs.readFileSync(file, 'utf-8'));
  } catch {
    return {};
  }
}

export async function extractPlatesAndElements({
  baseUrl = 'http://localhost:3000',
  force = false,
  only = null,
  skip = [],
  includeElements = true,
  selectors = DEFAULT_ELEMENT_SELECTORS,
  timeoutMs = 20000,
} = {}) {
  fs.mkdirSync(PLATES_DIR, { recursive: true });
  if (includeElements) fs.mkdirSync(ELEMENTS_DIR, { recursive: true });

  const skipSet = new Set(skip);
  const onlySet = only && only.length ? new Set(only) : null;

  const platesToCapture = DEFAULT_PLATES_LIST.filter((item) => {
    if (skipSet.has(item.key)) return false;
    if (onlySet && !onlySet.has(item.key)) return false;
    const outPath = path.join(PLATES_DIR, `${item.key}.jpg`);
    return force || !fs.existsSync(outPath);
  });

  if (!platesToCapture.length && !includeElements) {
    console.log('✓ All requested plates are already cached in video-studio/.plates/');
    return { plates: loadPlates(), elements: loadElementsManifest() };
  }

  const up = await isServerUp(baseUrl);
  if (!up) {
    console.warn(`⚠ Local Bookzi server not reachable at ${baseUrl}. Start it with npm run dev first.`);
    return { plates: loadPlates(), elements: loadElementsManifest() };
  }

  const seedScript = buildLocalStorageSeedScript();
  const browser = await launchBrowser(9232, 'extract', `${baseUrl}/`);
  const elementsManifest = loadElementsManifest();

  try {
    await sleep(1600);

    // 1) Clean 1920x1080 plates
    for (const item of platesToCapture) {
      const outPath = path.join(PLATES_DIR, `${item.key}.jpg`);
      try {
        await browser.cdp.send('Page.navigate', { url: baseUrl + item.url }, timeoutMs);
        await sleep(Math.min(item.waitMs ?? 1800, 2200));
        await browser.cdp.send(
          'Runtime.evaluate',
          {
            expression: `
              ${seedScript}
              (async () => {
                if (${JSON.stringify(item.theme)} === 'dark') {
                  document.documentElement.classList.add('dark');
                  document.documentElement.style.colorScheme = 'dark';
                  try { localStorage.setItem('theme', 'dark'); } catch {}
                } else {
                  document.documentElement.classList.remove('dark');
                  document.documentElement.style.colorScheme = 'light';
                  try { localStorage.setItem('theme', 'light'); } catch {}
                }
                if (!document.getElementById('__bz_capture_clean')) {
                  const st = document.createElement('style');
                  st.id = '__bz_capture_clean';
                  st.textContent = ${JSON.stringify(CLEAN_CSS)};
                  document.head.appendChild(st);
                }
                try { await Promise.race([document.fonts.ready, new Promise(r => setTimeout(r, 1500))]); } catch {}
                window.scrollTo({ top: ${item.scrollY || 0}, left: 0, behavior: 'instant' });
              })();
            `,
            awaitPromise: true,
          },
          timeoutMs,
        );
        await sleep(300);
        const { data } = await browser.cdp.send(
          'Page.captureScreenshot',
          { format: 'jpeg', quality: 92, fromSurface: true },
          timeoutMs,
        );
        fs.writeFileSync(outPath, Buffer.from(data, 'base64'));
        const kb = Math.round(fs.statSync(outPath).size / 1024);
        console.log(`   ✓ plate ${item.key}.jpg (${kb} KB)`);
      } catch (err) {
        console.warn(`   ⚠ skipped plate ${item.key}: ${err?.message || err}`);
      }
    }

    // 2) Real DOM element bounding-box + PNG slice extractor
    if (includeElements) {
      console.log('✂ Extracting isolated UI element slices & bounding boxes...');
      for (const spec of selectors) {
        if (skipSet.has(spec.key)) continue;
        if (onlySet && !onlySet.has(spec.key)) continue;
        try {
          await browser.cdp.send('Page.navigate', { url: baseUrl + spec.route }, timeoutMs);
          await sleep(1600);
          const evalRes = await browser.cdp.send(
            'Runtime.evaluate',
            {
              expression: `
                ${seedScript}
                (async () => {
                  if (${JSON.stringify(spec.theme)} === 'dark') {
                    document.documentElement.classList.add('dark');
                  } else {
                    document.documentElement.classList.remove('dark');
                  }
                  if (!document.getElementById('__bz_capture_clean')) {
                    const st = document.createElement('style');
                    st.id = '__bz_capture_clean';
                    st.textContent = ${JSON.stringify(CLEAN_CSS)};
                    document.head.appendChild(st);
                  }
                  try { await Promise.race([document.fonts.ready, new Promise(r => setTimeout(r, 1200))]); } catch {}
                  const el = document.querySelector(${JSON.stringify(spec.selector)});
                  if (!el) return null;
                  el.scrollIntoView({ behavior: 'instant', block: 'center' });
                  await new Promise(r => setTimeout(r, 150));
                  const r = el.getBoundingClientRect();
                  const pad = ${Number(spec.pad || 0)};
                  const x = Math.max(0, Math.floor(r.left - pad));
                  const y = Math.max(0, Math.floor(r.top - pad));
                  const w = Math.min(1920 - x, Math.ceil(r.width + pad * 2));
                  const h = Math.min(1080 - y, Math.ceil(r.height + pad * 2));
                  if (w < 16 || h < 16) return null;
                  return { x, y, w, h, scrollY: Math.round(window.scrollY) };
                })();
              `,
              awaitPromise: true,
              returnByValue: true,
            },
            timeoutMs,
          );
          const rect = evalRes?.result?.value;
          if (!rect) {
            console.warn(`   ⚠ selector not found for ${spec.key} (${spec.selector})`);
            continue;
          }
          const { data } = await browser.cdp.send(
            'Page.captureScreenshot',
            {
              format: 'png',
              fromSurface: true,
              clip: { x: rect.x, y: rect.y, width: rect.w, height: rect.h, scale: 1 },
            },
            timeoutMs,
          );
          const slicePath = path.join(ELEMENTS_DIR, `${spec.key}.png`);
          fs.writeFileSync(slicePath, Buffer.from(data, 'base64'));
          elementsManifest[spec.key] = {
            key: spec.key,
            route: spec.route,
            theme: spec.theme,
            selector: spec.selector,
            rect: { x: rect.x, y: rect.y, w: rect.w, h: rect.h },
            file: `.elements/${spec.key}.png`,
          };
          console.log(`   ✓ slice ${spec.key}.png (${rect.w}×${rect.h} @ ${rect.x},${rect.y})`);
        } catch (err) {
          console.warn(`   ⚠ skipped slice ${spec.key}: ${err?.message || err}`);
        }
      }
      fs.writeFileSync(path.join(PLATES_DIR, 'elements.json'), JSON.stringify(elementsManifest, null, 2));
      console.log('✓ Saved element manifest: video-studio/.plates/elements.json');
    }
  } finally {
    await browser.close();
  }

  return { plates: loadPlates(), elements: elementsManifest };
}
