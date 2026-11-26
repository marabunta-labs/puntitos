import type { LabelKind } from './types'

export type Preset = {
  mode: 'lines' | 'filled'
  silhouette: boolean
  inner: 1 | 2
  target: number
  sMode: 'corners' | 'uniform'
  grouping: 'single' | 'pieces'
  kinds?: LabelKind[]
}

export type Example = {
  id: 'cat' | 'house' | 'fish' | 'flower' | 'rocket' | 'butterfly' | 'star' | 'heart'
  draw: (g: CanvasRenderingContext2D, lw?: number) => void
  preset: Preset
}

type G = CanvasRenderingContext2D
const setup = (g: G, lw: number) => {
  g.fillStyle = '#fff'
  g.fillRect(0, 0, 800, 800)
  g.strokeStyle = '#000'
  g.fillStyle = '#000'
  g.lineWidth = lw
  g.lineCap = 'round'
  g.lineJoin = 'round'
}
const circle = (g: G, x: number, y: number, r: number, fill = false) => {
  g.beginPath()
  g.arc(x, y, r, 0, Math.PI * 2)
  fill ? g.fill() : g.stroke()
}
const poly = (g: G, pts: number[][], close = true) => {
  g.beginPath()
  pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)))
  if (close) g.closePath()
  g.stroke()
}

function cat(g: G, lw = 7) {
  setup(g, lw)
  g.beginPath()
  g.moveTo(190, 330); g.lineTo(170, 120); g.lineTo(340, 230)
  g.quadraticCurveTo(400, 215, 460, 230)
  g.lineTo(630, 120); g.lineTo(610, 330)
  g.bezierCurveTo(690, 420, 680, 600, 560, 680)
  g.bezierCurveTo(480, 730, 320, 730, 240, 680)
  g.bezierCurveTo(120, 600, 110, 420, 190, 330)
  g.closePath(); g.stroke()
  for (const x of [305, 495]) {
    g.beginPath(); g.ellipse(x, 430, 38, 48, 0, 0, Math.PI * 2); g.stroke()
    circle(g, x + 6, 440, 16, true)
  }
  poly(g, [[370, 520], [430, 520], [400, 556]])
  g.beginPath()
  g.moveTo(400, 556); g.lineTo(400, 590)
  g.moveTo(340, 610); g.quadraticCurveTo(375, 625, 400, 590); g.quadraticCurveTo(425, 625, 460, 610)
  g.stroke()
  for (const dy of [-16, 8, 32]) {
    g.beginPath()
    g.moveTo(255, 560 + dy); g.lineTo(150, 545 + dy * 2)
    g.moveTo(545, 560 + dy); g.lineTo(650, 545 + dy * 2)
    g.stroke()
  }
}

function house(g: G, lw = 6) {
  setup(g, lw)
  poly(g, [[200, 390], [200, 690], [600, 690], [600, 390]], false)
  poly(g, [[160, 400], [400, 180], [640, 400]], false)
  poly(g, [[480, 250], [480, 190], [550, 190], [550, 310]], false)
  poly(g, [[350, 690], [350, 530], [450, 530], [450, 690]], false)
  circle(g, 430, 615, 7, true)
  for (const x of [245, 475]) {
    poly(g, [[x, 450], [x + 85, 450], [x + 85, 535], [x, 535]])
    g.beginPath(); g.moveTo(x + 42, 450); g.lineTo(x + 42, 535); g.moveTo(x, 492); g.lineTo(x + 85, 492); g.stroke()
  }
  poly(g, [[100, 690], [700, 690]], false)
  circle(g, 690, 110, 48)
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2
    g.beginPath(); g.moveTo(690 + Math.cos(a) * 66, 110 + Math.sin(a) * 66); g.lineTo(690 + Math.cos(a) * 92, 110 + Math.sin(a) * 92); g.stroke()
  }
}

function fish(g: G, lw = 7) {
  setup(g, lw)
  g.beginPath()
  g.moveTo(130, 420)
  g.bezierCurveTo(200, 280, 400, 250, 540, 360)
  g.lineTo(690, 250); g.lineTo(660, 420); g.lineTo(690, 590); g.lineTo(540, 480)
  g.bezierCurveTo(400, 590, 200, 560, 130, 420)
  g.closePath(); g.stroke()
  g.beginPath(); g.moveTo(330, 275); g.quadraticCurveTo(380, 190, 470, 300); g.stroke()
  g.beginPath(); g.moveTo(350, 560); g.quadraticCurveTo(380, 640, 450, 520); g.stroke()
  circle(g, 245, 380, 26); circle(g, 250, 384, 11, true)
  g.beginPath(); g.arc(360, 420, 85, -0.9, 0.9); g.stroke()
  g.beginPath(); g.arc(190, 440, 40, 0.2, 1.3); g.stroke()
  for (let k = 0; k < 4; k++) { g.beginPath(); g.arc(470 + k * 30, 410, 12, 0, Math.PI, false); g.stroke() }
  circle(g, 120, 220, 22); circle(g, 80, 140, 15); circle(g, 160, 110, 30)
}

function flower(g: G, lw = 7) {
  setup(g, lw)
  for (let k = 0; k < 8; k++) {
    g.save(); g.translate(400, 290); g.rotate((k / 8) * Math.PI * 2)
    g.beginPath(); g.ellipse(112, 0, 78, 46, 0, 0, Math.PI * 2); g.stroke()
    g.restore()
  }
  circle(g, 400, 290, 62); circle(g, 400, 290, 30)
  g.beginPath(); g.moveTo(392, 505); g.lineTo(392, 740); g.moveTo(408, 505); g.lineTo(408, 740); g.stroke()
  g.beginPath(); g.moveTo(392, 640); g.bezierCurveTo(300, 620, 230, 560, 220, 540); g.bezierCurveTo(300, 530, 370, 560, 392, 600); g.stroke()
  g.beginPath(); g.moveTo(408, 600); g.bezierCurveTo(500, 560, 570, 520, 590, 500); g.bezierCurveTo(580, 580, 500, 640, 408, 650); g.stroke()
}

function rocket(g: G, lw = 7) {
  setup(g, lw)
  g.beginPath()
  g.moveTo(400, 90); g.bezierCurveTo(500, 190, 510, 330, 500, 540)
  g.lineTo(300, 540); g.bezierCurveTo(290, 330, 300, 190, 400, 90)
  g.closePath(); g.stroke()
  circle(g, 400, 300, 52); circle(g, 400, 300, 36)
  poly(g, [[303, 420], [200, 600], [303, 540]], false)
  poly(g, [[497, 420], [600, 600], [497, 540]], false)
  poly(g, [[330, 540], [400, 710], [470, 540]], false)
  poly(g, [[365, 545], [400, 630], [435, 545]], false)
  g.beginPath(); g.moveTo(300, 440); g.lineTo(500, 440); g.stroke()
  for (const [x, y, s] of [[120, 160, 42], [680, 260, 36], [650, 600, 30], [170, 640, 34]]) {
    const pts: number[][] = []
    for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5; const r = i % 2 ? s * 0.45 : s; pts.push([x + Math.cos(a) * r, y + Math.sin(a) * r]) }
    poly(g, pts)
  }
}

function butterfly(g: G, lw = 7) {
  setup(g, lw)
  for (const sx of [1, -1]) {
    g.save(); g.translate(400, 0); g.scale(sx, 1); g.translate(-400, 0)
    g.beginPath(); g.moveTo(418, 370); g.bezierCurveTo(520, 190, 730, 170, 705, 335); g.bezierCurveTo(690, 430, 560, 430, 418, 410); g.closePath(); g.stroke()
    g.beginPath(); g.moveTo(418, 420); g.bezierCurveTo(570, 430, 665, 510, 610, 610); g.bezierCurveTo(560, 690, 455, 610, 418, 480); g.closePath(); g.stroke()
    circle(g, 585, 295, 45); circle(g, 585, 295, 18, true); circle(g, 545, 540, 34)
    g.beginPath(); g.moveTo(412, 270); g.bezierCurveTo(400, 200, 430, 150, 500, 120); g.stroke()
    g.restore()
  }
  g.beginPath(); g.ellipse(400, 400, 20, 130, 0, 0, Math.PI * 2); g.stroke()
  circle(g, 400, 262, 22, true)
}

function star(g: G, lw = 8) {
  setup(g, lw)
  const pts: number[][] = []
  for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5; const r = i % 2 ? 150 : 330; pts.push([400 + Math.cos(a) * r, 430 + Math.sin(a) * r]) }
  poly(g, pts)
  for (const x of [335, 465]) { circle(g, x, 410, 12, true) }
  g.beginPath(); g.arc(400, 440, 60, 0.25, Math.PI - 0.25); g.stroke()
}

function heart(g: G) {
  setup(g, 1)
  g.beginPath()
  g.moveTo(400, 690)
  g.bezierCurveTo(110, 480, 100, 200, 280, 170)
  g.bezierCurveTo(350, 160, 390, 210, 400, 250)
  g.bezierCurveTo(410, 210, 450, 160, 520, 170)
  g.bezierCurveTo(700, 200, 690, 480, 400, 690)
  g.fill()
  g.fillStyle = '#fff'
  g.beginPath(); g.ellipse(250, 270, 30, 55, -0.7, 0, Math.PI * 2); g.fill()
}

const P = (o: Partial<Preset>): Preset => ({ mode: 'lines', silhouette: false, inner: 1, target: 90, sMode: 'corners', grouping: 'single', ...o })

export const EXAMPLES: Example[] = [
  { id: 'cat', draw: cat, preset: P({ silhouette: true, target: 90 }) },
  { id: 'house', draw: house, preset: P({ target: 80 }) },
  { id: 'fish', draw: fish, preset: P({ silhouette: true, grouping: 'pieces', target: 70, kinds: ['numbers', 'letters', 'letters', 'letters'] }) },
  { id: 'flower', draw: flower, preset: P({ silhouette: true, grouping: 'pieces', target: 80, kinds: ['numbers', 'letters'] }) },
  { id: 'rocket', draw: rocket, preset: P({ silhouette: true, grouping: 'pieces', target: 60 }) },
  { id: 'butterfly', draw: butterfly, preset: P({ silhouette: true, target: 130 }) },
  { id: 'star', draw: star, preset: P({ silhouette: true, target: 10, kinds: ['letters'] }) },
  { id: 'heart', draw: heart, preset: P({ mode: 'filled', silhouette: true, inner: 2, target: 40 }) },
]

export function exampleBlob(ex: Example, lw?: number): Promise<Blob> {
  const c = document.createElement('canvas')
  c.width = 800
  c.height = 800
  ex.draw(c.getContext('2d')!, lw)
  return new Promise((r) => c.toBlob((b) => r(b!), 'image/png'))
}
