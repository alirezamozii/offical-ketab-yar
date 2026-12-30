import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { setupStudioSession, sleep } from '../video-studio/core/recorder.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const projectDir = process.env.PROBE_PROJECT_DIR
  ? path.resolve(process.env.PROBE_PROJECT_DIR)
  : path.join(root, 'video-studio', 'projects', 'bookzi');
const projectConfig = (await import(pathToFileURL(path.join(projectDir, 'project.config.mjs')).href + '?t=' + Date.now())).default;
const baseUrl = projectConfig.defaultBaseUrl || 'http://localhost:3000';
const outDir = process.env.PROBE_OUT_DIR
  ? path.resolve(process.env.PROBE_OUT_DIR)
  : path.join(projectDir, 'output', 'profile-test');
fs.mkdirSync(outDir, { recursive: true });

const card = projectConfig.featureCards.find((c) => c.id === 'dashboard');
const { browser, cdp } = await setupStudioSession({
  projectConfig,
  url: baseUrl + '/',
  recWidth: 1920,
  recHeight: 1080,
  dpr: 2,
  profileName: 'vs-profile-probe',
});

const evaluate = async (expression) => {
  const r = await cdp.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.text || 'eval failed');
  return r.result?.value;
};
const shot = async (name) => {
  const { data } = await cdp.send('Page.captureScreenshot', { format: 'png', fromSurface: true });
  const file = path.join(outDir, `${name}.png`);
  fs.writeFileSync(file, Buffer.from(data, 'base64'));
  console.log(`📸 ${name} -> ${file}`);
};
const waitFor = async (expr, timeout = 15000) => {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) {
    try { if (await evaluate(`Boolean(${expr})`)) return true; } catch {}
    await sleep(250);
  }
  return false;
};
const director = {
  eval: evaluate,
  sleep,
  dismissPopups: async () => {},
  waitForText: async (text, ms) => waitFor(`(document.body?.innerText || '').includes(${JSON.stringify(text)})`, ms),
  waitForNoText: async (text, ms) => waitFor(`!(document.body?.innerText || '').includes(${JSON.stringify(text)})`, ms),
};

try {
  // 1) Home page
  await cdp.send('Page.navigate', { url: baseUrl + '/' });
  await sleep(3200);
  await evaluate(`(() => {
    document.documentElement.classList.remove('dark');
    document.documentElement.style.colorScheme = 'light';
    try { localStorage.setItem('theme', 'light'); } catch {}
    window.__VS && window.__VS.upgradeHeaderAuthPill && window.__VS.upgradeHeaderAuthPill();
    window.scrollTo({ top: 0, behavior: 'instant' });
  })()`);
  await sleep(1400);
  console.log('HOME name present:', await evaluate(`(document.body.innerText || '').includes(${JSON.stringify(projectConfig.demoUser.name)})`));
  await shot('home');

  // 2) Dashboard page (same flow as recording feature card)
  await cdp.send('Page.navigate', { url: baseUrl + '/dashboard' });
  await sleep(2800);
  await evaluate(`(() => {
    document.documentElement.classList.add('dark');
    document.documentElement.style.colorScheme = 'dark';
    try { localStorage.setItem('theme', 'dark'); } catch {}
    window.__VS && window.__VS.upgradeHeaderAuthPill && window.__VS.upgradeHeaderAuthPill();
  })()`);
  await sleep(500);
  if (card?.prepare) await card.prepare(director);
  await evaluate(`window.__VS && window.__VS.upgradeHeaderAuthPill && window.__VS.upgradeHeaderAuthPill()`);
  await sleep(1200);
  console.log('DASHBOARD name present:', await evaluate(`(document.body.innerText || '').includes(${JSON.stringify(projectConfig.demoUser.name)})`));
  await shot('dashboard');
} finally {
  try { browser.close(); } catch {}
  await sleep(300);
}
