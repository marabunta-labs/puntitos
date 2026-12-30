export type Pt = { x: number; y: number; lx?: number; ly?: number }
export type LabelKind = 'numbers' | 'letters' | 'lower' | 'none'
export type Group = {
  id: string
  name: string
  color: string
  kind: LabelKind
  prefix: string
  startAt: number
  /** continúa tras el último valor del grupo anterior */
  chain: boolean
  /** la numeración sigue entre trazos del grupo (si no, reinicia en cada trazo) */
  continuous: boolean
}
export type Stroke = { id: string; groupId: string; pts: Pt[]; closed: boolean }
export type Model = { groups: Group[]; strokes: Stroke[] }

export type Look = {
  dotR: number
  fontSize: number
  lineW: number
  showLines: boolean
  mono: boolean
  /** los tamaños se ajustan solos a lo juntos que estén los puntos */
  auto?: boolean
}

export const PALETTE = ['#e11d48', '#2563eb', '#16a34a', '#d97706', '#9333ea', '#0891b2', '#db2777', '#65a30d']

let uid = 0
export const newId = () => `i${Date.now().toString(36)}${(uid++).toString(36)}`

export function newGroup(n: number, over: Partial<Group> = {}): Group {
  return {
    id: newId(),
    name: `Grupo ${n}`,
    color: PALETTE[(n - 1) % PALETTE.length],
    kind: 'numbers',
    prefix: '',
    startAt: 1,
    chain: false,
    continuous: true,
    ...over,
  }
}
