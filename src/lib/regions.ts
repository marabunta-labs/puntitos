/** Valores de zona: 0 = puntos, 1 = mantener como dibujo, 2 = ignorar */
import { thin } from './skeleton'

export const Z_DOTS = 0
export const Z_KEEP = 1
export const Z_SKIP = 2

function dilate(a: Uint8Array, w: number, h: number, r: number): Uint8Array {
  if (r <= 0) return a.slice()
  const t = new Uint8Array(a.length)
  const o = new Uint8Array(a.length)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let v = 0
      for (let k = -r; k <= r && !v; k++) {
        const xx = x + k
        if (xx >= 0 && xx < w && a[y * w + xx]) v = 1
      }
      t[y * w + x] = v
    }
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let v = 0
      for (let k = -r; k <= r && !v; k++) {
        const yy = y + k
        if (yy >= 0 && yy < h && t[yy * w + x]) v = 1
      }
      o[y * w + x] = v
    }
  }
  return o
}

/** Píxeles de tinta que forman la silueta exterior (tocan el fondo conectado con el borde). */
export function outerInk(ink: Uint8Array, w: number, h: number, close: number, thick: number): Uint8Array {
  const dil = dilate(ink, w, h, close)
  const outside = new Uint8Array(w * h)
  const stack: number[] = []
  const push = (i: number) => { if (!dil[i] && !outside[i]) { outside[i] = 1; stack.push(i) } }
  for (let x = 0; x < w; x++) { push(x); push((h - 1) * w + x) }
  for (let y = 0; y < h; y++) { push(y * w); push(y * w + w - 1) }
  while (stack.length) {
    const i = stack.pop()!
    const x = i % w
    if (x > 0) push(i - 1)
    if (x < w - 1) push(i + 1)
    if (i >= w) push(i - w)
    if (i < w * (h - 1)) push(i + w)
  }
  const reach = dilate(outside, w, h, close + thick + 2)
  const res = new Uint8Array(w * h)
  for (let i = 0; i < res.length; i++) res[i] = ink[i] && reach[i] ? 1 : 0
  return res
}

/** Marca como `inner` toda la tinta (de zona puntos) que no es silueta exterior. */
export function applySilhouette(ink: Uint8Array, region: Uint8Array, w: number, h: number, close: number, inner: number): Uint8Array {
  const out = region.slice()
  // grosor medio del trazo = tinta / esqueleto
  let inkN = 0, skN = 0
  const sk = thin(ink, w, h)
  for (let i = 0; i < ink.length; i++) { inkN += ink[i]; skN += sk[i] }
  const thick = Math.min(30, Math.round(inkN / Math.max(1, skN)))
  const outer = outerInk(ink, w, h, close, thick)
  for (let i = 0; i < out.length; i++) if (ink[i] && !outer[i] && out[i] === Z_DOTS) out[i] = inner
  return out
}
