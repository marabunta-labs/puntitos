import type { Group, LabelKind, Look, Model } from './types.ts'

export function alpha(n: number, lower: boolean): string {
  let s = ''
  let k = Math.max(1, n)
  while (k > 0) {
    const r = (k - 1) % 26
    s = String.fromCharCode((lower ? 97 : 65) + r) + s
    k = Math.floor((k - 1) / 26)
  }
  return s
}

export function labelText(kind: LabelKind, prefix: string, n: number): string {
  if (kind === 'none') return ''
  if (kind === 'numbers') return `${prefix}${n}`
  return `${prefix}${alpha(n, kind === 'lower')}`
}

export type Label = {
  strokeId: string
  i: number
  groupId: string
  text: string
  /** centro del texto */
  x: number
  y: number
  /** punto al que pertenece */
  px: number
  py: number
}

type Box = { x: number; y: number; w: number; h: number }

function segDistN(px: number, py: number, ax: number, ay: number, bx: number, by: number, sx: number, sy: number): number {
  // distancia en espacio escalado (elipse)
  const X = px * sx, Y = py * sy, AX = ax * sx, AY = ay * sy, BX = bx * sx, BY = by * sy
  const dx = BX - AX, dy = BY - AY
  const l = dx * dx + dy * dy
  let t = l ? ((X - AX) * dx + (Y - AY) * dy) / l : 0
  t = Math.max(0, Math.min(1, t))
  return Math.hypot(X - (AX + t * dx), Y - (AY + t * dy))
}

/** Cajas en una cuadrícula, para mirar solo las que están cerca. */
class Near {
  private cells = new Map<number, number[]>()
  private boxes: [number, number, number, number][] = []
  private seen: number[] = []
  private turn = 0
  private size: number
  constructor(size: number) { this.size = size }
  private each(x0: number, y0: number, x1: number, y1: number, fn: (key: number) => void) {
    const s = this.size
    for (let cy = Math.floor(y0 / s); cy <= Math.floor(y1 / s); cy++) for (let cx = Math.floor(x0 / s); cx <= Math.floor(x1 / s); cx++) fn(cy * 65536 + cx)
  }
  add(x0: number, y0: number, x1: number, y1: number) {
    const i = this.boxes.push([x0, y0, x1, y1]) - 1
    this.seen.push(0)
    this.each(x0, y0, x1, y1, (k) => { const c = this.cells.get(k); if (c) c.push(i); else this.cells.set(k, [i]) })
  }
  find(x0: number, y0: number, x1: number, y1: number): number[] {
    const out: number[] = [], turn = ++this.turn
    this.each(x0, y0, x1, y1, (k) => {
      for (const i of this.cells.get(k) ?? []) {
        if (this.seen[i] === turn) continue
        this.seen[i] = turn
        const b = this.boxes[i]
        if (b[0] <= x1 && b[2] >= x0 && b[1] <= y1 && b[3] >= y0) out.push(i)
      }
    })
    return out
  }
}

/** Tamaño de puntos y números para que quepan: el normal para la imagen o, si los puntos están muy juntos, uno menor. */
export function fitLook(m: Model, W: number, H: number): Pick<Look, 'dotR' | 'fontSize' | 'lineW'> {
  const dot = Math.max(3, Math.round(Math.max(W, H) / 200))
  const base = { dotR: dot, fontSize: Math.round(dot * 3.6), lineW: Math.max(2, dot * 0.5) }
  const p = m.strokes.flatMap((s) => s.pts).sort((a, b) => a.x - b.x)
  const near = p.map((a, i) => {
    let d = Infinity
    for (const dir of [-1, 1]) {
      for (let j = i + dir; j >= 0 && j < p.length && Math.abs(p[j].x - a.x) < d; j += dir) {
        const e = Math.hypot(p[j].x - a.x, p[j].y - a.y)
        if (e > 0.1) d = Math.min(d, e) // los cruces comparten punto
      }
    }
    return d
  }).sort((a, b) => a - b)
  const fontSize = Math.max(MIN_FONT, Math.round(2 * FIT * (near[near.length >> 2] ?? Infinity)) / 2)
  if (fontSize >= base.fontSize) return base
  const half = (v: number) => Math.round((2 * v * fontSize) / base.fontSize) / 2
  return { fontSize, dotR: Math.max(1, half(base.dotR)), lineW: Math.max(0.5, half(base.lineW)) }
}
/** Con esta altura respecto a la separación de los puntos, casi ningún número pisa a otro. */
const FIT = 1.1
const MIN_FONT = 4

export function computeLabels(
  m: Model,
  o: { dotR: number; fontSize: number; W: number; H: number; inkAt?: (x: number, y: number) => boolean },
): Label[] {
  const { dotR, fontSize: fs } = o
  const out: Label[] = []
  const segs: [number, number, number, number][] = []
  const dots: [number, number][] = []
  const cell = Math.max(20, fs * 3)
  const nearSegs = new Near(cell), nearDots = new Near(cell), nearPlaced = new Near(cell)
  for (const s of m.strokes) {
    s.pts.forEach((p, i) => {
      dots.push([p.x, p.y])
      nearDots.add(p.x, p.y, p.x, p.y)
      const q = s.pts[i + 1] ?? (s.closed ? s.pts[0] : null)
      if (q) {
        segs.push([p.x, p.y, q.x, q.y])
        nearSegs.add(Math.min(p.x, q.x), Math.min(p.y, q.y), Math.max(p.x, q.x), Math.max(p.y, q.y))
      }
    })
  }
  const placed: Box[] = []
  const groupOf = new Map<string, Group>(m.groups.map((g) => [g.id, g]))

  // numeración
  let next = 1
  const base = new Map<string, number>()
  m.groups.forEach((g, gi) => {
    const first = g.chain && gi > 0 ? next : g.startAt
    base.set(g.id, first)
    const cnt = m.strokes.filter((s) => s.groupId === g.id).reduce((a, s) => a + s.pts.length, 0)
    next = first + cnt
  })
  const counters = new Map<string, number>()

  // 1) texto de cada punto
  type Item = { s: Model['strokes'][number]; i: number; g: Group; text: string }
  const items: Item[] = []
  for (const s of m.strokes) {
    const g = groupOf.get(s.groupId)
    if (!g || g.kind === 'none') continue
    let c = counters.get(g.id) ?? base.get(g.id) ?? 1
    if (!g.continuous) c = g.startAt
    s.pts.forEach((_, i) => items.push({ s, i, g, text: labelText(g.kind, g.prefix, c + i) }))
    counters.set(g.id, c + s.pts.length)
  }
  // 2) puntos en la misma posición (cruces) comparten una sola etiqueta: "34, 49"
  const at = new Map<string, Item[]>()
  for (const it of items) {
    const p = it.s.pts[it.i]
    const k = `${p.x.toFixed(1)}:${p.y.toFixed(1)}`
    at.set(k, [...(at.get(k) ?? []), it])
  }
  const skip = new Set<Item>()
  const textOf = new Map<Item, string>()
  for (const list of at.values()) {
    textOf.set(list[0], list.map((x) => x.text).join(', '))
    for (const x of list.slice(1)) skip.add(x)
  }

  for (const it of items) {
    const { s, i, g, text: own } = it
    if (skip.has(it)) continue
    const text = textOf.get(it) ?? own
    const p = s.pts[i]
    {
      const w = Math.max(fs * 0.62 * text.length, fs * 0.6), h = fs * 0.85
      let cx: number, cy: number
      if (p.lx !== undefined && p.ly !== undefined) {
        cx = p.x + p.lx
        cy = p.y + p.ly
      } else {
        const a = s.pts[(i - 1 + s.pts.length) % s.pts.length]
        const b = s.pts[(i + 1) % s.pts.length]
        let ox = 0, oy = 0
        for (const q of [a, b]) {
          const l = Math.hypot(q.x - p.x, q.y - p.y) || 1
          ox -= (q.x - p.x) / l
          oy -= (q.y - p.y) / l
        }
        const ol = Math.hypot(ox, oy)
        if (ol < 0.2) { const l = Math.hypot(b.x - a.x, b.y - a.y) || 1; ox = -(b.y - a.y) / l; oy = (b.x - a.x) / l } else { ox /= ol; oy /= ol }
        // lo que puede estorbar en cualquiera de las posiciones de alrededor
        const side = Math.max(w, h)
        const reach = dotR + 1.45 * (side / 2 + 2) + side + dotR + 2
        const around: [number, number, number, number] = [p.x - reach, p.y - reach, p.x + reach, p.y + reach]
        const cDots = nearDots.find(...around).map((k) => dots[k]).filter(([qx, qy]) => qx !== p.x || qy !== p.y)
        const cSegs = nearSegs.find(...around).map((k) => segs[k])
        const cPlaced = nearPlaced.find(...around).map((k) => placed[k])
        let best = Infinity, bx = p.x + dotR + w / 2, by = p.y
        for (const dm of [1, 1.45]) {
          const rad = dotR + dm * (Math.max(w, h) / 2 + 2)
          for (let k = 0; k < 24; k++) {
            const ang = (k / 24) * Math.PI * 2
            const dx = Math.cos(ang), dy = Math.sin(ang)
            const x = p.x + dx * (rad + Math.abs(dx) * (w / 2 - h / 2 > 0 ? (w - h) / 2 : 0))
            const y = p.y + dy * rad
            let sc = (1 - (dx * ox + dy * oy)) * 6 + (dm - 1) * 8
            if (x - w / 2 < 0 || y - h / 2 < 0 || x + w / 2 > o.W || y + h / 2 > o.H) sc += 500
            for (const bb of cPlaced) if (Math.abs(bb.x - x) < (bb.w + w) / 2 + 1 && Math.abs(bb.y - y) < (bb.h + h) / 2 + 1) sc += 1000
            for (const [dx2, dy2] of cDots) {
              if (Math.abs(dx2 - x) < w / 2 + dotR && Math.abs(dy2 - y) < h / 2 + dotR) sc += 800
            }
            for (const [ax, ay, bx2, by2] of cSegs) {
              if (segDistN(x, y, ax, ay, bx2, by2, 2 / (w + 2), 2 / (h + 2)) < 1) sc += 120
            }
            if (o.inkAt && (o.inkAt(x, y) || o.inkAt(x - w / 2, y) || o.inkAt(x + w / 2, y))) sc += 150
            if (sc < best) { best = sc; bx = x; by = y }
          }
          if (best < 20) break
        }
        cx = bx
        cy = by
      }
      placed.push({ x: cx, y: cy, w, h })
      nearPlaced.add(cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2)
      out.push({ strokeId: s.id, i, groupId: g.id, text, x: cx, y: cy, px: p.x, py: p.y })
    }
  }
  return out
}
