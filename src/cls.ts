import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'
import { fuse } from './person.ts'

// A Mercedes CLS 63 AMG (C218, 2011 to 2014) in metres, measured from photographs: 5.0 long, 1.88 wide, 1.41 high,
// wheelbase 2.87. Looks along +z. One half is built and mirrored.
const { sin, cos, PI, min, max, abs, hypot, exp, sqrt } = Math
const FRONT = 1.634
const REAR = -1.24
const TYRE = 0.332
const ARCH = 0.378
type Two = [a: number, b: number]
type Three = [x: number, y: number, z: number]
type Knot = [a: number, b: number, corner?: 1]
const mix = (a: number, b: number, k: number) => a + (b - a) * k
const soft = (a: number, b: number, v: number) => {
  const t = max(0, min(1, (v - a) / (b - a)))
  return t * t * (3 - 2 * t)
}
/** The larger of two heights, with the corner between them rounded over `k`. */
const over = (a: number, b: number, k: number) => max(a, b) + max(k - abs(a - b), 0) ** 2 / k / 4

/** The smoothest line through the points. A given slope at an end is kept, so that both halves of the car meet without a crease. */
function spline(points: Two[], first = NaN, last = NaN) {
  const p = [...points].sort((a, b) => a[0] - b[0])
  const n = p.length
  const [m, u] = [Array(n).fill(0), Array(n).fill(0)] as number[][]
  const rise = (i: number) => (p[i + 1][1] - p[i][1]) / (p[i + 1][0] - p[i][0])
  if (first === first) [m[0], u[0]] = [-0.5, (3 / (p[1][0] - p[0][0])) * (rise(0) - first)]
  for (let i = 1; i < n - 1; i++) {
    const s = (p[i][0] - p[i - 1][0]) / (p[i + 1][0] - p[i - 1][0])
    const q = s * m[i - 1] + 2
    m[i] = (s - 1) / q
    u[i] = ((6 * (rise(i) - rise(i - 1))) / (p[i + 1][0] - p[i - 1][0]) - s * u[i - 1]) / q
  }
  const end = last === last ? [0.5, (3 / (p[n - 1][0] - p[n - 2][0])) * (last - rise(n - 2))] : [0, 0]
  m[n - 1] = (end[1] - end[0] * u[n - 2]) / (end[0] * m[n - 2] + 1)
  for (let i = n - 2; i >= 0; i--) m[i] = m[i] * m[i + 1] + u[i]
  return (at: number) => {
    const x = max(p[0][0], min(p[n - 1][0], at))
    let i = 0
    while (i < n - 2 && x > p[i + 1][0]) i++
    const h = p[i + 1][0] - p[i][0]
    const [a, b] = [(p[i + 1][0] - x) / h, (x - p[i][0]) / h]
    return a * p[i][1] + b * p[i + 1][1] + (((a ** 3 - a) * m[i] + (b ** 3 - b) * m[i + 1]) * h * h) / 6
  }
}

// ── the shape ────────────────────────────────────────────────
// A belt runs from the middle of the nose around the side to the middle of the tail. Each station gives its widest
// place seen from above, then nine [how far inside of it, height] from the bottom edge up to where bonnet, windows or boot begin.
const BELT: [x: number, z: number, profile: Two[]][] = [
  [0, 2.53, [[0.13, 0.185], [0.07, 0.205], [0.045, 0.3], [0.015, 0.41], [0, 0.465], [0.012, 0.57], [0.035, 0.69], [0.058, 0.75], [0.098, 0.802]]],
  [0.28, 2.507, [[0.13, 0.185], [0.066, 0.205], [0.042, 0.3], [0.013, 0.41], [0, 0.465], [0.016, 0.57], [0.042, 0.685], [0.068, 0.745], [0.108, 0.795]]],
  [0.5, 2.455, [[0.13, 0.185], [0.045, 0.205], [0.03, 0.3], [0.006, 0.4], [0, 0.46], [0.036, 0.56], [0.072, 0.67], [0.098, 0.732], [0.132, 0.778]]],
  [0.68, 2.372, [[0.12, 0.18], [0.002, 0.208], [0.026, 0.292], [0.004, 0.4], [0, 0.465], [0.032, 0.56], [0.075, 0.665], [0.108, 0.73], [0.15, 0.778]]],
  [0.82, 2.263, [[0.12, 0.18], [-0.012, 0.21], [0.016, 0.294], [0.004, 0.4], [0, 0.47], [0.028, 0.565], [0.074, 0.67], [0.11, 0.738], [0.152, 0.788]]],
  [0.9, 2.135, [[0.12, 0.185], [-0.012, 0.212], [0.008, 0.295], [0.002, 0.4], [0, 0.48], [0.022, 0.58], [0.07, 0.685], [0.108, 0.755], [0.152, 0.8]]],
  [0.924, 1.95, [[0.12, 0.19], [0, 0.215], [0, 0.31], [0, 0.42], [0, 0.51], [0.004, 0.61], [0.026, 0.71], [0.073, 0.782], [0.124, 0.826]]],
  [0.924, 1.634, [[0.12, 0.2], [0, 0.23], [0, 0.33], [0, 0.45], [0, 0.57], [0.002, 0.68], [0.014, 0.782], [0.046, 0.855], [0.108, 0.9]]],
  [0.92, 1.1, [[0.07, 0.195], [0.01, 0.25], [0, 0.285], [0.024, 0.345], [0.022, 0.46], [0.012, 0.61], [0.004, 0.76], [0.026, 0.876], [0.1, 0.94]]],
  [0.916, 0.4, [[0.07, 0.195], [0.01, 0.25], [0, 0.285], [0.024, 0.345], [0.022, 0.46], [0.014, 0.62], [0.004, 0.79], [0.024, 0.905], [0.092, 0.976]]],
  [0.916, -0.3, [[0.07, 0.195], [0.01, 0.25], [0, 0.285], [0.024, 0.345], [0.022, 0.46], [0.012, 0.62], [0.004, 0.79], [0.024, 0.92], [0.09, 1.002]]],
  [0.914, -0.8, [[0.07, 0.2], [0.008, 0.255], [0, 0.295], [0.014, 0.36], [0.012, 0.47], [0.008, 0.64], [0.012, 0.8], [0.038, 0.925], [0.108, 0.999]]],
  [0.916, -1.24, [[0.12, 0.21], [0, 0.245], [0, 0.33], [0, 0.45], [0, 0.57], [0.005, 0.695], [0.028, 0.82], [0.072, 0.925], [0.148, 0.986]]],
  [0.918, -1.65, [[0.12, 0.235], [0.004, 0.27], [0, 0.325], [0.008, 0.4], [0, 0.55], [0.008, 0.68], [0.036, 0.805], [0.082, 0.903], [0.162, 0.966]]],
  [0.905, -1.95, [[0.13, 0.26], [0.014, 0.3], [0, 0.352], [0.011, 0.42], [0, 0.56], [0.016, 0.67], [0.054, 0.785], [0.106, 0.885], [0.174, 0.945]]],
  [0.86, -2.12, [[0.14, 0.275], [0.02, 0.32], [0.006, 0.375], [0.016, 0.436], [0.022, 0.56], [0.055, 0.665], [0.095, 0.78], [0.142, 0.878], [0.19, 0.937]]],
  [0.74, -2.285, [[0.14, 0.285], [0.025, 0.335], [0, 0.4], [0.014, 0.452], [0, 0.572], [0.036, 0.655], [0.082, 0.765], [0.114, 0.866], [0.168, 0.937]]],
  [0.6, -2.365, [[0.14, 0.29], [0.028, 0.345], [0, 0.418], [0.014, 0.466], [0, 0.578], [0.046, 0.65], [0.096, 0.755], [0.122, 0.868], [0.17, 0.95]]],
  [0.32, -2.432, [[0.14, 0.295], [0.03, 0.352], [0, 0.44], [0.014, 0.486], [0, 0.582], [0.052, 0.645], [0.104, 0.735], [0.126, 0.88], [0.166, 0.973]]],
  [0, -2.455, [[0.14, 0.295], [0.03, 0.355], [0, 0.45], [0.014, 0.494], [0, 0.585], [0.055, 0.645], [0.108, 0.72], [0.13, 0.885], [0.165, 0.984]]],
]
const along = BELT.reduce<number[]>((s, [x, z], i) => [...s, i ? s[i - 1] + hypot(x - BELT[i - 1][0], z - BELT[i - 1][1]) : 0], [])
const LONG = along[along.length - 1]
const around = (pick: (s: (typeof BELT)[number]) => number, a = 0, b = 0) => spline(BELT.map((s, i) => [along[i], pick(s)]), a, b)
const [planX, planZ] = [around((s) => s[0], 1, -1), around((s) => s[1])]
const rows = BELT[0][2].map((_, k) => [around((s) => s[2][k][0]), around((s) => s[2][k][1])])
// heights along the middle, first without and then with the cabin on it
const deck = spline([[2.5, 0.79], [2.43, 0.81], [2.35, 0.829], [2.25, 0.852], [2.16, 0.874], [2, 0.91], [1.7, 0.952], [1.46, 0.982], [1.27, 1], [1.1, 1.016], [0.9, 1.03], [0, 1.04], [-1, 1.052], [-1.6, 1.06], [-1.9, 1.049], [-2.05, 1.034], [-2.2, 1.015], [-2.28, 0.998], [-2.4, 0.96]])
const roof = spline([[1.4, 0.86], [1.25, 0.96], [1.124, 1.043], [0.923, 1.161], [0.745, 1.25], [0.565, 1.316], [0.384, 1.357], [0.202, 1.385], [-0.03, 1.403], [-0.26, 1.411], [-0.5, 1.411], [-0.74, 1.399], [-0.99, 1.368], [-1.24, 1.317], [-1.504, 1.234], [-1.774, 1.137], [-1.94, 1.077], [-2.1, 1.015], [-2.4, 0.88]])
// where the roof bends down to the side windows
const arch = spline([[1.35, 0.76], [1.15, 0.88], [0.98, 0.965], [0.85, 1.045], [0.66, 1.16], [0.475, 1.244], [0.285, 1.301], [0.09, 1.336], [-0.1, 1.355], [-0.3, 1.359], [-0.5, 1.347], [-0.72, 1.319], [-0.92, 1.28], [-1.1, 1.235], [-1.3, 1.175], [-1.5, 1.11], [-1.7, 1.045], [-1.9, 0.985], [-2.1, 0.93], [-2.4, 0.83]])
const tuck = spline([[1.35, 0.12], [1.1, 0.035], [0.95, 0.008], [0.5, 0], [-1.1, 0], [-1.3, 0.01], [-1.5, 0.034], [-1.7, 0.05], [-1.9, 0.08], [-2.2, 0.15]])
const LEAN = 2.4
// the line that falls along the doors, and the fold over the sill
const fall = spline([[1.7, 0.84], [0.984, 0.854], [0.659, 0.858], [0.293, 0.858], [-0.132, 0.848], [-0.468, 0.836], [-0.707, 0.823], [-0.95, 0.796]])
const fold = spline([[1.236, 0.372], [1, 0.382], [0.649, 0.4], [0.276, 0.414], [-0.106, 0.431], [-0.415, 0.474], [-0.573, 0.49], [-0.812, 0.448]])
// the raised middle of the bonnet, and the softer line over the lamps
const dome = spline([[1, 0.385], [1.19, 0.38], [1.48, 0.371], [1.87, 0.352], [2.1, 0.33], [2.25, 0.305], [2.42, 0.275]])
const shoulder = spline([[1.1, 0.72], [1.31, 0.712], [1.66, 0.694], [1.92, 0.65], [2.18, 0.6], [2.3, 0.545]])
const wideArch = (z: number, edge: number, sill: number) => edge - tuck(z) - (arch(z) - sill) / LEAN

/** Creases and swellings that the stations are too coarse for: how far the skin stands out. */
function relief(x: number, y: number, z: number) {
  let d = 0
  if (z < 1.7 && z > -1.1) {
    // the falling line of this car, and the fold over the sill
    const e = y - fall(z)
    d += 0.021 * soft(-0.95, -0.4, z) * (1 - soft(1.3, 1.65, z)) * (e > 0 ? exp(-((e / 0.07) ** 2)) : exp(-((e / 0.021) ** 2)) - 0.35 * exp(-(((e + 0.075) / 0.045) ** 2)))
    const f = y - fold(z)
    d += 0.014 * soft(-0.62, -0.2, z) * (1 - soft(1.05, 1.25, z)) * (f > 0 ? exp(-((f / 0.08) ** 2)) : exp(-((f / 0.034) ** 2)))
  }
  if (x > 0.6) {
    const [a, b] = [hypot(z - FRONT, y - TYRE), hypot(z - REAR, y - TYRE)]
    d += 0.01 * (1 - soft(0.42, 0.62, a)) + 0.02 * (1 - soft(0.46, 0.7, b)) * (1 - soft(0.75, 0.95, y))
    d += 0.006 * (exp(-(((a - 0.397) / 0.02) ** 2)) + exp(-(((b - 0.397) / 0.02) ** 2)))
    for (const h of HANDLES) d -= 0.026 * max(0, 1 - ((z - h) / 0.118) ** 2 - ((y - 0.905) / 0.04) ** 2)
  }
  return d
}
const HANDLES = [0.082, -0.856]

/** Everything the car wears is cut out of this one skin: loose triangles, with 1 in `t` for what is above the belt. */
type Skin = { p: number[]; n: number[]; t: number[] }
export function skinOf(): Skin {
  const [COLS, SIDE, TOP] = [204, 54, 32]
  const at: Three[][] = []
  for (let i = 0; i <= COLS; i++) {
    const s = (i / COLS) * LONG
    const [x, z] = [planX(s), planZ(s)]
    const [tx, tz] = [planX(s + 1e-3) - planX(s - 1e-3), planZ(s + 1e-3) - planZ(s - 1e-3)]
    const [nx, nz] = i === 0 ? [0, 1] : i === COLS ? [0, -1] : [-tz / hypot(tx, tz), tx / hypot(tx, tz)]
    const rib = new THREE.CatmullRomCurve3(rows.map(([d, y]) => new THREE.Vector3(d(s), y(s))), false, 'centripetal')
    const col: Three[] = []
    for (let j = 0; j <= SIDE; j++) {
      const { x: d, y } = rib.getPoint(j / SIDE)
      const out = relief(x - nx * d, y, z - nz * d) - d
      col.push([max(0, x + nx * out), y, z + nz * out])
    }
    const [edge, sill, zz] = col[SIDE]
    const [mid, crown, side] = [deck(zz), roof(zz), max(0.05, wideArch(zz, edge, sill))]
    const [ridge, brow] = [dome(zz), shoulder(zz)]
    const height = (x: number) => {
      let y = mid - (mid - sill) * (x / max(edge, 1e-6)) ** 2.6
      // the raised middle of the bonnet
      if (zz > 0.9) y += (0.009 * (1 - soft(ridge - 0.006, ridge + 0.012, x)) + 0.007 * exp(-(((x - brow) / (x > brow ? 0.07 : 0.04)) ** 2)) * soft(2.3, 2.1, zz)) * (1 - soft(2.4, 2.44, zz))
      if (zz < 1.4 && zz > -2.35) {
        const lid = crown - (crown - arch(zz)) * (x / side) ** 2.4
        const pane = sill + (edge - tuck(zz) - x) * LEAN
        y = over(y, -over(-lid, -pane, 0.04), mix(0.012, 0.11, soft(-1.12, -1.6, zz)))
      }
      return y
    }
    // points sit closer together where the roof bends
    const STEPS = 220
    const line = Array.from({ length: STEPS + 1 }, (_, k): Two => [edge * (1 - k / STEPS), height(edge * (1 - k / STEPS))])
    line[0][1] = sill
    const way = [0]
    for (let k = 1; k <= STEPS; k++) {
      const [a, b, c] = [line[max(0, k - 2)], line[k - 1], line[k]]
      const bend = k > 1 ? abs(Math.atan2(c[1] - b[1], b[0] - c[0]) - Math.atan2(b[1] - a[1], a[0] - b[0])) : 0
      way.push(way[k - 1] + hypot(c[0] - b[0], c[1] - b[1]) + 0.16 * bend + 1e-9)
    }
    for (let j = 1, k = 1; j <= TOP; j++) {
      const goal = (way[STEPS] * j) / TOP
      while (k < STEPS && way[k] < goal) k++
      const w = min(1, (goal - way[k - 1]) / (way[k] - way[k - 1]))
      col.push([mix(line[k - 1][0], line[k][0], w), mix(line[k - 1][1], line[k][1], w), zz])
    }
    at.push(col)
  }
  const ROW = SIDE + TOP + 1
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(at.flat(2), 3))
  const index: number[] = []
  for (let i = 0; i < COLS; i++) for (let j = 0; j < ROW - 1; j++) {
    const [a, b] = [i * ROW + j, (i + 1) * ROW + j]
    index.push(a, b, a + 1, b, b + 1, a + 1)
  }
  g.setIndex(index)
  g.computeVertexNormals()
  const normal = g.attributes.normal.array
  const out: Skin = { p: [], n: [], t: [] }
  for (const i of index) {
    const p = at[Math.floor(i / ROW)][i % ROW]
    const flat = p[0] < 1e-4 ? hypot(normal[i * 3 + 1], normal[i * 3 + 2]) || 1 : 1
    out.p.push(...p)
    out.n.push(p[0] < 1e-4 ? 0 : normal[i * 3], normal[i * 3 + 1] / flat, normal[i * 3 + 2] / flat)
    out.t.push(i % ROW > SIDE ? 1 : 0)
  }
  return out
}

// ── cutting ──────────────────────────────────────────────────

type Field = (x: number, y: number, z: number, top: number) => number
type Edge = { p: Three; n: Three }[]
const none = (): Skin => ({ p: [], n: [], t: [] })

/** Cuts a skin where the field changes its sign: what is inside, what is left, and the edge between them. */
export function cut(skin: Skin, field: Field): [inside: Skin, rest: Skin, edge: Edge[]] {
  const [inside, rest] = [none(), none()]
  const edge: Edge[] = []
  const value = [0, 0, 0]
  for (let i = 0; i < skin.t.length; i += 3) {
    for (let k = 0; k < 3; k++) value[k] = field(skin.p[(i + k) * 3], skin.p[(i + k) * 3 + 1], skin.p[(i + k) * 3 + 2], skin.t[i + k])
    const deep = value.filter((v) => v > 0).length
    if (deep % 3 === 0) {
      const to = deep ? inside : rest
      for (let k = i * 3; k < i * 3 + 9; k++) {
        to.p.push(skin.p[k])
        to.n.push(skin.n[k])
      }
      to.t.push(skin.t[i], skin.t[i + 1], skin.t[i + 2])
      continue
    }
    const parts: number[][][] = [[], []]
    const line: Edge = []
    for (let k = 0; k < 3; k++) {
      const [a, b] = [i + k, i + ((k + 1) % 3)]
      const corner = (v: number) => [...skin.p.slice(v * 3, v * 3 + 3), ...skin.n.slice(v * 3, v * 3 + 3), skin.t[v]]
      const [from, to] = [corner(a), corner(b)]
      parts[value[k] > 0 ? 0 : 1].push(from)
      if (value[k] > 0 === value[(k + 1) % 3] > 0) continue
      const w = value[k] / (value[k] - value[(k + 1) % 3])
      const c = from.map((v, j) => mix(v, to[j], w))
      parts[0].push(c)
      parts[1].push(c)
      line[value[k] > 0 ? 0 : 1] = { p: c.slice(0, 3) as Three, n: c.slice(3, 6) as Three }
    }
    edge.push(line)
    parts.forEach((ring, k) => {
      const to = k ? rest : inside
      for (let j = 1; j < ring.length - 1; j++) for (const c of [ring[0], ring[j], ring[j + 1]]) {
        to.p.push(c[0], c[1], c[2])
        to.n.push(c[3], c[4], c[5])
        to.t.push(c[6])
      }
    })
  }
  return [inside, rest, edge]
}

/** Splits every triangle in four, for places where small things are cut out. */
function finer(skin: Skin): Skin {
  const out = none()
  for (let i = 0; i < skin.t.length; i += 3) {
    const v = [0, 1, 2].map((k) => [...skin.p.slice((i + k) * 3, (i + k) * 3 + 3), ...skin.n.slice((i + k) * 3, (i + k) * 3 + 3), skin.t[i]])
    const [a, b, c] = v
    const [d, e, f] = [[a, b], [b, c], [c, a]].map(([p, q]) => p.map((n, k) => (n + q[k]) / 2))
    for (const q of [a, d, f, d, b, e, f, e, c, d, e, f]) {
      out.p.push(q[0], q[1], q[2])
      out.n.push(q[3], q[4], q[5])
      out.t.push(q[6])
    }
  }
  return out
}

/** The line through the points, round except at the corners. */
function trace(points: Knot[], closed: boolean): Two[] {
  const first = max(0, points.findIndex((p) => p[2]))
  const ring = closed ? [...points.slice(first), ...points.slice(0, first), points[first]] : points
  const out: Two[] = []
  for (let a = 0; a < ring.length - 1; ) {
    let b = a + 1
    while (b < ring.length - 1 && !ring[b][2]) b++
    const bend = new THREE.CatmullRomCurve3(ring.slice(a, b + 1).map(([x, y]) => new THREE.Vector3(x, y)), false, 'centripetal')
    out.push(...bend.getPoints(b - a > 1 ? (b - a) * 7 : 1).slice(a ? 1 : 0).map(({ x, y }): Two => [x, y]))
    a = b
  }
  return out
}
/** How deep a place lies inside a closed outline; negative outside of it. */
function shape(points: Knot[]) {
  const p = trace(points, true)
  const [a0, a1, b0, b1] = [min(...p.map((v) => v[0])), max(...p.map((v) => v[0])), min(...p.map((v) => v[1])), max(...p.map((v) => v[1]))]
  return (a: number, b: number) => {
    if (a < a0 - 0.06 || a > a1 + 0.06 || b < b0 - 0.06 || b > b1 + 0.06) return -0.06
    let [near, inside] = [1, false]
    for (let i = 0; i < p.length - 1; i++) {
      const [[x, y], [u, v]] = [p[i], p[i + 1]]
      const [dx, dy] = [u - x, v - y]
      const w = max(0, min(1, ((a - x) * dx + (b - y) * dy) / (dx * dx + dy * dy || 1)))
      near = min(near, hypot(a - x - dx * w, b - y - dy * w))
      if (y > b !== v > b && a < x + ((b - y) / (v - y)) * dx) inside = !inside
    }
    return inside ? near : -near
  }
}

// outlines, read off the photographs: the nose by [x, y], the sides by [z, y], lamps by their way around the corner
const nose = (z: number) => z > 1.7
const tail = (z: number) => z < -1.6
const bend = (x: number, z: number) => x + 2.5 - abs(z)
const GRILLE: Knot[] = [[-0.3, 0.742, 1], [0, 0.742], [0.213, 0.732], [0.351, 0.72], [0.46, 0.711], [0.487, 0.7], [0.492, 0.687], [0.486, 0.668], [0.469, 0.631], [0.448, 0.584], [0.432, 0.554], [0.415, 0.54], [0.388, 0.531], [0.33, 0.526], [0.184, 0.515], [0.082, 0.506], [0, 0.502], [-0.3, 0.502, 1]]
const LOW: Knot[] = [[0.532, 0.278, 1], [0.407, 0.271], [0.3, 0.263], [0.2, 0.257], [0, 0.249], [-0.3, 0.249, 1]]
const MOUTH: Knot[] = [[-0.3, 0.42, 1], [0, 0.42], [0.2, 0.426], [0.42, 0.427, 1], [0.45, 0.417], [0.476, 0.377], [0.518, 0.301], ...LOW]
const LIP: Knot[] = [...LOW, [-0.3, 0.12, 1], [0.56, 0.12, 1], [0.56, 0.212, 1], [0.547, 0.25]]
const GILL: Knot[] = [[0.617, 0.366, 1], [0.825, 0.372], [1.03, 0.378], [1.29, 0.402, 1], [1.235, 0.355], [1.17, 0.311], [1.1, 0.296], [0.945, 0.288], [0.786, 0.28, 1], [0.7, 0.29]]
const STRIP: Knot[] = [[0.585, 0.372, 1], [0.578, 0.402, 1], [0.69, 0.408], [0.96, 0.416], [1.32, 0.435, 1], [1.302, 0.408, 1], [1.03, 0.385], [0.825, 0.379]]
const EYE: Knot[] = [[0.61, 0.56, 1], [0.714, 0.569], [0.86, 0.581], [1.01, 0.594], [1.14, 0.605], [1.249, 0.637], [1.339, 0.684], [1.405, 0.737], [1.446, 0.777, 1], [1.359, 0.796], [1.29, 0.8], [1.17, 0.788], [1.07, 0.771], [0.97, 0.756], [0.89, 0.739], [0.835, 0.722], [0.785, 0.694], [0.735, 0.66], [0.69, 0.622], [0.648, 0.588]]
const LAMP: Knot[] = [[0.552, 0.691, 1], [0.747, 0.694], [0.92, 0.7], [1.045, 0.708], [1.21, 0.735], [1.364, 0.797], [1.47, 0.857], [1.505, 0.892], [1.47, 0.909], [1.3, 0.908], [1.16, 0.904], [1.01, 0.887], [0.888, 0.867], [0.8, 0.842], [0.726, 0.806], [0.637, 0.742]]
const PIPES: Knot[] = [[0.432, 0.394, 1], [0.57, 0.387], [0.69, 0.366, 1], [0.708, 0.335], [0.695, 0.24, 1], [0.436, 0.24, 1]]
const SKIRT: Knot[] = [[-0.3, 0.455, 1], [0.05, 0.455], [0.376, 0.446], [0.6, 0.434], [0.78, 0.42], [0.88, 0.404], [0.965, 0.372], [1.095, 0.304], [1.17, 0.25, 1], [1.17, 0.15, 1], [-0.3, 0.15, 1]]
const RECESS: Knot[] = [[-0.3, 0.9, 1], [0.418, 0.9, 1], [0.385, 0.839], [0.357, 0.79], [0.324, 0.742], [0.287, 0.707], [0.25, 0.688], [0.19, 0.681], [0, 0.676], [-0.3, 0.676, 1]]
const PANES: Knot[] = [[0.975, 0.95, 1], [0.661, 0.971], [0.287, 0.991], [-0.151, 1.01], [-0.485, 1.013], [-0.896, 1.006], [-1.223, 0.997, 1], [-1.081, 1.127], [-0.915, 1.216], [-0.708, 1.286], [-0.505, 1.327], [-0.304, 1.343], [-0.105, 1.339], [0.091, 1.32], [0.285, 1.284], [0.476, 1.227], [0.664, 1.141], [0.847, 1.032]]

// ── what the parts are painted with ──────────────────────────

/** A picture drawn in metres; `k` pixels each. */
function drawn(w: number, h: number, k: number, paint: (c: CanvasRenderingContext2D) => void, repeat = false) {
  const canvas = Object.assign(document.createElement('canvas'), { width: Math.round(w * k), height: Math.round(h * k) })
  const c = canvas.getContext('2d')!
  c.setTransform(k, 0, 0, -k, 0, canvas.height)
  paint(c)
  const map = new THREE.CanvasTexture(canvas)
  map.colorSpace = THREE.SRGBColorSpace
  map.anisotropy = 8
  if (repeat) map.wrapS = map.wrapT = THREE.RepeatWrapping
  return map
}
function path(c: CanvasRenderingContext2D, points: Knot[], closed = true) {
  c.beginPath()
  trace(points, closed).forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)))
  if (closed) c.closePath()
}
const EYES = { a: 0.59, b: 0.545, w: 0.88, h: 0.27 }
const TAILS = { a: 0.53, b: 0.675, w: 1.0, h: 0.25 }

/** The bottom of a headlamp, under its glass: two rows of light and the hollows the projectors sit in. */
const headlamp = (lit: boolean) => drawn(EYES.w, EYES.h, 1400, (c) => {
  c.fillStyle = '#000'
  c.fillRect(0, 0, 1, 1)
  c.translate(-EYES.a, -EYES.b)
  const upper: Knot[] = [[1.29, 0.742], [1.14, 0.737], [1.02, 0.731], [0.95, 0.727], [0.89, 0.718]]
  const lower: Knot[] = [[1.335, 0.757], [1.29, 0.712], [1.24, 0.682], [1.16, 0.673], [1, 0.663], [0.85, 0.652], [0.735, 0.641]]
  const line = (row: Knot[], color: string, width: number, dash: number[] = []) => {
    path(c, row, false)
    c.setLineDash(dash)
    c.strokeStyle = color
    c.lineWidth = width
    c.stroke()
    c.setLineDash([])
  }
  if (!lit) {
    const base = c.createLinearGradient(0, 0.56, 0, 0.8)
    base.addColorStop(0, '#050609')
    base.addColorStop(0.3, '#0b0d12')
    base.addColorStop(0.45, '#20252e')
    base.addColorStop(0.75, '#171a21')
    base.addColorStop(1, '#3a4250')
    c.fillStyle = base
    c.fillRect(0, 0, 2, 2)
    // reflectors stand upright under the lower row and between the projectors
    for (let i = 0; i < 74; i++) {
      const x = 0.74 + i * 0.0072
      const low = 0.612 + (x - 0.74) * 0.05
      c.fillStyle = i % 2 ? '#08090c' : '#262b34'
      c.fillRect(x, low, 0.0036, 0.022)
    }
    for (let i = 0; i < 34; i++) {
      c.fillStyle = i % 3 ? '#1a1e26' : i % 2 ? '#d6dce6' : '#7d8796'
      c.fillRect(0.83 + i * 0.0034, 0.675 + i * 0.0002, 0.0022, 0.036)
    }
    // two rows of dark orange diodes
    for (let i = 0; i < 20; i++) for (const [y, w] of [[0.7455, 0], [0.7625, 0.036]]) {
      c.fillStyle = i % 2 ? '#5d3320' : '#8a4a28'
      c.fillRect(0.985 + w + i * 0.0125, y + i * 0.0002, 0.0075, 0.0085)
    }
    // the hollows
    for (const [x, y, w, h] of [[1.012, 0.7025, 0.082, 0.0245], [1.18, 0.7045, 0.066, 0.0215]]) {
      c.beginPath()
      c.roundRect(x - w, y - h, 2 * w, 2 * h, 0.018)
      c.fillStyle = '#05060a'
      c.fill()
    }
    line([[1.361, 0.787], [1.156, 0.7735], [1.064, 0.7565], [0.966, 0.7395], [0.874, 0.7195]], '#8b95a4', 0.0035)
    line(upper, '#3c434e', 0.0165)
    line(lower, '#4d5561', 0.021)
    line(lower, '#a9b1bd', 0.018, [0.0024, 0.0042])
    line([[0.64, 0.578], [0.8, 0.597], [1, 0.611], [1.2, 0.63]], '#2b3038', 0.004)
  }
  line(upper, lit ? '#4c5564' : '#c9d0da', 0.0085, [0.008, 0.0075])
  line(lower, lit ? '#9fb0cc' : '#e4e8ee', 0.0062)
})
/** The bottom of a tail lamp: red bands of light around a clear window. */
const taillamp = (lit: boolean) => drawn(TAILS.w, TAILS.h, 1100, (c) => {
  c.fillStyle = lit ? '#1c0002' : '#64030d'
  c.fillRect(0, 0, 2, 1)
  c.translate(-TAILS.a, -TAILS.b)
  const bands: Knot[][] = [
    [[0.585, 0.7], [0.69, 0.75], [0.745, 0.784], [0.8, 0.809], [0.87, 0.831], [0.96, 0.852], [1.1, 0.873], [1.25, 0.886], [1.42, 0.889]],
    [[0.585, 0.7055], [0.75, 0.709], [0.9, 0.714], [1.05, 0.724], [1.2, 0.756], [1.33, 0.808], [1.44, 0.872]],
  ]
  const band = (row: Knot[], color: string, width: number, dash: number[] = []) => {
    path(c, row, false)
    c.setLineDash(dash)
    c.strokeStyle = color
    c.lineWidth = width
    c.stroke()
    c.setLineDash([])
  }
  for (const row of bands) {
    band(row, lit ? '#b00012' : '#a30515', 0.03)
    band(row, lit ? '#ff1426' : '#cf1021', 0.013)
    if (!lit) band(row, 'rgba(120, 0, 12, .35)', 0.03, [0.0012, 0.006])
  }
  const window_: Knot[] = [[0.728, 0.7365, 1], [0.837, 0.782], [0.95, 0.82], [1.1, 0.845], [1.24, 0.856, 1], [1.19, 0.803], [1.06, 0.757], [0.9, 0.744]]
  path(c, window_)
  c.strokeStyle = lit ? '#120001' : '#4d030b'
  c.lineWidth = 0.018
  c.stroke()
  const clear = c.createLinearGradient(0.74, 0, 1.24, 0)
  for (const [k, color] of [[0, '#8f949d'], [0.35, '#d9dce1'], [0.65, '#f1f3f6'], [1, '#a4a9b2']] as const) clear.addColorStop(k, color)
  c.fillStyle = lit ? '#0c0c0d' : clear
  c.fill()
  if (lit) return
  c.save()
  c.clip()
  for (let i = 0; i < 60; i++) {
    c.fillStyle = i % 2 ? 'rgba(90, 96, 108, .5)' : 'rgba(255, 255, 255, .35)'
    c.fillRect(0.72 + i * 0.009, 0.7, 0.0045, 0.17)
  }
  c.restore()
})
/** Waved wires, as in the grille and the intakes. */
const net = () => drawn(0.05, 0.026, 2600, (c) => {
  c.fillStyle = '#040405'
  c.fillRect(0, 0, 1, 1)
  for (const [w, color] of [[0.0046, '#101114'], [0.0018, '#4c4f56']] as const) {
    c.strokeStyle = color
    c.lineWidth = w
    for (const up of [1, -1]) for (const x of [-0.05, 0, 0.05]) {
      c.beginPath()
      for (let i = 0; i <= 20; i++) c.lineTo(x + i * 0.005, 0.013 + up * 0.013 * cos((i / 10) * PI))
      c.stroke()
    }
  }
}, true)

const words = (text: string, w: number, h: number, color: string, back = '', slant = 0) => drawn(w, h, 1024 / w, (c) => {
  if (back) {
    c.fillStyle = back
    c.fillRect(0, 0, w, h)
    c.fillStyle = '#1b3fa0'
    c.fillRect(0, 0, w * 0.075, h)
  }
  c.scale(1, -1)
  c.translate(0, -h)
  // three bars in front of AMG, as on its badge
  const bars = text === 'AMG' ? 0.31 : 0
  c.fillStyle = color
  for (let i = 0; i < (bars ? 4 : 0); i++) {
    c.beginPath()
    const x = w * (0.01 + i * 0.068)
    c.moveTo(x, h * 0.86)
    c.lineTo(x + w * 0.045, h * 0.86)
    c.lineTo(x + w * 0.1, h * 0.16)
    c.lineTo(x + w * 0.055, h * 0.16)
    c.fill()
  }
  c.scale(h / 100, h / 100)
  c.transform(1, 0, slant, 1, 0, 0)
  c.font = `${back ? 700 : 800} 92px "Arial", "Helvetica Neue", sans-serif`
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  const [x, y, wide] = [(w * (1 + bars + (back ? 0.07 : 0))) / 2 / (h / 100) - slant * 52, 54, ((w * (0.94 - bars - (back ? 0.1 : 0))) / h) * 100]
  if (!back) {
    c.translate(x, 0)
    c.scale(wide / c.measureText(text).width, 1)
    c.translate(-x, 0)
    c.fillStyle = '#1d1f24'
    c.fillText(text, x + 3, y + 5)
    c.fillStyle = color
  }
  c.fillText(text, x, y, back ? wide : undefined)
})

const metal = (color: string, roughness: number, metalness = 1) => new THREE.MeshStandardMaterial({ color, metalness, roughness })
const plain = (color: string, roughness = 0.6) => new THREE.MeshStandardMaterial({ color, roughness })
const box = (w: number, h: number, d: number, r = 0.02) => new RoundedBoxGeometry(w, h, d, 2, min(r, w / 2, h / 2, d / 2))

/** What the car mirrors: open sky, a dark line of trees around it, and the ground. */
export function outdoors(renderer: THREE.WebGLRenderer) {
  const g = new THREE.SphereGeometry(10, 96, 128)
  const { array } = g.attributes.position
  const color: number[] = []
  for (let i = 0; i < array.length; i += 3) {
    const [h, a] = [array[i + 1] / 10, Math.atan2(array[i], array[i + 2])]
    const trees = 0.06 + 0.03 * sin(a * 3 + 1) + 0.02 * sin(a * 7) + 0.012 * sin(a * 17)
    const cloud = max(0, sin(a * 2 + h * 5) * sin(a * 5 - h * 9 + 2)) * soft(0.1, 0.4, h) * soft(1, 0.7, h)
    const sky = [[1.6, 0.85], [1.6, 0.95], [1.62, 1.12]].map(([a, b]) => mix(a, b, soft(0.08, 0.9, h))).map((v) => mix(v, 2, cloud))
    const ground = [0.3, 0.3, 0.31].map((v) => v * mix(1, 0.6, soft(-0.1, -0.7, h)))
    const [low, high] = [soft(-0.03, 0.01, h), soft(trees - 0.02, trees + 0.02, h)]
    color.push(...[0.06, 0.08, 0.06].map((v, k) => mix(mix(ground[k], v, low), sky[k], high)))
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(color, 3))
  const world = new THREE.Scene()
  world.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })))
  return new THREE.PMREMGenerator(renderer).fromScene(world).texture
}

export function cls63(sky: THREE.Texture) {
  const body = new THREE.Group()
  const car = new THREE.Group()
  car.scale.setScalar(1.14) // people here are a little larger than life
  body.add(car)
  const fixed = new THREE.Group()
  car.add(fixed)
  const put = (parent: THREE.Object3D, g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0) => {
    const mesh = new THREE.Mesh(g, m)
    mesh.position.set(x, y, z)
    mesh.castShadow = true
    parent.add(mesh)
    return mesh
  }

  const paint = new THREE.MeshPhysicalMaterial({ metalness: 0.5, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.03, side: THREE.DoubleSide })
  // whatever shows of the inside of the shell is dark
  paint.onBeforeCompile = (s) => (s.fragmentShader = s.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\nif (!gl_FrontFacing) { diffuseColor.rgb = vec3(.012); }'))
  paint.vertexColors = true
  const trim = paint.clone() // the same colour for parts that are not cut out of the shell
  trim.vertexColors = false
  const chrome = metal('#eceff4', 0.1)
  const satin = metal('#5d6066', 0.26)
  const black = plain('#0b0b0e', 0.5)
  black.side = THREE.DoubleSide
  const gloss = new THREE.MeshPhysicalMaterial({ color: '#07070a', roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.04 })
  const gap = new THREE.MeshStandardMaterial({ color: '#47484e', roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 })
  const cloth = plain('#1b1c22', 0.8)
  const rubber = plain('#0e0e10', 0.95)
  rubber.side = THREE.DoubleSide
  const wire = new THREE.MeshStandardMaterial({ map: net(), roughness: 0.75, side: THREE.DoubleSide })
  // lamps, each with its brightness by day and by night
  const lights: [m: THREE.MeshStandardMaterial, day: number, night: number][] = []
  const lens = (draw: (lit: boolean) => THREE.Texture, day: number, night: number) => {
    const m = new THREE.MeshStandardMaterial({ map: draw(false), emissiveMap: draw(true), emissive: '#ffffff', roughness: 0.6 })
    lights.push([m, day, night])
    return m
  }
  const glass = new THREE.MeshPhysicalMaterial({ color: '#06080b', roughness: 0.03, clearcoat: 1, transparent: true, opacity: 0.82 })

  /** Turns a piece of the right half into a mesh of both halves. */
  function wear(skin: Skin, m: THREE.Material, uv: (x: number, y: number, z: number) => Two = () => [0, 0], push = 0, both = true, dim: (x: number, y: number) => number = () => 1) {
    const [p, n, t, tone]: number[][] = [[], [], [], []]
    for (const side of both ? [1, -1] : [1]) for (let i = 0; i < skin.t.length; i++) {
      const k = side > 0 ? i : i - (i % 3) + (2 - (i % 3))
      const [x, y, z, a, b, c] = [...skin.p.slice(k * 3, k * 3 + 3), ...skin.n.slice(k * 3, k * 3 + 3)]
      p.push(side * (x + a * push), y + b * push, z + c * push)
      n.push(side * a, b, c)
      t.push(...uv(x, y, z))
      const lit = (0.5 + 0.5 * soft(0.16, 0.5, y)) * (1 + 0.45 * min(0, b)) * dim(x, y)
      tone.push(lit, lit, lit)
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3))
    g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3))
    g.setAttribute('uv', new THREE.Float32BufferAttribute(t, 2))
    if (m === paint) g.setAttribute('color', new THREE.Float32BufferAttribute(tone, 3))
    return put(fixed, mergeVertices(g, 1e-4), m)
  }
  /** Walls from the edge of an opening to `deep` inside of it. */
  function reveal(edges: Edge[], m: THREE.Material, deep: (e: Edge[number]) => Three) {
    const out = none()
    for (const [a, b] of edges) {
      const [c, d] = [a, b].map((e) => deep(e).map((v, i) => e.p[i] + v) as Three)
      const flat = new THREE.Vector3().subVectors(new THREE.Vector3(...b.p), new THREE.Vector3(...a.p)).cross(new THREE.Vector3(...deep(a))).normalize().toArray()
      for (const q of [a.p, b.p, c, b.p, d, c]) {
        out.p.push(...q)
        out.n.push(...flat)
        out.t.push(0)
      }
    }
    wear(out, m)
  }

  // ── the shell and all that is cut out of it ────────────────

  const whole = skinOf()
  let shell = whole
  const take = (field: Field) => {
    const [inside, rest, edge] = cut(shell, field)
    shell = rest
    return { inside, edge }
  }
  const inward = (d: number) => ({ n }: Edge[number]): Three => [-n[0] * d, -n[1] * d, -n[2] * d]

  const [strip, gill] = [shape(STRIP), shape(GILL)]
  const wing = (within: typeof strip): Field => (x, y, z, top) => (nose(z) && !top ? within(bend(x, z), y) : -1)
  const small = finer(take((x, y, z, top) => max(wing(strip)(x, y, z, top), wing(gill)(x, y, z, top)) + 0.012).inside)
  for (const k of ['p', 'n', 't'] as const) for (const v of small[k]) shell[k].push(v)

  for (const c of [FRONT, REAR]) {
    const { edge } = take((x, y, z, top) => (top || x < 0.5 ? -1 : ARCH - hypot(z - c, y - TYRE)))
    for (const side of [1, -1]) put(fixed, new THREE.CircleGeometry(ARCH + 0.01, 24, -0.15, PI + 0.3).rotateY((side * PI) / 2), rubber, side * 0.62, TYRE, c)
    reveal(edge, paint, () => [-0.012, 0, 0])
    reveal(edge.map((e) => e.map(({ p, n }) => ({ p: [p[0] - 0.012, p[1], p[2]] as Three, n }))), rubber, () => [-0.3, 0, 0])
  }
  // openings of the nose, with the net set back in them
  for (const [points, deep] of [[GRILLE, 0.045], [MOUTH, 0.07], [GILL, 0.05]] as const) {
    const within = shape(points)
    const { inside, edge } = take(points === GILL ? wing(gill) : (x, y, z, top) => (nose(z) && !top ? within(x, y) : -1))
    wear(inside, wire, (x, y, z) => [(points === GILL ? bend(x, z) / 1.3 : x) / 0.056, y / (points === GRILLE ? 0.027 : 0.033)], -deep)
    reveal(edge, points === GILL ? paint : black, inward(deep))
  }
  // lamps are bowls with a clear cover: the cover adds nothing but what it mirrors
  const cover = new THREE.MeshStandardMaterial({ color: '#000', roughness: 0.03, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })
  const lamps: [Knot[], (z: number) => boolean, THREE.Material, typeof EYES, number][] = [
    [EYE, nose, lens(headlamp, 0.8, 6), EYES, 0.026],
    [LAMP, tail, lens(taillamp, 0.22, 1.3), TAILS, 0.01],
  ]
  for (const [points, zone, m, { a, b, w, h }, deep] of lamps) {
    const within = shape(points)
    const [face, seal, rim] = cut(take((x, y, z, top) => (zone(z) && !top ? within(bend(x, z), y) + 0.002 : -1)).inside, (x, y, z) => within(bend(x, z), y) - 0.0025)
    wear(face, m, (x, y, z) => [(bend(x, z) - a) / w, (y - b) / h], -deep)
    reveal(rim, black, inward(deep))
    wear(face, cover).renderOrder = 1
    wear(seal, black)
  }
  const [diodes, frame] = cut(take((x, y, z, top) => wing(strip)(x, y, z, top) + 0.004).inside, (x, y, z, top) => wing(strip)(x, y, z, top) - 0.0025)
  wear(frame, chrome, undefined, 0.002)
  const row = new THREE.MeshPhysicalMaterial({ clearcoat: 1, roughness: 0.2, emissive: '#dfe9ff', map: drawn(0.12, 0.03, 1400, (c) => {
    c.fillStyle = '#2a2e35'
    c.fillRect(0, 0, 1, 1)
    c.fillStyle = '#9aa2ae'
    c.fillRect(0.005, 0.005, 0.11, 0.019)
    for (let i = 0; i < 10; i++) {
      c.fillStyle = i % 2 ? '#d9dee6' : '#6d7581'
      c.fillRect(0.007 + i * 0.0108, 0.008, 0.0075, 0.013)
    }
  }, true) })
  lights.push([row, 0.22, 1.6])
  wear(diodes, row, (x, y, z) => [(bend(x, z) - 0.585) / 0.142, (y - 0.372 - (bend(x, z) - 0.585) * 0.052) / 0.03])
  // the number plate sits in a deep recess of the boot
  const hollow = shape(RECESS)
  const recess = take((x, y, z, top) => (z < -2.1 && !top ? hollow(x, y) : -1))
  const sink = ([x, y, z]: Three): Three => [x * 0.87, 0.79 + (y - 0.79) * 0.87, z + 0.034]
  const floor = recess.inside
  for (let i = 0; i < floor.p.length; i += 3) floor.p.splice(i, 3, ...sink(floor.p.slice(i, i + 3) as Three))
  wear(floor, paint, undefined, 0, true, (_, y) => 0.6 + 0.4 * soft(0.88, 0.76, y))
  reveal(recess.edge, paint, ({ p }) => sink(p).map((v, i) => v - p[i]) as Three)
  const pipes = shape(PIPES)
  reveal(take((x, y, z, top) => (z < -2 && !top ? pipes(x, y) : -1)).edge, black, () => [0, 0, 0.16])
  const skirt = shape(SKIRT)
  wear(take((x, y, z, top) => (tail(z) && !top ? skirt(bend(x, z), y) : -1)).inside, black)
  const lipOf = shape(LIP)
  wear(take((x, y, z, top) => (nose(z) && !top ? lipOf(x, y) + 0.003 : -1)).inside, rubber)

  // windows: a thin bright frame, dark posts, glass
  const panes = shape(PANES)
  const side: Field = (x, y, z, top) => (x > 0.6 && y > 0.9 ? panes(z, y) - 0.014 : -1)
  const [holes, rail] = cut(take((x, y, z, top) => side(x, y, z, top) + 0.014).inside, side)
  wear(rail, chrome, undefined, 0.003)
  const [posts, sides] = cut(holes, (_, y, z) => max(0.0735 - (y - 1.02) * 0.075 - abs(z + 0.1555 + (y - 1.02) * 0.174), 0.0145 - abs(z + 0.87 + (y - 1.03) * 0.14)))
  wear(posts, gloss)
  // the glass of front and back, by where it ends at each x
  const foot = (x: number) => 1.21 - 0.46 * x * x
  const screen: Field = (x, _, z, top) => (top ? min(0.59 + (z - 0.35) * 0.195 - x, z - 0.54 + 0.55 * x * x, foot(x) - z) : -1)
  const back: Field = (x, _, z, top) => (top ? min(0.598 - (z + 0.98) * 0.078 - x, -1.17 + 0.45 * x * x - z, z + 1.945 - 0.42 * x * x - 0.25 * x ** 4) : -1)
  const [front, frit] = cut(take(screen).inside, (x, y, z, t) => screen(x, y, z, t) - 0.022)
  const [rear, band] = cut(take(back).inside, (x, y, z, t) => back(x, y, z, t) - 0.022)
  wear(frit, gloss)
  wear(band, gloss)
  // wipers rest in a dark well behind the bonnet
  wear(take((x, _, z, top) => (top ? min(foot(x) + 0.03 - z, z - foot(x) + 0.02, 0.76 - x) : -1)).inside, black)
  const clear = wear({ p: [...sides.p, ...front.p, ...rear.p], n: [...sides.n, ...front.n, ...rear.n], t: [...sides.t, ...front.t, ...rear.t] }, glass)
  clear.castShadow = false
  clear.renderOrder = 2
  wear(shell, paint)

  // ── lines and fittings that lie on the skin ────────────────

  /** Finds the place on the skin that is seen at (a, b) from one side. */
  function look(view: (x: number, y: number, z: number) => Two, zone: Field) {
    const seen: number[][] = []
    for (let i = 0; i < whole.t.length; i += 3) {
      const v = [0, 1, 2].map((k) => whole.p.slice((i + k) * 3, (i + k) * 3 + 3) as Three)
      if (zone(...v[0], whole.t[i]) > 0) seen.push([i, ...v.flatMap((q) => view(...q))])
    }
    return (a: number, b: number): Edge[number] | undefined => {
      for (const [i, x0, y0, x1, y1, x2, y2] of seen) {
        const area = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0)
        const [v, w] = [((a - x0) * (y2 - y0) - (x2 - x0) * (b - y0)) / area, ((x1 - x0) * (b - y0) - (a - x0) * (y1 - y0)) / area]
        if (!(v >= -1e-4 && w >= -1e-4 && v + w <= 1.0001)) continue
        const blend = (from: number[]) => [0, 1, 2].map((k) => from[i * 3 + k] * (1 - v - w) + from[i * 3 + 3 + k] * v + from[i * 3 + 6 + k] * w) as Three
        return { p: blend(whole.p), n: blend(whole.n) }
      }
    }
  }
  const ahead = look((x, y) => [x, y], (_, y, z, top) => (z > 1.9 && !(top && y > 0.85) ? 1 : -1))
  const behind = look((x, y) => [x, y], (_x, _y, z, top) => (z < -2 && !top ? 1 : -1))
  const beside = look((_, y, z) => [z, y], (x, _y, z) => (x > 0.55 && z < 2.1 && z > -2.2 ? 1 : -1))
  const above = look((x, _, z) => [x, z], (_x, y, _z, top) => (top || y > 0.8 ? 1 : -1))
  const corner = look((x, y, z) => [bend(x, z), y], (_x, _y, z, top) => (nose(z) && !top ? 1 : -1))
  type Look = typeof ahead
  const follow = (from: Look, points: Knot[], closed = false) => {
    const line = trace(points, closed)
    // no step longer than the skin is fine
    return line.flatMap(([a, b], i) => {
      if (!i) return [from(a, b)]
      const [c, d] = line[i - 1]
      const n = Math.ceil(hypot(a - c, b - d) / 0.03)
      return Array.from({ length: n }, (_, k) => from(mix(c, a, (k + 1) / n), mix(d, b, (k + 1) / n)))
    }).filter((e) => !!e)
  }
  /** Runs a section of [across, off the skin] points along a line on the skin. */
  function run(line: Edge, section: Two[], m: THREE.Material, both = true) {
    const out = none()
    const ribs = line.map(({ p, n }, i) => {
      const [a, b] = [line[max(0, i - 1)].p, line[min(line.length - 1, i + 1)].p]
      const up = new THREE.Vector3(...n)
      const across = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).cross(up).normalize()
      const rib = section.map(([s, h]) => new THREE.Vector3(...p).addScaledVector(across, s).addScaledVector(up, h))
      // both halves meet in the middle
      if (p[0] < 1e-4) for (const v of rib) v.x = 0
      return rib
    })
    const [e, f, g] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]
    for (let i = 0; i < ribs.length - 1; i++) for (let k = 0; k < section.length - 1; k++) {
      const [a, b, c, d] = [ribs[i][k], ribs[i][k + 1], ribs[i + 1][k], ribs[i + 1][k + 1]]
      g.crossVectors(e.subVectors(c, a), f.subVectors(b, a)).normalize()
      for (const q of [a, c, b, c, d, b]) {
        out.p.push(q.x, q.y, q.z)
        out.n.push(g.x, g.y, g.z)
        out.t.push(0)
      }
    }
    return wear(out, m, undefined, 0, both)
  }
  const SEAM: Two[] = [[0.0023, 0.0012], [-0.0023, 0.0012]]
  const FINE: Two[] = [[0.0011, 0.0012], [-0.0011, 0.0012]]
  const seam = (from: Look, points: Knot[], both = true) => run(follow(from, points), SEAM, gap, both)
  /** What is on the right side of the car only. */
  const right = (line: Edge) => line.map(({ p, n }): Edge[number] => ({ p: [-p[0], p[1], p[2]], n: [-n[0], n[1], n[2]] }))
  // doors
  seam(beside, [[0.982, 0.944], [0.998, 0.832], [1.015, 0.644], [1.018, 0.396], [0.985, 0.304]])
  seam(beside, [[-0.15, 0.998], [-0.114, 0.852], [-0.094, 0.668], [-0.081, 0.421], [-0.082, 0.319]])
  seam(beside, [[-1.215, 0.986], [-1.24, 0.925], [-1.176, 0.843], [-1.067, 0.75], [-0.953, 0.652], [-0.856, 0.543], [-0.795, 0.43], [-0.75, 0.356], [-0.685, 0.322]])
  seam(beside, [[0.985, 0.304], [0.4, 0.314], [-0.2, 0.32], [-0.685, 0.322]])
  // bonnet, boot, bumpers
  seam(ahead, [[0, 0.8155], [0.193, 0.807], [0.261, 0.801], [0.279, 0.795], [0.389, 0.785], [0.479, 0.776], [0.568, 0.765], [0.587, 0.75], [0.598, 0.736], [0.616, 0.728]])
  seam(above, [[0.804, 2.008], [0.812, 1.907], [0.826, 1.755], [0.838, 1.569], [0.836, 1.389], [0.818, 1.209], [0.806, 1.079], [0.77, 1.02]])
  seam(above, [[0.652, -1.72], [0.655, -1.86], [0.645, -2.0], [0.624, -2.13]])
  seam(behind, [[0.612, 0.932], [0.608, 0.915], [0.595, 0.885], [0.584, 0.855]])
  seam(behind, [[0.392, 0.692], [0.372, 0.676], [0.345, 0.665], [0.28, 0.659], [0.173, 0.656], [0, 0.656]])
  seam(beside, [[-1.43, 0.665], [-1.676, 0.674], [-1.876, 0.695], [-1.983, 0.718]])
  seam(beside, [[1.927, 0.772], [1.839, 0.739], [1.77, 0.692]])
  run(follow(ahead, [[0.781, 0.578], [0.678, 0.57], [0.668, 0.552], [0.664, 0.525], [0.676, 0.516], [0.757, 0.524], [0.771, 0.536], [0.781, 0.578]]), FINE, gap)
  // the covers of the towing eyes and the filler cap are on the right only
  for (const [from, points] of [
    [ahead, [[0.432, 0.552], [0.47, 0.519], [0.492, 0.493], [0.515, 0.457], [0.531, 0.428], [0.526, 0.416], [0.478, 0.413]]],
    [ahead, [[0.332, 0.514], [0.358, 0.478], [0.387, 0.429]]],
    [behind, [[0.479, 0.478, 1], [0.551, 0.474, 1], [0.555, 0.437, 1], [0.481, 0.441, 1], [0.479, 0.478, 1]]],
    [beside, [[-1.3, 1], [-1.5, 0.998], [-1.555, 0.975], [-1.565, 0.93], [-1.53, 0.888], [-1.46, 0.879], [-1.385, 0.882], [-1.35, 0.91], [-1.31, 0.965], [-1.3, 1]]],
  ] as [Look, Knot[]][]) run(right(follow(from, points)), from === beside ? SEAM : FINE, gap, false)

  /** A round bar along a line on the skin. */
  const rope = (line: Edge, r: number, m: THREE.Material, lift = 0) => {
    for (const side of [1, -1]) {
      const way = new THREE.CatmullRomCurve3(line.map(({ p, n }) => new THREE.Vector3(side * (p[0] + n[0] * lift), p[1] + n[1] * lift, p[2] + n[2] * lift)))
      put(fixed, new THREE.TubeGeometry(way, line.length * 2, r, 8), m)
    }
  }
  rope(follow(ahead, GRILLE.slice(1, -1)), 0.0088, chrome, 0.002)
  rope(follow(ahead, LOW.slice(0, -1)), 0.003, satin)
  // blades beside the star
  run(follow(ahead, [[0.085, 0.611], [0.25, 0.614], [0.456, 0.625]]), [[-0.018, -0.034], [-0.016, -0.006], [0.004, 0.002], [0.015, -0.007], [0.018, -0.034]].reverse() as Two[], chrome)
  // the bright bar over the number plate, and the lip on the boot
  run(follow(behind, [[0, 0.902], [0.3, 0.896], [0.589, 0.879]]), [[-0.0135, 0], [-0.011, 0.01], [0.009, 0.013], [0.0135, 0]].reverse() as Two[], chrome)
  const lip = follow(above, [[0, -2.262], [0.2, -2.245], [0.406, -2.195], [0.52, -2.158], [0.628, -2.115]])
  run(lip.map(({ p }) => ({ p, n: [0, 1, 0] })), [[0.055, 0.001], [-0.008, 0.015], [-0.022, 0.01], [-0.012, -0.02]], gloss)

  const place = (g: THREE.BufferGeometry, m: THREE.Material, at: Edge[number] | undefined, off: number, side = 1) => {
    if (!at) return
    const { p, n } = at
    const mesh = put(fixed, g, m, side * (p[0] + n[0] * off), p[1] + n[1] * off, p[2] + n[2] * off)
    mesh.lookAt(side * (p[0] + n[0]), p[1] + n[1], p[2] + n[2])
    return mesh
  }
  // projectors behind the glass, which look ahead and not along the skin
  for (const side of [1, -1]) for (const [b, y, r, wide] of [[1.012, 0.7025, 0.0205, 1.5], [1.18, 0.7045, 0.0175, 1.4]]) {
    const at = corner(b, y)
    if (!at) continue
    const [x, h, z] = at.p.map((v, i) => v - at.n[i] * 0.02)
    put(fixed, new THREE.TorusGeometry(r, 0.0021, 8, 28).scale(wide, 1, 1).rotateY(side * 0.35), chrome, side * x, h, z)
    put(fixed, new THREE.SphereGeometry(r * 0.82, 20, 14).scale(wide * 0.95, 1, 0.6).rotateY(side * 0.35), gloss, side * x, h, z - 0.004)
  }
  const star = (r: number, at: Edge[number] | undefined, off: number, upright = false) => {
    if (!at) return
    const s = new THREE.Group()
    const { p, n } = at
    s.position.set(0, p[1] + n[1] * off, p[2] + n[2] * off)
    fixed.add(s)
    s.lookAt(0, s.position.y + (upright ? 0 : n[1]), s.position.z + n[2])
    put(s, new THREE.TorusGeometry(r, r * 0.1, 10, 44), chrome)
    for (let i = 0; i < 3; i++) put(s, new THREE.ConeGeometry(r * 0.2, r * 0.98, 4).translate(0, r * 0.49, 0).scale(1, 1, 0.55).rotateZ((i * 2 * PI) / 3), chrome)
    return s
  }
  const big = star(0.0975, ahead(0, 0.619), 0.01, true)
  if (big) {
    const plate = new THREE.CircleGeometry(0.0975, 32)
    for (let i = 0, { array } = plate.attributes.uv; i < array.length; i++) array[i] *= i % 2 ? 9 : 4.5
    put(big, plate, wire, 0, 0, -0.012)
  }
  star(0.0405, behind(0, 0.957), 0.006)
  place(new THREE.CylinderGeometry(0.024, 0.024, 0.004, 24).rotateX(PI / 2), chrome, ahead(0, 0.793), 0.002)
  place(new THREE.CylinderGeometry(0.0175, 0.0175, 0.004, 24).rotateX(PI / 2), metal('#1b2a45', 0.35), ahead(0, 0.793), 0.0035)
  for (const side of [1, -1]) {
    for (const [from, a, b] of [[behind, 0.312, 0.557], [behind, 0.658, 0.546], [ahead, 0.723, 0.436]] as const) place(new THREE.TorusGeometry(0.0105, 0.0008, 4, 18), gap, from(a, b), 0.001, side)
    // handles over their hollows
    for (const z of HANDLES) {
      const at = beside(z, 0.905)
      if (!at) continue
      const x = side * (at.p[0] + 0.019)
      put(fixed, new THREE.CapsuleGeometry(0.0155, 0.195, 4, 10).rotateX(PI / 2).scale(0.8, 1, 1), trim, x, 0.905, z)
      put(fixed, box(0.006, 0.007, 0.19, 0.003), chrome, x + side * 0.0102, 0.9015, z)
    }
    // mirrors: a rounded shell with its light, on a dark foot
    const shellOf = (grow: number, tall: number, deep = 1) => {
      const g = new THREE.SphereGeometry(1, 28, 18)
      const v = g.attributes.position
      for (let i = 0; i < v.count; i++) {
        const round = (k: number) => Math.sign(k) * abs(k) ** 0.62
        const [a, b, c] = [round(v.getX(i)), round(v.getY(i)), v.getZ(i)]
        // flat towards the back, lower towards the outside
        v.setXYZ(i, side * a * 0.092 * grow, b * (0.052 + 0.006 * a) * tall - 0.024 * a, deep * grow * (c > 0 ? c * 0.125 * (1 - 0.18 * a) : c * 0.04))
      }
      if (side < 0) g.index!.array.reverse()
      g.computeVertexNormals()
      return g
    }
    const [mx, my, mz] = [side * 0.962, 1.066, 0.572]
    put(fixed, shellOf(1, 1), trim, mx, my, mz)
    put(fixed, shellOf(1.012, 0.09), gloss, mx, my - 0.012, mz)
    put(fixed, shellOf(0.9, 0.86, 0.15), chrome, mx, my, mz - 0.0375)
    put(fixed, new THREE.CylinderGeometry(0.02, 0.036, 0.11, 14).scale(1, 1, 1.7), trim, side * 0.885, 0.985, 0.625).rotation.z = side * -0.4
    // exhausts: two bevelled pipes a side
    for (const [x, y, z] of [[0.502, 0.347, -2.405], [0.632, 0.336, -2.347]]) {
      const ring = (grow: number) => {
        const [r, h] = [0.0545 + grow, 0.0325 + grow]
        return trace([[-r, h, 1], [-r * 0.6, h * 1.04], [r * 0.7, h, 1], [r, h * 0.6], [r * 0.95, -h * 0.6], [r * 0.7, -h, 1], [-r * 0.7, -h, 1], [-r, -h * 0.6]], true).map(([a, b]) => new THREE.Vector2(a * side, b))
      }
      const pipe = new THREE.Shape(ring(0))
      pipe.holes.push(new THREE.Path(ring(-0.0042)))
      // the ends follow the bumper around the corner
      const tip = new THREE.ExtrudeGeometry(pipe, { depth: 0.16, bevelSize: 0.002, bevelThickness: 0.002, bevelSegments: 1, curveSegments: 1 })
      const v = tip.attributes.position
      for (let i = 0; i < v.count; i++) v.setZ(i, v.getZ(i) + v.getX(i) * side * 0.38)
      put(fixed, tip, satin, side * x, y, z + 0.012)
      put(fixed, box(0.098, 0.052, 0.01, 0.01), plain('#020203', 0.9), side * x, y, z + 0.06)
    }
    for (const x of [0.12, 0.33]) put(fixed, box(0.01, 0.055, 0.05, 0.004), black, side * x, 0.392, -2.41)
    put(fixed, box(0.05, 0.36, 2.3, 0.02), cloth, side * 0.78, 0.72, -0.12)
  }
  put(fixed, box(1.4, 0.1, 3.9, 0.04), black, 0, 0.29, 0.1)
  put(fixed, new THREE.ConeGeometry(0.03, 0.045, 12).scale(0.5, 1, 1.9), trim, 0, 1.375, -1.03)
  // wipers rest along the foot of the glass
  rope(follow(above, [[0.04, 1.192], [0.34, 1.142], [0.62, 1.012]]), 0.0055, black, 0.012)
  // inside
  put(fixed, box(1.42, 0.12, 0.44, 0.05), cloth, 0, 0.93, 0.72)
  for (const x of [0.38, -0.38]) {
    put(fixed, box(0.5, 0.14, 0.5, 0.06), cloth, x, 0.46, -0.22)
    put(fixed, box(0.46, 0.56, 0.13, 0.06), cloth, x, 0.75, -0.52).rotation.x = -0.2
    put(fixed, box(0.26, 0.15, 0.09, 0.04), cloth, x, 1.1, -0.62)
    put(fixed, box(0.24, 0.13, 0.08, 0.04), cloth, x, 1.06, -1.36)
  }
  put(fixed, box(1.2, 0.5, 0.14, 0.06), cloth, 0, 0.77, -1.28).rotation.x = -0.35
  put(fixed, box(1.3, 0.04, 0.42, 0.02), cloth, 0, 1.0, -1.5)

  // ── badges and plates ──────────────────────────────────────

  /** Letters that follow the skin, centred at (a, b) of a view. */
  const badge = (text: string, w: number, h: number, from: Look, a: number, b: number, side = 1, slant = 0) => {
    const g = new THREE.PlaneGeometry(w, h, 10, 2)
    const { position: v, normal } = g.attributes
    for (let i = 0; i < v.count; i++) {
      const at = from(a - side * v.getX(i), b + v.getY(i))
      if (!at) continue
      const { p, n } = at
      v.setXYZ(i, side * (p[0] + n[0] * 0.003), p[1] + n[1] * 0.003, p[2] + n[2] * 0.003)
      normal.setXYZ(i, side * n[0], n[1], n[2])
    }
    put(fixed, g, new THREE.MeshStandardMaterial({ map: words(text, w, h, '#b9bec7', '', slant), transparent: true, metalness: 0.9, roughness: 0.2 }))
  }
  badge('CLS 63', 0.187, 0.036, behind, 0.484, 0.925)
  badge('AMG', 0.18, 0.029, behind, 0.483, 0.9215, -1, -0.32)
  for (const side of [1, -1]) badge('V8 BITURBO', 0.2, 0.026, beside, 1.14, 0.704, side, -0.2)
  const plate = (at: Edge[number] | undefined, off: number) => {
    place(box(0.535, 0.125, 0.01, 0.004), black, at, off)
    place(new THREE.PlaneGeometry(0.52, 0.11), new THREE.MeshStandardMaterial({ map: words('CLS 63', 0.52, 0.11, '#14151a', '#f4f4f1'), roughness: 0.45 }), at, off + 0.0065)
  }
  plate(behind(0, 0.785), -0.022)
  plate(ahead(0, 0.385), 0.012)

  const rudder = new THREE.Group()
  rudder.position.set(0.38, 0.92, 0.36)
  rudder.rotation.x = -0.45
  car.add(rudder)
  const rim = put(rudder, new THREE.TorusGeometry(0.17, 0.018, 8, 32), black)
  put(rim, box(0.32, 0.05, 0.02, 0.01), black)

  // ── wheels: ten black spokes, each with a groove ───────────

  const alloy = metal('#34363b', 0.3, 0.8)
  alloy.side = THREE.DoubleSide
  const edgeOf = metal('#d5d8dd', 0.2)
  const iron = metal('#8b8e94', 0.35)
  const wheels = [[1, FRONT], [-1, FRONT], [1, REAR], [-1, REAR]].map(([x, z]) => {
    const turn = new THREE.Group()
    turn.position.set(x * 0.78, TYRE, z)
    car.add(turn)
    put(turn, box(0.07, 0.2, 0.09, 0.03), plain('#9c0f1a', 0.4), x * 0.03, 0.06, -0.15).rotation.x = -0.4
    const roll = new THREE.Group()
    turn.add(roll)
    const round = (points: Two[]) => new THREE.LatheGeometry(points.map(([r, w]) => new THREE.Vector2(r, w)), 52).rotateZ((-x * PI) / 2)
    put(roll, round([[0.244, -0.125], [0.29, -0.134], [0.318, -0.126], [TYRE, -0.1], [TYRE, 0.1], [0.32, 0.124], [0.29, 0.133], [0.268, 0.13], [0.256, 0.122]]), rubber)
    put(roll, round([[0.222, -0.12], [0.23, 0.07], [0.244, 0.112], [0.254, 0.12]]), alloy)
    put(roll, new THREE.TorusGeometry(0.2565, 0.0026, 6, 52).rotateY(PI / 2), edgeOf, x * 0.121)
    put(roll, new THREE.CylinderGeometry(0.232, 0.232, 0.01, 36).rotateZ(PI / 2), rubber, x * -0.09)
    put(roll, new THREE.CylinderGeometry(0.18, 0.18, 0.02, 40).rotateZ(PI / 2), iron, x * 0.01)
    for (let i = 0; i < 10; i++) {
      const spoke = new THREE.Group()
      for (const s of [1, -1]) {
        // from the hub out to the rim, growing wider and coming forward
        const g = new THREE.BoxGeometry(0.024, 0.19, 0.0105, 1, 6, 1)
        const v = g.attributes.position
        for (let k = 0; k < v.count; k++) {
          const t = v.getY(k) / 0.19 + 0.5
          v.setXYZ(k, x * (v.getX(k) + 0.082 + 0.03 * sin(t * PI * 0.62)), 0.05 + t * 0.196, v.getZ(k) * (1 + t * 0.5) + s * mix(0.0072, 0.0125, t))
        }
        g.computeVertexNormals()
        put(spoke, g, alloy)
      }
      const web = new THREE.BoxGeometry(0.01, 0.17, 0.016)
      put(spoke, web, alloy, x * 0.092, 0.14)
      spoke.rotation.x = (i / 10) * 2 * PI
      spoke.updateMatrix()
      for (const part of [...spoke.children] as THREE.Mesh[]) {
        part.updateMatrix()
        put(roll, part.geometry.applyMatrix4(part.matrix).applyMatrix4(spoke.matrix), alloy)
      }
    }
    put(roll, round([[0, 0.112], [0.03, 0.112], [0.036, 0.106], [0.066, 0.098], [0.07, 0.07]]), alloy)
    put(roll, new THREE.TorusGeometry(0.027, 0.0025, 6, 28).rotateY(PI / 2), edgeOf, x * 0.113)
    for (let i = 0; i < 3; i++) put(roll, new THREE.ConeGeometry(0.005, 0.026, 4).translate(0, 0.013, 0).rotateX((i * 2 * PI) / 3), edgeOf, x * 0.113)
    for (let i = 0; i < 5; i++) put(roll, new THREE.CylinderGeometry(0.0075, 0.0075, 0.012, 8).rotateZ(PI / 2), black, x * 0.1, cos((i / 5) * 2 * PI) * 0.052, sin((i / 5) * 2 * PI) * 0.052)
    return { turn, roll }
  })
  fuse(car, clear)
  // the shell and the tyres are all that a shadow shows
  const mirrors = new Set<THREE.MeshStandardMaterial>()
  car.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return
    o.castShadow = o.material === paint || o.material === rubber
    if (o.material instanceof THREE.MeshStandardMaterial) mirrors.add(o.material)
  })
  for (const m of mirrors) m.envMap = sky
  const seat = new THREE.Group()
  // the driver is scaled to fit under the low roof
  seat.position.set(0.38, -0.05, -0.3)
  seat.scale.setScalar(0.635)
  car.add(seat)
  return {
    body,
    seat,
    paint(color: string) {
      for (const m of [paint, trim]) {
        m.color.set(color)
        // white is a plain lacquer, the others have flakes in them
        const white = min(m.color.r, m.color.g, m.color.b) > 0.75
        m.metalness = white ? 0 : 0.5
        // leaves room for the light on it, or the sun would wash out every line
        if (white) m.color.multiplyScalar(0.86)
      }
    },
    /** Fits the car to the light around it: 0 is day, 1 is night. */
    shine(night: number) {
      for (const m of mirrors) m.envMapIntensity = mix(0.75, 0.15, night)
      for (const [m, a, b] of lights) m.emissiveIntensity = mix(a, b, night)
    },
    /** Rolls the wheels by a way of `d` and turns the front ones. */
    roll(d: number, left: number) {
      wheels.forEach(({ turn, roll }, i) => {
        roll.rotation.x += d / (TYRE * 1.14)
        if (i < 2) turn.rotation.y += (left * 0.5 - turn.rotation.y) * 0.2
      })
      rim.rotation.z = -wheels[0].turn.rotation.y * 2.5
    },
  }
}
