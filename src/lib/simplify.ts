import type { Raw } from './skeleton'

type P = { x: number; y: number }
const d2 = (a: P, b: P) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2

function segDist(p: P, a: P, b: P): number {
  const dx = b.x - a.x, dy = b.y - a.y
  const l = dx * dx + dy * dy
  if (!l) return Math.sqrt(d2(p, a))
  let t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / l
  t = Math.max(0, Math.min(1, t))
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy))
}

/** Douglas-Peucker sobre un tramo abierto; devuelve índices conservados. */
function dp(pts: P[], eps: number): number[] {
  const keep = new Uint8Array(pts.length)
  keep[0] = 1
  keep[pts.length - 1] = 1
  const st: [number, number][] = [[0, pts.length - 1]]
  while (st.length) {
    const [s, e] = st.pop()!
    let m = -1, md = eps
    for (let i = s + 1; i < e; i++) {
      const d = segDist(pts[i], pts[s], pts[e])
      if (d > md) { md = d; m = i }
    }
    if (m >= 0) { keep[m] = 1; st.push([s, m], [m, e]) }
  }
  const r: number[] = []
  keep.forEach((k, i) => k && r.push(i))
  return r
}

export function simplifyStroke(s: Raw, eps: number): P[] {
  const pts = s.pts
  if (!s.closed) return dp(pts, eps).map((i) => pts[i])
  let far = 0, fd = -1
  for (let i = 1; i < pts.length; i++) {
    const d = d2(pts[0], pts[i])
    if (d > fd) { fd = d; far = i }
  }
  if (far === 0) return pts.slice(0, 1)
  const a = pts.slice(0, far + 1)
  const b = [...pts.slice(far), pts[0]]
  const ka = dp(a, eps).map((i) => a[i])
  const kb = dp(b, eps).map((i) => b[i])
  return [...ka, ...kb.slice(1, -1)]
}

/** Los vértices que mejor siguen los trazos, `target` como mucho. `all`: ya están todos los que hay. */
export function simplifyTo(strokes: Raw[], target: number): { pts: P[][]; all: boolean } {
  const count = (e: number) => strokes.reduce((s, r) => s + simplifyStroke(r, e).length, 0)
  let lo = 1, hi = 300 // por debajo de 1 px solo se ven los escalones de la imagen
  if (count(lo) <= target) return { pts: strokes.map((r) => simplifyStroke(r, lo)), all: true }
  for (let k = 0; k < 28; k++) {
    const mid = (lo + hi) / 2
    if (count(mid) > target) lo = mid
    else hi = mid
  }
  return { pts: strokes.map((r) => simplifyStroke(r, hi)), all: false }
}

/** Lo más juntos que pueden ir dos puntos seguidos, en píxeles. */
const MIN_GAP = 4

/** Cuántos puntos caben como mucho en estos trazos. */
export const maxDots = (strokes: Raw[]) => Math.ceil(strokes.reduce((a, s) => a + length(s), 0) / MIN_GAP)

/** Añade puntos entre los que ya hay, separados lo mismo en todo el dibujo, hasta llegar a `target`. */
export function fill(pts: P[][], closed: boolean[], target: number): P[][] {
  const segs = pts.map((p, k) => p.map((a, i) => { const b = p[i + 1] ?? (closed[k] ? p[0] : a); return Math.sqrt(d2(a, b)) }))
  const count = (gap: number) => segs.reduce((s, l) => s + l.reduce((q, x) => q + Math.max(1, Math.ceil(x / gap)), 0), 0)
  let lo = MIN_GAP, hi = 2000
  if (count(lo) <= target) hi = lo
  else for (let k = 0; k < 28; k++) { const mid = (lo + hi) / 2; if (count(mid) > target) lo = mid; else hi = mid }
  return pts.map((p, k) => p.flatMap((a, i) => {
    const b = p[i + 1] ?? p[0], n = Math.max(1, Math.ceil(segs[k][i] / hi))
    return Array.from({ length: n }, (_, j) => ({ x: a.x + ((b.x - a.x) * j) / n, y: a.y + ((b.y - a.y) * j) / n }))
  }))
}

function length(s: Raw): number {
  let l = 0
  for (let i = 1; i < s.pts.length; i++) l += Math.sqrt(d2(s.pts[i - 1], s.pts[i]))
  if (s.closed) l += Math.sqrt(d2(s.pts[s.pts.length - 1], s.pts[0]))
  return l
}

/** Puntos equiespaciados a lo largo del trazo. */
export function resampleTo(strokes: Raw[], target: number): P[][] {
  const lens = strokes.map(length)
  const total = lens.reduce((a, b) => a + b, 0) || 1
  return strokes.map((s, k) => {
    const n = Math.max(s.closed ? 3 : 2, Math.round((target * lens[k]) / total))
    const pts = s.closed ? [...s.pts, s.pts[0]] : s.pts
    const cum = [0]
    for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.sqrt(d2(pts[i - 1], pts[i])))
    const L = cum[cum.length - 1]
    const m = s.closed ? n : n - 1
    const out: P[] = []
    let j = 0
    for (let q = 0; q < (s.closed ? n : n); q++) {
      const t = m ? (L * q) / m : 0
      while (j < cum.length - 2 && cum[j + 1] < t) j++
      const seg = cum[j + 1] - cum[j] || 1
      const u = Math.min(1, Math.max(0, (t - cum[j]) / seg))
      out.push({ x: pts[j].x + (pts[j + 1].x - pts[j].x) * u, y: pts[j].y + (pts[j + 1].y - pts[j].y) * u })
    }
    return out
  })
}

/** Quita los puntos intermedios que quedan a menos de `minD` del anterior o del final del trazo. */
export function spread(pts: P[], closed: boolean, minD: number): P[] {
  const last = closed ? pts[0] : pts[pts.length - 1]
  const out = [pts[0]]
  for (let i = 1; i < pts.length; i++) {
    const end = !closed && i === pts.length - 1
    if (end || (d2(out[out.length - 1], pts[i]) >= minD * minD && d2(pts[i], last) >= minD * minD)) out.push(pts[i])
  }
  return out
}

/** Une en un solo vértice las esquinas "redondeadas" (dos puntos muy juntos con un giro marcado). */
export function fixCorners(pts: P[], closed: boolean, minD: number): P[] {
  let a = pts.slice()
  for (let pass = 0; pass < 2; pass++) {
    const n = a.length
    const out: P[] = []
    let i = 0
    const at = (k: number) => a[((k % n) + n) % n]
    while (i < n) {
      const hasPrev = closed || i > 0
      const hasNext = closed || i + 2 < n
      const j = i + 1
      if (j < n + (closed ? -1 : 0) && hasPrev && hasNext && n >= 4 && Math.sqrt(d2(a[i], at(j))) < minD) {
        const p0 = at(i - 1), p1 = a[i], p2 = at(j), p3 = at(j + 1)
        const u = { x: p1.x - p0.x, y: p1.y - p0.y }, v = { x: p3.x - p2.x, y: p3.y - p2.y }
        const lu = Math.hypot(u.x, u.y) || 1, lv = Math.hypot(v.x, v.y) || 1
        const cos = (u.x * v.x + u.y * v.y) / (lu * lv)
        if (cos < 0.5) {
          const mid = { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 }
          const den = u.x * v.y - u.y * v.x
          let c = mid
          if (Math.abs(den) > 1e-6) {
            const t = ((p2.x - p1.x) * v.y - (p2.y - p1.y) * v.x) / den
            const x = { x: p1.x + u.x * t, y: p1.y + u.y * t }
            if (Math.sqrt(d2(x, mid)) < minD * 3) c = x
          }
          out.push(c)
          i += 2
          continue
        }
      }
      out.push(a[i])
      i++
    }
    if (out.length === a.length) break
    a = out
  }
  return a
}
