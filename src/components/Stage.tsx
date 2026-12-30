import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react'

export type StageApi = { toImg: (cx: number, cy: number) => { x: number; y: number } }

type Props = {
  W: number
  H: number
  draw: (ctx: CanvasRenderingContext2D) => void
  apiRef: RefObject<StageApi | null>
  onDown?: (p: { x: number; y: number }, e: React.PointerEvent) => boolean
  onMove?: (p: { x: number; y: number }, e: React.PointerEvent) => void
  onUp?: (p: { x: number; y: number }, e: React.PointerEvent) => void
  onLeave?: () => void
  cursor?: string
  children?: (zoom: number) => ReactNode
}

export default function Stage({ W, H, draw, apiRef, onDown, onMove, onUp, onLeave, cursor, children }: Props) {
  const vp = useRef<HTMLDivElement>(null)
  const cv = useRef<HTMLCanvasElement>(null)
  const [view, setView] = useState({ tx: 0, ty: 0, z: 1 })
  const viewRef = useRef(view)
  viewRef.current = view
  const mode = useRef<'none' | 'claimed' | 'pan'>('none')
  const panStart = useRef({ x: 0, y: 0, tx: 0, ty: 0 })
  const space = useRef(false)

  const fit = useCallback(() => {
    const el = vp.current
    if (!el) return
    const z = Math.min(el.clientWidth / W, el.clientHeight / H) * 0.96
    setView({ z, tx: (el.clientWidth - W * z) / 2, ty: (el.clientHeight - H * z) / 2 })
  }, [W, H])

  useLayoutEffect(() => { fit() }, [fit])

  useEffect(() => {
    const ctx = cv.current!.getContext('2d', { willReadFrequently: true })!
    draw(ctx)
  }, [draw, W, H])

  const toImg = useCallback((cx: number, cy: number) => {
    const r = vp.current!.getBoundingClientRect()
    const v = viewRef.current
    return { x: (cx - r.left - v.tx) / v.z, y: (cy - r.top - v.ty) / v.z }
  }, [])
  apiRef.current = { toImg }

  useEffect(() => {
    const el = vp.current!
    const wheel = (e: WheelEvent) => {
      e.preventDefault()
      const r = el.getBoundingClientRect()
      const v = viewRef.current
      const k = Math.exp(-e.deltaY * 0.0015)
      const z = Math.min(40, Math.max(0.05, v.z * k))
      const mx = e.clientX - r.left, my = e.clientY - r.top
      setView({ z, tx: mx - ((mx - v.tx) / v.z) * z, ty: my - ((my - v.ty) / v.z) * z })
    }
    el.addEventListener('wheel', wheel, { passive: false })
    const kd = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement)) {
        space.current = true
        e.preventDefault()
      }
    }
    const ku = (e: KeyboardEvent) => { if (e.code === 'Space') space.current = false }
    window.addEventListener('keydown', kd)
    window.addEventListener('keyup', ku)
    return () => {
      el.removeEventListener('wheel', wheel)
      window.removeEventListener('keydown', kd)
      window.removeEventListener('keyup', ku)
    }
  }, [])

  const down = (e: React.PointerEvent) => {
    const p = toImg(e.clientX, e.clientY)
    let claimed = false
    if (e.button === 0 && !space.current && onDown) claimed = onDown(p, e)
    mode.current = claimed ? 'claimed' : 'pan'
    if (!claimed) panStart.current = { x: e.clientX, y: e.clientY, tx: view.tx, ty: view.ty }
    vp.current!.setPointerCapture(e.pointerId)
  }
  const move = (e: React.PointerEvent) => {
    if (mode.current === 'pan') {
      const s = panStart.current
      setView((v) => ({ ...v, tx: s.tx + e.clientX - s.x, ty: s.ty + e.clientY - s.y }))
    } else onMove?.(toImg(e.clientX, e.clientY), e)
  }
  const up = (e: React.PointerEvent) => {
    if (mode.current === 'claimed') onUp?.(toImg(e.clientX, e.clientY), e)
    mode.current = 'none'
  }

  // con miles de puntos, arrastrar la vista no puede volver a crearlos
  const layer = useMemo(() => children?.(view.z), [children, view.z])

  return (
    <div className="viewport" ref={vp} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerLeave={onLeave} style={{ cursor: cursor ?? 'default' }}>
      <div className="world" style={{ width: W, height: H, transform: `translate(${view.tx}px, ${view.ty}px) scale(${view.z})` }}>
        <canvas ref={cv} width={W} height={H} />
        <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`}>{layer}</svg>
      </div>
      <button className="fit" onClick={fit} title="Ajustar a la pantalla">⤢</button>
    </div>
  )
}
