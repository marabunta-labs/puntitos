import type { Label } from './labels'
import type { Look, Model } from './types'
import { Z_KEEP } from './regions'

export type Page = {
  size: 'A4' | 'Letter'
  landscape: boolean
  margin: number
  title: string
  mono: boolean
  showKeep: boolean
  withSolution: boolean
}

export const defaultPage: Page = { size: 'A4', landscape: false, margin: 12, title: '', mono: false, showKeep: true, withSolution: false }

export function pageMM(p: Page): [number, number] {
  const [w, h] = p.size === 'A4' ? [210, 297] : [215.9, 279.4]
  return p.landscape ? [h, w] : [w, h]
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)

export function keepCanvas(ink: Uint8Array, region: Uint8Array, w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const ctx = c.getContext('2d')!
  const d = ctx.createImageData(w, h)
  for (let i = 0; i < ink.length; i++) {
    if (ink[i] && region[i] === Z_KEEP) {
      d.data[i * 4] = 17
      d.data[i * 4 + 1] = 24
      d.data[i * 4 + 2] = 39
      d.data[i * 4 + 3] = 255
    }
  }
  ctx.putImageData(d, 0, 0)
  return c
}

/** Dónde va el dibujo en la hoja: milímetros por píxel y esquina. */
export function place(page: Page, W: number, H: number) {
  const [pw, ph] = pageMM(page)
  const titleH = page.title.trim() ? 16 : 0
  const m = page.margin
  const s = Math.min((pw - 2 * m) / W, (ph - 2 * m - titleH) / H)
  return { pw, ph, titleH, m, s, ox: (pw - W * s) / 2, oy: m + titleH + (ph - 2 * m - titleH - H * s) / 2 }
}

type Sheet = {
  model: Model
  labels: Label[]
  look: Look
  W: number
  H: number
  keepUrl: string | null
  page: Page
  solution: boolean
}

export function buildSheetSvg(a: Sheet): string {
  const { model, labels, look, W, H, page } = a
  const { pw, ph, titleH, m, s, ox, oy } = place(page, W, H)
  const col = (c: string) => (page.mono ? '#111827' : c)
  const gcol = new Map(model.groups.map((g) => [g.id, g.color]))
  const parts: string[] = []
  parts.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${pw} ${ph}" width="${pw}mm" height="${ph}mm">`)
  parts.push(`<rect width="${pw}" height="${ph}" fill="#fff"/>`)
  if (titleH) {
    parts.push(`<text x="${pw / 2}" y="${m + 9}" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="9" font-weight="700" fill="#111827">${esc(page.title)}</text>`)
  }
  parts.push(`<g transform="translate(${ox} ${oy}) scale(${s})">`)
  if (page.showKeep && a.keepUrl) parts.push(`<image href="${a.keepUrl}" x="0" y="0" width="${W}" height="${H}"/>`)
  if (a.solution) {
    for (const st of model.strokes) {
      const pts = st.pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')
      const tag = st.closed ? 'polygon' : 'polyline'
      parts.push(`<${tag} points="${pts}" fill="none" stroke="${col(gcol.get(st.groupId) ?? '#111')}" stroke-width="${look.lineW}" stroke-linejoin="round" stroke-linecap="round"/>`)
    }
  }
  for (const st of model.strokes) {
    const c = col(gcol.get(st.groupId) ?? '#111')
    for (const p of st.pts) parts.push(`<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${look.dotR}" fill="${c}"/>`)
  }
  for (const l of labels) {
    const c = col(gcol.get(l.groupId) ?? '#111')
    parts.push(`<text x="${l.x.toFixed(1)}" y="${l.y.toFixed(1)}" dy="0.35em" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="${look.fontSize}" font-weight="700" fill="${c}">${esc(l.text)}</text>`)
  }
  parts.push('</g></svg>')
  return parts.join('')
}

export async function svgToCanvas(svg: string, pxW: number, pxH: number): Promise<HTMLCanvasElement> {
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }))
  try {
    const img = await new Promise<HTMLImageElement>((res, rej) => {
      const im = new Image()
      im.onload = () => res(im)
      im.onerror = () => rej(new Error('No se pudo renderizar'))
      im.src = url
    })
    const c = document.createElement('canvas')
    c.width = pxW
    c.height = pxH
    const ctx = c.getContext('2d')!
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, pxW, pxH)
    ctx.drawImage(img, 0, 0, pxW, pxH)
    return c
  } finally {
    URL.revokeObjectURL(url)
  }
}

export function download(blob: Blob, name: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 2000)
}

const dpi = 300
const toPx = (mm: number) => Math.round((mm / 25.4) * dpi)

export async function exportPng(svg: string, page: Page, name: string) {
  const [w, h] = pageMM(page)
  const c = await svgToCanvas(svg, toPx(w), toPx(h))
  const blob = await new Promise<Blob>((r) => c.toBlob((b) => r(b!), 'image/png'))
  download(blob, name)
}

export async function exportPdf(sheets: Sheet[], page: Page, name: string) {
  const { jsPDF } = await import('jspdf')
  const [w, h] = pageMM(page)
  const pdf = new jsPDF({ orientation: page.landscape ? 'landscape' : 'portrait', unit: 'mm', format: [Math.min(w, h), Math.max(w, h)], compress: true })
  for (let i = 0; i < sheets.length; i++) {
    if (i) pdf.addPage([Math.min(w, h), Math.max(w, h)], page.landscape ? 'landscape' : 'portrait')
    const a = sheets[i], { model, labels, look } = a
    // la letra del PDF solo tiene los signos latinos; con otros en el prefijo, todo va como imagen
    const vector = labels.every((l) => /^[ -~¡-ÿ]*$/.test(l.text))
    const back = vector ? { ...a, model: { ...model, strokes: [] }, labels: [] } : a
    if (!vector || page.title.trim() || (page.showKeep && a.keepUrl)) {
      const c = await svgToCanvas(buildSheetSvg(back), toPx(w), toPx(h))
      pdf.addImage(c.toDataURL('image/jpeg', 0.95), 'JPEG', 0, 0, w, h)
    }
    if (!vector) continue
    const { s, ox, oy } = place(page, a.W, a.H)
    const color = new Map(model.groups.map((g) => [g.id, page.mono ? '#111827' : g.color]))
    if (a.solution) {
      pdf.setLineWidth(look.lineW * s).setLineCap('round').setLineJoin('round')
      for (const st of model.strokes) {
        pdf.setDrawColor(color.get(st.groupId) ?? '#111111')
        const p = st.pts
        pdf.lines(p.slice(1).map((q, k) => [(q.x - p[k].x) * s, (q.y - p[k].y) * s]), ox + p[0].x * s, oy + p[0].y * s, [1, 1], 'S', st.closed)
      }
    }
    for (const st of model.strokes) {
      pdf.setFillColor(color.get(st.groupId) ?? '#111111')
      for (const q of st.pts) pdf.circle(ox + q.x * s, oy + q.y * s, look.dotR * s, 'F')
    }
    pdf.setFont('helvetica', 'bold').setFontSize((look.fontSize * s * 72) / 25.4)
    for (const l of labels) pdf.setTextColor(color.get(l.groupId) ?? '#111111').text(l.text, ox + l.x * s, oy + (l.y + 0.35 * look.fontSize) * s, { align: 'center' })
  }
  pdf.save(name)
}

export function exportSvg(svg: string, name: string) {
  download(new Blob([svg], { type: 'image/svg+xml' }), name)
}
