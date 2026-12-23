import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { fuse } from './person.ts'
import { drive, keepIn, type Mover, type Solid } from './roam.ts'
import type { scenery } from './scenery.ts'

const { sin, cos, PI, hypot, min, max, exp, sqrt } = Math

/** Something to get on: `board` is where to stand for it, `seat` is what then carries the visitor. */
export type Ride = {
  title: string
  board: [x: number, z: number]
  seat: THREE.Object3D
  /** How far off the camera stays, and whether it turns along. */
  far: number
  /** How high over the seat it hangs, unless the usual height is fine. */
  above?: number
  /** How far the camera looks to the left of where it goes. */
  aside?: number
  follows: boolean
  speed: () => number
  /** Brings a seat to the one who gets on. */
  call?: () => void
  /** For what the visitor moves by hand. */
  steer?: (right: number, ahead: number, dt: number) => void
  leave?: () => void
}

export const LAKE: Solid[] = [{ x: -22, z: 4, r: 12 }, { x: -16, z: -10, r: 9 }, { x: -28, z: -6, r: 8 }]
const DOCK = { x: -11.4, z: 9.4 }

export function park(scene: THREE.Scene, nature: ReturnType<typeof scenery>, booths: { x: number; z: number; angle: number }[], pines: [x: number, z: number, size: number][]) {
  const { glow, air } = nature
  const matte = (color: string, k = 0.12, roughness = 0.5) => glow(new THREE.MeshStandardMaterial({ color, roughness }), k)
  const white = matte('#ffffff')
  const steel = matte('#e8ecf5')
  const ruby = matte('#e5203a', 0.3)
  const gold = matte('#ffc02e', 0.4)
  const ink = matte('#20233a')
  const bulb = matte('#ffcf7a', 2.2)
  const solids: Solid[] = [...LAKE]
  const spot = new THREE.Object3D()
  const hue = new THREE.Color()
  const COLOURS = ['#e5203a', '#ffc02e', '#1f7bff', '#12a37a', '#8a4dff', '#ff7ab0']

  function put(parent: THREE.Object3D, g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0) {
    const mesh = new THREE.Mesh(g, m)
    mesh.position.set(x, y, z)
    mesh.castShadow = mesh.receiveShadow = true
    parent.add(mesh)
    return mesh
  }
  function many(parent: THREE.Object3D, g: THREE.BufferGeometry, m: THREE.Material, n: number, color?: (i: number) => string) {
    const mesh = new THREE.InstancedMesh(g, m, n)
    mesh.castShadow = mesh.receiveShadow = true
    mesh.frustumCulled = false
    if (color) for (let i = 0; i < n; i++) mesh.setColorAt(i, hue.set(color(i)))
    parent.add(mesh)
    return mesh
  }
  const group = (x: number, y: number, z: number, parent: THREE.Object3D = scene) => {
    const g = new THREE.Group()
    g.position.set(x, y, z)
    parent.add(g)
    return g
  }
  /** A bar between two points. */
  function bar(parent: THREE.Object3D, a: THREE.Vector3Like, b: THREE.Vector3Like, r: number, m: THREE.Material) {
    const [from, to] = [new THREE.Vector3().copy(a), new THREE.Vector3().copy(b)]
    const mesh = put(parent, new THREE.CylinderGeometry(r, r, from.distanceTo(to), 8), m)
    mesh.position.lerpVectors(from, to, 0.5)
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.sub(from).normalize())
    return mesh
  }
  const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)
  function stripes(color: string, n: number) {
    const canvas = Object.assign(document.createElement('canvas'), { width: n * 32, height: 8 })
    const c = canvas.getContext('2d')!
    for (let i = 0; i < n; i++) {
      c.fillStyle = i % 2 ? '#ffffff' : color
      c.fillRect(i * 32, 0, 32, 8)
    }
    const map = new THREE.CanvasTexture(canvas)
    map.colorSpace = THREE.SRGBColorSpace
    return glow(new THREE.MeshStandardMaterial({ map, roughness: 0.7, side: THREE.DoubleSide }), 0.4)
  }
  const ticks: ((dt: number, t: number) => void)[] = []
  const rides: Ride[] = []

  // ── big wheel ──────────────────────────────────────────────

  {
    const [HUB, R, N] = [13.4, 11, 12]
    const base = group(23, 0, -14)
    solids.push({ x: 18, z: -14, r: 1.5 }, { x: 28, z: -14, r: 1.5 })
    const frame = group(0, 0, 0, base)
    for (const z of [-2, 2]) {
      for (const x of [-5, 5]) bar(frame, v(x, 0, z), v(0, HUB, z * 0.7), 0.26, white)
      bar(frame, v(-2.6, HUB * 0.48, z * 0.86), v(2.6, HUB * 0.48, z * 0.86), 0.14, white)
    }
    for (const x of [-5, 5]) put(frame, new THREE.BoxGeometry(2, 0.5, 5.2), ink, x, 0.25, 0)
    bar(frame, v(0, HUB, -1.9), v(0, HUB, 1.9), 0.5, ruby)
    put(frame, new THREE.BoxGeometry(5, 0.4, 3), steel, 0, 0.2, 3.2)
    fuse(frame)
    const wheel = group(0, HUB, 0, base)
    for (const z of [-1.3, 1.3]) {
      put(wheel, new THREE.TorusGeometry(R, 0.13, 6, 72), ruby, 0, 0, z)
      put(wheel, new THREE.TorusGeometry(R * 0.62, 0.08, 6, 60), white, 0, 0, z)
      for (let i = 0; i < 48; i++) put(wheel, new THREE.SphereGeometry(0.14, 6, 5), bulb, sin((i / 48) * 2 * PI) * R, cos((i / 48) * 2 * PI) * R, z * 1.12)
      for (let i = 0; i < N; i++) {
        const a = (i / N) * 2 * PI
        bar(wheel, v(0, 0, z), v(sin(a) * R, cos(a) * R, z), 0.06, white)
        for (let k = 1; k < 7; k++) put(wheel, new THREE.SphereGeometry(0.1, 6, 5), bulb, sin(a) * R * (k / 7), cos(a) * R * (k / 7), z * 1.12)
      }
    }
    for (let i = 0; i < N; i++) {
      const a = (i / N) * 2 * PI
      bar(wheel, v(sin(a) * R, cos(a) * R, -1.3), v(sin(a) * R, cos(a) * R, 1.3), 0.07, steel)
    }
    fuse(wheel)
    const tint = (i: number) => COLOURS[i % COLOURS.length]
    const tubs = many(base, mergeGeometries([new THREE.CylinderGeometry(1.05, 0.8, 0.85, 16, 1, true).translate(0, -1.85, 0), new THREE.CylinderGeometry(0.8, 0.8, 0.08, 16).translate(0, -2.25, 0)]), glow(new THREE.MeshStandardMaterial({ roughness: 0.4, side: THREE.DoubleSide }), 0.35), N, tint)
    const roofs = many(base, new THREE.ConeGeometry(1.25, 0.6, 16).translate(0, 0.05, 0), matte('#ffffff', 0.35), N, tint)
    const posts = many(base, mergeGeometries([0, 1, 2, 3].map((k) => new THREE.CylinderGeometry(0.035, 0.035, 1.3, 5).translate(cos(k * PI / 2 + PI / 4) * 0.95, -0.85, sin(k * PI / 2 + PI / 4) * 0.95))), white, N)
    const seat = group(0, 0, 0, base)
    let turn = 0
    let mine = 0
    ticks.push((dt) => {
      turn += dt * 0.13
      wheel.rotation.z = -turn
      for (let i = 0; i < N; i++) {
        const a = turn + (i / N) * 2 * PI
        spot.position.set(sin(a) * R, HUB + cos(a) * R, 0)
        spot.rotation.set(0, 0, sin(turn * 9 + i) * 0.04)
        spot.scale.setScalar(1)
        spot.updateMatrix()
        for (const m of [tubs, roofs, posts]) m.setMatrixAt(i, spot.matrix)
        if (i === mine) seat.position.copy(spot.position).y -= 2.55
      }
      for (const m of [tubs, roofs, posts]) m.instanceMatrix.needsUpdate = true
    })
    rides.push({
      title: 'چرخ‌وفلک', board: [23, -8], seat, far: 10, follows: false, speed: () => 0,
      call: () => (mine = (Math.round(((PI - turn) / (2 * PI)) * N) % N + N) % N), // the lowest one
    })
  }

  // ── roller coaster ─────────────────────────────────────────

  {
    const path = new THREE.CatmullRomCurve3([[6, 1.5, -20], [-3, 1.5, -20.5], [-9.5, 3, -24], [-14, 8, -29], [-13, 13.2, -34.5], [-5, 13.4, -37.5], [3, 7, -37.5], [9, 2.4, -34.5], [15, 7.6, -33], [23, 9, -29.5], [30, 6.2, -24.5], [29.5, 3.2, -19.8], [22, 4, -21.5], [14, 2, -22.5]].map(([x, y, z]) => v(x, y, z)), true, 'centripetal')
    const N = 360
    const at = path.getSpacedPoints(N).slice(0, N)
    const LONG = path.getLength()
    const get = (i: number) => at[((i % N) + N) % N]
    const frames = at.map((_, i) => {
      const along = get(i + 1).clone().sub(get(i - 1)).normalize()
      // leans into the bends
      const pull = get(i + 4).clone().add(get(i - 4)).addScaledVector(at[i], -2).setY(0)
      const up = v(0, 1, 0).addScaledVector(pull, 0.42).normalize()
      const left = up.clone().cross(along).normalize()
      return { along, left, up: along.clone().cross(left) }
    })
    const track = group(0, 0, 0)
    const rail = (side: number, drop: number, r: number, m: THREE.Material) => put(track, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(at.filter((_, i) => i % 2 === 0).map((p, i) => p.clone().addScaledVector(frames[i * 2].left, side).addScaledVector(frames[i * 2].up, drop)), true), N, r, 6, true), m)
    rail(0.55, 0, 0.09, ruby)
    rail(-0.55, 0, 0.09, ruby)
    rail(0, -0.4, 0.17, ruby)
    fuse(track)
    const ties = many(track, new THREE.BoxGeometry(1.2, 0.09, 0.16).translate(0, -0.1, 0), white, N / 2)
    const basis = new THREE.Matrix4()
    for (let i = 0; i < N / 2; i++) {
      const f = frames[i * 2]
      ties.setMatrixAt(i, basis.makeBasis(f.left, f.up, f.along).setPosition(at[i * 2]))
    }
    const feet = at.map((p, i) => ({ p, i })).filter(({ p, i }) => i % 9 === 0 && p.y > 1.2 && LAKE.every((l) => hypot(p.x - l.x, p.z - l.z) > l.r - 1))
    const legs = many(track, new THREE.CylinderGeometry(0.16, 0.2, 1, 8).translate(0, 0.5, 0), white, feet.length)
    feet.forEach(({ p }, i) => {
      spot.position.set(p.x, 0, p.z)
      spot.rotation.set(0, 0, 0)
      spot.scale.set(1, p.y - 0.4, 1)
      spot.updateMatrix()
      legs.setMatrixAt(i, spot.matrix)
      solids.push({ x: p.x, z: p.z, r: 0.3 })
    })
    // nobody walks through the low parts
    at.forEach((p, i) => i % 5 === 0 && p.y < 2.7 && solids.push({ x: p.x, z: p.z, r: 0.95 }))
    const station = group(0, 0, 0)
    put(station, new THREE.BoxGeometry(9, 1.1, 1.8), steel, 1, 0.55, -18.2)
    for (const x of [-3, 5]) bar(station, v(x, 1.1, -17.6), v(x, 4.4, -17.6), 0.1, white)
    put(station, new THREE.BoxGeometry(9.6, 0.2, 4.6), ruby, 1, 4.5, -19.2)
    for (let i = 0; i < 16; i++) put(station, new THREE.SphereGeometry(0.11, 6, 5), bulb, -3.6 + i * 0.61, 4.35, -16.88)
    fuse(station)
    for (let x = -3; x <= 5; x += 1.6) solids.push({ x, z: -18.2, r: 1 })

    const cars = Array.from({ length: 4 }, (_, i) => {
      const c = group(0, 0, 0)
      put(c, new THREE.BoxGeometry(1.25, 0.6, 1.9), i ? matte('#1f3bff', 0.4, 0.25) : gold, 0, 0.42, 0)
      put(c, new THREE.BoxGeometry(1.25, 0.75, 0.2), i ? white : ruby, 0, 0.95, -0.8)
      if (!i) put(c, new THREE.ConeGeometry(0.6, 1, 4).rotateY(PI / 4).rotateX(PI / 2).scale(1.02, 0.55, 1), ruby, 0, 0.45, 1.4)
      fuse(c)
      return c
    })
    const seat = group(0, 0.05, -0.25, cars[3]) // the last one, with the whole train in view
    const TOP = at.reduce((m, p) => max(m, p.y), 0)
    const crest = at.findIndex((p) => p.y === TOP)
    let s = 0
    let speed = 5
    const p = v(0, 0, 0)
    ticks.push((dt) => {
      const i = ((s / LONG) * N + N) % N
      // a chain pulls it up, from there on it lives on its height, and brakes before the station
      const goal = i < crest ? (i < 12 ? 3 : 5.5) : i > N - 26 ? 5 : sqrt(2 * 9.8 * max(0, TOP - at[Math.floor(i)].y) + 16)
      speed += (goal - speed) * (1 - exp(-(i > crest && i < N - 26 ? 6 : 1.6) * dt))
      s = (s + speed * dt) % LONG
      cars.forEach((c, k) => {
        const u = (((s - k * 2.15) / LONG) * N + 2 * N) % N
        const [a, f] = [Math.floor(u), frames[Math.floor(u)]]
        const g = frames[(a + 1) % N]
        const w = u - a
        basis.makeBasis(p.lerpVectors(f.left, g.left, w).clone(), p.lerpVectors(f.up, g.up, w).clone(), p.lerpVectors(f.along, g.along, w).clone())
        c.quaternion.setFromRotationMatrix(basis)
        c.position.lerpVectors(at[a], get(a + 1), w)
      })
    })
    rides.push({
      title: 'ترن هوایی', board: [1, -15.6], seat, far: 7.5, above: 2.2, follows: true, speed: () => speed,
      call: () => {
        s = LONG * 0.02
        speed = 0
      },
    })
  }

  // ── carousel ───────────────────────────────────────────────

  {
    const base = group(22, 0, 15)
    solids.push({ x: 22, z: 15, r: 5.8 })
    put(base, new THREE.CylinderGeometry(5.8, 6, 0.35, 48), ruby, 0, 0.17, 0)
    const spin = group(0, 0.35, 0, base)
    put(spin, new THREE.CylinderGeometry(5.5, 5.5, 0.12, 48), matte('#f3d9a4', 0.3), 0, 0.06, 0)
    put(spin, new THREE.CylinderGeometry(1, 1, 4.4, 12), gold, 0, 2.2, 0)
    put(spin, new THREE.ConeGeometry(6.2, 2, 32, 1, true), stripes('#e5203a', 32), 0, 5.4, 0)
    put(spin, new THREE.CylinderGeometry(6.2, 6.2, 0.55, 32, 1, true), stripes('#ffc02e', 32), 0, 4.2, 0)
    put(spin, new THREE.SphereGeometry(0.35, 16, 12), gold, 0, 6.5, 0)
    for (let i = 0; i < 32; i++) put(spin, new THREE.SphereGeometry(0.13, 6, 5), bulb, sin((i / 32) * 2 * PI) * 6.25, 4.2, cos((i / 32) * 2 * PI) * 6.25)
    const N = 8
    for (let i = 0; i < N; i++) put(spin, new THREE.CylinderGeometry(0.05, 0.05, 4.2, 8), gold, sin((i / N) * 2 * PI) * 4.1, 2.1, cos((i / N) * 2 * PI) * 4.1)
    fuse(spin)
    const horse = mergeGeometries([
      new THREE.CapsuleGeometry(0.34, 0.9, 4, 12).rotateX(PI / 2),
      new THREE.CapsuleGeometry(0.2, 0.55, 4, 10).rotateX(0.65).translate(0, 0.5, 0.75),
      new THREE.CapsuleGeometry(0.15, 0.32, 4, 10).rotateX(1.9).translate(0, 0.86, 1.08),
      new THREE.CapsuleGeometry(0.08, 0.6, 3, 8).rotateX(-0.6).translate(0, 0.05, -0.95),
      ...[[0.17, 0.5, 0.7], [-0.17, 0.5, 0.25], [0.17, -0.5, -0.25], [-0.17, -0.5, -0.7]].map(([x, z, r]) => new THREE.CapsuleGeometry(0.08, 0.62, 3, 8).translate(0, -0.35, 0).rotateX(-r).translate(x, -0.2, z)),
      ...[0.08, -0.08].map((x) => new THREE.ConeGeometry(0.05, 0.16, 6).translate(x, 1.12, 0.93)),
    ])
    const herd = many(spin, horse, matte('#ffffff', 0.25, 0.35), N, (i) => ['#ffffff', '#ffb3cf', '#bcd7ff', '#ffe39a'][i % 4])
    const saddles = many(spin, new THREE.BoxGeometry(0.72, 0.1, 0.55).translate(0, 0.36, -0.05), ruby, N)
    const seat = group(0, 0, 0, spin)
    ticks.push((dt, t) => {
      spin.rotation.y += dt * 0.5
      for (let i = 0; i < N; i++) {
        const a = (i / N) * 2 * PI
        spot.position.set(sin(a) * 4.1, 1.45 + sin(t * 2 + i * 1.6) * 0.32, cos(a) * 4.1)
        spot.rotation.set(0, a + PI / 2, 0)
        spot.scale.setScalar(1)
        spot.updateMatrix()
        herd.setMatrixAt(i, spot.matrix)
        saddles.setMatrixAt(i, spot.matrix)
        if (i) continue
        seat.position.copy(spot.position).y -= 0.42
        seat.rotation.copy(spot.rotation)
      }
      herd.instanceMatrix.needsUpdate = saddles.instanceMatrix.needsUpdate = true
    })
    rides.push({ title: 'اسب چرخان', board: [16, 17.6], seat, far: 5.6, above: 0.6, aside: 0.95, follows: true, speed: () => 0 })
  }

  // ── flying chairs ──────────────────────────────────────────

  {
    const [N, L] = [12, 4.6]
    const base = group(31.5, 0, 1)
    solids.push({ x: 31.5, z: 1, r: 1.6 })
    put(base, new THREE.CylinderGeometry(1.5, 1.7, 0.6, 24), ink, 0, 0.3, 0)
    put(base, new THREE.CylinderGeometry(0.45, 0.6, 9, 16), stripes('#1f7bff', 8), 0, 4.6, 0)
    const spin = group(0, 9, 0, base)
    put(spin, new THREE.ConeGeometry(3.6, 1.3, 32, 1, true), stripes('#1f7bff', 24), 0, 0.95, 0)
    put(spin, new THREE.CylinderGeometry(3.6, 3.3, 0.5, 32), white, 0, 0.1, 0)
    for (let i = 0; i < 24; i++) put(spin, new THREE.SphereGeometry(0.12, 6, 5), bulb, sin((i / 24) * 2 * PI) * 3.62, 0.18, cos((i / 24) * 2 * PI) * 3.62)
    fuse(spin)
    const chains = many(spin, mergeGeometries([0.3, -0.3].map((x) => new THREE.CylinderGeometry(0.02, 0.02, L, 4).translate(x, -L / 2, 0))), steel, N)
    const chairs = many(spin, mergeGeometries([new THREE.BoxGeometry(0.75, 0.1, 0.6).translate(0, -L, 0), new THREE.BoxGeometry(0.75, 0.6, 0.1).translate(0, -L + 0.3, -0.3)]), matte('#ffffff', 0.35), N, (i) => COLOURS[i % COLOURS.length])
    const seat = group(0, 0, 0, spin)
    const tilt = new THREE.Quaternion()
    ticks.push((dt, t) => {
      const pace = 0.62 + 0.38 * sin(t * 0.25)
      spin.rotation.y += dt * (0.35 + pace * 0.95)
      const out = pace * 0.8
      for (let i = 0; i < N; i++) {
        const a = (i / N) * 2 * PI
        spot.position.set(sin(a) * 3.2, 0, cos(a) * 3.2)
        // faces the way it flies and swings outwards, which is to its right
        spot.quaternion.setFromAxisAngle(tiltAxis.set(0, 1, 0), a + PI / 2).multiply(tilt.setFromAxisAngle(tiltAxis.set(0, 0, 1), -out))
        spot.scale.setScalar(1)
        spot.updateMatrix()
        chains.setMatrixAt(i, spot.matrix)
        chairs.setMatrixAt(i, spot.matrix)
        if (i) continue
        seat.position.set(0, -L - 0.62, 0).applyQuaternion(spot.quaternion).add(spot.position)
        seat.quaternion.copy(spot.quaternion)
      }
      chains.instanceMatrix.needsUpdate = chairs.instanceMatrix.needsUpdate = true
    })
    rides.push({ title: 'صندلی پرنده', board: [28, 4], seat, far: 9, follows: true, speed: () => 0 })
  }

  // ── lake, jetty and boat ───────────────────────────────────

  {
    const water = new THREE.Mesh(
      new THREE.PlaneGeometry(52, 46).rotateX(-PI / 2),
      new THREE.ShaderMaterial({
        uniforms: { ...air, rainy: air.wet, uSnow: air.snow, uNight: air.night, pools: { value: LAKE.map((l) => v(l.x, l.z, l.r)) } },
        vertexShader: 'varying vec3 p; void main() { vec4 w = modelMatrix * vec4(position, 1.); p = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
        fragmentShader: `
          uniform vec3 top, mid, low, sunAt, pools[3]; uniform float time, uNight, uSnow, rainy, gloom; varying vec3 p;
          float hash(vec2 q) { return fract(sin(dot(q, vec2(127.1, 311.7))) * 43758.5); }
          void main() {
            float s = 0.;
            for (int i = 0; i < 3; i++) s += exp(-1.4 * (length(p.xz - pools[i].xy) - pools[i].z));
            float d = -log(s) / 1.4 + sin(p.x * .9) * sin(p.z * 1.1) * .18;
            if (d > 1.1) discard;
            // slopes of a few waves that run across each other
            vec2 n = vec2(0.);
            vec2 q = p.xz;
            float a = .075;
            for (int i = 0; i < 6; i++) {
              float k = 1.1 * pow(1.62, float(i)), t = float(i) * 2.4 + .6;
              vec2 way = vec2(cos(t), sin(t));
              n += way * cos(dot(q, way) * k + time * (.8 + sqrt(k) * .9)) * a;
              a *= .86;
            }
            float ring = 0.;
            for (int i = 0; i < 2; i++) {
              vec2 cell = floor(q * 1.3 + float(i) * .5);
              float t = time * 1.4 + hash(cell + float(i) * 7.) * 9.;
              vec2 c = vec2(hash(cell + floor(t)), hash(cell.yx + floor(t) + 3.)) * .6 + .2;
              float r = length(fract(q * 1.3 + float(i) * .5) - c);
              ring += smoothstep(.06, 0., abs(r - fract(t) * .4)) * (1. - fract(t));
            }
            float ice = uSnow * smoothstep(-5.5, -1., d);
            vec3 N = normalize(vec3(-n.x, 1., -n.y) * vec3(1. - ice * .9, 1., 1. - ice * .9));
            vec3 V = normalize(cameraPosition - p), R = reflect(-V, N);
            R.y = abs(R.y);
            vec3 sky = mix(mix(low, mid, smoothstep(-.02, .2, R.y)), top, smoothstep(.12, .75, R.y));
            sky = mix(sky, mix(vec3(.55, .62, .72), vec3(.05, .06, .12), uNight), gloom * .9);
            vec3 deep = mix(mix(vec3(.02, .34, .4), vec3(.01, .13, .24), smoothstep(-1., -7., d)), vec3(.01, .03, .1), uNight);
            float f = .1 + .9 * pow(1. - max(dot(N, V), 0.), 4.);
            vec3 c = mix(deep, sky, f);
            // the path of the sun on the water
            float g = max(dot(R, sunAt), 0.);
            c += mix(vec3(1., .74, .38), vec3(.5, .6, 1.) * .6, uNight) * (pow(g, 140.) * 14. + pow(g, 14.) * .6) * (1. - gloom) * (1. - ice);
            c += ring * rainy * .3;
            c = mix(c, vec3(.78, .87, .95) * mix(1., .22, uNight), ice * .85);
            c += smoothstep(.22, .0, abs(d + .3 + sin(time * 1.1 + p.x) * .12)) * .4 * (1. - uNight * .7);
            // sand around it
            vec3 sand = mix(vec3(.86, .7, .42), vec3(.84, .89, .97), uSnow) * mix(1., .16, uNight) * (1. - rainy * .3);
            c = mix(c, sand, smoothstep(-.05, .08, d));
            gl_FragColor = vec4(c, 1.);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`,
      }),
    )
    water.position.set(-21, 0.05, -1)
    scene.add(water)

    const wood = matte('#a9713f', 0.05, 0.8)
    const jetty = group(DOCK.x, 0, DOCK.z)
    jetty.rotation.y = Math.atan2(-22 - DOCK.x, 4 - DOCK.z)
    for (let i = 0; i < 12; i++) put(jetty, new THREE.BoxGeometry(1.9, 0.1, 0.36), wood, 0, 0.3, i * 0.42)
    for (const x of [-0.85, 0.85]) for (const z of [0.1, 2.4, 4.6]) put(jetty, new THREE.CylinderGeometry(0.1, 0.1, 1, 8), wood, x, 0.35, z)
    fuse(jetty)

    const HOME: Mover = { x: -16.8, z: 9.2, heading: -2.4, speed: 0 }
    const m = { ...HOME }
    const boat = group(m.x, 0, m.z)
    const hull = glow(new THREE.MeshStandardMaterial({ color: '#b52a2f', roughness: 0.35, side: THREE.DoubleSide }), 0.15)
    put(boat, new THREE.SphereGeometry(1, 28, 10, 0, 2 * PI, PI / 2, PI / 2).scale(0.95, 0.62, 2.3), hull, 0, 0.55, 0)
    put(boat, new THREE.TorusGeometry(1, 0.055, 8, 48).rotateX(PI / 2).scale(0.95, 1, 2.3), white, 0, 0.55, 0)
    put(boat, new THREE.CircleGeometry(1, 28).rotateX(-PI / 2).scale(0.8, 1, 2), wood, 0, 0.16, 0)
    for (const z of [-1.1, 0.1, 1.2]) put(boat, new THREE.BoxGeometry(z ? 1.6 : 1.8, 0.08, 0.42), wood, 0, 0.42, z)
    fuse(boat)
    const oars = [1, -1].map((x) => {
      const o = group(x * 0.95, 0.62, 0.35, boat)
      put(o, new THREE.CylinderGeometry(0.035, 0.035, 2.3, 8).rotateZ(PI / 2), wood, x * 0.75, 0, 0)
      put(o, new THREE.BoxGeometry(0.6, 0.04, 0.24), white, x * 2, 0, 0)
      fuse(o)
      return { o, x }
    })
    const seat = group(0, -0.24, 0.05, boat)
    let manned = false
    let stroke = 0
    ticks.push((dt, t) => {
      if (!manned && hypot(m.x - HOME.x, m.z - HOME.z) > 0.6) {
        // drifts back to the jetty for the next one
        const k = 1 - exp(-0.5 * dt)
        m.x += (HOME.x - m.x) * k
        m.z += (HOME.z - m.z) * k
      }
      stroke += dt * (manned ? min(3.4, Math.abs(m.speed) * 1.5) : 0)
      for (const { o, x } of oars) {
        o.rotation.y = sin(stroke) * 0.55 * x
        o.rotation.z = -x * (0.2 + max(0, cos(stroke)) * -0.22)
      }
      boat.position.set(m.x, sin(t * 1.3) * 0.035, m.z)
      boat.rotation.set(sin(t * 1.1) * 0.02, m.heading, sin(t * 0.9) * 0.03)
    })
    rides.push({
      title: 'قایق', board: [DOCK.x, DOCK.z], seat, far: 8, follows: true, speed: () => m.speed,
      call: () => (manned = true),
      leave: () => (manned = false),
      steer(right, ahead, dt) {
        drive(m, ahead * 0.3, 0, dt)
        m.speed = max(-1.8, min(4, m.speed * exp(-0.35 * dt)))
        m.heading -= right * 0.95 * dt
        if (keepIn(m, 1.7, LAKE)) m.speed *= exp(-3 * dt)
      },
    })
  }

  // ── booths, balloons, flags and lights ─────────────────────

  const tent = mergeGeometries([new THREE.CylinderGeometry(1.9, 1.9, 2.1, 24, 1, true, 0.5, 2 * PI - 1).translate(0, 1.05, 0), new THREE.ConeGeometry(2.5, 1.7, 24, 1, true).translate(0, 2.9, 0)])
  const cloths = ['#e5203a', '#1f7bff', '#ff9d1f'].map((c) => stripes(c, 16))
  cloths.forEach((cloth, k) => {
    const mine = booths.filter((_, i) => i % 3 === k)
    const mesh = many(scene, tent, cloth, mine.length)
    mine.forEach((b, i) => {
      spot.position.set(b.x, 0, b.z)
      spot.rotation.set(0, b.angle, 0)
      spot.scale.setScalar(1.15)
      spot.updateMatrix()
      mesh.setMatrixAt(i, spot.matrix)
    })
  })
  for (const b of booths) solids.push({ x: b.x, z: b.z, r: 2.4 })
  const balloons = many(scene, mergeGeometries([new THREE.SphereGeometry(0.42, 16, 12).scale(1, 1.18, 1), new THREE.CylinderGeometry(0.012, 0.012, 2.2, 4).translate(0, -1.6, 0)]), matte('#ffffff', 0.6, 0.25), booths.length * 5, (i) => COLOURS[i % COLOURS.length])
  ticks.push((_, t) => {
    for (let i = 0; i < balloons.count; i++) {
      const b = booths[Math.floor(i / 5)]
      spot.position.set(b.x + cos(b.angle) * 2.6 + sin(i * 2.4) * 0.5, 3.4 + (i % 5) * 0.42 + sin(t + i) * 0.08, b.z - sin(b.angle) * 2.6 + cos(i * 2.4) * 0.5)
      spot.rotation.set(sin(t * 0.9 + i) * 0.1, 0, cos(t * 0.8 + i) * 0.1)
      spot.scale.setScalar(1)
      spot.updateMatrix()
      balloons.setMatrixAt(i, spot.matrix)
    }
    balloons.instanceMatrix.needsUpdate = true
  })

  // strings of lights and flags over the way in
  const poles = group(0, 0, 0)
  const hang: THREE.Vector3[] = []
  for (const z of [57.5, 62.5, 67.5]) {
    for (const x of [-9.4, 9.4]) {
      bar(poles, v(x, 0, z), v(x, 6.2, z), 0.12, white)
      put(poles, new THREE.SphereGeometry(0.24, 12, 8), gold, x, 6.3, z)
      solids.push({ x, z, r: 0.3 })
    }
    for (let i = 1; i < 24; i++) hang.push(v(-9.4 + (i / 24) * 18.8, 6.1 - sin((i / 24) * PI) * 1.1, z))
  }
  fuse(poles)
  const flag = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([-0.26, 0, 0, 0.26, 0, 0, 0, -0.62, 0], 3))
  flag.computeVertexNormals()
  const flags = many(scene, flag, glow(new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.8 }), 0.4), hang.length, (i) => COLOURS[i % COLOURS.length])
  const lights = many(scene, new THREE.SphereGeometry(0.1, 8, 6), bulb, hang.length)
  hang.forEach((p, i) => {
    spot.position.copy(p)
    spot.rotation.set(0, 0, 0)
    spot.scale.setScalar(1)
    spot.updateMatrix()
    flags.setMatrixAt(i, spot.matrix)
    spot.position.x += 0.4
    spot.updateMatrix()
    lights.setMatrixAt(i, spot.matrix)
  })

  // ── pines ──────────────────────────────────────────────────

  const tier = (r: number, h: number, y: number) => new THREE.ConeGeometry(r, h, 9).translate(0, y, 0)
  const tones = [new THREE.CylinderGeometry(0.2, 0.28, 1.3, 7).translate(0, 0.65, 0), tier(1.75, 2.3, 2.1), tier(1.4, 2.1, 3.4), tier(1, 1.8, 4.6), tier(0.55, 1.3, 5.7)].map((g, i) => {
    const c = hue.set(['#7a5236', '#1f6b45', '#25794d', '#2d8857', '#379864'][i])
    return g.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: g.attributes.position.count }, () => [c.r, c.g, c.b]).flat(), 3))
  })
  const wood = many(scene, mergeGeometries(tones), glow(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, flatShading: true }), 0.04, 0.62), 1 + pines.length, (i) => ['#ffffff', '#e2f2e0', '#cfe6d4'][i % 3])
  pines.forEach(([x, z, size], i) => {
    spot.position.set(x, 0, z)
    spot.rotation.set(0, i * 1.7, 0)
    spot.scale.set(size, size * (0.9 + (i % 5) * 0.08), size)
    spot.updateMatrix()
    wood.setMatrixAt(i, spot.matrix)
  })
  wood.count = pines.length

  return { rides, solids, tick: (dt: number, t: number) => ticks.forEach((f) => f(dt, t)) }
}
const tiltAxis = new THREE.Vector3()
