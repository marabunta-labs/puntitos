import assert from 'node:assert/strict'
import { test } from 'node:test'
import { binarize, otsu } from '../src/lib/image.ts'
import { computeLabels, fitLook } from '../src/lib/labels.ts'
import { buildModel, extractRaw } from '../src/lib/pipeline.ts'
import { applySilhouette } from '../src/lib/regions.ts'
import { maxDots } from '../src/lib/simplify.ts'

const S = 600, names = { drawing: 'd', piece: String }
/** A picture where `ink` says what is drawn. */
const picture = (ink: (x: number, y: number) => boolean, dark = 0, light = 255) => {
  const data = new Uint8ClampedArray(S * S * 4)
  for (let i = 0; i < S * S; i++) data.fill(ink(i % S, Math.floor(i / S)) ? dark : light, i * 4, i * 4 + 3)
  return { width: S, height: S, data } as ImageData
}
const inkOf = (d: ImageData, mode: 'lines' | 'filled' = 'lines') => binarize(d, { mode, threshold: otsu(d), invert: false, blur: 1 })
const sum = (a: Uint8Array) => a.reduce((x, y) => x + y, 0)
const ring = (x: number, y: number, cx: number, cy: number, r: number, w = 4) => Math.abs(Math.hypot(x - cx, y - cy) - r) < w

test('a drawing in pure black and white has the same ink as with any other two tones', () => {
  const square = (x: number, y: number) => Math.max(Math.abs(x - 300), Math.abs(y - 300)) < 100
  for (const [dark, light] of [[0, 255], [0, 128], [100, 200]]) assert.equal(sum(inkOf(picture(square, dark, light))), 199 * 199, `${dark} ${light}`)
})

test('the silhouette leaves nothing behind in narrow corners, and keeps the details inside', () => {
  // two discs that touch: the outline goes into two very narrow corners
  const disc = (x: number, y: number, cx: number) => Math.hypot(x - cx, y - 300) < 120
  const solid = inkOf(picture((x, y) => disc(x, y, 185) || disc(x, y, 415)), 'filled')
  assert.equal(sum(applySilhouette(solid, new Uint8Array(S * S), S, S, 3, 1)), 0)
  const outline = (x: number, y: number) => (disc(x, y, 185) || disc(x, y, 415)) && !(Math.hypot(x - 185, y - 300) < 112 || Math.hypot(x - 415, y - 300) < 112)
  const whisker = (x: number, y: number) => Math.abs(y - 330) < 4 && x > 90 && x < 170
  const zones = applySilhouette(inkOf(picture((x, y) => outline(x, y) || whisker(x, y))), new Uint8Array(S * S), S, S, 3, 1)
  assert.equal(zones[300 * S + 300], 0, 'where the discs touch')
  assert.equal(zones[330 * S + 140], 1, 'the whisker stays drawn')
})

// lots of lines close together that cross, like the edges of a photo
const busy = () => {
  const ink = inkOf(picture((x, y) => [60, 85, 110, 135, 160, 185, 210, 235].some((r) => ring(x, y, 300, 300, r, 2) || ring(x, y, 340, 280, r, 2))))
  return extractRaw(ink, new Uint8Array(S * S), S, S, 12)
}

test('as many dots as asked for, and on the lines', () => {
  const raw = busy(), max = maxDots(raw)
  assert.ok(max > 2000, String(max))
  for (const mode of ['corners', 'uniform'] as const) for (const target of [600, 1200, 2000]) {
    const pts = buildModel(raw, { target, mode, grouping: 'single' }, names).strokes.flatMap((s) => s.pts)
    assert.ok(pts.length > target * 0.85 && pts.length < target * 1.1, `${mode} ${target}: ${pts.length}`)
    const off = pts.filter((p) => ![300, 340].some((cx) => [60, 85, 110, 135, 160, 185, 210, 235].some((r) => ring(p.x, p.y, cx, cx === 300 ? 300 : 280, r, 6))))
    assert.ok(off.length < pts.length * 0.02, `${mode} ${target}: ${off.length} away from the lines`)
  }
  assert.ok(buildModel(raw, { target: 1e6, mode: 'uniform', grouping: 'single' }, names).strokes.flatMap((s) => s.pts).length < max * 1.1)
})

test('a crossing has the numbers of the lines that cross there, not of the whole area', () => {
  const m = buildModel(busy(), { target: 1200, mode: 'corners', grouping: 'single' }, names)
  const most = Math.max(...computeLabels(m, { ...fitLook(m, S, S), W: S, H: S }).map((l) => l.text.split(', ').length))
  assert.ok(most <= 4, String(most))
})

test('numbers shrink when the dots are close, and only then', () => {
  const raw = busy(), size = (target: number) => fitLook(buildModel(raw, { target, mode: 'uniform', grouping: 'single' }, names), S, S).fontSize
  assert.equal(size(60), 11)
  assert.ok(size(2000) < 8, String(size(2000)))
})
