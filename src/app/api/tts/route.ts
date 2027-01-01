import dns from 'node:dns';
dns.setDefaultResultOrder('ipv4first');

import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import WebSocket from 'ws';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import https from 'node:https';
import { spawn } from 'node:child_process';
import { aiRateLimit } from '@/lib/rate-limit';
import { parseBody } from '@/lib/api-validate';

/**
 * /api/tts
 *
 * Dedicated, Ultra-Resilient Edge TTS Speech Synthesis:
 *   Tier 0: Hot in-memory LRU cache (< 1ms instant response)
 *   Tier 1: Python edge-tts 7.3.1 (full Sec-MS-GEC v2 protocol, natural Ava/Andrew & Dilara/Farid)
 *   Tier 2: Direct Edge TTS WebSocket client (Node.js with clock-skew correction)
 *
 * Strict policy: ONLY the user-selected Edge TTS voices are generated.
 * No robotic or foreign fallback voices (no Google TTS, no Z-AI, no Web Speech).
 * Automatically retries Edge TTS with backoff until synthesis succeeds.
 *
 * Edge TTS voices:
 *   • en-US-AvaMultilingualNeural    — English female (natural)
 *   • en-US-AndrewMultilingualNeural — English male (natural)
 *   • fa-IR-DilaraNeural             — Persian female (natural)
 *   • fa-IR-FaridNeural              — Persian male (natural)
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_INPUT_CHARS = 500;

// ── In-memory TTS Cache (Tier 0) ───────────────────────────────────────────
interface CachedAudioEntry {
  buffer: Buffer;
  contentType: string;
  wordBoundaries?: WordBoundaryItem[];
  engine: string;
  createdAt: number;
}
const serverAudioCache = new Map<string, CachedAudioEntry>();
const MAX_SERVER_CACHE = 2000;
const MAX_SERVER_CACHE_BYTES = 80 * 1024 * 1024;
let serverAudioCacheBytes = 0;

// ── Persistent Shared Disk Cache (Tier 0.5) ────────────────────────────────
// Survives server restarts/deploys so once ANY user plays a sentence of a book,
// EVERY subsequent user gets it in < 5ms with zero Edge TTS synthesis or CPU load.
const DEFAULT_DISK_CACHE_DIR = path.join(/*turbopackIgnore: true*/ process.cwd(), '.cache', 'tts');
let diskCacheDirReady: Promise<void> | null = null;

function getDiskCacheDir(): string {
  const override = process.env.TTS_CACHE_DIR?.trim();
  return override ? path.resolve(/*turbopackIgnore: true*/ override) : DEFAULT_DISK_CACHE_DIR;
}

function ensureDiskCacheDir(): Promise<void> {
  if (!diskCacheDirReady) {
    const cacheDir = getDiskCacheDir();
    diskCacheDirReady = fs
      .mkdir(/*turbopackIgnore: true*/ cacheDir, { recursive: true })
      .then(() => undefined);
  }
  return diskCacheDirReady;
}

function diskCachePaths(cacheKey: string): { audioPath: string; metaPath: string } {
  const hash = crypto.createHash('sha256').update(cacheKey).digest('hex');
  const cacheDir = getDiskCacheDir();
  return {
    audioPath: path.join(/*turbopackIgnore: true*/ cacheDir, `${hash}.mp3`),
    metaPath: path.join(/*turbopackIgnore: true*/ cacheDir, `${hash}.json`),
  };
}

async function readDiskCache(cacheKey: string): Promise<CachedAudioEntry | null> {
  try {
    const { audioPath, metaPath } = diskCachePaths(cacheKey);
    const [buffer, metaRaw] = await Promise.all([
      fs.readFile(/*turbopackIgnore: true*/ audioPath),
      fs.readFile(/*turbopackIgnore: true*/ metaPath, 'utf-8').catch(() => ''),
    ]);
    if (!buffer || buffer.length === 0) return null;
    let wordBoundaries: WordBoundaryItem[] | undefined;
    let engine = 'edge-disk';
    if (metaRaw) {
      try {
        const meta = JSON.parse(metaRaw);
        if (Array.isArray(meta?.wordBoundaries) && meta.wordBoundaries.length > 0) {
          wordBoundaries = meta.wordBoundaries;
        }
        if (typeof meta?.engine === 'string') engine = meta.engine;
      } catch {}
    }
    const entry: CachedAudioEntry = {
      buffer,
      contentType: 'audio/mpeg',
      wordBoundaries,
      engine,
      createdAt: Date.now(),
    };
    setCachedAudio(cacheKey, entry);
    return entry;
  } catch {
    return null;
  }
}

async function writeDiskCache(cacheKey: string, entry: CachedAudioEntry): Promise<void> {
  try {
    await ensureDiskCacheDir();
    const { audioPath, metaPath } = diskCachePaths(cacheKey);
    const tmpAudio = `${audioPath}.${process.pid}.${Date.now()}.tmp`;
    const tmpMeta = `${metaPath}.${process.pid}.${Date.now()}.tmp`;
    await fs.writeFile(/*turbopackIgnore: true*/ tmpAudio, entry.buffer);
    await fs.rename(
      /*turbopackIgnore: true*/ tmpAudio,
      /*turbopackIgnore: true*/ audioPath,
    );
    await fs.writeFile(
      /*turbopackIgnore: true*/ tmpMeta,
      JSON.stringify({
        engine: entry.engine,
        wordBoundaries: entry.wordBoundaries,
        createdAt: entry.createdAt,
      }),
      'utf-8',
    );
    await fs.rename(
      /*turbopackIgnore: true*/ tmpMeta,
      /*turbopackIgnore: true*/ metaPath,
    );
  } catch {
    // Non-fatal: RAM cache still serves requests
  }
}

function getCachedAudio(key: string): CachedAudioEntry | undefined {
  const hit = serverAudioCache.get(key);
  if (!hit) return undefined;
  serverAudioCache.delete(key);
  serverAudioCache.set(key, hit);
  return hit;
}

function setCachedAudio(key: string, entry: CachedAudioEntry): void {
  const existing = serverAudioCache.get(key);
  if (existing) {
    serverAudioCacheBytes -= existing.buffer.length;
    serverAudioCache.delete(key);
  }
  if (entry.buffer.length > MAX_SERVER_CACHE_BYTES) return;
  serverAudioCache.set(key, entry);
  serverAudioCacheBytes += entry.buffer.length;

  while (
    serverAudioCache.size > MAX_SERVER_CACHE ||
    serverAudioCacheBytes > MAX_SERVER_CACHE_BYTES
  ) {
    const oldestKey = serverAudioCache.keys().next().value;
    if (!oldestKey) break;
    const oldest = serverAudioCache.get(oldestKey);
    serverAudioCache.delete(oldestKey);
    if (oldest) serverAudioCacheBytes -= oldest.buffer.length;
  }
}

const inFlightSynthesis = new Map<
  string,
  Promise<{
    buffer: Buffer;
    contentType: string;
    wordBoundaries?: WordBoundaryItem[];
    engine: string;
  } | null>
>();

// ── Security tokens & Edge TTS constants ──────────────────────────────────
const TRUSTED_TOKEN = '6A5AA1D4EAFF4E9FB37E23D68491D6F4';
const CHROMIUM_FULL_VERSION = '143.0.3650.75';
const CHROMIUM_MAJOR_VERSION = CHROMIUM_FULL_VERSION.split('.')[0];
const WIN_EPOCH = BigInt('11644473600');
const TICKS_PER_SEC = BigInt('10000000');
const WINDOW_TICKS = BigInt('3000000000');

// Clock skew cache against Microsoft servers
let cachedSkewMs = 0;
let lastSkewSync = 0;
let skewSyncPromise: Promise<number> | null = null;

function fetchServerDate(): Promise<number | null> {
  return new Promise((resolve) => {
    const req = https.request(
      'https://speech.platform.bing.com/consumer/speech/synthesize/readaloud/edge/v1',
      { method: 'HEAD', family: 4, timeout: 1200 },
      (res) => {
        const dateStr = res.headers.date;
        res.resume();
        req.destroy();
        if (dateStr) {
          const serverDate = new Date(dateStr).getTime();
          resolve(Number.isNaN(serverDate) ? null : serverDate);
        } else {
          resolve(null);
        }
      },
    );
    req.on('timeout', () => {
      req.destroy();
      resolve(null);
    });
    req.on('error', () => {
      resolve(null);
    });
    req.end();
  });
}

async function getClockSkew(force = false): Promise<number> {
  const now = Date.now();
  if (!force && lastSkewSync > 0 && now - lastSkewSync < 10 * 60 * 1000) {
    return cachedSkewMs;
  }
  if (skewSyncPromise) return skewSyncPromise;
  skewSyncPromise = (async () => {
    try {
      const serverDate = await fetchServerDate();
      if (serverDate) {
        cachedSkewMs = serverDate - Date.now();
        lastSkewSync = Date.now();
      }
    } catch {
      // keep prior cachedSkewMs
    } finally {
      skewSyncPromise = null;
    }
    return cachedSkewMs;
  })();
  return skewSyncPromise;
}

async function getWindowsTicksToken(
  forceSkewRefresh = false,
): Promise<{ token: string; adjustedNow: number }> {
  const skew = await getClockSkew(forceSkewRefresh);
  const adjustedNow = Date.now() + skew;
  const sec = Math.floor(adjustedNow / 1000);
  const ticks = (BigInt(sec) + WIN_EPOCH) * TICKS_PER_SEC;
  const rounded = ticks - (ticks % WINDOW_TICKS);
  const token = crypto
    .createHash('sha256')
    .update(rounded.toString() + TRUSTED_TOKEN, 'ascii')
    .digest('hex')
    .toUpperCase();
  return { token, adjustedNow };
}

// ── Request body schema ────────────────────────────────────────────────────
const BodySchema = z.object({
  text: z
    .string()
    .trim()
    .min(1, 'متن برای تبدیل به صدا وارد نشده است.')
    .max(
      MAX_INPUT_CHARS,
      `متن بیش از حد طولانی است. حداکثر ${MAX_INPUT_CHARS} کاراکتر در هر درخواست.`,
    ),
  lang: z.enum(['en', 'fa']).default('en'),
  speed: z.coerce.number().finite().min(0.25).max(2.0).default(1.0),
  voice: z.string().optional(),
});

// ── Voice mapping (strict allowlist) ───────────────────────────────────────
const VOICE_MAP: Record<string, string> = {
  en: 'en-US-AndrewMultilingualNeural',
  'en-female': 'en-US-AvaMultilingualNeural',
  'en-male': 'en-US-AndrewMultilingualNeural',
  'en-US-AvaMultilingualNeural': 'en-US-AvaMultilingualNeural',
  'en-US-AndrewMultilingualNeural': 'en-US-AndrewMultilingualNeural',
  fa: 'fa-IR-DilaraNeural',
  'fa-female': 'fa-IR-DilaraNeural',
  'fa-male': 'fa-IR-FaridNeural',
  'fa-IR-DilaraNeural': 'fa-IR-DilaraNeural',
  'fa-IR-FaridNeural': 'fa-IR-FaridNeural',
};

interface WordBoundaryItem {
  part: string;
  start: number;
  end: number;
}

// ── Tier 1: Python edge-tts 7.3.1 (Sec-MS-GEC v2 engine) ───────────────────
async function generateWithPythonEdgeTTS(
  text: string,
  voice: string,
  speed: number,
  timeoutMs = 9000,
  isSong = false,
): Promise<{ buffer: Buffer; wordBoundaries?: WordBoundaryItem[] } | null> {
  return new Promise((resolve) => {
    let finished = false;
    const pyCode = `
import asyncio, sys, json, edge_tts

async def run():
    is_song = sys.argv[4] == "1" if len(sys.argv) > 4 else False
    base_speed = float(sys.argv[3]) * (0.88 if is_song else 1.0)
    rate_pct = int(round((base_speed - 1.0) * 100))
    rate_str = f"+{rate_pct}%" if rate_pct >= 0 else f"{rate_pct}%"
    pitch_str = "+8Hz" if is_song else "+0Hz"
    comm = edge_tts.Communicate(sys.argv[1], sys.argv[2], rate=rate_str, pitch=pitch_str, boundary="WordBoundary")
    chunks = []
    bounds = []
    async for chunk in comm.stream():
        if chunk["type"] == "audio":
            chunks.append(chunk["data"])
        elif chunk["type"] == "WordBoundary":
            txt = chunk.get("text", "")
            if any(c.isalnum() for c in txt):
                bounds.append({
                    "part": txt,
                    "start": int(chunk.get("offset", 0) / 10000),
                    "end": int((chunk.get("offset", 0) + chunk.get("duration", 0)) / 10000),
                })
    audio = b"".join(chunks)
    meta = json.dumps(bounds).encode("utf-8")
    sys.stdout.buffer.write(len(meta).to_bytes(4, "big"))
    sys.stdout.buffer.write(meta)
    sys.stdout.buffer.write(audio)

try:
    asyncio.run(run())
except Exception:
    sys.exit(1)
`;
    const pythonExe = process.env.PYTHON_PATH || 'python';
    let proc: ReturnType<typeof spawn> | null = null;
    try {
      proc = spawn(
        /*turbopackIgnore: true*/ pythonExe,
        ['-c', pyCode, text, voice, speed.toString(), isSong ? '1' : '0'],
        {
          stdio: ['ignore', 'pipe', 'ignore'],
        },
      );
    } catch {
      resolve(null);
      return;
    }

    const timer = setTimeout(() => {
      if (!finished) {
        finished = true;
        try {
          proc?.kill();
        } catch {}
        resolve(null);
      }
    }, timeoutMs);

    const chunks: Buffer[] = [];
    proc.stdout?.on('data', (d) => chunks.push(d));
    proc.on('error', () => {
      if (!finished) {
        finished = true;
        clearTimeout(timer);
        resolve(null);
      }
    });
    proc.on('close', (code) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      if (code !== 0 || chunks.length === 0) {
        resolve(null);
        return;
      }
      try {
        const full = Buffer.concat(chunks);
        if (full.length < 5) {
          resolve(null);
          return;
        }
        const metaLen = full.readUInt32BE(0);
        if (metaLen > full.length - 4) {
          resolve(null);
          return;
        }
        const metaBuf = full.subarray(4, 4 + metaLen);
        const audioBuf = full.subarray(4 + metaLen);
        if (audioBuf.length === 0) {
          resolve(null);
          return;
        }
        let bounds: WordBoundaryItem[] | undefined;
        try {
          const parsed = JSON.parse(metaBuf.toString('utf-8'));
          if (Array.isArray(parsed) && parsed.length > 0) bounds = parsed;
        } catch {}
        resolve({ buffer: audioBuf, wordBoundaries: bounds });
      } catch {
        resolve(null);
      }
    });
  });
}

// ── Tier 2: Direct Edge TTS WebSocket client ──────────────────────────────
async function generateWithEdgeTTS(
  text: string,
  voice: string,
  speed: number,
  retriesLeft = 0,
  forceSkewRefresh = false,
  isSong = false,
): Promise<{ buffer: Buffer; wordBoundaries?: WordBoundaryItem[] } | null> {
  try {
    const { token, adjustedNow } = await getWindowsTicksToken(forceSkewRefresh);
    const reqId = crypto.randomUUID().replace(/-/g, '');
    const url = `wss://api.msedgeservices.com/tts/cognitiveservices/websocket/v1?Ocp-Apim-Subscription-Key=${TRUSTED_TOKEN}&Sec-MS-GEC=${token}&Sec-MS-GEC-Version=1-${CHROMIUM_FULL_VERSION}`;

    return await new Promise((resolve, reject) => {
      const ws = new WebSocket(url, {
        family: 4,
        origin: 'chrome-extension://jdiccldimpdaibmpdkjnbmckianbfold',
        headers: {
          Pragma: 'no-cache',
          'Cache-Control': 'no-cache',
          'User-Agent': `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${CHROMIUM_MAJOR_VERSION}.0.0.0 Safari/537.36 Edg/${CHROMIUM_MAJOR_VERSION}.0.0.0`,
          'Accept-Encoding': 'gzip, deflate, br, zstd',
          'Accept-Language': 'en-US,en;q=0.9',
        },
      });

      const audioChunks: Buffer[] = [];
      const wordBoundaries: WordBoundaryItem[] = [];
      let settled = false;

      const timeoutMs = text.length < 100 ? 3000 : 7000;
      const timeout = setTimeout(() => {
        if (settled) return;
        settled = true;
        ws.terminate();
        reject(new Error(`Edge TTS WebSocket timeout after ${timeoutMs}ms`));
      }, timeoutMs);

      const finishResolve = (val: { buffer: Buffer; wordBoundaries?: WordBoundaryItem[] }) => {
        if (settled) return;
        settled = true;
        clearTimeout(timeout);
        try {
          ws.close();
        } catch {}
        resolve(val);
      };

      const finishReject = (err: Error) => {
        if (settled) return;
        settled = true;
        clearTimeout(timeout);
        try {
          ws.terminate();
        } catch {}
        reject(err);
      };

      ws.on('open', () => {
        const configMsg =
          'Content-Type:application/json; charset=utf-8\r\nPath:speech.config\r\n\r\n' +
          JSON.stringify({
            context: {
              synthesis: {
                audio: {
                  metadataoptions: {
                    sentenceBoundaryEnabled: 'false',
                    wordBoundaryEnabled: 'true',
                  },
                  outputFormat: 'audio-24khz-48kbitrate-mono-mp3',
                },
              },
            },
          });
        ws.send(configMsg);

        const effectiveSpeed = isSong ? speed * 0.88 : speed;
        const ratePct = Math.round((effectiveSpeed - 1) * 100);
        const rateStr = ratePct >= 0 ? `+${ratePct}%` : `${ratePct}%`;
        const escapedText = text.replace(/[<>&"']/g, (c) => {
          switch (c) {
            case '<':
              return '&lt;';
            case '>':
              return '&gt;';
            case '&':
              return '&amp;';
            case '"':
              return '&quot;';
            case "'":
              return '&apos;';
            default:
              return c;
          }
        });
        const xmlLang = voice.startsWith('fa') ? 'fa-IR' : 'en-US';
        const prosodyAttrs = isSong
          ? `rate="${rateStr}" pitch="+6%" contour="(0%,+2%)(25%,+10%)(50%,+4%)(75%,+12%)(100%,-2%)"`
          : `rate="${rateStr}"`;
        const ssml = `<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="${xmlLang}"><voice name="${voice}"><prosody ${prosodyAttrs}>${escapedText}</prosody></voice></speak>`;
        const date = new Date(adjustedNow).toUTCString();
        const ssmlMsg = `X-RequestId:${reqId}\r\nContent-Type:application/ssml+xml\r\nX-Timestamp:${date}Z\r\nPath:ssml\r\n\r\n${ssml}`;
        ws.send(ssmlMsg);
      });

      ws.on('message', (data: Buffer, isBinary: boolean) => {
        if (settled) return;
        if (isBinary) {
          if (data.length < 2) return;
          const headerLen = data.readUInt16BE(0);
          if (2 + headerLen > data.length) return;
          const header = data.subarray(2, 2 + headerLen).toString('utf-8');
          if (header.includes('Path:audio')) {
            audioChunks.push(data.subarray(2 + headerLen));
          }
        } else {
          const textMsg = data.toString('utf-8');
          if (textMsg.includes('Path:audio.metadata')) {
            try {
              const body = textMsg.split('\r\n\r\n')[1];
              const parsed = JSON.parse(body);
              if (parsed.Metadata) {
                for (const item of parsed.Metadata) {
                  if (item.Type === 'WordBoundary') {
                    const part = item.Data?.text?.Text || '';
                    if (/[\p{L}\p{N}]/u.test(part)) {
                      wordBoundaries.push({
                        part,
                        start: Math.round(item.Data.Offset / 10000),
                        end: Math.round((item.Data.Offset + item.Data.Duration) / 10000),
                      });
                    }
                  }
                }
              }
            } catch {}
          }
          if (textMsg.includes('Path:turn.end')) {
            const finalBuffer = Buffer.concat(audioChunks);
            if (finalBuffer.length === 0) {
              finishReject(new Error('Edge TTS returned 0 audio bytes'));
              return;
            }
            finishResolve({
              buffer: finalBuffer,
              wordBoundaries: wordBoundaries.length > 0 ? wordBoundaries : undefined,
            });
          }
        }
      });

      ws.on('unexpected-response', (_req, res) => {
        res.resume();
        lastSkewSync = 0;
        finishReject(new Error(`WebSocket handshake failed with status ${res.statusCode}`));
      });

      ws.on('close', (code) => {
        if (!settled) {
          const finalBuffer = Buffer.concat(audioChunks);
          if (finalBuffer.length > 0 && code === 1000) {
            finishResolve({
              buffer: finalBuffer,
              wordBoundaries: wordBoundaries.length > 0 ? wordBoundaries : undefined,
            });
          } else {
            finishReject(new Error(`Edge TTS WebSocket closed unexpectedly (${code})`));
          }
        }
      });

      ws.on('error', (err) => {
        finishReject(err instanceof Error ? err : new Error(String(err)));
      });
    });
  } catch (err: unknown) {
    const errMessage = err instanceof Error ? err.message : String(err);
    if (retriesLeft > 0 && !errMessage.includes('429')) {
      const shouldForceSkew = errMessage.includes('403') || errMessage.includes('handshake');
      await new Promise((r) => setTimeout(r, 200));
      return generateWithEdgeTTS(text, voice, speed, retriesLeft - 1, shouldForceSkew, isSong);
    }
    return null;
  }
}

// ── Synthesize Master Pipeline (Strict Edge TTS Only with Persistent Retry) ──
async function synthesizeAudio(
  text: string,
  lang: 'en' | 'fa',
  voice: string,
  speed: number,
  isShort = false,
): Promise<{
  buffer: Buffer;
  contentType: string;
  wordBoundaries?: WordBoundaryItem[];
  engine: string;
  cacheStatus: 'HIT-RAM' | 'HIT-DISK' | 'MISS';
} | null> {
  const isSong = /\[\/?song\]|<\/?song>/i.test(text);
  const cleanText = isSong
    ? text.replace(/\[\/?song\]|<\/?song>/gi, ' ').replace(/\s+/g, ' ').trim()
    : text;
  const cacheKey = `${cleanText}::${voice}::${speed}${isSong ? '::song' : ''}`;
  const cached = getCachedAudio(cacheKey);
  if (cached) return { ...cached, cacheStatus: 'HIT-RAM' };

  const diskHit = await readDiskCache(cacheKey);
  if (diskHit) return { ...diskHit, cacheStatus: 'HIT-DISK' };

  const existingJob = inFlightSynthesis.get(cacheKey);
  if (existingJob) {
    const res = await existingJob;
    return res ? { ...res, cacheStatus: 'HIT-RAM' } : null;
  }

  const job = (async () => {
    const maxAttempts = 3;
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      // 1. Python edge-tts 7.3.1 (high-fidelity neural engine with word boundaries)
      const pyTimeout = isShort ? 6500 : 9000;
      const pyResult = await generateWithPythonEdgeTTS(cleanText, voice, speed, pyTimeout, isSong);
      if (pyResult && pyResult.buffer.length > 0) {
        const entry: CachedAudioEntry = {
          buffer: pyResult.buffer,
          contentType: 'audio/mpeg',
          wordBoundaries: pyResult.wordBoundaries,
          engine: 'edge-python',
          createdAt: Date.now(),
        };
        setCachedAudio(cacheKey, entry);
        void writeDiskCache(cacheKey, entry);
        return entry;
      }

      // 2. Direct Edge TTS WebSocket client (same selected voice, with clock-skew sync)
      const edgeResult = await generateWithEdgeTTS(
        cleanText,
        voice,
        speed,
        attempt > 1 ? 1 : 0,
        attempt > 1,
        isSong,
      );
      if (edgeResult && edgeResult.buffer.length > 0) {
        const entry: CachedAudioEntry = {
          buffer: edgeResult.buffer,
          contentType: 'audio/mpeg',
          wordBoundaries: edgeResult.wordBoundaries,
          engine: 'edge-ws',
          createdAt: Date.now(),
        };
        setCachedAudio(cacheKey, entry);
        void writeDiskCache(cacheKey, entry);
        return entry;
      }

      if (attempt < maxAttempts) {
        await new Promise((r) => setTimeout(r, 250 * attempt));
      }
    }
    return null;
  })();

  inFlightSynthesis.set(cacheKey, job);
  try {
    const res = await job;
    return res ? { ...res, cacheStatus: 'MISS' } : null;
  } finally {
    inFlightSynthesis.delete(cacheKey);
  }
}

// ── POST handler ───────────────────────────────────────────────────────────
export async function POST(req: NextRequest) {
  const parsed = await parseBody(req, BodySchema);
  if (!parsed.ok) return parsed.response;
  const { text, lang, speed, voice: voiceOverride } = parsed.data;

  const voiceKey = voiceOverride || lang;
  const edgeVoice = VOICE_MAP[voiceKey] || VOICE_MAP[lang];
  const cacheKey = `${text}::${edgeVoice}::${speed}`;

  // Serve shared RAM / persistent disk cache hits BEFORE rate limiting so
  // continuous page-after-page reading of cached books never hits HTTP 429!
  const ramHit = getCachedAudio(cacheKey);
  const preHit = ramHit
    ? { ...ramHit, cacheStatus: 'HIT-RAM' as const }
    : await readDiskCache(cacheKey).then((d) =>
        d ? { ...d, cacheStatus: 'HIT-DISK' as const } : null,
      );

  let result: {
    buffer: Buffer;
    contentType: string;
    wordBoundaries?: WordBoundaryItem[];
    engine: string;
    cacheStatus: 'HIT-RAM' | 'HIT-DISK' | 'MISS';
  } | null = preHit;
  if (!result) {
    const blocked = await aiRateLimit(req, { anonLimit: 15, authLimit: 30, name: 'tts' });
    if (blocked) return blocked;
    result = await synthesizeAudio(text, lang, edgeVoice, speed, false);
  }

  if (result) {
    const headers: Record<string, string> = {
      'Content-Type': result.contentType,
      'Content-Length': result.buffer.length.toString(),
      'Cache-Control': 'no-store',
      'X-TTS-Engine': result.engine,
      'X-TTS-Cache': result.cacheStatus,
      'X-TTS-Voice': edgeVoice,
      'X-TTS-Lang': lang,
    };
    if (result.wordBoundaries && result.wordBoundaries.length > 0) {
      headers['X-TTS-Word-Boundaries'] = Buffer.from(
        JSON.stringify(result.wordBoundaries),
      ).toString('base64');
    }
    return new NextResponse(new Uint8Array(result.buffer), {
      status: 200,
      headers,
    });
  }

  return NextResponse.json(
    { error: 'سرویس صدا در دسترس نیست' },
    { status: 200, headers: { 'Cache-Control': 'no-store' } },
  );
}

/**
 * GET /api/tts
 * If `?text=...` is provided, generates and returns the TTS audio stream (ideal for dictionary word pronunciation).
 * Otherwise returns metadata with available voices.
 */
export async function GET(req: NextRequest) {
  const text = req.nextUrl.searchParams.get('text')?.trim();
  if (!text) {
    return NextResponse.json(
      {
        ok: true,
        service: 'tts',
        maxChars: MAX_INPUT_CHARS,
        engine: 'edge-tts',
        voices: Object.keys(VOICE_MAP),
      },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  }

  const blocked = await aiRateLimit(req, { anonLimit: 20, authLimit: 60, name: 'tts-get' });
  if (blocked) return blocked;

  const lang = req.nextUrl.searchParams.get('lang') === 'fa' ? 'fa' : 'en';
  const edgeVoice = VOICE_MAP[lang] || VOICE_MAP.en;
  const isShort = text.length <= 80;

  const result = await synthesizeAudio(text.slice(0, 200), lang, edgeVoice, 1.0, isShort);
  if (result) {
    return new NextResponse(new Uint8Array(result.buffer), {
      status: 200,
      headers: {
        'Content-Type': result.contentType,
        'Content-Length': result.buffer.length.toString(),
        'Cache-Control': 'public, max-age=604800, s-maxage=2592000',
        'X-TTS-Engine': result.engine,
      },
    });
  }

  return NextResponse.json({ error: 'صدا در دسترس نیست' }, { status: 500 });
}
