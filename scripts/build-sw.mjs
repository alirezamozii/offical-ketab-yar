import { build } from 'esbuild'
import { createHash } from 'node:crypto'
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs'
import { join, relative, sep } from 'node:path'

/**
 * Collect every file under a directory as precache entries with a content
 * hash revision. Used for `.next/static/**` (fingerprinted JS/CSS/fonts) so
 * cached route HTML can boot offline with all of its assets, and for
 * `public/highlights.css`.
 */
function collectEntries(root, { exclude } = {}) {
  if (!existsSync(root)) return []
  const out = []
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name)
      if (entry.isDirectory()) {
        walk(full)
        continue
      }
      if (!entry.isFile()) continue
      if (entry.name.endsWith('.map') || entry.name === '.DS_Store') continue
      if (exclude && exclude(full)) continue
      const rel = relative(root, full).split(sep).join('/')
      const data = readFileSync(full)
      const revision = createHash('sha256').update(data).digest('hex').slice(0, 8)
      out.push({ url: `/_next/static/${rel}`, revision })
    }
  }
  walk(root)
  return out
}

const staticEntries = collectEntries('.next/static')

if (existsSync('public/highlights.css')) {
  const data = readFileSync('public/highlights.css')
  staticEntries.push({
    url: '/highlights.css',
    revision: createHash('sha256').update(data).digest('hex').slice(0, 8),
  })
}

// Sort for deterministic builds/revisions.
staticEntries.sort((a, b) => a.url.localeCompare(b.url))

const manifestJson = JSON.stringify(staticEntries)

// Rebuild after Next so navigation caches follow the deployed HTML/assets.
const hash = createHash('sha256')
for (const path of ['src/app/sw.ts', 'public/manifest.json', '.next/BUILD_ID']) {
  if (existsSync(path)) hash.update(readFileSync(path))
}
hash.update(manifestJson)

await build({
  entryPoints: ['src/app/sw.ts'],
  outfile: 'public/sw.js',
  bundle: true,
  platform: 'browser',
  target: 'es2020',
  minify: true,
  define: {
    __BUILD_REVISION__: JSON.stringify(hash.digest('hex').slice(0, 16)),
    __SW_MANIFEST__: manifestJson,
    'process.env.NODE_ENV': JSON.stringify('production'),
  },
})

console.log(
  `[build-sw] wrote public/sw.js (${staticEntries.length} precache entries, ${statSync('public/sw.js').size} bytes)`,
)
