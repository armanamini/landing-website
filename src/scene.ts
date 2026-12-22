import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { build, climb, draw, LAUNCH, launch, orbit, talk } from './acts.ts'
import { loose, LOOSE, pencil, products, rocket, shadow } from './models.ts'
import type { Kind } from './screens.ts'
import { fill } from './swarm.ts'

const STEP = 1 / 60

/** What the beads spell or play at each stop of the page, in page order. A product stands in front of the first four. */
const STOPS: { word?: string; act?: 'talk' | 'draw' | 'launch' | 'build'; kind?: Kind; colors: string[] }[] = [
  { word: 'وب‌سایت', kind: 'site', colors: ['#3a5cff', '#5876ff', '#9db0ff'] },
  { word: 'اپلیکیشن', kind: 'app', colors: ['#7d55ff', '#9676ff', '#c9b6ff'] },
  { word: 'فروشگاه', kind: 'shop', colors: ['#ff6a30', '#ff8552', '#ffc02e'] },
  { word: 'پنل مدیریت', kind: 'panel', colors: ['#12c48c', '#38d3a2', '#9ce8d0'] },
  { act: 'talk', colors: ['#6a3dff', '#15151f', '#ff7a55', '#ffffff'] },
  { act: 'draw', colors: ['#15151f', '#3a5cff', '#ff5a1f', '#b9c4f5'] },
  { act: 'launch', colors: ['#d3d8ee', '#ff5a1f', '#ffc02e', '#0fb58c', '#6f8bff'] },
  { act: 'build', colors: ['#ffffff', '#3f62ff', '#8f6bff', '#ff6a30', '#19c795'] },
]
const DARK = STOPS.length - 1 // the last stop is on black, where the beads turn metallic

type Lamp = [color: string, power: number, w: number, h: number, x: number, y: number, z: number]
const DAY: Lamp[] = [
  ['#ffffff', 3, 14, 5, -4, 13, 6],
  ['#ffffff', 2, 4, 14, 14, 3, 6],
  ['#ffd2c2', 2, 4, 12, -14, -2, 6],
]

/** Draws a word once, one unit wide, and fills it with beads. */
function spell(word: string, count: number, layers: number) {
  const size = 1200
  const canvas = document.createElement('canvas')
  const c = canvas.getContext('2d', { willReadFrequently: true })!
  const font = (px: number) => `900 ${px}px 'Estedad Variable'`
  c.font = font(400)
  c.direction = 'rtl'
  let m = c.measureText(word)
  const px = (400 * size) / (m.actualBoundingBoxLeft + m.actualBoundingBoxRight)
  c.font = font(px)
  m = c.measureText(word)
  canvas.width = size
  canvas.height = Math.ceil(m.actualBoundingBoxAscent + m.actualBoundingBoxDescent)
  c.font = font(px) // resizing the canvas resets it
  c.direction = 'rtl'
  c.fillText(word, m.actualBoundingBoxLeft, m.actualBoundingBoxAscent)
  const { data, width, height } = c.getImageData(0, 0, canvas.width, canvas.height)
  const h = height / width
  const inside = (x: number, y: number) => {
    const i = Math.floor((x + 0.5) * width)
    const j = Math.floor((h / 2 - y) * width)
    return i >= 0 && j >= 0 && i < width && j < height && data[(j * width + i) * 4 + 3] > 127
  }
  return { h, ...fill(inside, count, 0.5, h / 2, layers) }
}

/** `at()` is the page position in stops. Throws when WebGL is unavailable. */
export function mountScene(host: HTMLElement, still: boolean, at: () => number) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' })
  renderer.toneMapping = THREE.NeutralToneMapping
  host.append(renderer.domElement)
  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 100)
  const FAR = 12
  const sun = new THREE.DirectionalLight('#fff4ee', 2)
  sun.position.set(-3, 6, 5)
  scene.add(sun)

  const light = (wall: string, lamps: Lamp[]) => {
    const room = new THREE.Scene()
    room.add(new THREE.Mesh(new THREE.SphereGeometry(30), new THREE.MeshBasicMaterial({ color: wall, side: THREE.BackSide })))
    for (const [color, power, w, h, x, y, z] of lamps) {
      const lamp = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }))
      lamp.material.color.set(color).multiplyScalar(power)
      lamp.position.set(x, y, z)
      lamp.lookAt(0, 0, 0)
      room.add(lamp)
    }
    return new THREE.PMREMGenerator(renderer).fromScene(room, 0.015).texture
  }
  scene.environment = light('#8f9cc4', DAY)

  let ratio = Math.min(devicePixelRatio, 2)
  const view = { w: 1, h: 1, narrow: false }
  function resize() {
    const { clientWidth: w, clientHeight: h } = host
    if (!w || !h) return
    renderer.setPixelRatio(ratio)
    renderer.setSize(w, h)
    camera.aspect = w / h
    camera.updateProjectionMatrix()
    view.h = 2 * Math.tan((camera.fov * Math.PI) / 360) * FAR
    view.w = view.h * camera.aspect
    view.narrow = w < h
  }
  new ResizeObserver(resize).observe(host)
  resize()

  // ── products and the pieces around them ────────────────────

  const blob = shadow()
  const floor = new THREE.PlaneGeometry(1, 1)
  const kinds = STOPS.flatMap((s) => s.kind ?? [])
  const solids = kinds.map((kind) => {
    const { body, open } = products[kind]()
    const pivot = new THREE.Group()
    pivot.add(body)
    const dark = new THREE.Mesh(floor, blob)
    const around = LOOSE[kind].map((piece) => {
      const mesh = loose(piece)
      const under = new THREE.Mesh(floor, blob)
      scene.add(mesh, under)
      return { piece, mesh, under }
    })
    scene.add(pivot, dark)
    return { pivot, dark, around, open, size: 0, speed: 0 }
  })

  // ── beads ──────────────────────────────────────────────────

  const count = view.narrow ? 950 : 1700
  const forms = STOPS.map((s) => (s.word ? spell(s.word, count, s.kind ? 1 : 2) : null))
  const drawing = draw(count)
  const building = build(count)
  const plays = { talk: talk(count), draw: drawing, launch: launch(count), build: building }
  const pen = pencil()
  const ship = rocket()
  const props = new THREE.Group().add(pen, ship.body) // moves with the beads of a play
  scene.add(props)
  const skin = new THREE.MeshPhysicalMaterial({ roughness: 0.14, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.05 })
  const mesh = new THREE.InstancedMesh(new RoundedBoxGeometry(1.8, 1.8, 1.8, 2, 0.34), skin, count)
  mesh.frustumCulled = false
  scene.add(mesh)
  const order = Array.from({ length: count }, (_, i) => i).sort(() => Math.random() - 0.5)
  const beads = order.map((slot) => ({
    slot,
    p: new THREE.Vector3().randomDirection().multiplyScalar(4 + Math.random() * 7),
    v: new THREE.Vector3(),
    size: 0.01,
    // its own place on the belt, weight and tint
    angle: Math.random() * Math.PI * 2,
    reach: Math.random() ** 1.6,
    lift: (Math.random() - 0.5) * (Math.random() - 0.5) * 2,
    grain: 0.35 + Math.random() ** 2 * 1.15,
    pull: 22 + Math.random() * 34,
    hue: Math.random(),
    color: new THREE.Color('#ffffff'),
  }))

  let stop = -1
  let since = 0
  let wanted = false // the visitor asked to open the product
  let opened = 0
  let opening = 0
  let paint: THREE.Color[] = []
  const white = new THREE.Color('#ffffff')
  const spray = new THREE.Vector3()
  function burst(power: number) {
    if (still) return
    for (const b of beads) {
      b.v.add(spray.randomDirection().multiplyScalar(power * (0.4 + Math.random())))
      // a twist around the vertical axis turns the cloud into a whirl
      b.v.x += b.p.z * power * 0.5
      b.v.z += (2.5 - b.p.x) * power * 0.25
    }
  }

  // ── pointer ────────────────────────────────────────────────

  const mouse = { x: 0, y: 0, on: false }
  const look = { x: 0, y: 0 }
  if (!still) {
    addEventListener('pointermove', (e) => {
      mouse.x = (e.clientX / innerWidth) * 2 - 1
      mouse.y = 1 - (e.clientY / innerHeight) * 2
      mouse.on = e.pointerType === 'mouse' || e.isPrimary
    })
    document.documentElement.addEventListener('pointerleave', () => (mouse.on = false))
    addEventListener('pointerdown', (e) => {
      const x = ((e.clientX / innerWidth) * 2 - 1) * (view.w / 2)
      const y = (1 - (e.clientY / innerHeight) * 2) * (view.h / 2)
      for (const b of beads) {
        spray.set(b.p.x - x, b.p.y - y, b.p.z + 0.4)
        const d = spray.length()
        if (d < 2.4) b.v.addScaledVector(spray, ((2.4 - d) * 7) / d)
      }
    })
  }

  // ── one step ───────────────────────────────────────────────

  const home = new THREE.Vector3()
  const lean = new THREE.Euler()
  const beltLean = new THREE.Euler(-1.2, 0, 0.16, 'ZXY')
  const hit = new THREE.Vector3()
  const spot = { x: 0, y: 0, z: 0 }
  const tip = new THREE.Vector3()
  const ahead = new THREE.Vector3()
  const UP = new THREE.Vector3(0, 1, 0)

  /** The rocket at second `c` of its round: put together, lit, gone, then small around the globe. */
  function fly(c: number) {
    const { body } = ship
    const { smoothstep } = THREE.MathUtils
    ship.build((c - 0.1) / 1.9)
    if (c < LAUNCH.globe) {
      const shake = c > LAUNCH.light ? 0.004 : 0
      body.position.set(Math.sin(c * 71) * shake, climb(c) + Math.sin(c * 83) * shake, 0)
      body.rotation.set(0, c * 0.7, 0)
      body.scale.setScalar(1)
      return
    }
    orbit(c, spot)
    body.position.set(spot.x, spot.y, spot.z)
    orbit(c + 0.03, spot)
    ahead.set(spot.x, spot.y, spot.z).sub(body.position).normalize()
    body.quaternion.setFromUnitVectors(UP, ahead)
    body.scale.setScalar(Math.max(0.0001, 0.42 * smoothstep(c, LAUNCH.globe + 0.4, LAUNCH.globe + 1) * (1 - smoothstep(c, LAUNCH.end - 0.5, LAUNCH.end))))
  }
  let clock = 0
  const heads = [...document.querySelectorAll<HTMLElement>('.stop h2')]

  function simulate() {
    const page = at()
    const target = Math.round(page)
    if (target !== stop) {
      const first = stop < 0
      stop = target
      since = still ? 9 : first ? -0.4 : 0
      paint = STOPS[stop].colors.map((c) => new THREE.Color(c))
      skin.metalness = stop === DARK ? 0.35 : 0
      if (!first) burst(6)
    }
    since += STEP
    if (!still) clock += STEP
    look.x += ((mouse.on ? mouse.x : 0) - look.x) * 0.05
    look.y += ((mouse.on ? mouse.y : 0) - look.y) * 0.05
    opening += (((wanted ? 1 : 0) - opened) * 70 - opening * 11) * STEP
    opened = still ? (wanted ? 1 : 0) : opened + opening * STEP

    const off = stop - page // it leaves with the scroll
    const drop = -off * view.h * 0.85
    const unit = view.narrow ? Math.min(view.w * 0.23, view.h * 0.12) : view.h * 0.142
    const stand = view.h * (-0.15 + opened * 0.1) + drop

    solids.forEach((s, i) => {
      const here = i === stop
      const goal = here && since > 0.45 ? 1 : 0
      s.speed += ((goal - s.size) * (goal ? 95 : 160) - s.speed * (goal ? 11 : 24)) * STEP
      s.size = still ? goal : Math.max(0, s.size + s.speed * STEP)
      const seen = s.size > 0.002
      s.pivot.visible = s.dark.visible = seen
      const wild = here ? (1 - s.size) * 3.2 : 0 // it spins into place
      if (here) {
        s.pivot.position.set(0, stand + Math.sin(clock * 0.9) * 0.04, 0.4)
        s.pivot.rotation.set(
          -0.1 - look.y * 0.3 + Math.sin(clock * 0.6) * 0.04 + opened * 0.3,
          -0.32 + look.x * 0.5 + Math.sin(clock * 0.5) * 0.1 + off * 2.4 + wild - opened * 0.42,
          0.08 + wild * 0.15 + opened * 0.06,
        )
        s.open(opened)
      }
      s.pivot.scale.setScalar(Math.max(0.0001, s.size * unit))
      s.dark.position.set(unit * 0.25, s.pivot.position.y - unit * 0.55, -1.2)
      s.dark.scale.set(unit * 5 * s.size, unit * 4.6 * s.size, 1)
      s.around.forEach(({ piece: [, , px, high, big, turn], mesh, under }, k) => {
        // a tall screen has free room only above, under the word and under the product
        const py = !view.narrow ? high : high > 0 ? 0.335 : high > -0.25 ? 0.075 : -0.335
        const from = i - page
        mesh.visible = under.visible = Math.abs(from) < 1
        if (!mesh.visible) return
        // nearer pieces travel faster, and an open product pushes them outwards
        const away = 1 + opened * 0.12
        const px2 = px * (view.narrow ? 0.98 : 1) * view.w * away - look.x * big * 0.12
        const py2 = py * view.h * away - from * view.h * (0.85 + big * 0.4) - look.y * big * 0.08 + Math.sin(clock * 0.7 + k * 2) * 0.03
        const s1 = unit * big * (view.narrow ? 0.62 : 0.78)
        mesh.position.set(px2, py2, 0)
        mesh.scale.setScalar(s1)
        mesh.rotation.set(0.35 * Math.sin(k * 2.1) + Math.sin(clock * 0.5 + k) * 0.12 + from * 1.5, 0.45 * Math.cos(k * 1.7) + Math.sin(clock * 0.4 + k) * 0.15 + from, turn + from * 0.8)
        under.position.set(px2 + s1 * 0.12, py2 - s1 * 0.2, -0.5)
        // no shadow on the coloured half
        under.scale.setScalar(s1 * 1.9 * (py > 0 ? Math.max(0, 1 - opened) : 1))
      })
    })

    const form = forms[stop]
    const { act } = STOPS[stop]
    const play = act && plays[act]
    const { h } = play ?? form!
    const flat = stop >= solids.length
    // on a tall screen the word sits between the bar and the heading
    const top = view.narrow && flat ? heads[stop].offsetTop : 0
    const px = view.h / host.clientHeight
    // the word fills the width behind a product, and takes the left half beside a text
    const wide = flat
      ? Math.min(
          view.w * (view.narrow ? (play ? 0.8 : 0.62) : 0.4),
          (view.narrow ? Math.min(view.h * (play ? 0.5 : 0.3), Math.max(0, top - 104) * px) : view.h * (play ? 0.64 : 0.55)) / h,
        )
      : Math.min(view.w * (view.narrow ? 0.9 : 0.8), (view.h * 0.42) / h)
    const x = flat && !view.narrow ? -view.w * 0.23 : 0
    const y = (flat ? (view.narrow ? 0.5 - (top + 72) / 2 / host.clientHeight : 0) : view.narrow ? 0.24 : 0.19) * view.h + drop
    const belt = !flat && wanted
    lean.set(-look.y * (flat ? 0.35 : 0.12), look.x * (flat ? 0.5 : 0.14) + (flat ? Math.sin(clock * 0.4) * 0.18 : 0), 0)
    hit.set(mouse.x * (view.w / 2), mouse.y * (view.h / 2), 0)

    const time = play ? (still ? play.rest : Math.max(0, since)) : 0
    props.visible = !!play
    if (play) {
      props.position.set(x, y, 0)
      props.rotation.copy(lean)
      props.scale.setScalar(wide)
      pen.visible = act === 'draw'
      ship.body.visible = act === 'launch'
      if (act === 'draw') {
        drawing.pen(time, spot)
        // the hand is slower than the line, which rounds off its corners
        pen.position.lerp(tip.set(spot.x, spot.y, spot.z), still ? 1 : 0.2)
        pen.rotation.set((pen.position.y - spot.y) * 2, 0, (pen.position.x - spot.x) * 2)
      } else if (act === 'launch') fly(time % LAUNCH.cycle)
    }
    for (const b of beads) {
      let r: number
      if (play) {
        r = play.place(b.slot, time, spot) * wide
        home.set(spot.x, spot.y, spot.z).multiplyScalar(wide).applyEuler(lean)
        home.x += x
        home.y += y
        if (r < 0) {
          b.p.copy(home)
          b.v.set(0, 0, 0)
          b.size = r = 0
          b.color.copy(paint[play.tint(b.slot, time)])
        }
      } else if (belt) {
        const a = b.angle + clock * (0.24 - b.reach * 0.1)
        const reach = (2.1 + b.reach * 1.6) * unit
        home.set(Math.cos(a) * reach, Math.sin(a) * reach, b.lift * unit * 0.9).applyEuler(beltLean)
        home.y += stand - unit * 0.7
        r = unit * 0.06 * b.grain
      } else {
        const [hx, hy, hz] = form!.points[b.slot]
        home.set(hx * wide, hy * wide, hz * wide)
        // a slow swell runs through the word
        const swell = still ? 0 : Math.sin(hx * 9 - clock * 1.6)
        home.z += swell * 0.09 - (flat ? 0 : 0.5)
        home.applyEuler(lean)
        home.x += x
        home.y += y
        r = form!.gap * wide * (0.53 + swell * 0.05)
      }
      if (still) {
        b.p.copy(home)
        b.size = r
      } else {
        const drag = 6.4
        b.v.x += ((home.x - b.p.x) * b.pull - b.v.x * drag) * STEP
        b.v.y += ((home.y - b.p.y) * b.pull - b.v.y * drag) * STEP
        b.v.z += ((home.z - b.p.z) * b.pull - b.v.z * drag) * STEP
        if (mouse.on) {
          const dx = b.p.x - hit.x
          const dy = b.p.y - hit.y
          const d = Math.hypot(dx, dy, b.p.z * 0.5)
          const near = view.h * 0.17
          if (d < near) {
            const push = ((near - d) / near) * 130 * STEP
            b.v.x += (dx / (d + 0.05)) * push
            b.v.y += (dy / (d + 0.05)) * push
            b.v.z += push * 0.8
          }
        }
        b.p.addScaledVector(b.v, STEP)
        b.size += (r - b.size) * 0.08
      }
      b.color.lerp(play ? paint[play.tint(b.slot, time)] : belt && b.hue < 0.5 ? white : paint[b.hue < 0.68 ? 0 : b.hue < 0.9 ? 1 : 2], still ? 1 : 0.07)
    }
  }

  // ── loop ───────────────────────────────────────────────────

  const matrix = new THREE.Matrix4()
  const turn = new THREE.Quaternion()
  const angles = new THREE.Euler()
  const scale = new THREE.Vector3()
  let last = 0
  let owed = 0
  let slow = 0
  renderer.setAnimationLoop((now) => {
    const dt = (now - last) / 1000
    last = now
    // a device that keeps missing frames gets fewer pixels; longer gaps are a throttled tab
    slow = dt > 0.028 && dt < 0.12 ? slow + 1 : Math.max(0, slow - 1)
    if (slow > 40 && ratio > 1) {
      ratio = Math.max(1, ratio * 0.75)
      slow = 0
      resize()
    }
    owed = Math.min(owed + dt, STEP * 3)
    while (owed >= STEP) {
      simulate()
      owed -= STEP
    }
    beads.forEach((b, i) => {
      // whatever flies tumbles; whatever has arrived lies square, and now and then a row of quarter turns runs through
      const wave = (((clock * 0.22 - b.p.x * 0.07 + b.p.y * 0.03) % 1) + 1) % 1
      angles.set(b.v.y * -0.14, b.v.x * 0.14 + THREE.MathUtils.smoothstep(wave, 0, 0.16) * (Math.PI / 2), 0)
      if (wanted && stop < solids.length) angles.set(b.angle * 3 + clock * 0.5, b.angle * 5 + clock * 0.4, 0)
      matrix.compose(b.p, turn.setFromEuler(angles), scale.setScalar(b.size))
      mesh.setMatrixAt(i, matrix)
      mesh.setColorAt(i, b.color)
    })
    mesh.instanceMatrix.needsUpdate = true
    mesh.instanceColor!.needsUpdate = true
    camera.position.set(look.x * 0.7, look.y * 0.45, FAR)
    camera.lookAt(0, 0, 0)
    renderer.render(scene, camera)
  })

  return {
    /** Pulls the current product apart, or puts it back together. */
    open(on: boolean) {
      if (on !== wanted) burst(on ? 5 : 3)
      wanted = on
    },
    burst,
    /** Which of the form's choices the last stop builds. */
    pick: building.pick,
  }
}
