import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

/** Everything a visitor can choose about themselves: value → name. The first one is the default. */
export const CHOICES = {
  skin: { label: 'رنگ پوست', values: { '#f0c3a0': 'روشن', '#fadcc4': 'خیلی روشن', '#d99d72': 'گندمی', '#b0744a': 'سبزه', '#80502f': 'تیره', '#4d2f1e': 'خیلی تیره' } },
  hair: { label: 'مو', values: { short: 'کوتاه', long: 'بلند', curly: 'فر', cap: 'کلاه', shawl: 'شال', none: 'بدون مو' } },
  tone: { label: 'رنگ مو، کلاه یا شال', values: { '#1c1a22': 'مشکی', '#5a3420': 'قهوه‌ای', '#c98a3c': 'طلایی', '#9aa0b4': 'خاکستری', '#d63a5e': 'سرخ', '#6a3dff': 'بنفش', '#12a37a': 'سبز' } },
  top: { label: 'لباس', values: { '#2447ff': 'آبی', '#6a3dff': 'بنفش', '#ff5a1f': 'نارنجی', '#12a37a': 'سبز', '#f4f4fa': 'سفید', '#1d1b27': 'مشکی', '#ffc02e': 'زرد' } },
  legs: { label: 'شلوار', values: { '#23263a': 'سرمه‌ای', '#0f0f16': 'مشکی', '#7a859f': 'خاکستری', '#c9b18c': 'کرم', '#3f62ff': 'آبی' } },
  car: { label: 'رنگ CLS 63', values: { '#eef0f3': 'سفید', '#aeb4bd': 'نقره‌ای', '#0b0c10': 'مشکی', '#8e0d18': 'قرمز', '#10265c': 'سرمه‌ای', '#4a4d52': 'خاکستری' } },
} as const
type Choice = keyof typeof CHOICES
export type Look = Record<Choice, string> & { name: string; glasses: boolean }

/** A look out of anything that was stored: unknown values fall back to the default. */
export function asLook(raw: unknown): Look {
  const from = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const look = { name: typeof from.name === 'string' ? from.name.slice(0, 14) : '', glasses: from.glasses === true } as Look
  for (const [key, { values }] of Object.entries(CHOICES) as [Choice, { values: object }][]) {
    look[key] = typeof from[key] === 'string' && Object.hasOwn(values, from[key]) ? from[key] : Object.keys(values)[0]
  }
  return look
}
export function randomLook(name: string): Look {
  const any = (o: object) => Object.keys(o)[Math.floor(Math.random() * Object.keys(o).length)]
  return asLook({ name, glasses: Math.random() < 0.35, ...Object.fromEntries(Object.entries(CHOICES).map(([key, { values }]) => [key, any(values)])) })
}

const paint = (color = '#ffffff', roughness = 0.55) => new THREE.MeshStandardMaterial({ color, roughness })
const box = (w: number, h: number, d: number, r = 0.08) => new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2, h / 2, d / 2))
function put(parent: THREE.Object3D, g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0) {
  const mesh = new THREE.Mesh(g, m)
  mesh.position.set(x, y, z)
  mesh.castShadow = mesh.receiveShadow = true
  parent.add(mesh)
  return mesh
}

/** Joins the pieces of each group that share a material: 34 curls then cost as much as one. Moving parts are groups of their own. */
export function fuse(group: THREE.Object3D, moving?: THREE.Object3D) {
  const lots = new Map<THREE.Material, THREE.Mesh[]>()
  for (const o of [...group.children]) {
    if (!(o instanceof THREE.Mesh)) fuse(o)
    else if (o !== moving && !o.children.length) lots.set(o.material, [...(lots.get(o.material) ?? []), o])
  }
  for (const [material, lot] of lots) {
    if (lot.length < 2) continue
    put(group, mergeGeometries(lot.map((o) => {
      o.updateMatrix()
      return (o.geometry.index ? o.geometry.toNonIndexed() : o.geometry).applyMatrix4(o.matrix)
    })), material)
    group.remove(...lot)
  }
}

/** A toy-like person, 1.8 high, who looks along +z. */
export function person() {
  const body = new THREE.Group()
  const [skin, tone, top, legs] = [paint(), paint('#fff', 0.7), paint(), paint()]
  const ink = paint('#15131f', 0.3)

  const trunk = put(body, box(0.56, 0.62, 0.34, 0.14), top, 0, 0.96)
  const limb = (x: number, y: number) => {
    const pivot = new THREE.Group()
    pivot.position.set(x, y, 0)
    body.add(pivot)
    return pivot
  }
  const [legL, legR] = [0.14, -0.14].map((x) => {
    const leg = limb(x, 0.7)
    put(leg, box(0.23, 0.62, 0.25), legs, 0, -0.29)
    put(leg, box(0.24, 0.15, 0.38, 0.07), paint('#f4f4fa'), 0, -0.625, 0.06)
    return leg
  })
  const [armL, armR] = [0.37, -0.37].map((x) => {
    const arm = limb(x, 1.2)
    arm.rotation.z = x * 0.25
    put(arm, box(0.17, 0.5, 0.2), top, 0, -0.2)
    put(arm, new THREE.SphereGeometry(0.095, 20, 14), skin, 0, -0.5)
    return arm
  })

  const head = new THREE.Group()
  head.position.y = 1.54
  body.add(head)
  put(head, box(0.56, 0.54, 0.52, 0.17), skin)
  for (const x of [0.12, -0.12]) put(head, new THREE.SphereGeometry(0.036, 16, 12), ink, x, 0.02, 0.25).scale.set(1, 1.35, 0.5)
  put(head, new THREE.TorusGeometry(0.07, 0.013, 8, 20, Math.PI), ink, 0, -0.1, 0.262).rotation.z = Math.PI
  const glasses = new THREE.Group()
  head.add(glasses)
  for (const x of [0.12, -0.12]) put(glasses, new THREE.TorusGeometry(0.088, 0.014, 10, 32), ink, x, 0.02, 0.28)
  put(glasses, box(0.07, 0.018, 0.018, 0.005), ink, 0, 0.03, 0.285)

  const styles: Record<string, THREE.Group> = {}
  const style = (name: string, ...parts: [g: THREE.BufferGeometry, x: number, y: number, z: number][]) => {
    styles[name] = new THREE.Group()
    head.add(styles[name])
    for (const [g, ...at] of parts) put(styles[name], g, tone, ...at)
  }
  const crown: [THREE.BufferGeometry, number, number, number] = [box(0.62, 0.24, 0.58, 0.12), 0, 0.22, -0.02]
  const nape: [THREE.BufferGeometry, number, number, number] = [box(0.6, 0.46, 0.18, 0.09), 0, 0.06, -0.22]
  style('short', crown, nape)
  style('long', crown, [box(0.64, 0.86, 0.2, 0.1), 0, -0.14, -0.23], [box(0.11, 0.62, 0.3, 0.055), 0.29, -0.06, -0.08], [box(0.11, 0.62, 0.3, 0.055), -0.29, -0.06, -0.08])
  const curls = Array.from({ length: 34 }, (_, i): [THREE.BufferGeometry, number, number, number] => {
    // spread evenly over the back and the top of the head
    const y = 1 - (i / 33) * 1.25
    const a = i * 2.4
    const r = Math.sqrt(Math.max(0, 1 - y * y))
    const z = Math.sin(a) * r
    return [new THREE.SphereGeometry(0.115, 14, 10), Math.cos(a) * r * 0.3, 0.05 + y * 0.27, (z > 0.35 && y < 0.6 ? -z : z) * 0.27 - 0.03]
  })
  style('curly', ...curls)
  style('cap', [box(0.63, 0.25, 0.59, 0.12), 0, 0.21, -0.01], [box(0.5, 0.05, 0.32, 0.025), 0, 0.13, 0.36])
  style('shawl', [box(0.68, 0.22, 0.6, 0.1), 0, 0.23, -0.03], [box(0.66, 0.72, 0.24, 0.11), 0, -0.05, -0.2], [box(0.12, 0.66, 0.46, 0.06), 0.3, -0.06, -0.02], [box(0.12, 0.66, 0.46, 0.06), -0.3, -0.06, -0.02], [box(0.64, 0.17, 0.5, 0.08), 0, -0.33, 0.02], [box(0.24, 0.42, 0.09, 0.04), 0.12, -0.55, 0.2])

  fuse(body, trunk)
  return {
    body,
    dress(look: Look) {
      skin.color.set(look.skin)
      tone.color.set(look.tone)
      top.color.set(look.top)
      legs.color.set(look.legs)
      glasses.visible = look.glasses
      for (const [name, group] of Object.entries(styles)) group.visible = name === look.hair
    },
    /** `stride` is how far the limbs swing at `phase` of the step; a driver sits. */
    pose(phase: number, stride: number, sits = false) {
      const s = Math.sin(phase) * stride
      legL.rotation.x = sits ? -1.45 : s
      legR.rotation.x = sits ? -1.45 : -s
      armL.rotation.x = sits ? -1.15 : -s * 0.9
      armR.rotation.x = sits ? -1.15 : s * 0.9
      head.rotation.x = 0
      trunk.rotation.x = stride * 0.08
    },
    /** Greets with the right hand while it is dressed up. */
    wave(t: number) {
      const up = Math.max(0, Math.min(1, Math.sin(t * 0.9) * 3))
      armR.rotation.x = -2.7 * up
      armR.rotation.z = -0.09 - up * (0.25 + 0.25 * Math.sin(t * 9))
      head.rotation.y = Math.sin(t * 0.7) * 0.15
    },
    settle() {
      armR.rotation.z = -0.09
      head.rotation.y = 0
    },
  }
}
