import JSZip from 'jszip'
import { parsePageMeta } from '@/lib/reader/page-meta'

export interface PromptContextImage {
  pageNumber: number
  blockId: string
  url: string
  label: string
  captionEn?: string
  width?: number
  height?: number
}

export interface SheetLayoutItem {
  x: number
  y: number
  panelWidth: number
  panelHeight: number
  headerHeight: number
  imageX: number
  imageY: number
  imageWidth: number
  imageHeight: number
}

export interface SheetLayoutResult {
  canvasWidth: number
  canvasHeight: number
  columns: 1 | 2
  items: SheetLayoutItem[]
}

export interface ClipboardCopyResult {
  ok: boolean
  mode: 'both' | 'image-only' | 'text-only' | 'failed'
  imageCount: number
  failedCount: number
  message: string
}

/**
 * Extract all non-decorative, non-logo/non-divider visual images from a range of pages
 * in exact page & block order so AI prompts can include labeled visual context.
 */
export function extractContextImagesFromPages(
  pages: ReadonlyArray<{ pageNumber: number; meta?: unknown }>,
): PromptContextImage[] {
  const results: PromptContextImage[] = []
  const seenKeys = new Set<string>()

  for (const page of pages) {
    const meta = parsePageMeta(page.meta)
    if (!meta?.blocks?.length) continue

    for (const block of meta.blocks) {
      if (block.type !== 'image') continue
      if (block.presentation === 'logo' || block.presentation === 'divider') continue
      if (!block.url || !block.url.trim()) continue

      const key = `${page.pageNumber}:${block.id}`
      if (seenKeys.has(key)) continue
      seenKeys.add(key)

      const labelParts = [block.figureLabel, block.titleEn, block.alt]
        .map((v) => (typeof v === 'string' ? v.trim() : ''))
        .filter(Boolean)

      results.push({
        pageNumber: page.pageNumber,
        blockId: block.id,
        url: block.url.trim(),
        label: labelParts[0] || `Image ${results.length + 1}`,
        captionEn: block.captionEn?.trim() || undefined,
        width: block.width,
        height: block.height,
      })
    }
  }

  return results
}

/**
 * Pure layout calculator for assembling 1..N labeled figure panels into a crisp,
 * AI-readable composite PNG sheet (switches cleanly to 2 columns if stacked height is huge).
 */
export function computeContextSheetLayout(
  dimensions: ReadonlyArray<{ width: number; height: number }>,
  options?: {
    maxPanelWidth?: number
    maxCanvasHeight?: number
    padding?: number
    gap?: number
    headerHeight?: number
  },
): SheetLayoutResult {
  const maxPanelWidth = options?.maxPanelWidth ?? 1080
  const maxCanvasHeight = options?.maxCanvasHeight ?? 11000
  const padding = options?.padding ?? 20
  const gap = options?.gap ?? 20
  const headerHeight = options?.headerHeight ?? 44

  if (dimensions.length === 0) {
    return {
      canvasWidth: 600,
      canvasHeight: 200,
      columns: 1,
      items: [],
    }
  }

  const measurePanel = (rawW: number, rawH: number, targetPanelW: number) => {
    const safeW = Math.max(120, rawW || 800)
    const safeH = Math.max(80, rawH || 500)
    const innerPad = 14
    const maxImgW = Math.max(120, targetPanelW - innerPad * 2)
    const scale = Math.min(1, maxImgW / safeW)
    const drawW = Math.max(120, Math.round(safeW * scale))
    const drawH = Math.max(80, Math.round(safeH * scale))
    const panelW = targetPanelW
    const panelH = headerHeight + innerPad * 2 + drawH
    const imageX = Math.round((panelW - drawW) / 2)
    const imageY = headerHeight + innerPad
    return { panelW, panelH, drawW, drawH, imageX, imageY }
  }

  // First pass: single column
  const singlePanels = dimensions.map((d) => measurePanel(d.width, d.height, maxPanelWidth))
  const singleTotalHeight =
    padding * 2 +
    singlePanels.reduce((acc, p) => acc + p.panelH, 0) +
    gap * Math.max(0, singlePanels.length - 1)

  if (dimensions.length <= 2 || singleTotalHeight <= maxCanvasHeight) {
    let cursorY = padding
    const items: SheetLayoutItem[] = singlePanels.map((p) => {
      const item: SheetLayoutItem = {
        x: padding,
        y: cursorY,
        panelWidth: p.panelW,
        panelHeight: p.panelH,
        headerHeight,
        imageX: padding + p.imageX,
        imageY: cursorY + p.imageY,
        imageWidth: p.drawW,
        imageHeight: p.drawH,
      }
      cursorY += p.panelH + gap
      return item
    })

    return {
      canvasWidth: maxPanelWidth + padding * 2,
      canvasHeight: Math.max(200, cursorY - gap + padding),
      columns: 1,
      items,
    }
  }

  // Two-column compact masonry/row-aligned layout for large batches
  const colPanelWidth = 680
  const twoColPanels = dimensions.map((d) => measurePanel(d.width, d.height, colPanelWidth))
  const items: SheetLayoutItem[] = []
  let cursorY = padding

  for (let i = 0; i < twoColPanels.length; i += 2) {
    const left = twoColPanels[i]
    const right = twoColPanels[i + 1]
    const rowH = right ? Math.max(left.panelH, right.panelH) : left.panelH

    items.push({
      x: padding,
      y: cursorY,
      panelWidth: left.panelW,
      panelHeight: left.panelH,
      headerHeight,
      imageX: padding + left.imageX,
      imageY: cursorY + left.imageY,
      imageWidth: left.drawW,
      imageHeight: left.drawH,
    })

    if (right) {
      const rightX = padding + colPanelWidth + gap
      items.push({
        x: rightX,
        y: cursorY,
        panelWidth: right.panelW,
        panelHeight: right.panelH,
        headerHeight,
        imageX: rightX + right.imageX,
        imageY: cursorY + right.imageY,
        imageWidth: right.drawW,
        imageHeight: right.drawH,
      })
    }

    cursorY += rowH + gap
  }

  return {
    canvasWidth: colPanelWidth * 2 + gap + padding * 2,
    canvasHeight: Math.min(16000, Math.max(240, cursorY - gap + padding)),
    columns: 2,
    items,
  }
}

function loadHtmlImage(url: string): Promise<HTMLImageElement> {
  const loadDirect = (targetUrl: string, useCors: boolean, onDone?: () => void) =>
    new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image()
      if (useCors && /^https?:\/\//i.test(targetUrl)) {
        img.crossOrigin = 'anonymous'
      }
      img.onload = () => {
        onDone?.()
        resolve(img)
      }
      img.onerror = () => {
        onDone?.()
        reject(new Error(`Image load failed: ${url}`))
      }
      img.src = targetUrl
    })

  // Prefer fetch -> Blob -> ObjectURL so same-origin & CORS-enabled assets never taint the canvas
  if (typeof fetch !== 'undefined' && typeof URL !== 'undefined' && !url.startsWith('data:') && !url.startsWith('blob:')) {
    return fetch(url, { mode: /^https?:\/\//i.test(url) ? 'cors' : 'same-origin' })
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        return res.blob()
      })
      .then((blob) => {
        const objectUrl = URL.createObjectURL(blob)
        return loadDirect(objectUrl, false, () => URL.revokeObjectURL(objectUrl))
      })
      .catch(() => loadDirect(url, true))
  }

  return loadDirect(url, true)
}

async function renderUrlToPngBlob(url: string): Promise<Blob> {
  const img = await loadHtmlImage(url)
  const w = Math.max(1, img.naturalWidth || 800)
  const h = Math.max(1, img.naturalHeight || 600)
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas 2D context unavailable')
  // Paint solid white backing first so transparent monochrome diagrams stay crisp everywhere
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, w, h)
  ctx.drawImage(img, 0, 0, w, h)

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob)
      else reject(new Error('PNG conversion failed (possible CORS restriction)'))
    }, 'image/png')
  })
}

/**
 * Renders 1..N selected page figures onto a crisp white sheet with bold dark header banners
 * matching `[Page X | block.id]` so multimodal AI can correlate every screenshot to its JSON block.
 */
export async function buildLabeledContextSheetBlob(
  images: ReadonlyArray<PromptContextImage>,
): Promise<{ blob: Blob | null; loadedCount: number; failedCount: number }> {
  if (images.length === 0) {
    return { blob: null, loadedCount: 0, failedCount: 0 }
  }

  const settled = await Promise.allSettled(
    images.map(async (meta) => ({
      meta,
      img: await loadHtmlImage(meta.url),
    })),
  )

  const loaded: Array<{ meta: PromptContextImage; img: HTMLImageElement }> = []
  let failedCount = 0
  for (const res of settled) {
    if (res.status === 'fulfilled') {
      loaded.push(res.value)
    } else {
      failedCount++
    }
  }

  if (loaded.length === 0) {
    return { blob: null, loadedCount: 0, failedCount }
  }

  const layout = computeContextSheetLayout(
    loaded.map((item) => ({
      width: item.img.naturalWidth || item.meta.width || 800,
      height: item.img.naturalHeight || item.meta.height || 500,
    })),
  )

  const canvas = document.createElement('canvas')
  canvas.width = layout.canvasWidth
  canvas.height = layout.canvasHeight
  const ctx = canvas.getContext('2d')
  if (!ctx) {
    return { blob: null, loadedCount: 0, failedCount: images.length }
  }

  ctx.fillStyle = '#f4f4f5'
  ctx.fillRect(0, 0, layout.canvasWidth, layout.canvasHeight)

  for (let i = 0; i < loaded.length; i++) {
    const { meta, img } = loaded[i]
    const box = layout.items[i]
    if (!box) continue

    // White panel card + crisp border
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(box.x, box.y, box.panelWidth, box.panelHeight)
    ctx.strokeStyle = '#d4d4d8'
    ctx.lineWidth = 1.5
    ctx.strokeRect(box.x, box.y, box.panelWidth, box.panelHeight)

    // Header bar matching ai-prompts label convention: Page <N> | <blockId>
    ctx.fillStyle = '#18181b'
    ctx.fillRect(box.x, box.y, box.panelWidth, box.headerHeight)

    ctx.fillStyle = '#fafafa'
    ctx.font = '600 15px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace'
    ctx.textBaseline = 'middle'
    const headerTitle = `Page ${meta.pageNumber} | ${meta.blockId}`
    ctx.fillText(headerTitle, box.x + 14, box.y + box.headerHeight / 2)

    if (meta.label) {
      ctx.fillStyle = '#a1a1aa'
      ctx.font = '500 13px system-ui, -apple-system, sans-serif'
      const maxLabelChars = 48
      const cleanLabel =
        meta.label.length > maxLabelChars ? `${meta.label.slice(0, maxLabelChars - 1)}…` : meta.label
      const textWidth = ctx.measureText(cleanLabel).width
      const rightStart = box.x + box.panelWidth - 14 - textWidth
      if (rightStart > box.x + 260) {
        ctx.fillText(cleanLabel, rightStart, box.y + box.headerHeight / 2)
      }
    }

    // Draw figure cleanly inside panel
    ctx.drawImage(img, box.imageX, box.imageY, box.imageWidth, box.imageHeight)
  }

  try {
    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((b) => {
        if (b) resolve(b)
        else reject(new Error('Composite PNG export failed'))
      }, 'image/png')
    })
    return { blob, loadedCount: loaded.length, failedCount }
  } catch {
    return { blob: null, loadedCount: 0, failedCount: images.length }
  }
}

export async function copyPromptAndImagesToClipboard(
  promptText: string,
  images: ReadonlyArray<PromptContextImage>,
  includeImages: boolean,
): Promise<ClipboardCopyResult> {
  if (!promptText) {
    return { ok: false, mode: 'failed', imageCount: 0, failedCount: 0, message: 'متن پرامپت خالی است.' }
  }

  if (!includeImages || images.length === 0) {
    try {
      await navigator.clipboard.writeText(promptText)
      return {
        ok: true,
        mode: 'text-only',
        imageCount: 0,
        failedCount: 0,
        message: 'متن پرامپت کپی شد.',
      }
    } catch {
      return {
        ok: false,
        mode: 'failed',
        imageCount: 0,
        failedCount: 0,
        message: 'دسترسی به کلیپ‌بورد مسدود است.',
      }
    }
  }

  const sheet = await buildLabeledContextSheetBlob(images)

  // Try rich composite clipboard item (text/plain + image/png)
  if (sheet.blob && typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
    try {
      const textBlob = new Blob([promptText], { type: 'text/plain' })
      await navigator.clipboard.write([
        new ClipboardItem({
          'text/plain': textBlob,
          'image/png': sheet.blob,
        }),
      ])
      return {
        ok: true,
        mode: 'both',
        imageCount: sheet.loadedCount,
        failedCount: sheet.failedCount,
        message: `پرامپت به همراه ${sheet.loadedCount} تصویر کانتکست کپی شد.`,
      }
    } catch {
      // Fallback: many web browsers only accept one MIME or restrict async clipboard write; write text cleanly!
    }
  }

  try {
    await navigator.clipboard.writeText(promptText)
    return {
      ok: true,
      mode: 'text-only',
      imageCount: 0,
      failedCount: images.length,
      message:
        sheet.blob
          ? 'متن پرامپت کپی شد؛ مرورگر اجازه کپی هم‌زمان تصویر نداد — از دکمه «کپی تصویر کانتکست» زیر استفاده کنید.'
          : 'متن پرامپت کپی شد (تصاویر به‌دلیل محدودیت دامنه/بارگذاری در کلیپ‌بورد قرار نگرفتند).',
    }
  } catch {
    return {
      ok: false,
      mode: 'failed',
      imageCount: 0,
      failedCount: images.length,
      message: 'مرورگر اجازه نوشتن در کلیپ‌بورد را نداد.',
    }
  }
}

export async function copyContextSheetToClipboard(
  images: ReadonlyArray<PromptContextImage>,
): Promise<ClipboardCopyResult> {
  if (images.length === 0) {
    return { ok: false, mode: 'failed', imageCount: 0, failedCount: 0, message: 'تصویری در این بازه نیست.' }
  }
  const sheet = await buildLabeledContextSheetBlob(images)
  if (!sheet.blob) {
    return {
      ok: false,
      mode: 'failed',
      imageCount: 0,
      failedCount: sheet.failedCount,
      message: 'امکان تبدیل تصاویر به PNG وجود نداشت.',
    }
  }

  if (typeof ClipboardItem === 'undefined' || !navigator.clipboard?.write) {
    return {
      ok: false,
      mode: 'failed',
      imageCount: 0,
      failedCount: images.length,
      message: 'مرورگر شما از کپی مستقیم تصویر در کلیپ‌بورد پشتیبانی نمی‌کند — می‌توانید ZIP تصاویر را دانلود کنید.',
    }
  }

  try {
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': sheet.blob })])
    return {
      ok: true,
      mode: 'image-only',
      imageCount: sheet.loadedCount,
      failedCount: sheet.failedCount,
      message: `تصویر یکپارچه ${sheet.loadedCount} شکل کپی شد (آماده Paste در چت هوش مصنوعی).`,
    }
  } catch {
    return {
      ok: false,
      mode: 'failed',
      imageCount: 0,
      failedCount: images.length,
      message: 'کپی تصویر در کلیپ‌بورد انجام نشد — از دانلود تصویر استفاده کنید.',
    }
  }
}

export async function copyImageUrlAsPngToClipboard(url: string): Promise<boolean> {
  if (typeof ClipboardItem === 'undefined' || !navigator.clipboard?.write) return false
  try {
    const pngBlob = await renderUrlToPngBlob(url)
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': pngBlob })])
    return true
  } catch {
    return false
  }
}

export function downloadSingleContextImage(imgMeta: PromptContextImage, bookSlug = 'book'): void {
  void (async () => {
    try {
      const pngBlob = await renderUrlToPngBlob(imgMeta.url)
      const blobUrl = URL.createObjectURL(pngBlob)
      const a = document.createElement('a')
      a.href = blobUrl
      a.download = `${bookSlug}-p${imgMeta.pageNumber}-${imgMeta.blockId}.png`
      a.click()
      URL.revokeObjectURL(blobUrl)
    } catch {
      // Fallback: download raw href directly if canvas tainted
      const a = document.createElement('a')
      a.href = imgMeta.url
      a.download = `${bookSlug}-p${imgMeta.pageNumber}-${imgMeta.blockId}`
      a.click()
    }
  })()
}

export async function downloadContextImagesZip(
  images: ReadonlyArray<PromptContextImage>,
  fileNamePrefix = 'book-images',
): Promise<{ ok: boolean; count: number }> {
  if (images.length === 0) return { ok: false, count: 0 }

  const zip = new JSZip()
  let count = 0

  const manifestLines: string[] = []
  for (const imgMeta of images) {
    try {
      const pngBlob = await renderUrlToPngBlob(imgMeta.url)
      const filename = `page-${String(imgMeta.pageNumber).padStart(3, '0')}_${imgMeta.blockId}.png`
      zip.file(filename, pngBlob)
      manifestLines.push(
        `${filename} -> Page ${imgMeta.pageNumber} | blockId: ${imgMeta.blockId}${imgMeta.captionEn ? ` | caption: ${imgMeta.captionEn}` : ''}`,
      )
      count++
    } catch {
      // Skip untrusted/broken image without failing whole archive
    }
  }

  if (count === 0) return { ok: false, count: 0 }

  zip.file('manifest.txt', manifestLines.join('\n'))
  const archive = await zip.generateAsync({ type: 'blob' })
  const url = URL.createObjectURL(archive)
  const link = document.createElement('a')
  link.href = url
  link.download = `${fileNamePrefix}-context-images.zip`
  link.click()
  URL.revokeObjectURL(url)
  return { ok: true, count }
}
