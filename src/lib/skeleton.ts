export type Raw = { pts: { x: number; y: number }[]; closed: boolean; comp: number }

/** Adelgazado Zhang-Suen + limpieza de esquinas. */
export function thin(bin: Uint8Array, w: number, h: number): Uint8Array {
  const a = bin.slice()
  for (let x = 0; x < w; x++) { a[x] = 0; a[(h - 1) * w + x] = 0 }
  for (let y = 0; y < h; y++) { a[y * w] = 0; a[y * w + w - 1] = 0 }
  let changed = true
  while (changed) {
    changed = false
    for (let pass = 0; pass < 2; pass++) {
      const del: number[] = []
      for (let y = 1; y < h - 1; y++) {
        for (let x = 1; x < w - 1; x++) {
          const i = y * w + x
          if (!a[i]) continue
          const p2 = a[i - w], p3 = a[i - w + 1], p4 = a[i + 1], p5 = a[i + w + 1]
          const p6 = a[i + w], p7 = a[i + w - 1], p8 = a[i - 1], p9 = a[i - w - 1]
          const B = p2 + p3 + p4 + p5 + p6 + p7 + p8 + p9
          if (B < 2 || B > 6) continue
          const A = (!p2 && p3 ? 1 : 0) + (!p3 && p4 ? 1 : 0) + (!p4 && p5 ? 1 : 0) + (!p5 && p6 ? 1 : 0) +
            (!p6 && p7 ? 1 : 0) + (!p7 && p8 ? 1 : 0) + (!p8 && p9 ? 1 : 0) + (!p9 && p2 ? 1 : 0)
          if (A !== 1) continue
          if (pass === 0) { if (p2 * p4 * p6 !== 0 || p4 * p6 * p8 !== 0) continue }
          else if (p2 * p4 * p8 !== 0 || p2 * p6 * p8 !== 0) continue
          del.push(i)
        }
      }
      if (del.length) changed = true
      for (const i of del) a[i] = 0
    }
  }
  // deja el esqueleto en 1 px: borra puntos "simples" (sus vecinos forman un único bloque conexo)
  const offs = [-w - 1, -w, -w + 1, 1, w + 1, w, w - 1, -1]
  for (let rep = 0; rep < 6; rep++) {
    let any = false
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const i = y * w + x
        if (!a[i]) continue
        const ns: number[] = []
        for (const o of offs) if (a[i + o]) ns.push(o)
        if (ns.length < 2) continue
        const par = ns.map((_, k) => k)
        const find = (k: number): number => (par[k] === k ? k : (par[k] = find(par[k])))
        const xy = (o: number) => { const dx = ((o + 1 + w * 3) % w) - 1; return [dx > 1 ? dx - w : dx, Math.round((o - dx) / w)] }
        const pos = ns.map(xy)
        for (let k = 0; k < ns.length; k++) {
          for (let m = k + 1; m < ns.length; m++) {
            if (Math.max(Math.abs(pos[k][0] - pos[m][0]), Math.abs(pos[k][1] - pos[m][1])) <= 1) par[find(k)] = find(m)
          }
        }
        const roots = new Set(ns.map((_, k) => find(k)))
        if (roots.size === 1) { a[i] = 0; any = true }
      }
    }
    if (!any) break
  }
  return a
}

/** Elimina ramas cortas (muñones) que acaban en un extremo libre y salen de un cruce. */
export function pruneSpurs(sk: Uint8Array, w: number, h: number, maxLen: number): Uint8Array {
  const a = sk.slice()
  const n = w * h
  const nb = (i: number): number[] => {
    const x = i % w
    const r: number[] = []
    for (const o of [-w - 1, -w, -w + 1, 1, w + 1, w, w - 1, -1]) {
      const j = i + o
      if (j < 0 || j >= n || Math.abs((j % w) - x) > 1) continue
      if (a[j]) r.push(j)
    }
    return r
  }
  for (let rep = 0; rep < 3; rep++) {
    for (let i = 0; i < n; i++) {
      if (!a[i] || nb(i).length !== 1) continue
      const path = [i]
      let prev = -1, cur = i
      let hitJunction = false
      while (path.length <= maxLen) {
        const nx = nb(cur).filter((q) => q !== prev && !path.includes(q))
        if (nx.length === 0) break
        if (nx.length > 1 || nb(nx[0]).length >= 3) { hitJunction = true; break }
        prev = cur
        cur = nx[0]
        path.push(cur)
      }
      if (hitJunction && path.length <= maxLen) for (const q of path) a[q] = 0
    }
  }
  return a
}

export function traceSkeleton(sk: Uint8Array, w: number, h: number): Raw[] {
  const n = w * h
  const offs = [-w - 1, -w, -w + 1, 1, w + 1, w, w - 1, -1]
  const nbrs = (i: number): number[] => {
    const x = i % w
    const r: number[] = []
    for (let k = 0; k < 8; k++) {
      const j = i + offs[k]
      if (j < 0 || j >= n) continue
      const jx = j % w
      if (Math.abs(jx - x) > 1) continue
      if (sk[j]) r.push(j)
    }
    return r
  }
  const deg = new Uint8Array(n)
  for (let i = 0; i < n; i++) if (sk[i]) deg[i] = nbrs(i).length

  // componentes conexas
  const comp = new Int32Array(n).fill(-1)
  let nc = 0
  for (let i = 0; i < n; i++) {
    if (!sk[i] || comp[i] >= 0) continue
    const st = [i]
    comp[i] = nc
    while (st.length) {
      const c = st.pop()!
      for (const j of nbrs(c)) if (comp[j] < 0) { comp[j] = nc; st.push(j) }
    }
    nc++
  }

  const used = new Uint8Array(n)
  const edges = new Set<number>()
  const ek = (a: number, b: number) => (a < b ? a * n + b : b * n + a)
  const toPts = (path: number[]) => path.map((i) => ({ x: i % w, y: (i / w) | 0 }))
  const out: Raw[] = []

  for (let i = 0; i < n; i++) {
    if (!sk[i] || deg[i] === 2 || deg[i] === 0) continue
    for (const j of nbrs(i)) {
      if (edges.has(ek(i, j))) continue
      edges.add(ek(i, j))
      const path = [i, j]
      let prev = i, cur = j
      while (deg[cur] === 2) {
        used[cur] = 1
        const nx = nbrs(cur).find((q) => q !== prev)
        if (nx === undefined || edges.has(ek(cur, nx))) break
        edges.add(ek(cur, nx))
        path.push(nx)
        prev = cur
        cur = nx
      }
      out.push({ pts: toPts(path), closed: false, comp: comp[i] })
    }
  }
  for (let i = 0; i < n; i++) {
    if (!sk[i] || deg[i] !== 2 || used[i]) continue
    const path = [i]
    used[i] = 1
    let prev = -1, cur = i
    for (;;) {
      const nx = nbrs(cur).find((q) => q !== prev)
      if (nx === undefined) break
      if (nx === i) break
      if (used[nx]) break
      used[nx] = 1
      path.push(nx)
      prev = cur
      cur = nx
    }
    if (path.length >= 3) out.push({ pts: toPts(path), closed: true, comp: comp[i] })
  }
  return out
}
