import * as THREE from 'three'
import { APP_SCREEN_DENSITY, draw, parts, type Kind } from './screens.ts'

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
  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelThickness: rim, bevelSize: rim, bevelOffset: -rim, bevelSegments: 4, curveSegments: 10 })
  g.translate(0, 0, -depth / 2)
  return g
}
const gloss = (color: string) => new THREE.MeshPhysicalMaterial({ color, roughness: 0.25, metalness: 0.35, clearcoat: 1, clearcoatRoughness: 0.06 })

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
  const density = kind === 'app' ? APP_SCREEN_DENSITY : 1
  const width = picture.width / density
  const height = picture.height / density
  const unit = w / width
  const map = new THREE.CanvasTexture(picture)
  map.colorSpace = THREE.SRGBColorSpace
  map.anisotropy = 8
  const cut = (x: number, y: number, pw: number, ph: number, corner: number) => {
    const g = new THREE.ShapeGeometry(rect(pw * unit, ph * unit, corner), 20)
    const { position, uv } = g.attributes
    for (let i = 0; i < position.count; i++) {
      uv.setXY(i, (x + pw / 2 + position.getX(i) / unit) / width, 1 - (y + ph / 2 - position.getY(i) / unit) / height)
    }
    const mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map, toneMapped: false }))
    mesh.position.set((x + pw / 2 - width / 2) * unit, (height / 2 - y - ph / 2) * unit, z)
    parent.add(mesh)
    return mesh
  }
  const base = cut(0, 0, width, height, r)
  const loose = parts[kind].map(([x, y, pw, ph, corner]) => cut(x, y, pw, ph, corner * unit))
  return (k: number) => {
    base.material.color.setScalar(1 - Math.min(1, Math.max(0, k)) * (kind === 'app' || kind === 'site' ? 0.10 : 0.25))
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
    const back = put(body, s, gloss('#b8b8ba'), 0.3, -0.3, -0.7, 0, 0, -0.1)
    const mid = put(body, s, gloss('#969699'), 0.1, -0.1, -0.35, 0, 0, -0.03)
    const front = put(body, s, new THREE.MeshPhysicalMaterial({ color: '#b7b7bb', metalness: 0.8, roughness: 0.18, clearcoat: 0.65 }), -0.12, 0.12, 0, 0, 0, 0.04)
    put(front, slab(rect(2.83, 1.94, 0.16), 0.012, 0.003), gloss('#242424'), 0, 0, 0.101)
    const lift = screen(front, 'site', 2.69, 0.13, 0.115, 0.09)
    return {
      body,
      open(k) {
        lift(k)
        back.position.set(0.18 + k * 0.13, -0.18 - k * 0.13, -0.24 - k * 0.22)
        mid.position.set(0.05 + k * 0.08, -0.05 - k * 0.08, -0.12 - k * 0.12)
      },
    }
  },
  app() {
    const body = new THREE.Group()
    // iPhone 18 Pro Max proportions, scaled to the existing scene.
    const phone = new THREE.Group()
    body.add(phone)
    const aluminum = new THREE.MeshPhysicalMaterial({
      color: '#616161', metalness: 0.78, roughness: 0.17, clearcoat: 0.5,
    })
    const blackGlass = new THREE.MeshPhysicalMaterial({
      color: '#151515', metalness: 0.05, roughness: 0.12, clearcoat: 1,
    })
    const lens = new THREE.MeshPhysicalMaterial({
      color: '#0f0f0f', roughness: 0.07, metalness: 0.25, clearcoat: 1,
    })
    put(phone, slab(rect(1.5, 3.143, 0.225), 0.12, 0.024), aluminum)
    put(phone, slab(rect(1.452, 3.095, 0.215), 0.012, 0.006), blackGlass, 0, 0, 0.079)
    put(phone, slab(rect(1.452, 3.095, 0.215), 0.012, 0.006), blackGlass, 0, 0, -0.079)

    // Action and volume buttons are on the left; side button and Camera Control are on the right.
    const buttonMetal = new THREE.MeshPhysicalMaterial({
      color: '#a2a2a2', metalness: 0.76, roughness: 0.19, clearcoat: 0.4,
    })
    for (const [side, y, height] of [[-1, 0.96, 0.17], [-1, 0.65, 0.29], [-1, 0.28, 0.29], [1, 0.58, 0.37]]) {
      put(phone, slab(rect(0.103, height + 0.025, 0.04), 0.008, 0.004), blackGlass, side * 0.748, y, 0, 0, Math.PI / 2)
      put(phone, slab(rect(0.083, height, 0.038), 0.013, 0.005), buttonMetal, side * 0.759, y, 0, 0, Math.PI / 2)
    }

    // Camera Control sits almost flush, set into the right edge.
    put(phone, slab(rect(0.103, 0.34, 0.043), 0.007, 0.004), blackGlass, 0.75, -0.58, 0, 0, Math.PI / 2)
    put(phone, slab(rect(0.078, 0.31, 0.036), 0.008, 0.004), aluminum, 0.754, -0.58, 0, 0, Math.PI / 2)

    // Rear camera plateau and three protruding lens assemblies.
    put(phone, slab(rect(1.43, 0.75, 0.12), 0.055, 0.015), aluminum, 0, 1.105, -0.112)
    const ring = new THREE.CylinderGeometry(0.164, 0.164, 0.045, 48)
    const cover = new THREE.CylinderGeometry(0.133, 0.133, 0.012, 48)
    for (const [x, y] of [[0.35, 1.32], [0.35, 0.91], [-0.02, 1.115]]) {
      put(phone, ring, aluminum, x, y, -0.165, Math.PI / 2)
      put(phone, cover, lens, x, y, -0.191, Math.PI / 2)
    }
    const flash = new THREE.CylinderGeometry(0.062, 0.062, 0.012, 32)
    put(phone, flash, gloss('#e5e5e5'), -0.5, 1.3, -0.159, Math.PI / 2)
    put(phone, flash, blackGlass, -0.5, 0.94, -0.159, Math.PI / 2)

    phone.scale.setScalar(1.08)
    const lift = screen(phone, 'app', 1.401, 0.193, 0.094, 0.15)
    return { body, open: lift }
  },
  shop() {
    const body = new THREE.Group()
    const bag = new THREE.Group()
    body.add(bag)
    put(bag, slab(rounded([[-0.95, 0.85], [-1.15, -1.15], [1.15, -1.15], [0.95, 0.85]], 0.22), 0.7, 0.12), gloss('#676767'))
    const handle = new THREE.TorusGeometry(0.46, 0.065, 20, 60, Math.PI)
    put(bag, handle, gloss('#2a2a2a'), 0, 0.8, 0.3)
    put(bag, handle, gloss('#2a2a2a'), 0, 0.8, -0.3)
    const card = put(body, slab(rect(1.7, 1.42, 0.15), 0.05, 0.04), gloss('#a9a9a9'), -0.7, -0.4, 0.75, 0, 0, 0.07)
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
    const slate = put(body, slab(rect(2.9, 2.02, 0.18), 0.08, 0.05), gloss('#141414'))
    const lift = screen(slate, 'panel', 2.78, 0.14, 0.095, 0.85)
    const bars = ['#696969', '#4a4a4a', '#676767'].map((c, i) => {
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

/** The cursor used in the interactive world demo. */
export function loose([, color]: ['cursor', string, number, number, number, number]) {
  const shape = rounded([[-0.65, 0.7], [-0.3, -0.85], [0, 0], [0.82, 0.25]], 0.3)
  return new THREE.Mesh(slab(shape, 0.2, 0.035), gloss(color))
}

/** Tiny facets need only a tint and a rim, without a second scene render for refraction. */
export function beadGlass() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    vertexShader: `
      varying vec3 vTint;
      varying vec2 vUv;
      varying float vRim;
      void main() {
        vec4 mv = modelViewMatrix * instanceMatrix * vec4(position, 1.);
        vec3 n = normalize(normalMatrix * mat3(instanceMatrix) * normal);
        vRim = pow(1.0 - abs(dot(n, normalize(mv.xyz))), 2.0);
        vUv = uv;
        vTint = instanceColor * (0.32 + 0.62 * max(0., dot(n, vec3(-0.5, 0.7, 0.5))));
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      varying vec3 vTint;
      varying vec2 vUv;
      varying float vRim;
      void main() {
        vec2 d = abs(vUv - 0.5);
        float edge = smoothstep(0.39, 0.5, max(d.x, d.y));
        float highlight = clamp(edge * 0.68 + vRim, 0., 1.);
        gl_FragColor = vec4(mix(vTint, vec3(1., 0.96, 0.88), highlight), 0.16 + 0.60 * highlight);
        #include <colorspace_fragment>
      }
    `,
  })
}

/** A soft round shadow, shared by everything that lies on the page. */
export function shadow() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 128
  const c = canvas.getContext('2d')!
  const g = c.createRadialGradient(64, 64, 0, 64, 64, 64)
  g.addColorStop(0, 'rgb(52 48 43 / .34)')
  g.addColorStop(0.45, 'rgb(52 48 43 / .15)')
  g.addColorStop(1, 'rgb(52 48 43 / 0)')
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
  put(tilt, tube(0.012, 0.0015, 0.03), gloss('#161616'), 0, 0.015)
  put(tilt, tube(0.035, 0.012, 0.06), gloss('#c9c9c9'), 0, 0.06)
  const paint = gloss('#676767')
  paint.flatShading = true
  put(tilt, tube(0.035, 0.035, 0.28, 6), paint, 0, 0.23)
  put(tilt, tube(0.036, 0.036, 0.035), gloss('#e3e3e3'), 0, 0.387)
  put(tilt, new THREE.CapsuleGeometry(0.033, 0.03, 12, 40), gloss('#b6b6b6'), 0, 0.41)
  return body
}

/** A rocket standing on its nozzle; `build(k)` brings its parts together, 0 to 1. */
export function rocket() {
  const body = new THREE.Group()
  const turned = (points: number[][]) => new THREE.LatheGeometry(new THREE.SplineCurve(points.map(([x, y]) => new THREE.Vector2(x, y))).getPoints(40), 60)
  const white = gloss('#f5f5f5')
  const orange = gloss('#676767')
  white.side = orange.side = THREE.DoubleSide
  const parts: [THREE.Object3D, THREE.Vector3][] = []
  const part = (from: [number, number, number], ...meshes: THREE.Mesh[]) => {
    const g = new THREE.Group().add(...meshes)
    body.add(g)
    parts.push([g, new THREE.Vector3(...from)])
  }
  const mesh = (g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0) => put(body, g, m, x, y, z)
  part([0, -0.1, 0.4], mesh(turned([[0.045, -0.24], [0.062, -0.3]]), gloss('#161616')))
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
  const glass = new THREE.MeshPhysicalMaterial({ color: '#bcbcbc', roughness: 0.08, clearcoat: 1 })
  part([0.1, 0.1, 0.9], mesh(new THREE.TorusGeometry(0.043, 0.011, 20, 50), gloss('#161616'), 0, 0.045, 0.108), mesh(new THREE.SphereGeometry(0.041, 30, 20).scale(1, 1, 0.35), glass, 0, 0.045, 0.107))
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
