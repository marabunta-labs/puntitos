export const MAX_SIDE = 1000

export type Source = { w: number; h: number; data: ImageData; canvas: HTMLCanvasElement }

export async function loadSource(file: Blob): Promise<Source> {
  const url = URL.createObjectURL(file)
  try {
    const img = await new Promise<HTMLImageElement>((res, rej) => {
      const im = new Image()
      im.onload = () => res(im)
      im.onerror = () => rej(new Error('No se pudo leer la imagen'))
      im.src = url
    })
    const k = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight))
    const w = Math.max(1, Math.round(img.naturalWidth * k))
    const h = Math.max(1, Math.round(img.naturalHeight * k))
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, w, h)
    ctx.drawImage(img, 0, 0, w, h)
    return { w, h, data: ctx.getImageData(0, 0, w, h), canvas }
  } finally {
    URL.revokeObjectURL(url)
  }
}

export type BinOpts = { mode: 'lines' | 'edges' | 'filled'; threshold: number; invert: boolean; blur: number }

export function grayOf(d: ImageData): Uint8Array {
  const g = new Uint8Array(d.width * d.height)
  const p = d.data
  for (let i = 0; i < g.length; i++) g[i] = (p[i * 4] * 299 + p[i * 4 + 1] * 587 + p[i * 4 + 2] * 114) / 1000
  return g
}

function boxBlur(g: Uint8Array, w: number, h: number, r: number): Uint8Array {
  if (r <= 0) return g
  const tmp = new Float32Array(g.length)
  const out = new Uint8Array(g.length)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let s = 0, n = 0
      for (let k = -r; k <= r; k++) {
        const xx = x + k
        if (xx >= 0 && xx < w) { s += g[y * w + xx]; n++ }
      }
      tmp[y * w + x] = s / n
    }
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let s = 0, n = 0
      for (let k = -r; k <= r; k++) {
        const yy = y + k
        if (yy >= 0 && yy < h) { s += tmp[yy * w + x]; n++ }
      }
      out[y * w + x] = s / n
    }
  }
  return out
}

function edgeMag(g: Uint8Array, w: number, h: number, blur: number): Uint8Array {
  const b = boxBlur(g, w, h, blur)
  const mag = new Uint8Array(w * h)
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x
      const gx = -b[i - w - 1] - 2 * b[i - 1] - b[i + w - 1] + b[i - w + 1] + 2 * b[i + 1] + b[i + w + 1]
      const gy = -b[i - w - 1] - 2 * b[i - w] - b[i - w + 1] + b[i + w - 1] + 2 * b[i + w] + b[i + w + 1]
      mag[i] = Math.min(255, Math.hypot(gx, gy) / 4)
    }
  }
  return mag
}

/** Umbral de bordes que deja aproximadamente `frac` de los píxeles como borde (se adapta a cada foto). */
export function autoEdgeThreshold(d: ImageData, blur: number, frac = 0.05): number {
  const mag = edgeMag(grayOf(d), d.width, d.height, blur)
  const hist = new Array(256).fill(0)
  for (const v of mag) hist[v]++
  let acc = 0
  for (let t = 255; t >= 1; t--) {
    acc += hist[t]
    if (acc / mag.length >= frac) return Math.max(6, t)
  }
  return 6
}

export function binarize(d: ImageData, o: BinOpts): Uint8Array {
  const w = d.width, h = d.height
  const g = grayOf(d)
  const ink = new Uint8Array(w * h)
  if (o.mode === 'lines' || o.mode === 'filled') {
    for (let i = 0; i < g.length; i++) {
      const dark = g[i] < o.threshold
      ink[i] = (o.invert ? !dark : dark) ? 1 : 0
    }
    if (o.mode === 'lines') return ink
    // formas rellenas: nos quedamos solo con su contorno
    const edge = new Uint8Array(ink.length)
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x
        if (!ink[i]) continue
        if (x === 0 || y === 0 || x === w - 1 || y === h - 1 || !ink[i - 1] || !ink[i + 1] || !ink[i - w] || !ink[i + w]) edge[i] = 1
      }
    }
    return edge
  }
  const mag = edgeMag(g, w, h, o.blur)
  for (let i = 0; i < mag.length; i++) ink[i] = mag[i] > o.threshold ? 1 : 0
  return ink
}

export function otsu(d: ImageData): number {
  const g = grayOf(d)
  const hist = new Array(256).fill(0)
  for (const v of g) hist[v]++
  const total = g.length
  let sum = 0
  for (let i = 0; i < 256; i++) sum += i * hist[i]
  let sB = 0, wB = 0, best = 0, first = 127, last = 127
  for (let t = 0; t < 256; t++) {
    wB += hist[t]
    if (!wB) continue
    const wF = total - wB
    if (!wF) break
    sB += t * hist[t]
    const mB = sB / wB, mF = (sum - sB) / wF
    const v = wB * wF * (mB - mF) ** 2
    // si no hay grises entre medias, todos separan igual de bien: nos quedamos en el centro
    if (v > best * (1 + 1e-9)) { best = v; first = last = t } else if (v >= best * (1 - 1e-9)) last = t
  }
  return Math.round((first + last) / 2)
}
