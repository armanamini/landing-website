import * as THREE from 'three'
import { draw, parts, type Kind } from './screens.ts'

/** A polygon with rounded corners. */
function rounded(points: number[][], r: number) {
  const s = new THREE.Shape()
  points.forEach(([x, y], i) => {
    const toward = ([tx, ty]: number[]) => {
      const d = Math.hypot(tx - x, ty - y)
      return [x + ((tx - x) * r) / d, y + ((ty - y) * r) / d] as const
    }
    const from = toward(points.at(i - 1)!)
    if (i) s.lineTo(...from)
    else s.moveTo(...from)
    s.quadraticCurveTo(x, y, ...toward(points[(i + 1) % points.length]))
  })
  s.closePath()
  return s
}
const rect = (w: number, h: number, r: number) => rounded([[-w / 2, h / 2], [-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2]], r)

function slab(shape: THREE.Shape, depth: number, rim: number) {
  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelThickness: rim, bevelSize: rim, bevelOffset: -rim, bevelSegments: 8, curveSegments: 20 })
  g.translate(0, 0, -depth / 2)
  return g
}
const gloss = (color: string) => new THREE.MeshPhysicalMaterial({ color, roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.06 })

function put(parent: THREE.Object3D, g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  const mesh = new THREE.Mesh(g, m)
  mesh.position.set(x, y, z)
  mesh.rotation.set(rx, ry, rz)
  parent.add(mesh)
  return mesh
}

/** A product. `open(k)` pulls it apart: 0 closed, 1 fully open. */
export type Product = { body: THREE.Group; open: (k: number) => void }

/** The drawn screen, `w` units wide, sat on a slab; its parts can lift off towards the viewer. */
function screen(parent: THREE.Object3D, kind: Kind, w: number, r: number, z: number, lift: number) {
  const picture = draw[kind]()
  const unit = w / picture.width
  const map = new THREE.CanvasTexture(picture)
  map.colorSpace = THREE.SRGBColorSpace
  map.anisotropy = 8
  const cut = (x: number, y: number, pw: number, ph: number, corner: number) => {
    const g = new THREE.ShapeGeometry(rect(pw * unit, ph * unit, corner), 20)
    const { position, uv } = g.attributes
    for (let i = 0; i < position.count; i++) {
      uv.setXY(i, (x + pw / 2 + position.getX(i) / unit) / picture.width, 1 - (y + ph / 2 - position.getY(i) / unit) / picture.height)
    }
    const mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map, toneMapped: false }))
    mesh.position.set((x + pw / 2 - picture.width / 2) * unit, (picture.height / 2 - y - ph / 2) * unit, z)
    parent.add(mesh)
    return mesh
  }
  const base = cut(0, 0, picture.width, picture.height, r)
  const loose = parts[kind].map(([x, y, pw, ph, corner]) => cut(x, y, pw, ph, corner * unit))
  return (k: number) => {
    base.material.color.setScalar(1 - Math.min(1, Math.max(0, k)) * 0.45)
    loose.forEach((mesh, i) => {
      mesh.visible = k > 0.001
      mesh.position.z = z + 0.004 + Math.max(0, k) * lift * (0.45 + i * 0.2)
    })
  }
}

export const products: Record<Kind, () => Product> = {
  site() {
    const body = new THREE.Group()
    const s = slab(rect(2.9, 2.02, 0.2), 0.08, 0.06)
    const back = put(body, s, gloss('#ff7a55'), 0.3, -0.3, -0.7, 0, 0, -0.1)
    const mid = put(body, s, gloss('#11b795'), 0.1, -0.1, -0.35, 0, 0, -0.03)
    const front = put(body, s, gloss('#2447ff'), -0.12, 0.12, 0, 0, 0, 0.04)
    const lift = screen(front, 'site', 2.74, 0.15, 0.105, 0.85)
    return {
      body,
      open(k) {
        lift(k)
        back.position.set(0.3 + k * 0.35, -0.3 - k * 0.3, -0.7 - k * 0.7)
        mid.position.set(0.1 + k * 0.15, -0.1 - k * 0.12, -0.35 - k * 0.35)
      },
    }
  },
  app() {
    const body = new THREE.Group()
    const phone = put(body, slab(rect(1.5, 3.05, 0.27), 0.12, 0.05), gloss('#15131f'))
    const lift = screen(phone, 'app', 1.4, 0.22, 0.115, 0.8)
    return { body, open: lift }
  },
  shop() {
    const body = new THREE.Group()
    const bag = new THREE.Group()
    body.add(bag)
    put(bag, slab(rounded([[-0.95, 0.85], [-1.15, -1.15], [1.15, -1.15], [0.95, 0.85]], 0.22), 0.7, 0.12), gloss('#ff5a1f'))
    const handle = new THREE.TorusGeometry(0.46, 0.065, 20, 60, Math.PI)
    put(bag, handle, gloss('#2b1008'), 0, 0.8, 0.3)
    put(bag, handle, gloss('#2b1008'), 0, 0.8, -0.3)
    const card = put(body, slab(rect(1.7, 1.42, 0.15), 0.05, 0.04), gloss('#ffffff'), -0.7, -0.4, 0.75, 0, 0, 0.07)
    const lift = screen(card, 'shop', 1.6, 0.11, 0.07, 0.7)
    return {
      body,
      open(k) {
        lift(k)
        bag.position.set(k * 0.75, k * 0.05, -k * 0.7)
        card.position.set(-0.7 + k * 0.1, -0.4 + k * 0.4, 0.75 + k * 0.3)
        card.scale.setScalar(1 + k * 0.35)
      },
    }
  },
  panel() {
    const body = new THREE.Group()
    const slate = put(body, slab(rect(2.9, 2.02, 0.18), 0.08, 0.05), gloss('#10141c'))
    const lift = screen(slate, 'panel', 2.78, 0.14, 0.095, 0.85)
    const bars = ['#6a3dff', '#00b37d', '#ff7a55'].map((c, i) => {
      const h = 0.6 + i * 0.34
      return put(body, slab(rect(0.32, h, 0.12), 0.16, 0.07), gloss(c), 0.75 + i * 0.42, -1.2 + h / 2, 0.6)
    })
    return {
      body,
      open(k) {
        lift(k)
        bars.forEach((b, i) => (b.position.x = 0.75 + i * 0.42 + k * (0.5 + i * 0.1)))
      },
    }
  },
}

// ── loose pieces that lie around a product ───────────────────

function circle(r: number, hole = 0, from = 0, to = Math.PI * 2) {
  const s = new THREE.Shape()
  // a wedge starts from the middle
  if (to - from < 6) s.moveTo(0, 0).lineTo(Math.cos(from) * r, Math.sin(from) * r)
  s.absarc(0, 0, r, from, to, false)
  if (hole) s.holes.push(new THREE.Path().absarc(0, 0, hole, 0, Math.PI * 2, true))
  return s
}
const heart = () => new THREE.Shape().moveTo(0, -0.5).bezierCurveTo(-0.95, 0.05, -0.55, 0.72, 0, 0.32).bezierCurveTo(0.55, 0.72, 0.95, 0.05, 0, -0.5)
const [a, b] = [0.14, 0.45]
const SHAPES = {
  // sharp corners need a wide curve and a thin rim, or the rim folds over itself
  cursor: () => slab(rounded([[-0.65, 0.7], [-0.3, -0.85], [0, 0], [0.82, 0.25]], 0.3), 0.2, 0.035),
  plus: () => slab(rounded([[-a, b], [-a, a], [-b, a], [-b, -a], [-a, -a], [-a, -b], [a, -b], [a, -a], [b, -a], [b, a], [a, a], [a, b]], 0.07), 0.14, 0.06),
  tile: () => slab(rect(0.9, 0.9, 0.26), 0.14, 0.09),
  button: () => slab(rect(1.4, 0.5, 0.24), 0.12, 0.08),
  ring: () => new THREE.TorusGeometry(0.4, 0.15, 24, 60),
  heart: () => slab(heart(), 0.16, 0.1),
  coin: () => slab(circle(0.48, 0.16), 0.08, 0.05),
  tag: () => slab(rounded([[-0.62, 0], [-0.25, -0.36], [0.62, -0.36], [0.62, 0.36], [-0.25, 0.36]], 0.12), 0.08, 0.05),
  pie: () => slab(circle(0.52, 0, 0.5, Math.PI * 2 - 0.9), 0.14, 0.05),
  bar: () => slab(rect(0.34, 1.1, 0.14), 0.16, 0.08),
}
type Loose = [shape: keyof typeof SHAPES, color: string, x: number, y: number, size: number, turn: number]

/** x and y are shares of the screen from its centre; larger pieces sit nearer and move faster. */
export const LOOSE: Record<Kind, Loose[]> = {
  site: [
    ['cursor', '#3f62ff', -0.38, -0.12, 1.35, 0.2],
    ['button', '#ffffff', 0.35, -0.16, 1.1, -0.35],
    ['plus', '#ff7a55', 0.24, -0.38, 0.8, 0.4],
    ['ring', '#ffffff', -0.25, -0.36, 0.8, 0.5],
    ['tile', '#11b795', 0.46, 0.36, 0.8, 0.3],
    ['ring', '#ff7a55', -0.46, 0.33, 0.7, 0.2],
  ],
  app: [
    ['tile', '#8560ff', -0.32, -0.14, 1.3, -0.3],
    ['heart', '#ff5d6c', 0.3, -0.12, 1.25, 0.25],
    ['tile', '#ffffff', 0.25, -0.37, 0.9, 0.5],
    ['button', '#1f1a33', -0.24, -0.4, 0.7, 0.3],
    ['tile', '#ffb59d', 0.46, 0.34, 0.7, -0.4],
    ['heart', '#6a3dff', -0.46, 0.36, 0.6, -0.4],
  ],
  shop: [
    ['tag', '#ffffff', 0.34, -0.12, 1.3, -0.5],
    ['coin', '#ffc02e', -0.34, -0.16, 1.25, 0.3],
    ['coin', '#ffc02e', -0.24, -0.4, 0.7, -0.4],
    ['tag', '#2b1008', 0.24, -0.4, 0.8, 0.4],
    ['coin', '#ffc02e', 0.46, 0.36, 0.6, 0],
  ],
  panel: [
    ['pie', '#00b37d', -0.36, -0.13, 1.35, 0.3],
    ['bar', '#6a3dff', 0.36, -0.14, 1.1, -0.4],
    ['pie', '#ffffff', 0.27, -0.4, 0.75, -0.5],
    ['bar', '#ff7a55', -0.25, -0.38, 0.75, 0.8],
    ['bar', '#00b37d', -0.46, 0.36, 0.6, 0.4],
    ['ring', '#6a3dff', 0.46, 0.36, 0.6, 0.4],
  ],
}
export const loose = ([shape, color]: Loose) => new THREE.Mesh(SHAPES[shape](), gloss(color))

/** A soft round shadow, shared by everything that lies on the page. */
export function shadow() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 128
  const c = canvas.getContext('2d')!
  const g = c.createRadialGradient(64, 64, 0, 64, 64, 64)
  g.addColorStop(0, 'rgb(20 24 50 / .34)')
  g.addColorStop(0.45, 'rgb(20 24 50 / .15)')
  g.addColorStop(1, 'rgb(20 24 50 / 0)')
  c.fillStyle = g
  c.fillRect(0, 0, 128, 128)
  return new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(canvas), transparent: true, depthWrite: false, toneMapped: false })
}

// ── what moves through the work steps, measured in the width of the scene ──

/** A pencil whose tip is at the origin, leaning away to the upper right. */
export function pencil() {
  const body = new THREE.Group()
  const tilt = new THREE.Group()
  tilt.rotation.set(0.5, 0, -0.62)
  body.add(tilt)
  const tube = (top: number, bottom: number, h: number, sides = 40) => new THREE.CylinderGeometry(top, bottom, h, sides)
  put(tilt, tube(0.012, 0.0015, 0.03), gloss('#15151f'), 0, 0.015)
  put(tilt, tube(0.035, 0.012, 0.06), gloss('#ffd9b0'), 0, 0.06)
  const paint = gloss('#ff5a1f')
  paint.flatShading = true
  put(tilt, tube(0.035, 0.035, 0.28, 6), paint, 0, 0.23)
  put(tilt, tube(0.036, 0.036, 0.035), gloss('#dfe3f2'), 0, 0.387)
  put(tilt, new THREE.CapsuleGeometry(0.033, 0.03, 12, 40), gloss('#ff8fa0'), 0, 0.41)
  return body
}

/** A rocket standing on its nozzle; `build(k)` brings its parts together, 0 to 1. */
export function rocket() {
  const body = new THREE.Group()
  const turned = (points: number[][]) => new THREE.LatheGeometry(new THREE.SplineCurve(points.map(([x, y]) => new THREE.Vector2(x, y))).getPoints(40), 60)
  const white = gloss('#f4f5fb')
  const orange = gloss('#ff5a1f')
  white.side = orange.side = THREE.DoubleSide
  const parts: [THREE.Object3D, THREE.Vector3][] = []
  const part = (from: [number, number, number], ...meshes: THREE.Mesh[]) => {
    const g = new THREE.Group().add(...meshes)
    body.add(g)
    parts.push([g, new THREE.Vector3(...from)])
  }
  const mesh = (g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0) => put(body, g, m, x, y, z)
  part([0, -0.1, 0.4], mesh(turned([[0.045, -0.24], [0.062, -0.3]]), gloss('#15151f')))
  part([-0.6, 0.1, 0.2], mesh(turned([[0.06, -0.245], [0.105, -0.12], [0.115, 0.02], [0.092, 0.15]]), white))
  const fin = slab(rounded([[0, 0.13], [0, -0.06], [0.13, -0.15], [0.12, -0.02]], 0.03), 0.012, 0.006)
  for (let i = 0; i < 3; i++) {
    const m = mesh(fin, orange)
    const a = (i / 3) * Math.PI * 2 + 0.5
    m.rotation.y = -a
    m.position.set(Math.cos(a) * 0.075, -0.13, Math.sin(a) * 0.075)
    part([Math.cos(a) * 0.55, -0.15, Math.sin(a) * 0.5], m)
  }
  part([0.6, 0.3, 0.2], mesh(turned([[0.0925, 0.15], [0.062, 0.235], [0, 0.31]]), orange))
  const glass = new THREE.MeshPhysicalMaterial({ color: '#1f3bff', roughness: 0.08, clearcoat: 1 })
  part([0.1, 0.1, 0.9], mesh(new THREE.TorusGeometry(0.043, 0.011, 20, 50), gloss('#15151f'), 0, 0.045, 0.108), mesh(new THREE.SphereGeometry(0.041, 30, 20).scale(1, 1, 0.35), glass, 0, 0.045, 0.107))
  return {
    body,
    build(k: number) {
      parts.forEach(([g, from], i) => {
        const p = Math.min(1, Math.max(0, k * 2 - i / (parts.length - 1)))
        const left = (1 - p) ** 3
        g.position.copy(from).multiplyScalar(left)
        g.rotation.set(left * 3, left * 5, 0)
        g.scale.setScalar(Math.max(0.0001, Math.min(1, p * 2.5)))
      })
    },
  }
}
