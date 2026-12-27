import path from 'node:path';
import { pathToFileURL } from 'node:url';

const name = process.argv[2] || '01-showcase';
const videoFile = path.join(import.meta.dirname, 'videos', `${name}.mjs`);
const mod = await import(pathToFileURL(videoFile).href);
if (typeof mod.default === 'function') {
  await mod.default();
}
