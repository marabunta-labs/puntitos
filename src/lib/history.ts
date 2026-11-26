import { useCallback, useState } from 'react'

export function useHistory<T>(init: T) {
  const [s, setS] = useState<{ cur: T; past: T[]; future: T[] }>({ cur: init, past: [], future: [] })
  const set = useCallback((fn: (c: T) => T, record = true) => {
    setS((st) => {
      const next = fn(st.cur)
      if (next === st.cur) return st
      return record ? { cur: next, past: [...st.past.slice(-60), st.cur], future: [] } : { ...st, cur: next }
    })
  }, [])
  const reset = useCallback((v: T) => setS({ cur: v, past: [], future: [] }), [])
  const undo = useCallback(() => setS((st) => (st.past.length ? { cur: st.past[st.past.length - 1], past: st.past.slice(0, -1), future: [st.cur, ...st.future] } : st)), [])
  const redo = useCallback(() => setS((st) => (st.future.length ? { cur: st.future[0], past: [...st.past, st.cur], future: st.future.slice(1) } : st)), [])
  return { value: s.cur, set, reset, undo, redo, canUndo: s.past.length > 0, canRedo: s.future.length > 0 }
}
