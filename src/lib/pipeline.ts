import { pruneSpurs, thin, traceSkeleton, type Raw } from './skeleton.ts'
import { fill, fixCorners, maxDots, resampleTo, simplifyTo, spread } from './simplify.ts'
import { newGroup, newId, type Group, type Model, type Stroke } from './types.ts'
import { Z_DOTS } from './regions.ts'

type P = { x: number; y: number }
const dist = (a: P, b: P) => Math.hypot(a.x - b.x, a.y - b.y)

function dirAt(pts: P[], end: boolean): P {
  const a = end ? pts[pts.length - 1] : pts[0]
  const b = end ? pts[Math.max(0, pts.length - 6)] : pts[Math.min(pts.length - 1, 5)]
  const l = dist(a, b) || 1
  return { x: (a.x - b.x) / l, y: (a.y - b.y) / l }
}

/** Une trazos cuyos extremos se tocan (a menos de `d` píxeles). */
function mergeTouching(strokes: Raw[], d: number): Raw[] {
  const list = strokes.map((s) => ({ ...s, pts: s.pts.slice() }))
  let again = true
  while (again) {
    again = false
    outer: for (let a = 0; a < list.length; a++) {
      const A = list[a]
      if (A.closed) continue
      for (const endA of [true, false]) {
        const pa = endA ? A.pts[A.pts.length - 1] : A.pts[0]
        const da = dirAt(A.pts, endA)
        let best = -1, bestEndB = true, bestScore = -Infinity
        for (let b = 0; b < list.length; b++) {
          const B = list[b]
          if (b === a || B.closed || B.comp !== A.comp) continue
          for (const endB of [true, false]) {
            const pb = endB ? B.pts[B.pts.length - 1] : B.pts[0]
            if (dist(pa, pb) > d) continue
            const db = dirAt(B.pts, endB)
            const score = -(da.x * db.x + da.y * db.y) - dist(pa, pb) * 0.01 // opuestas = continuación recta
            if (score > bestScore) { bestScore = score; best = b; bestEndB = endB }
          }
        }
        if (best >= 0) {
          const B = list[best]
          const bp = bestEndB ? B.pts.slice().reverse() : B.pts.slice()
          A.pts = endA ? [...A.pts, ...bp] : [...bp.reverse(), ...A.pts]
          list.splice(best, 1)
          again = true
          break outer
        }
        if (A.pts.length > 8 && dist(A.pts[0], A.pts[A.pts.length - 1]) <= Math.max(d * 2.5, 12) && pathLen(A) > 20 * dist(A.pts[0], A.pts[A.pts.length - 1])) {
          A.closed = true
          again = true
          break outer
        }
      }
    }
  }
  return list
}

function pathLen(s: Raw): number {
  let l = 0
  for (let i = 1; i < s.pts.length; i++) l += dist(s.pts[i - 1], s.pts[i])
  return l
}

function smooth(s: Raw): Raw {
  const p = s.pts
  if (p.length < 5) return s
  const q = p.map((pt, i) => {
    if (!s.closed && (i === 0 || i === p.length - 1)) return pt
    const a = p[(i - 1 + p.length) % p.length], b = p[(i + 1) % p.length]
    return { x: (a.x + pt.x * 2 + b.x) / 4, y: (a.y + pt.y * 2 + b.y) / 4 }
  })
  return { ...s, pts: q }
}

export type Extract = { raw: Raw[] }

/** Esqueletiza la tinta de la zona "puntos" y devuelve los trazos en bruto. */
export function extractRaw(ink: Uint8Array, region: Uint8Array, w: number, h: number, minLen: number): Raw[] {
  const src = new Uint8Array(w * h)
  for (let i = 0; i < src.length; i++) src[i] = ink[i] && region[i] === Z_DOTS ? 1 : 0
  const thinned = thin(src, w, h)
  let inkN = 0, skN = 0
  for (let i = 0; i < src.length; i++) { inkN += src[i]; skN += thinned[i] }
  const thick = inkN / Math.max(1, skN)
  const sk = pruneSpurs(thinned, w, h, Math.max(8, Math.round(minLen * 1.5), Math.round(thick * 3 + 6), Math.round(Math.max(w, h) * 0.02)))
  let raw = traceSkeleton(sk, w, h)
  raw = mergeTouching(raw, Math.max(3.5, thick * 1.6))
  raw = raw.filter((s) => pathLen(s) >= minLen)
  return raw.map(smooth)
}

export type Suggest = { target: number; mode: 'corners' | 'uniform'; grouping: 'single' | 'pieces' }

function nearestOrder(strokes: Stroke[], JOIN: number): Stroke[] {
  const left = strokes.slice()
  if (!left.length) return []
  const out: Stroke[] = []
  let first = 0, fy = Infinity
  left.forEach((s, i) => s.pts.forEach((p) => { if (p.y < fy) { fy = p.y; first = i } }))
  let cur = left.splice(first, 1)[0]
  // rota/ajusta el primero para que empiece en su punto más alto
  cur = startAtTop(cur)
  out.push(cur)
  while (left.length) {
    const end = cur.pts[cur.pts.length - 1]
    let bi = 0, bd = Infinity, bf = false, br = 0
    left.forEach((s, i) => {
      if (s.closed) {
        s.pts.forEach((p, k) => { const d = dist(end, p); if (d < bd) { bd = d; bi = i; bf = false; br = k } })
      } else {
        const d0 = dist(end, s.pts[0]), d1 = dist(end, s.pts[s.pts.length - 1])
        if (d0 < bd) { bd = d0; bi = i; bf = false; br = 0 }
        if (d1 < bd) { bd = d1; bi = i; bf = true; br = 0 }
      }
    })
    let nxt = left.splice(bi, 1)[0]
    if (nxt.closed) nxt = { ...nxt, pts: [...nxt.pts.slice(br), ...nxt.pts.slice(0, br)] }
    else if (bf) nxt = { ...nxt, pts: nxt.pts.slice().reverse() }
    if (!cur.closed && !nxt.closed && bd <= JOIN) {
      // el trazo continúa: un solo punto en el cruce
      cur = { ...cur, pts: [...cur.pts, ...nxt.pts.slice(1)] }
      out[out.length - 1] = cur
      continue
    }
    out.push(nxt)
    cur = nxt
  }
  return out
}

function startAtTop(s: Stroke): Stroke {
  if (s.closed) {
    let k = 0
    s.pts.forEach((p, i) => { if (p.y < s.pts[k].y) k = i })
    return { ...s, pts: [...s.pts.slice(k), ...s.pts.slice(0, k)] }
  }
  return s.pts[0].y <= s.pts[s.pts.length - 1].y ? s : { ...s, pts: s.pts.slice().reverse() }
}

export function orderStrokes(m: Model): Model {
  const strokes: Stroke[] = []
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
  for (const s of m.strokes) for (const p of s.pts) { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y) }
  let len = 0, segs = 0
  for (const s of m.strokes) for (let i = 1; i < s.pts.length; i++) { len += dist(s.pts[i - 1], s.pts[i]); segs++ }
  const join = Math.max(5, Math.min(0.022 * Math.max(x1 - x0, y1 - y0), len / Math.max(1, segs)))
  for (const g of m.groups) strokes.push(...nearestOrder(m.strokes.filter((s) => s.groupId === g.id), join))
  return { ...m, strokes }
}

/** Une en un solo punto los extremos de trazos distintos que se tocan (cruces y ramas). */
function snapJunctions(pts: P[][], closed: boolean[], minD: number): { pts: P[][]; closed: boolean[] } {
  const flat: { s: number; i: number; end: boolean }[] = []
  pts.forEach((p, s) => p.forEach((_, i) => flat.push({ s, i, end: !closed[s] && (i === 0 || i === p.length - 1) })))
  const par = flat.map((_, k) => k)
  const find = (k: number): number => (par[k] === k ? k : (par[k] = find(par[k])))
  const at = (f: { s: number; i: number }) => pts[f.s][f.i]
  const pairs: { a: number; b: number; d: number }[] = []
  for (let a = 0; a < flat.length; a++) {
    if (!flat[a].end) continue
    for (let b = 0; b < flat.length; b++) {
      if (flat[a].s === flat[b].s) continue
      const d = dist(at(flat[a]), at(flat[b]))
      if (d < minD) pairs.push({ a, b, d })
    }
  }
  // de cerca a lejos y sin juntar dos puntos del mismo trazo (salvo sus extremos, que lo cierran): si no, los cruces seguidos acaban todos en uno
  const groups = new Map(flat.map((_, k) => [k, [k]]))
  for (const { a, b } of pairs.sort((p, q) => p.d - q.d)) {
    const ra = find(a), rb = find(b)
    if (ra === rb) continue
    const A = groups.get(ra)!, B = groups.get(rb)!
    if (A.some((x) => B.some((y) => flat[x].s === flat[y].s && !(flat[x].end && flat[y].end && pts[flat[x].s].length >= 4)))) continue
    par[ra] = rb
    B.push(...A)
    groups.delete(ra)
  }
  const out = pts.map((p) => p.map((q) => ({ ...q })))
  for (const g of groups.values()) {
    if (g.length < 2) continue
    let cx = 0, cy = 0
    for (const k of g) { cx += at(flat[k]).x; cy += at(flat[k]).y }
    cx /= g.length; cy /= g.length
    for (const k of g) { out[flat[k].s][flat[k].i] = { x: cx, y: cy } }
  }
  // un trazo abierto cuyos dos extremos coinciden pasa a ser cerrado
  const cl = closed.slice()
  out.forEach((p, s) => {
    if (!cl[s] && p.length >= 4 && dist(p[0], p[p.length - 1]) < 0.5) { cl[s] = true; p.pop() }
  })
  return { pts: out, closed: cl }
}

export type Names = { drawing: string; piece: (n: number) => string }

/** Puntos en las esquinas y, si no quedan más o se piden muchos, el resto repartido entre ellas. */
function atCorners(raw: Raw[], target: number): { pts: P[][]; closed: boolean[] } {
  let mx = 0, my = 0
  for (const r of raw) for (const p of r.pts) { mx = Math.max(mx, p.x); my = Math.max(my, p.y) }
  // los puntos a menos de `minD` se juntan; si se piden muchos, tienen que poder estar más cerca
  const usual = Math.max(4, 0.015 * Math.max(mx, my))
  const minD = Math.max(3, Math.min(usual, (0.4 * raw.reduce((a, r) => a + pathLen(r), 0)) / target))
  const many = minD < usual
  const { pts, all } = simplifyTo(raw, target)
  const m = snapJunctions(pts.map((q, i) => fixCorners(q, raw[i].closed, minD)), raw.map((r) => r.closed), minD)
  if (many) m.pts = m.pts.map((q, i) => spread(q, m.closed[i], minD))
  if (many || all) m.pts = fill(m.pts, m.closed, target)
  return m
}

export function buildModel(raw: Raw[], sg: Suggest, names: Names, prevGroups?: Group[]): Model {
  const target = Math.min(sg.target, maxDots(raw))
  const { pts, closed: closedFlags } = sg.mode === 'corners' ? atCorners(raw, target) : { pts: resampleTo(raw, target), closed: raw.map((r) => r.closed) }
  let groups: Group[]
  const strokes: Stroke[] = []
  if (sg.grouping === 'pieces') {
    const comps = [...new Set(raw.map((r) => r.comp))]
    // piezas más grandes primero
    const size = (c: number) => raw.filter((r) => r.comp === c).reduce((a, r) => a + r.pts.length, 0)
    comps.sort((a, b) => size(b) - size(a))
    groups = comps.map((_, i) => newGroup(i + 1, { name: names.piece(i + 1) }))
    raw.forEach((r, i) => strokes.push({ id: newId(), groupId: groups[comps.indexOf(r.comp)].id, pts: pts[i], closed: closedFlags[i] }))
  } else {
    groups = prevGroups?.length ? [prevGroups[0]] : [newGroup(1, { name: names.drawing, color: '#111827' })]
    raw.forEach((_, i) => strokes.push({ id: newId(), groupId: groups[0].id, pts: pts[i], closed: closedFlags[i] }))
  }
  return orderStrokes({ groups, strokes: strokes.filter((s) => s.pts.length >= 2) })
}
