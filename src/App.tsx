import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import More from './components/More'
import Stage, { type StageApi } from './components/Stage'
import { autoEdgeThreshold, binarize, loadSource, otsu, type BinOpts, type Source } from './lib/image'
import { applySilhouette, Z_DOTS, Z_KEEP, Z_SKIP } from './lib/regions'
import { extractRaw, buildModel, orderStrokes, type Suggest } from './lib/pipeline'
import type { Raw } from './lib/skeleton'
import { maxDots } from './lib/simplify'
import { computeLabels, fitLook } from './lib/labels'
import { newGroup, newId, type Group, type LabelKind, type Look, type Model, type Stroke } from './lib/types'
import { useHistory } from './lib/history'
import { buildSheetSvg, defaultPage, exportPdf, exportPng, exportSvg, keepCanvas, place, type Page } from './lib/export'
import { EXAMPLES, exampleBlob, type Example, type Preset } from './lib/examples'
import { useI18n, LANGS, type Key, type Lang } from './i18n'

declare global { interface Window { gtag?: (...args: unknown[]) => void } }
type Step = 1 | 2 | 3 | 4
type Tool = 'move' | 'add' | 'draw' | 'erase'
type Sel = { sid: string | null; i: number | null }

const STEPS: [Step, Key][] = [[1, 'stepImage'], [2, 'stepZones'], [3, 'stepDots'], [4, 'stepPrint']]
const PRESETS: { n: number; name: Key }[] = [{ n: 20, name: 'pVeryEasy' }, { n: 45, name: 'pEasy' }, { n: 90, name: 'pMedium' }, { n: 180, name: 'pHard' }]
const emptyModel: Model = { groups: [newGroup(1, { name: '…', color: '#111827' })], strokes: [] }

function Slider(p: { label: string; value: number; min: number; max: number; step?: number; onChange: (v: number) => void; unit?: string }) {
  return (
    <label className="row">
      <span>{p.label}<b>{p.value}{p.unit ?? ''}</b></span>
      <input type="range" min={p.min} max={p.max} step={p.step ?? 1} value={p.value} onChange={(e) => p.onChange(+e.target.value)} />
    </label>
  )
}
const MIN_DOTS = 6
/** Cuántos puntos: a mano o con una barra que avanza más despacio al principio, donde cada punto se nota más. */
function DotCount(p: { label: string; value: number; max: number; onChange: (v: number) => void }) {
  const [draft, setDraft] = useState<string | null>(null)
  const timer = useRef(0)
  const k = Math.log(p.max / MIN_DOTS), value = Math.min(p.value, p.max)
  const commit = (s: string) => { clearTimeout(timer.current); if (+s) p.onChange(Math.max(MIN_DOTS, Math.min(p.max, Math.round(+s)))) }
  return (
    <div className="row">
      <span>{p.label}<input type="number" min={MIN_DOTS} max={p.max} aria-label={p.label} value={draft ?? value}
        onChange={(e) => { const s = e.target.value; setDraft(s); clearTimeout(timer.current); timer.current = window.setTimeout(() => commit(s), 700) }}
        onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }}
        onBlur={() => { if (draft !== null) commit(draft); setDraft(null) }} /></span>
      <input type="range" min={0} max={1000} aria-label={p.label} aria-valuetext={String(value)} value={Math.round((1000 * Math.log(value / MIN_DOTS)) / k)} onChange={(e) => p.onChange(Math.round(MIN_DOTS * Math.exp((k * +e.target.value) / 1000)))} />
    </div>
  )
}
function Check(p: { label: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="check"><input type="checkbox" checked={p.value} onChange={(e) => p.onChange(e.target.checked)} />{p.label}</label>
  )
}
function Section(p: { title: string; children: React.ReactNode }) {
  return <section><h3>{p.title}</h3>{p.children}</section>
}

function LangPick({ lang, setLang, label }: { lang: Lang; setLang: (l: Lang) => void; label: string }) {
  return (
    <select className="lang" aria-label={label} value={lang} onChange={(e) => setLang(e.target.value as Lang)}>
      {(Object.keys(LANGS) as Lang[]).map((l) => <option key={l} value={l}>{LANGS[l]}</option>)}
    </select>
  )
}

const thumbCache = new Map<string, string>()
function Thumb({ ex }: { ex: Example }) {
  const [url, setUrl] = useState(thumbCache.get(ex.id) ?? '')
  useEffect(() => {
    if (url) return
    const c = document.createElement('canvas')
    c.width = c.height = 800
    ex.draw(c.getContext('2d')!)
    const o = document.createElement('canvas')
    o.width = o.height = 240
    o.getContext('2d')!.drawImage(c, 0, 0, 240, 240)
    const u = o.toDataURL('image/png')
    thumbCache.set(ex.id, u)
    setUrl(u)
  }, [ex, url])
  return <img src={url} alt="" width={120} height={120} />
}

export default function App() {
  const { lang, setLang, t } = useI18n()
  const names = useMemo(() => ({ drawing: t('drawingName'), piece: (n: number) => t('pieceN', { n }) }), [t])
  const presetKinds = useRef<LabelKind[] | undefined>(undefined)
  const keepModel = useRef(false)
  const [step, setStep] = useState<Step>(1)
  const [src, setSrc] = useState<Source | null>(null)
  const [bin, setBin] = useState<BinOpts>({ mode: 'lines', threshold: 150, invert: false, blur: 1 })
  const [showOrig, setShowOrig] = useState(false)
  const [region, setRegion] = useState<Uint8Array | null>(null)
  const [regionVer, setRegionVer] = useState(0)
  const regionHist = useRef<Uint8Array[]>([])
  const [zone, setZone] = useState<number>(Z_KEEP)
  const [zoneTool, setZoneTool] = useState<'brush' | 'rect'>('brush')
  const [brush, setBrush] = useState(14)
  const [hover, setHover] = useState<{ x: number; y: number } | null>(null)
  const [rect, setRect] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null)
  const [silClose, setSilClose] = useState(3)
  const [silInner, setSilInner] = useState<number>(Z_KEEP)
  const [minLen, setMinLen] = useState(12)
  const [raw, setRaw] = useState<Raw[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [suggest, setSuggest] = useState<Suggest>({ target: 90, mode: 'corners', grouping: 'single' })
  const hist = useHistory<Model>(emptyModel)
  const model = hist.value
  const [sel, setSel] = useState<Sel>({ sid: null, i: null })
  const [tool, setTool] = useState<Tool>('move')
  const [activeGroup, setActiveGroup] = useState<string>(emptyModel.groups[0].id)
  const [look0, setLook] = useState<Look>({ dotR: 5, fontSize: 18, lineW: 2.5, showLines: false, mono: false, auto: true })
  const [showGuide, setShowGuide] = useState(true)
  const [page, setPage] = useState<Page>(defaultPage)
  const [status, setStatus] = useState('')
  const apiRef = useRef<StageApi | null>(null)
  const drawing = useRef<string | null>(null)
  const painting = useRef(false)
  const rectStart = useRef<{ x: number; y: number } | null>(null)

  const W = src?.w ?? 0, H = src?.h ?? 0
  const ink = useMemo(() => (src ? binarize(src.data, bin) : null), [src, bin])
  const totalPts = model.strokes.reduce((a, s) => a + s.pts.length, 0)
  // al arrastrar un punto no cambia el tamaño de los demás: solo si cambia cuántos hay
  const look = useMemo(() => (look0.auto && W ? { ...look0, ...fitLook(model, W, H) } : look0), [look0, W, H, totalPts, model.strokes.length]) // eslint-disable-line react-hooks/exhaustive-deps

  // ---------- carga ----------
  const load = useCallback(async (f: Blob, preset?: Preset) => {
    try {
      const s = await loadSource(f)
      const mode = preset?.mode ?? 'lines'
      const nb: BinOpts = { mode, threshold: otsu(s.data), invert: false, blur: 1 }
      let reg: Uint8Array = new Uint8Array(s.w * s.h)
      if (preset?.silhouette) reg = applySilhouette(binarize(s.data, nb), reg, s.w, s.h, 3, preset.inner)
      presetKinds.current = preset?.kinds
      setSrc(s)
      setRegion(reg)
      regionHist.current = []
      setRegionVer((v) => v + 1)
      setRaw(null)
      hist.reset(emptyModel)
      setActiveGroup(emptyModel.groups[0].id)
      setSel({ sid: null, i: null })
      setLook((l) => ({ ...l, auto: true }))
      setBin(nb)
      if (preset) setSuggest({ target: preset.target, mode: preset.sMode, grouping: preset.grouping })
      setStep(preset ? 3 : 1)
      setStatus('')
    } catch {
      setStatus(t('readErr'))
    }
  }, [hist, t])

  const saveProject = () => {
    if (!src) return
    const rle: number[] = []
    if (region) { let v = region[0], n = 0; for (const x of region) { if (x === v) n++; else { rle.push(v, n); v = x; n = 1 } } rle.push(v, n) }
    const data = { app: 'puntitos', v: 1, image: src.canvas.toDataURL('image/png'), bin, minLen, rle, model, look, suggest, page }
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' }))
    a.download = `${page.title.trim().replace(/[^\w-]+/g, '_') || 'puntitos'}.puntitos.json`
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 2000)
  }
  const openProject = async (f: File) => {
    try {
      const d = JSON.parse(await f.text())
      if (d.app !== 'puntitos' || !d.image || !d.model) throw new Error('bad')
      const s = await loadSource(await (await fetch(d.image)).blob())
      const reg = new Uint8Array(s.w * s.h)
      let k = 0
      for (let i = 0; i < d.rle.length; i += 2) { reg.fill(d.rle[i], k, k + d.rle[i + 1]); k += d.rle[i + 1] }
      keepModel.current = true
      presetKinds.current = undefined
      setSrc(s); setRegion(reg); regionHist.current = []; setRegionVer((v) => v + 1)
      setBin(d.bin); setMinLen(d.minLen ?? 12); setLook(d.look); setSuggest(d.suggest); setPage(d.page)
      setRaw(null)
      hist.reset(d.model)
      setActiveGroup(d.model.groups[0].id)
      setSel({ sid: null, i: null })
      setStep(3)
      setStatus('')
    } catch {
      setStatus(t('badProject'))
    }
  }

  const loadExample = async (ex: Example) => load(await exampleBlob(ex), ex.preset)
  const goHome = () => { if (window.confirm(t('confirmHome'))) setSrc(null) }

  // ---------- invalidar trazos si cambian las entradas ----------
  const later = useRef(0)
  useEffect(() => { clearTimeout(later.current); setRaw(null) }, [ink, regionVer, minLen])

  useEffect(() => {
    if (step !== 3 || !ink || !region || raw) return
    setBusy(true)
    const t = setTimeout(() => {
      const r = extractRaw(ink, region, W, H, minLen)
      setRaw(r)
      if (keepModel.current) { keepModel.current = false; setBusy(false); return }
      const m = buildModel(r, suggest, names, model.groups)
      if (presetKinds.current) m.groups.forEach((g, i) => { const k = presetKinds.current![i]; if (k) g.kind = k })
      presetKinds.current = undefined
      hist.reset(m)
      setActiveGroup(m.groups[0].id)
      setSel({ sid: null, i: null })
      setBusy(false)
    }, 30)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, ink, region, raw, minLen])

  // ---------- zonas ----------
  const snapshotRegion = () => {
    if (!region) return
    regionHist.current = [...regionHist.current.slice(-15), region.slice()]
  }
  const undoRegion = () => {
    const last = regionHist.current.pop()
    if (last) { setRegion(last); setRegionVer((v) => v + 1) }
  }
  const paintAt = (x: number, y: number) => {
    if (!region) return
    const r = brush
    const x0 = Math.max(0, Math.floor(x - r)), x1 = Math.min(W - 1, Math.ceil(x + r))
    const y0 = Math.max(0, Math.floor(y - r)), y1 = Math.min(H - 1, Math.ceil(y + r))
    for (let yy = y0; yy <= y1; yy++) for (let xx = x0; xx <= x1; xx++) if ((xx - x) ** 2 + (yy - y) ** 2 <= r * r) region[yy * W + xx] = zone
    setRegionVer((v) => v + 1)
  }
  const applyRect = (r: { x0: number; y0: number; x1: number; y1: number }) => {
    if (!region) return
    const x0 = Math.max(0, Math.floor(Math.min(r.x0, r.x1))), x1 = Math.min(W - 1, Math.ceil(Math.max(r.x0, r.x1)))
    const y0 = Math.max(0, Math.floor(Math.min(r.y0, r.y1))), y1 = Math.min(H - 1, Math.ceil(Math.max(r.y0, r.y1)))
    snapshotRegion()
    for (let yy = y0; yy <= y1; yy++) for (let xx = x0; xx <= x1; xx++) region[yy * W + xx] = zone
    setRegionVer((v) => v + 1)
  }
  const silhouette = () => {
    if (!ink || !region) return
    snapshotRegion()
    setRegion(applySilhouette(ink, region, W, H, silClose, silInner))
    setRegionVer((v) => v + 1)
  }
  const resetRegion = () => {
    if (!region) return
    snapshotRegion()
    setRegion(new Uint8Array(W * H))
    setRegionVer((v) => v + 1)
  }

  // ---------- fondo del lienzo ----------
  const draw = useCallback((ctx: CanvasRenderingContext2D) => {
    if (!src || !ink || !region) return
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, W, H)
    if (step === 1 && showOrig) { ctx.drawImage(src.canvas, 0, 0); return }
    if ((step === 3 || step === 2) && showOrig) { ctx.globalAlpha = 0.28; ctx.drawImage(src.canvas, 0, 0); ctx.globalAlpha = 1 }
    const img = ctx.getImageData(0, 0, W, H)
    const d = img.data
    for (let i = 0; i < ink.length; i++) {
      if (!ink[i]) continue
      const z = region[i]
      let c: [number, number, number]
      if (step === 1) c = [17, 24, 39]
      else if (step === 2) c = z === Z_DOTS ? [37, 99, 235] : z === Z_KEEP ? [17, 24, 39] : [252, 165, 165]
      else if (z === Z_KEEP) c = [17, 24, 39]
      else if (z === Z_DOTS) c = showGuide ? [200, 206, 216] : [255, 255, 255]
      else continue
      d[i * 4] = c[0]; d[i * 4 + 1] = c[1]; d[i * 4 + 2] = c[2]; d[i * 4 + 3] = 255
    }
    ctx.putImageData(img, 0, 0)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [src, ink, region, regionVer, step, showOrig, showGuide, W, H])

  // ---------- etiquetas ----------
  const keepMask = useMemo(() => {
    if (!ink || !region) return null
    const m = new Uint8Array(ink.length)
    for (let i = 0; i < m.length; i++) m[i] = ink[i] && region[i] === Z_KEEP ? 1 : 0
    return m
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ink, region, regionVer])
  const labels = useMemo(
    () => computeLabels(model, { dotR: look.dotR, fontSize: look.fontSize, W, H, inkAt: keepMask ? (x, y) => !!keepMask[Math.round(y) * W + Math.round(x)] : undefined }),
    [model, look.dotR, look.fontSize, W, H, keepMask],
  )

  // ---------- edición de modelo ----------
  const upd = hist.set
  const strokeOf = (id: string | null) => model.strokes.find((s) => s.id === id)
  const mapStroke = (id: string, fn: (s: Stroke) => Stroke, rec = true) => upd((m) => ({ ...m, strokes: m.strokes.map((s) => (s.id === id ? fn(s) : s)) }), rec)

  const deleteSel = useCallback(() => {
    if (!sel.sid) return
    const s = model.strokes.find((x) => x.id === sel.sid)
    if (!s) return
    if (sel.i === null || s.pts.length <= 2) {
      upd((m) => ({ ...m, strokes: m.strokes.filter((x) => x.id !== sel.sid) }))
      setSel({ sid: null, i: null })
    } else {
      const i = sel.i
      mapStroke(s.id, (x) => ({ ...x, pts: x.pts.filter((_, k) => k !== i), closed: x.closed && x.pts.length - 1 >= 3 }))
      setSel({ sid: s.id, i: null })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sel, model])

  useEffect(() => {
    const kd = (e: KeyboardEvent) => {
      const t = e.target
      if (t instanceof HTMLInputElement && t.type !== 'range' && t.type !== 'checkbox') return
      if (t instanceof HTMLTextAreaElement || t instanceof HTMLSelectElement) return
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        if (step === 2) undoRegion()
        else if (e.shiftKey) hist.redo()
        else hist.undo()
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); hist.redo() }
      else if (step === 3 && (e.key === 'Delete' || e.key === 'Backspace')) { e.preventDefault(); deleteSel() }
      else if (e.key === 'Escape' || e.key === 'Enter') { drawing.current = null }
    }
    window.addEventListener('keydown', kd)
    return () => window.removeEventListener('keydown', kd)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, deleteSel, hist])

  useEffect(() => { if (tool !== 'draw') drawing.current = null }, [tool])

  const nearestSeg = (p: { x: number; y: number }, s: Stroke) => {
    let best = { d: Infinity, i: 0, x: 0, y: 0 }
    const n = s.closed ? s.pts.length : s.pts.length - 1
    for (let i = 0; i < n; i++) {
      const a = s.pts[i], b = s.pts[(i + 1) % s.pts.length]
      const dx = b.x - a.x, dy = b.y - a.y, l = dx * dx + dy * dy
      const t = l ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l)) : 0
      const x = a.x + t * dx, y = a.y + t * dy
      const d = Math.hypot(p.x - x, p.y - y)
      if (d < best.d) best = { d, i, x, y }
    }
    return best
  }

  const startPointDrag = (e: React.PointerEvent, sid: string, i: number) => {
    e.stopPropagation()
    if (tool === 'erase') {
      const s = strokeOf(sid)
      if (s) {
        if (s.pts.length <= 2) upd((m) => ({ ...m, strokes: m.strokes.filter((x) => x.id !== sid) }))
        else mapStroke(sid, (x) => ({ ...x, pts: x.pts.filter((_, k) => k !== i), closed: x.closed && x.pts.length - 1 >= 3 }))
      }
      setSel({ sid: null, i: null })
      return
    }
    setSel({ sid, i })
    const s = strokeOf(sid)
    if (s) setActiveGroup(s.groupId)
    let first = true
    const mv = (ev: PointerEvent) => {
      const p = apiRef.current!.toImg(ev.clientX, ev.clientY)
      mapStroke(sid, (x) => ({ ...x, pts: x.pts.map((q, k) => (k === i ? { ...q, x: p.x, y: p.y } : q)) }), first)
      first = false
    }
    const up = () => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up) }
    window.addEventListener('pointermove', mv)
    window.addEventListener('pointerup', up)
  }

  const startLabelDrag = (e: React.PointerEvent, sid: string, i: number) => {
    e.stopPropagation()
    const s = strokeOf(sid)
    if (!s) return
    const pt = s.pts[i]
    let first = true
    const mv = (ev: PointerEvent) => {
      const p = apiRef.current!.toImg(ev.clientX, ev.clientY)
      mapStroke(sid, (x) => ({ ...x, pts: x.pts.map((q, k) => (k === i ? { ...q, lx: p.x - pt.x, ly: p.y - pt.y } : q)) }), first)
      first = false
    }
    const up = () => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up) }
    window.addEventListener('pointermove', mv)
    window.addEventListener('pointerup', up)
  }

  const strokeDown = (e: React.PointerEvent, s: Stroke) => {
    e.stopPropagation()
    const p = apiRef.current!.toImg(e.clientX, e.clientY)
    if (tool === 'add') {
      const n = nearestSeg(p, s)
      mapStroke(s.id, (x) => ({ ...x, pts: [...x.pts.slice(0, n.i + 1), { x: n.x, y: n.y }, ...x.pts.slice(n.i + 1)] }))
      setSel({ sid: s.id, i: n.i + 1 })
    } else if (tool === 'erase') {
      upd((m) => ({ ...m, strokes: m.strokes.filter((x) => x.id !== s.id) }))
    } else {
      setSel({ sid: s.id, i: null })
      setActiveGroup(s.groupId)
    }
  }

  const stageDown = (p: { x: number; y: number }): boolean => {
    if (step === 2 && region) {
      if (zoneTool === 'brush') { snapshotRegion(); painting.current = true; paintAt(p.x, p.y) }
      else { rectStart.current = p; setRect({ x0: p.x, y0: p.y, x1: p.x, y1: p.y }) }
      return true
    }
    if (step === 3) {
      if (tool === 'draw') {
        const cur = drawing.current ? strokeOf(drawing.current) : undefined
        if (cur) {
          mapStroke(cur.id, (x) => ({ ...x, pts: [...x.pts, { x: p.x, y: p.y }] }))
          setSel({ sid: cur.id, i: cur.pts.length })
        } else {
          const id = newId()
          upd((m) => ({ ...m, strokes: [...m.strokes, { id, groupId: m.groups.some((g) => g.id === activeGroup) ? activeGroup : m.groups[0].id, pts: [{ x: p.x, y: p.y }], closed: false }] }))
          drawing.current = id
          setSel({ sid: id, i: 0 })
        }
        return true
      }
      if (tool === 'add') {
        const s = strokeOf(sel.sid)
        if (s && !s.closed) {
          mapStroke(s.id, (x) => ({ ...x, pts: [...x.pts, { x: p.x, y: p.y }] }))
          setSel({ sid: s.id, i: s.pts.length })
          return true
        }
      }
      setSel({ sid: null, i: null })
    }
    return false
  }
  const stageMove = (p: { x: number; y: number }) => {
    if (step !== 2) return
    setHover(p)
    if (painting.current) paintAt(p.x, p.y)
    if (rectStart.current) setRect({ x0: rectStart.current.x, y0: rectStart.current.y, x1: p.x, y1: p.y })
  }
  const stageUp = () => {
    painting.current = false
    if (rect && rectStart.current) applyRect(rect)
    rectStart.current = null
    setRect(null)
  }

  // ---------- sugerencias ----------
  const thumbs = useMemo(() => {
    if (!raw || !raw.length) return []
    return PRESETS.map((p) => buildModel(raw, { target: p.n, mode: suggest.mode, grouping: 'single' }, names).strokes.map((s) => s.pts))
  }, [raw, suggest.mode, names])
  const most = useMemo(() => Math.max(400, raw ? maxDots(raw) : 0), [raw])

  const applySuggest = (sg: Suggest) => {
    setSuggest(sg)
    clearTimeout(later.current)
    if (!raw) return
    const run = () => {
      const m = buildModel(raw, sg, names, model.groups)
      upd(() => m)
      setActiveGroup(m.groups[0].id)
      setSel({ sid: null, i: null })
    }
    // con muchos puntos se espera a que la barra pare
    if (sg.target > 300) later.current = window.setTimeout(run, 120)
    else run()
  }

  // ---------- grupos ----------
  const patchGroup = (id: string, p: Partial<Group>) => upd((m) => ({ ...m, groups: m.groups.map((g) => (g.id === id ? { ...g, ...p } : g)) }))
  const addGroup = () => {
    const g = newGroup(model.groups.length + 1, { name: t('groupN', { n: model.groups.length + 1 }) })
    upd((m) => ({ ...m, groups: [...m.groups, g] }))
    setActiveGroup(g.id)
  }
  const delGroup = (id: string) => {
    if (model.groups.length <= 1) return
    const rest = model.groups.filter((g) => g.id !== id)
    upd((m) => ({ groups: rest, strokes: m.strokes.map((s) => (s.groupId === id ? { ...s, groupId: rest[0].id } : s)) }))
    if (activeGroup === id) setActiveGroup(rest[0].id)
  }
  const moveStroke = (id: string, dir: -1 | 1) =>
    upd((m) => {
      const s = m.strokes.find((x) => x.id === id)!
      const idx = m.strokes.map((x, i) => (x.groupId === s.groupId ? i : -1)).filter((i) => i >= 0)
      const pos = idx.indexOf(m.strokes.indexOf(s))
      const other = idx[pos + dir]
      if (other === undefined) return m
      const arr = m.strokes.slice()
      const a = arr.indexOf(s)
      ;[arr[a], arr[other]] = [arr[other], arr[a]]
      return { ...m, strokes: arr }
    })

  // ---------- exportar ----------
  const keepUrl = useMemo(() => (step === 4 && ink && region ? keepCanvas(ink, region, W, H).toDataURL() : null), [step, ink, region, regionVer, W, H]) // eslint-disable-line react-hooks/exhaustive-deps
  const sheetOf = (solution: boolean) => ({ model, labels, look, W, H, keepUrl, page, solution })
  const sheet = (solution: boolean) => buildSheetSvg(sheetOf(solution))
  const previewUrl = useMemo(() => (step === 4 ? 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(sheet(false)) : ''), [step, model, labels, look, keepUrl, page]) // eslint-disable-line react-hooks/exhaustive-deps
  const [showSol, setShowSol] = useState(false)
  const solUrl = useMemo(() => (step === 4 && showSol ? 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(sheet(true)) : ''), [step, showSol, model, labels, look, keepUrl, page]) // eslint-disable-line react-hooks/exhaustive-deps

  const doExport = async (kind: 'png' | 'pdf' | 'svg', solution = false) => {
    setStatus(t('generating'))
    try {
      const name = page.title.trim().replace(/[^\w-]+/g, '_') || 'puntitos'
      if (kind === 'svg') exportSvg(sheet(solution), `${name}${solution ? '-solucion' : ''}.svg`)
      else if (kind === 'png') await exportPng(sheet(solution), page, `${name}${solution ? '-solucion' : ''}.png`)
      else await exportPdf(page.withSolution ? [sheetOf(false), sheetOf(true)] : [sheetOf(solution)], page, `${name}${solution ? '-solucion' : ''}.pdf`)
      setStatus(t('done'))
    } catch (e) {
      setStatus(String(e))
    }
  }

  const selStroke = strokeOf(sel.sid)
  const gColor = (id: string) => model.groups.find((g) => g.id === id)?.color ?? '#111'
  // alto de una cifra en el papel
  const numMM = src ? 0.72 * look.fontSize * place(page, W, H).s : 0
  const small = labels.length > 0 && numMM < 1.2 && <p className="busy">{t('smallNums', { mm: numMM.toLocaleString(lang, { minimumFractionDigits: 1, maximumFractionDigits: 1 }), size: t(page.size === 'A4' ? 'a4' : 'letter') })}</p>

  // ---------- vistas ----------
  if (!src || !ink || !region) {
    return (
      <div className="welcome" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) load(f) }}>
        <LangPick lang={lang} setLang={setLang} label={t('language')} />
        <h1>Puntitos</h1>
        <p>{t('tagline')}</p>
        <label className="drop">
          <input type="file" accept="image/*" hidden onChange={(e) => e.target.files?.[0] && load(e.target.files[0])} />
          <strong>{t('upload')}</strong>
          <span>{t('uploadSub')}</span>
        </label>
        <label className="ghost btn">{t('openProject')}<input type="file" accept=".json,application/json" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) openProject(f) }} /></label>
        {status && <p className="err">{status}</p>}
        <h2>{t('examplesTitle')}</h2>
        <p className="hint">{t('examplesHint')}</p>
        <div className="gallery">
          {EXAMPLES.map((ex) => (
            <button key={ex.id} className="card" onClick={() => loadExample(ex)}>
              <Thumb ex={ex} />
              <b>{t(`ex${ex.id[0].toUpperCase()}${ex.id.slice(1)}` as Key)}</b>
              <small>{t(`ex${ex.id[0].toUpperCase()}${ex.id.slice(1)}D` as Key)}</small>
            </button>
          ))}
        </div>
        <More here="puntitos" lang={lang} place="home" />
        <small>{t('privacy')}</small>
        <small><a href="https://github.com/marabunta-labs/puntitos" target="_blank" rel="noreferrer">GitHub</a> · MIT</small>
        <small>Made by <a href="https://marabunta-labs.vercel.app">Marabunta Labs</a> · <a href="/privacy.html">Privacy</a></small>
        <small><a className="kofi" href="https://ko-fi.com/marabunta" target="_blank" rel="noopener noreferrer" title={t('kofiLabel')} aria-label={t('kofiLabel')}
          onClick={() => { if (typeof window.gtag === 'function') window.gtag('event', 'kofi_click', { project: 'puntitos', link_url: 'https://ko-fi.com/marabunta' }) }}>{t('kofiText')}</a></small>
      </div>
    )
  }

  const hit = Math.max(8, 14)
  return (
    <div className="app">
      <header>
        <b className="logo" onClick={goHome} role="button" title={t('home')}>● Puntitos</b>
        <nav>
          {STEPS.map(([n, name]) => (
            <button key={n} className={step === n ? 'on' : ''} onClick={() => setStep(n)}>{n}. {t(name)}</button>
          ))}
        </nav>
        <div className="spacer" />
        {step === 3 && <>
          <button onClick={hist.undo} disabled={!hist.canUndo} title={`${t('undo')} (Ctrl+Z)`}>↶</button>
          <button onClick={hist.redo} disabled={!hist.canRedo} title={t('redo')}>↷</button>
        </>}
        <LangPick lang={lang} setLang={setLang} label={t('language')} />
        <button className="ghost" onClick={saveProject}>{t('saveProject')}</button>
        <label className="ghost btn">{t('openProject')}<input type="file" accept=".json,application/json" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) openProject(f) }} /></label>
        <button className="ghost" onClick={goHome}>{t('home')}</button>
        <label className="ghost btn">{t('otherImage')}<input type="file" accept="image/*" hidden onChange={(e) => e.target.files?.[0] && load(e.target.files[0])} /></label>
      </header>

      <div className="body">
        <aside>
          {step === 1 && <>
            <Section title={t('bwTitle')}>
              <div className="seg">
                <button className={bin.mode === 'lines' ? 'on' : ''} onClick={() => setBin({ ...bin, mode: 'lines', threshold: otsu(src.data) })}>{t('modeLines')}</button>
                <button className={bin.mode === 'filled' ? 'on' : ''} onClick={() => setBin({ ...bin, mode: 'filled', threshold: otsu(src.data) })}>{t('modeFilled')}</button>
                <button className={bin.mode === 'edges' ? 'on' : ''} onClick={() => setBin({ ...bin, mode: 'edges', blur: 2, threshold: autoEdgeThreshold(src.data, 2) })}>{t('modeEdges')}</button>
              </div>
              <Slider label={bin.mode === 'edges' ? t('thrEdges') : t('thrDark')} value={bin.threshold} min={1} max={254} onChange={(v) => setBin({ ...bin, threshold: v })} />
              {bin.mode === 'edges' && <Slider label={t('blur')} value={bin.blur} min={0} max={4} onChange={(v) => setBin({ ...bin, blur: v })} />}
              {bin.mode !== 'edges' && <Check label={t('invert')} value={bin.invert} onChange={(v) => setBin({ ...bin, invert: v })} />}
              <button className="ghost" onClick={() => setBin({ ...bin, threshold: bin.mode === 'edges' ? autoEdgeThreshold(src.data, bin.blur) : otsu(src.data) })}>{t('autoThr')}</button>
              <Check label={t('showOrig')} value={showOrig} onChange={setShowOrig} />
              <p className="hint">{t('hintBw')}</p>
            </Section>
            <button className="primary" onClick={() => setStep(2)}>{t('nextZones')}</button>
          </>}

          {step === 2 && <>
            <Section title={t('zonesTitle')}>
              <div className="legend">
                <button className={zone === Z_DOTS ? 'on' : ''} onClick={() => setZone(Z_DOTS)}><i style={{ background: '#2563eb' }} />{t('zDots')}<small>{t('zDotsD')}</small></button>
                <button className={zone === Z_KEEP ? 'on' : ''} onClick={() => setZone(Z_KEEP)}><i style={{ background: '#111827' }} />{t('zKeep')}<small>{t('zKeepD')}</small></button>
                <button className={zone === Z_SKIP ? 'on' : ''} onClick={() => setZone(Z_SKIP)}><i style={{ background: '#fca5a5' }} />{t('zSkip')}<small>{t('zSkipD')}</small></button>
              </div>
              <div className="seg">
                <button className={zoneTool === 'brush' ? 'on' : ''} onClick={() => setZoneTool('brush')}>{t('brushTool')}</button>
                <button className={zoneTool === 'rect' ? 'on' : ''} onClick={() => setZoneTool('rect')}>{t('rectTool')}</button>
              </div>
              {zoneTool === 'brush' && <Slider label={t('brushSize')} value={brush} min={2} max={80} onChange={setBrush} />}
              <p className="hint">{t('hintZones')}</p>
            </Section>
            <Section title={t('silTitle')}>
              <p className="hint">{t('silHint')}</p>
              <div className="seg">
                <button className={silInner === Z_KEEP ? 'on' : ''} onClick={() => setSilInner(Z_KEEP)}>{t('zKeep')}</button>
                <button className={silInner === Z_SKIP ? 'on' : ''} onClick={() => setSilInner(Z_SKIP)}>{t('zSkip')}</button>
              </div>
              <Slider label={t('silClose')} value={silClose} min={0} max={12} onChange={setSilClose} />
              <button className="primary" onClick={silhouette}>{t('silApply')}</button>
            </Section>
            <div className="btns">
              <button className="ghost" onClick={undoRegion} disabled={!regionHist.current.length}>↶ {t('undo')}</button>
              <button className="ghost" onClick={resetRegion}>{t('resetAll')}</button>
            </div>
            <Check label={t('showOrigFaint')} value={showOrig} onChange={setShowOrig} />
            <Slider label={t('minLen')} value={minLen} min={0} max={80} unit=" px" onChange={setMinLen} />
            <button className="primary" onClick={() => setStep(3)}>{t('nextDots')}</button>
          </>}

          {step === 3 && <>
            {busy && <div className="busy">{t('computing')}</div>}
            <Section title={t('suggTitle')}>
              <div className="presets">
                {PRESETS.map((p, k) => (
                  <button key={p.n} className={suggest.target === p.n ? 'on' : ''} onClick={() => applySuggest({ ...suggest, target: p.n })}>
                    <svg viewBox={`0 0 ${W} ${H}`}>
                      {(thumbs[k] ?? []).map((pts, j) => pts.map((q, i) => <circle key={`${j}-${i}`} cx={q.x} cy={q.y} r={Math.max(W, H) / 70} fill="#2563eb" />))}
                    </svg>
                    <span>{t(p.name)}<small>~{p.n}</small></span>
                  </button>
                ))}
              </div>
              <DotCount label={t('approxDots')} value={suggest.target} max={most} onChange={(v) => applySuggest({ ...suggest, target: v })} />
              <div className="seg">
                <button className={suggest.mode === 'corners' ? 'on' : ''} onClick={() => applySuggest({ ...suggest, mode: 'corners' })}>{t('modeCorners')}</button>
                <button className={suggest.mode === 'uniform' ? 'on' : ''} onClick={() => applySuggest({ ...suggest, mode: 'uniform' })}>{t('modeUniform')}</button>
              </div>
              <div className="seg">
                <button className={suggest.grouping === 'single' ? 'on' : ''} onClick={() => applySuggest({ ...suggest, grouping: 'single' })}>{t('groupSingle')}</button>
                <button className={suggest.grouping === 'pieces' ? 'on' : ''} onClick={() => applySuggest({ ...suggest, grouping: 'pieces' })}>{t('groupPieces')}</button>
              </div>
              {small}
              <p className="hint">{t('suggHint', { n: totalPts })} {t('mostHint', { n: most })}</p>
            </Section>

            <Section title={t('toolsTitle')}>
              <div className="tools">
                {([['move', `✥ ${t('tMove')}`], ['add', `＋ ${t('tAdd')}`], ['draw', `✎ ${t('tDraw')}`], ['erase', `✕ ${t('tErase')}`]] as [Tool, string][]).map(([tl, l]) => (
                  <button key={tl} className={tool === tl ? 'on' : ''} onClick={() => setTool(tl)}>{l}</button>
                ))}
              </div>
              <p className="hint">{t(tool === 'move' ? 'hMove' : tool === 'add' ? 'hAdd' : tool === 'draw' ? 'hDraw' : 'hErase')}</p>
            </Section>

            {selStroke && (
              <Section title={sel.i !== null ? t('pointN', { n: sel.i + 1 }) : t('strokeSel')}>
                <label className="row"><span>{t('group')}</span>
                  <select value={selStroke.groupId} onChange={(e) => mapStroke(selStroke.id, (s) => ({ ...s, groupId: e.target.value }))}>
                    {model.groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
                  </select>
                </label>
                <div className="btns">
                  <button className="ghost" onClick={() => mapStroke(selStroke.id, (s) => ({ ...s, pts: s.pts.slice().reverse() }))}>⇄ {t('reverse')}</button>
                  <button className="ghost" disabled={selStroke.pts.length < 3} onClick={() => mapStroke(selStroke.id, (s) => ({ ...s, closed: !s.closed }))}>{selStroke.closed ? t('open') : t('close')}</button>
                </div>
                <div className="btns">
                  <button className="ghost" onClick={() => moveStroke(selStroke.id, -1)}>↑ {t('earlier')}</button>
                  <button className="ghost" onClick={() => moveStroke(selStroke.id, 1)}>↓ {t('later')}</button>
                  {selStroke.closed && sel.i !== null && <button className="ghost" onClick={() => { const i = sel.i!; mapStroke(selStroke.id, (s) => ({ ...s, pts: [...s.pts.slice(i), ...s.pts.slice(0, i)] })); setSel({ sid: selStroke.id, i: 0 }) }}>{t('startHere')}</button>}
                  {sel.i !== null && <button className="ghost" onClick={() => mapStroke(selStroke.id, (s) => ({ ...s, pts: s.pts.map((q, k) => (k === sel.i ? { x: q.x, y: q.y } : q)) }))}>{t('resetLabel')}</button>}
                </div>
                <button className="danger" onClick={deleteSel}>{sel.i !== null ? t('delPoint') : t('delStroke')}</button>
              </Section>
            )}

            <Section title={t('groupsTitle')}>
              {model.groups.map((g) => (
                <div key={g.id} className={`group ${activeGroup === g.id ? 'active' : ''}`} onClick={() => setActiveGroup(g.id)}>
                  <div className="ghead">
                    <input type="color" value={g.color} onChange={(e) => patchGroup(g.id, { color: e.target.value })} />
                    <input className="name" value={g.name} onChange={(e) => patchGroup(g.id, { name: e.target.value })} />
                    <span className="count">{model.strokes.filter((s) => s.groupId === g.id).reduce((a, s) => a + s.pts.length, 0)}</span>
                    <button className="x" onClick={() => delGroup(g.id)} disabled={model.groups.length <= 1} title={t('delGroup')}>✕</button>
                  </div>
                  <div className="gbody">
                    <select value={g.kind} onChange={(e) => patchGroup(g.id, { kind: e.target.value as LabelKind })}>
                      <option value="numbers">{t('kNumbers')}</option>
                      <option value="letters">{t('kLetters')}</option>
                      <option value="lower">{t('kLower')}</option>
                      <option value="none">{t('kNone')}</option>
                    </select>
                    <input placeholder={t('prefix')} value={g.prefix} maxLength={4} onChange={(e) => patchGroup(g.id, { prefix: e.target.value })} />
                    <input type="number" min={1} value={g.startAt} disabled={g.chain} title={t('startsAt')} onChange={(e) => patchGroup(g.id, { startAt: Math.max(1, +e.target.value || 1) })} />
                  </div>
                  <div className="gbody">
                    <Check label={t('chain')} value={g.chain} onChange={(v) => patchGroup(g.id, { chain: v })} />
                    <Check label={t('continuous')} value={g.continuous} onChange={(v) => patchGroup(g.id, { continuous: v })} />
                  </div>
                </div>
              ))}
              <div className="btns">
                <button className="ghost" onClick={addGroup}>{t('addGroup')}</button>
                <button className="ghost" onClick={() => upd((m) => orderStrokes(m))}>{t('reorder')}</button>
                <button className="ghost" onClick={() => upd((m) => ({ ...m, strokes: m.strokes.map((s) => ({ ...s, pts: s.pts.map((p) => ({ x: p.x, y: p.y })) })) }))}>{t('resetLabels')}</button>
              </div>
            </Section>

            <Section title={t('lookTitle')}>
              <Slider label={t('dotSize')} value={look.dotR} min={1} max={20} step={0.5} onChange={(v) => setLook({ ...look, auto: false, dotR: v })} />
              <Slider label={t('numSize')} value={look.fontSize} min={3} max={60} step={0.5} onChange={(v) => setLook({ ...look, auto: false, fontSize: v })} />
              <Slider label={t('lineW')} value={look.lineW} min={0.5} max={12} step={0.5} onChange={(v) => setLook({ ...look, auto: false, lineW: v })} />
              <Check label={t('showLines')} value={look.showLines} onChange={(v) => setLook({ ...look, showLines: v })} />
              <Check label={t('showGuide')} value={showGuide} onChange={setShowGuide} />
              <Check label={t('showOrigFaint')} value={showOrig} onChange={setShowOrig} />
            </Section>
            <button className="primary" onClick={() => setStep(4)}>{t('nextPrint')}</button>
          </>}

          {step === 4 && <>
            <Section title={t('sheetTitle')}>
              <label className="row"><span>{t('titleOpt')}</span><input value={page.title} onChange={(e) => setPage({ ...page, title: e.target.value })} placeholder={t('titlePh')} /></label>
              <div className="seg">
                <button className={page.size === 'A4' ? 'on' : ''} onClick={() => setPage({ ...page, size: 'A4' })}>{t('a4')}</button>
                <button className={page.size === 'Letter' ? 'on' : ''} onClick={() => setPage({ ...page, size: 'Letter' })}>{t('letter')}</button>
                <button className={!page.landscape ? 'on' : ''} onClick={() => setPage({ ...page, landscape: false })}>{t('portrait')}</button>
                <button className={page.landscape ? 'on' : ''} onClick={() => setPage({ ...page, landscape: true })}>{t('landscape')}</button>
              </div>
              <Slider label={t('margin')} value={page.margin} min={0} max={40} unit=" mm" onChange={(v) => setPage({ ...page, margin: v })} />
              <Check label={t('mono')} value={page.mono} onChange={(v) => setPage({ ...page, mono: v })} />
              <Check label={t('incKeep')} value={page.showKeep} onChange={(v) => setPage({ ...page, showKeep: v })} />
              <Check label={t('showSol')} value={showSol} onChange={setShowSol} />
            </Section>
            <Section title={t('dlTitle')}>
              {small}
              <Check label={t('pdfSol2')} value={page.withSolution} onChange={(v) => setPage({ ...page, withSolution: v })} />
              <div className="btns">
                <button className="primary" onClick={() => doExport('pdf')}>PDF</button>
                <button className="ghost" onClick={() => doExport('png')}>PNG</button>
                <button className="ghost" onClick={() => doExport('svg')}>SVG</button>
              </div>
              <div className="btns">
                <button className="ghost" onClick={() => doExport('pdf', true)}>{t('pdfSolution')}</button>
                <button className="ghost" onClick={() => doExport('png', true)}>{t('pngSolution')}</button>
              </div>
              <p className="hint">{status}</p>
            </Section>
            {status === t('done') && <More here="puntitos" lang={lang} place="saved" />}
          </>}
          {status && step !== 4 && <p className="err">{status}</p>}
        </aside>

        {step === 4 ? (
          <div className="preview">
            <img src={showSol ? solUrl : previewUrl} alt="" />
          </div>
        ) : (
          <Stage
            W={W} H={H} draw={draw} apiRef={apiRef}
            onDown={stageDown} onMove={stageMove} onUp={stageUp} onLeave={() => setHover(null)}
            cursor={step === 2 ? (zoneTool === 'brush' ? 'none' : 'crosshair') : step === 3 && (tool === 'add' || tool === 'draw') ? 'crosshair' : 'default'}
          >
            {(z) => <>
              {step === 2 && hover && zoneTool === 'brush' && <circle cx={hover.x} cy={hover.y} r={brush} fill="none" stroke={zone === Z_DOTS ? '#2563eb' : zone === Z_KEEP ? '#111827' : '#ef4444'} strokeWidth={1.5 / z} />}
              {step === 2 && rect && <rect x={Math.min(rect.x0, rect.x1)} y={Math.min(rect.y0, rect.y1)} width={Math.abs(rect.x1 - rect.x0)} height={Math.abs(rect.y1 - rect.y0)} fill="rgba(37,99,235,.12)" stroke="#2563eb" strokeWidth={1.5 / z} strokeDasharray={`${6 / z}`} />}
              {step === 3 && !busy && <>
                {model.strokes.map((s) => {
                  const pts = s.pts.map((p) => `${p.x},${p.y}`).join(' ')
                  const c = gColor(s.groupId)
                  const on = sel.sid === s.id
                  const Tag = s.closed ? 'polygon' : 'polyline'
                  return (
                    <g key={s.id}>
                      <Tag points={pts} fill="none" stroke={c} strokeOpacity={look.showLines ? 0.9 : on ? 0.5 : 0.22} strokeWidth={look.showLines ? look.lineW : on ? 2 / z : 1 / z} strokeDasharray={look.showLines ? undefined : `${5 / z} ${4 / z}`} strokeLinejoin="round" strokeLinecap="round" />
                      <Tag points={pts} fill="none" stroke="transparent" strokeWidth={hit / z} style={{ pointerEvents: 'stroke', cursor: tool === 'add' ? 'copy' : 'pointer' }} onPointerDown={(e) => strokeDown(e, s)} />
                    </g>
                  )
                })}
                {model.strokes.map((s) => s.pts.map((p, i) => (
                  <g key={`${s.id}-${i}`} onPointerDown={(e) => startPointDrag(e, s.id, i)} style={{ cursor: tool === 'erase' ? 'not-allowed' : 'grab' }}>
                    <circle cx={p.x} cy={p.y} r={Math.max(look.dotR, hit / z)} fill="transparent" />
                    <circle cx={p.x} cy={p.y} r={look.dotR} fill={gColor(s.groupId)} />
                    {sel.sid === s.id && sel.i === i && <circle cx={p.x} cy={p.y} r={look.dotR + 4 / z} fill="none" stroke="#111827" strokeWidth={2 / z} />}
                  </g>
                )))}
                {labels.map((l) => (
                  <text key={`${l.strokeId}-${l.i}`} x={l.x} y={l.y} dy="0.35em" textAnchor="middle" fontSize={look.fontSize} fontWeight={700} fontFamily="Arial, sans-serif" fill={gColor(l.groupId)}
                    style={{ cursor: 'move', userSelect: 'none' }} stroke="#fff" strokeWidth={3 / z} paintOrder="stroke"
                    onPointerDown={(e) => startLabelDrag(e, l.strokeId, l.i)}
                    onDoubleClick={() => mapStroke(l.strokeId, (s) => ({ ...s, pts: s.pts.map((q, k) => (k === l.i ? { x: q.x, y: q.y } : q)) }))}>
                    {l.text}
                  </text>
                ))}
              </>}
            </>}
          </Stage>
        )}
      </div>
    </div>
  )
}
