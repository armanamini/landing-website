import * as THREE from 'three'
import { mountBackdrop } from './backdrop.ts'
import { build, climb, draw, LAUNCH, launch, orbit, talk } from './acts.ts'
import { createCrystals, heroCrystals } from './crystals.ts'
import { pencil, products, rocket, shadow, beadGlass, type Product } from './models.ts'
import type { Kind } from './screens.ts'
import { fill } from './swarm.ts'

const STEP = 1 / 60

/** What the beads spell or play at each stop of the page, in page order. A product stands in front of the first four. */
const STOPS: { word?: string; act?: 'talk' | 'draw' | 'launch' | 'build'; kind?: Kind; colors: string[] }[] = [
  { word: 'وب‌سایت', kind: 'site', colors: ['#585858', '#777777', '#a9a9a9'] },
  { word: 'اپلیکیشن', kind: 'app', colors: ['#4d4d4d', '#727272', '#a9a9a9'] },
  { word: 'فروشگاه', kind: 'shop', colors: ['#545454', '#858585', '#b1b1b1'] },
  { word: 'پنل مدیریت', kind: 'panel', colors: ['#585858', '#6e6e6e', '#a9a9a9'] },
  { act: 'talk', colors: ['#636363', '#585858', '#7e7e7e', '#aeaeae'] },
  { act: 'draw', colors: ['#585858', '#636363', '#7e7e7e', '#999999'] },
  { act: 'launch', colors: ['#999999', '#7e7e7e', '#a3a3a3', '#5c5c5c', '#636363'] },
  { act: 'build', colors: ['#aeaeae', '#636363', '#646464', '#7e7e7e', '#7f7f7f'] },
]

type Lamp = [color: string, power: number, w: number, h: number, x: number, y: number, z: number]
const DAY: Lamp[] = [
  ['#ffffff', 3.2, 9, 1.5, -4, 13, 6],
  ['#ffffff', 4.5, 1.4, 12, 14, 3, 6],
  ['#ffc588', 5.2, 1.7, 10, -14, -2, 6],
]

/** Draws a word once, one unit wide, and fills it with beads. */
function spell(word: string, count: number, layers: number) {
  const size = 1200
  const canvas = document.createElement('canvas')
  const c = canvas.getContext('2d', { willReadFrequently: true })!
  const font = (px: number) => `900 ${px}px 'Peyda'`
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
  const sun = new THREE.DirectionalLight('#ffffff', 0.85)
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
    const generator = new THREE.PMREMGenerator(renderer)
    const environment = generator.fromScene(room, 0.015).texture
    generator.dispose()
    room.children.forEach((lamp) => {
      if (lamp instanceof THREE.Mesh) {
        lamp.geometry.dispose()
        lamp.material.dispose()
      }
    })
    return environment
  }
  scene.environment = light('#b9b9ba', DAY)
  const backdrop = mountBackdrop(scene)

  let frame = 0
  let quality = 1
  let ratio = 1
  let screenHeight = 1
  function invalidate() {
    if (!frame && !document.hidden) frame = requestAnimationFrame(render)
  }
  const copy = document.querySelector<HTMLElement>('#website .more')!
  const action = document.querySelector<HTMLElement>('#website .solid')!
  const view = { w: 1, h: 1, narrow: false, artTop: 0, artScale: 1 }
  function resize() {
    const { clientWidth: w, clientHeight: h } = host
    if (!w || !h) return
    screenHeight = h
    ratio = Math.max(0.7, Math.min(devicePixelRatio, 2, Math.sqrt(1900000 / (w * h))) * quality)
    if (renderer.domElement.width !== Math.floor(w * ratio) || renderer.domElement.height !== Math.floor(h * ratio)) {
      renderer.setDrawingBufferSize(w, h, ratio)
    }
    invalidate()
    camera.aspect = w / h
    camera.updateProjectionMatrix()
    view.h = 2 * Math.tan((camera.fov * Math.PI) / 360) * FAR
    view.w = view.h * camera.aspect
    view.narrow = w < h || w <= 700
    // The mobile composition fits between the service copy and the order button.
    const top = copy.offsetTop + copy.offsetHeight + 14
    const usable = Math.max(100, action.offsetTop - top - 12)
    view.artScale = Math.min(w * 0.9 / 747, usable / 790) * view.h / h
    view.artTop = view.h * (0.5 - top / h) - (usable * view.h / h - view.artScale * 790) * 0.35
    backdrop.resize(view.narrow ? 0 : -view.w * 0.205, w, h)
  }
  const observer = new ResizeObserver(resize)
  observer.observe(host)
  observer.observe(copy)
  resize()

  // ── products and the pieces around them ────────────────────

  const blob = shadow()
  const floor = new THREE.PlaneGeometry(1, 1)
  const kinds = STOPS.flatMap((s) => s.kind ?? [])
  const crystal = createCrystals(invalidate)
  const solids = kinds.map((kind) => {
    const pivot = new THREE.Group()
    let product: Product | undefined
    function prepare() {
      if (!product) {
        product = products[kind]()
        pivot.add(product.body)
      }
      return product
    }
    const dark = new THREE.Mesh(floor, blob)
    const around = heroCrystals.map((_, index) => crystal(index))
    scene.add(...around)
    scene.add(pivot, dark)
    return { pivot, dark, around, prepare, size: 0, speed: 0 }
  })

  // ── beads ──────────────────────────────────────────────────

  // Prepare the next product while the visitor is reading the first section.
  if (view.narrow && 'requestIdleCallback' in window) {
    requestAnimationFrame(() => requestAnimationFrame(() => {
      requestIdleCallback(() => {
        if (document.hidden || at() !== 0) return
        const phone = solids[1].prepare()
        phone.body.traverse((part) => {
          if (part instanceof THREE.Mesh && part.material.map) {
            renderer.initTexture(part.material.map)
          }
        })
      })
    }))
  }

  const count = view.narrow ? 950 : 1700
  // Only generate geometry, canvas text and motions when their section needs them.
  const forms: ReturnType<typeof spell>[] = []
  let drawing: ReturnType<typeof draw> | undefined
  let building: ReturnType<typeof build> | undefined
  let conversation: ReturnType<typeof talk> | undefined
  let launching: ReturnType<typeof launch> | undefined
  let choice = 0
  const props = new THREE.Group()
  let pen: ReturnType<typeof pencil> | undefined
  let ship: ReturnType<typeof rocket> | undefined
  function playFor(act: typeof STOPS[number]['act']) {
    switch (act) {
      case 'talk': return conversation ??= talk(count)
      case 'draw':
        if (!pen) {
          pen = pencil()
          props.add(pen)
        }
        return drawing ??= draw(count)
      case 'launch':
        if (!ship) {
          ship = rocket()
          props.add(ship.body)
        }
        return launching ??= launch(count)
      case 'build':
        if (!building) {
          building = build(count)
          building.pick(choice)
        }
        return building
    }
  }
  scene.add(props)
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1.8, 1.8, 1.8), beadGlass(), count)
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  mesh.frustumCulled = false
  mesh.visible = false
  scene.add(mesh)
  const order = Array.from({ length: count }, (_, i) => i)
  for (let i = count - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[order[i], order[j]] = [order[j], order[i]]
  }
  const beads = order.map((slot) => ({
    slot,
    p: new THREE.Vector3().randomDirection().multiplyScalar(4 + Math.random() * 7),
    v: new THREE.Vector3(),
    size: 0,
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
  const white = new THREE.Color('#838383')
  const spray = new THREE.Vector3()
  function burst(power: number) {
    if (still || !mesh.visible) return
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
      if (!mesh.visible) return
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
    if (!ship) return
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

  function simulate(snap: boolean, elapsed: number) {
    const page = at()
    const target = Math.round(page)
    if (target !== stop) {
      const first = stop < 0
      stop = target
      since = still ? 9 : 0
      if (first && solids[stop]) {
        solids[stop].size = 1
        opened = wanted ? 1 : 0
      }
      paint = STOPS[stop].colors.map((c) => new THREE.Color(c))
      if (!first) burst(6)
    }
    since += elapsed
    if (!still) clock += elapsed
    look.x += ((mouse.on ? mouse.x : 0) - look.x) * 0.05
    look.y += ((mouse.on ? mouse.y : 0) - look.y) * 0.05
    opening += (((wanted ? 1 : 0) - opened) * 70 - opening * 11) * STEP
    if (snap) opening = 0
    opened = snap ? (wanted ? 1 : 0) : opened + opening * STEP

    const off = stop - page // it leaves with the scroll
    const drop = -off * view.h * 0.85
    const unit = view.narrow ? Math.min(view.w * 0.21, view.h * 0.12) : Math.min(view.h * 0.142, view.w * 0.09)
    const centerX = view.narrow ? 0 : -view.w * 0.205
    const centerY = view.h * (view.narrow ? -0.15 : 0.025)
    const stand = centerY + view.h * (-0.08 + opened * 0.06) + drop

    const artUnit = view.narrow ? view.artScale : Math.min(view.h / 941, view.w / 1672)
    const tabletX = view.narrow ? -18 * artUnit : -view.w * 0.174
    const tabletY = view.narrow ? view.artTop - 605 * artUnit : -view.h * 0.195
    solids.forEach((s, i) => {
      const here = i === stop
      const goal = here ? 1 : 0
      s.speed += ((goal - s.size) * (goal ? 95 : 160) - s.speed * (goal ? 11 : 24)) * STEP
      if (snap) s.speed = 0
      s.size = snap ? goal : Math.max(0, s.size + s.speed * STEP)
      const seen = s.size > 0.002
      s.pivot.visible = s.dark.visible = seen
      const wild = here ? (1 - s.size) * 3.2 : 0 // it spins into place
      if (here) {
        s.pivot.position.set(centerX, stand + Math.sin(clock * 0.9) * 0.04, 0.4)
        s.pivot.rotation.set(
          -0.1 - look.y * 0.3 + Math.sin(clock * 0.6) * 0.04 + opened * 0.3,
          -0.32 + look.x * 0.5 + Math.sin(clock * 0.5) * 0.1 + off * 2.4 + wild - opened * 0.42,
          0.08 + wild * 0.15 + opened * 0.06,
        )
        if (i === 0) {
          s.pivot.position.set(tabletX, tabletY + drop + Math.sin(clock * 0.9) * artUnit * 4, 0.4)
          s.pivot.rotation.set(-0.31 - look.y * 0.06, 0.59 + look.x * 0.09 + off * 2.4 + wild, -0.06, 'YXZ')
        }
        s.prepare().open(opened * 0.58)
      }
      s.pivot.scale.setScalar(Math.max(0.0001, s.size * (i === 0 ? 148 * artUnit : unit)))
      s.dark.position.set(s.pivot.position.x + unit * 0.25, s.pivot.position.y - unit * 0.55, -1.2)
      s.dark.scale.set(unit * 5 * s.size, unit * 4.6 * s.size, 1)
      s.around.forEach((cube, k) => {
        const from = i - page
        cube.visible = Math.abs(from) < 1
        if (!cube.visible) return
        const { x, y, width } = heroCrystals[k]
        const side = k === 1 ? 1 : -1
        let cx, cy, size
        if (i === 0) {
          cx = view.narrow ? (x - 567.5) * artUnit : (x / 1672 - 0.5) * view.w
          cy = view.narrow ? view.artTop - (y - 54) * artUnit : (0.5 - y / 941) * view.h
          size = width * artUnit
        } else {
          const spread = view.narrow ? 0.29 : 0.145
          cx = centerX + side * view.w * spread * (1 + opened * 0.04)
          cy = centerY + view.h * [0.26, -0.15, -0.24][k] * (view.narrow ? 0.69 : 0.9)
          size = unit * [2.05, 1.45, 1.06][k] * (view.narrow ? 0.74 : 1)
        }
        const drift = still ? 0 : Math.sin(clock * 0.7 + k * 2) * size * 0.009
        cube.position.set(cx - look.x * size * 0.02, cy + drift - from * (view.h + size * 0.4), 0)
        cube.scale.setScalar(size)
        cube.rotation.set(-look.y * 0.025 + from * 0.21, look.x * 0.045 + from * 0.32, 0)
      })
    })

    mesh.visible = stop !== 0 || !wanted
    props.visible = false
    if (!mesh.visible) return

    const { act, word } = STOPS[stop]
    const play = playFor(act)
    const flat = stop >= solids.length
    const belt = !flat && wanted
    const form = !belt && word ? (forms[stop] ??= spell(word, count, 1)) : null
    const h = play?.h ?? form?.h ?? 1
    const top = view.narrow && flat ? heads[stop].offsetTop : 0
    const px = view.h / screenHeight
    const wide = flat
      ? Math.min(
          view.w * (view.narrow ? (play ? 0.8 : 0.62) : 0.4),
          (view.narrow ? Math.min(view.h * (play ? 0.5 : 0.3), Math.max(0, top - 104) * px) : view.h * (play ? 0.64 : 0.55)) / h,
        )
      : Math.min(view.w * (view.narrow ? 0.8 : 0.44), (view.h * 0.42) / h)
    const x = centerX
    const y = (flat ? (view.narrow ? 0.5 - (top + 72) / 2 / screenHeight : 0) : view.narrow ? 0.08 : 0.32) * view.h + drop
    lean.set(-look.y * (flat ? 0.35 : 0.12), look.x * (flat ? 0.5 : 0.14) + (flat ? Math.sin(clock * 0.4) * 0.18 : 0), 0)
    hit.set(mouse.x * (view.w / 2), mouse.y * (view.h / 2), 0)

    const time = play ? (still ? play.rest : Math.max(0, since)) : 0
    props.visible = !!play
    if (play) {
      props.position.set(x, y, 0)
      props.rotation.copy(lean)
      props.scale.setScalar(wide)
      if (pen) pen.visible = act === 'draw'
      if (ship) ship.body.visible = act === 'launch'
      if (act === 'draw' && pen && drawing) {
        drawing.pen(time, spot)
        // the hand is slower than the line, which rounds off its corners
        pen.position.lerp(tip.set(spot.x, spot.y, spot.z), snap ? 1 : 0.2)
        pen.rotation.set((pen.position.y - spot.y) * 2, 0, (pen.position.x - spot.x) * 2)
      } else if (act === 'launch') fly(time % LAUNCH.cycle)
    }
    for (const b of beads) {
      if (belt && b.slot % 7 !== 0 && b.size < 0.0005) {
        b.size = 0
        continue
      }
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
        const reach = (1.7 + b.reach * 1.15) * unit
        home.set(Math.cos(a) * reach, Math.sin(a) * reach, b.lift * unit * 0.9).applyEuler(beltLean)
        home.x += centerX
        home.y += stand - unit * 0.58
        r = b.slot % 7 === 0 ? unit * 0.048 * b.grain : 0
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
      if (snap) {
        b.v.set(0, 0, 0)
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
      b.color.lerp(play ? paint[play.tint(b.slot, time)] : belt && b.hue < 0.5 ? white : paint[b.hue < 0.68 ? 0 : b.hue < 0.9 ? 1 : 2], snap ? 1 : 0.07)
    }
  }

  // ── loop ───────────────────────────────────────────────────

  const glassTint = new THREE.Color()
  const colorless = new THREE.Color('#ffffff')
  const matrix = new THREE.Matrix4()
  const turn = new THREE.Quaternion()
  const angles = new THREE.Euler()
  const scale = new THREE.Vector3()
  let last = 0
  let owed = 0
  let slow = 0
  function render(now: number) {
    frame = 0
    if (!still) invalidate()
    const dt = last ? (now - last) / 1000 : STEP
    last = now
    slow = dt > 0.028 && dt < 0.25 ? slow + 1 : Math.max(0, slow - 1)
    if (slow > 30 && ratio > 0.8) {
      quality *= 0.8
      slow = 0
      resize()
    }
    // A throttled frame must not stretch a short transition across several seconds.
    const snap = still || dt > 0.18
    owed = snap ? STEP : Math.min(owed + dt, STEP * 4)
    if (owed < STEP - 0.00001) return
    while (owed >= STEP - 0.00001) {
      simulate(snap, snap ? Math.min(dt, 1) : STEP)
      owed -= STEP
    }
    if (mesh.visible) {
      let visible = 0
      for (const b of beads) {
        if (b.size < 0.0005) continue
        if (wanted && stop < solids.length) {
          angles.set(b.angle * 3 + clock * 0.5, b.angle * 5 + clock * 0.4, 0)
        } else {
          const wave = (((clock * 0.22 - b.p.x * 0.07 + b.p.y * 0.03) % 1) + 1) % 1
          angles.set(b.v.y * -0.14, b.v.x * 0.14 + THREE.MathUtils.smoothstep(wave, 0, 0.16) * (Math.PI / 2), 0)
        }
        matrix.compose(b.p, turn.setFromEuler(angles), scale.setScalar(b.size))
        mesh.setMatrixAt(visible, matrix)
        mesh.setColorAt(visible, glassTint.copy(b.color).lerp(colorless, 0.94))
        visible++
      }
      mesh.count = visible
      if (visible && mesh.instanceColor) {
        mesh.instanceMatrix.addUpdateRange(0, visible * 16)
        mesh.instanceColor.addUpdateRange(0, visible * 3)
        mesh.instanceMatrix.needsUpdate = mesh.instanceColor.needsUpdate = true
      }
    }
    camera.position.set(look.x * 0.7, look.y * 0.45, FAR)
    camera.lookAt(0, 0, 0)
    backdrop.update(clock, snap || since < 0.6 || Math.abs(at() - stop) > 0.001)
    renderer.render(scene, camera)
  }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      cancelAnimationFrame(frame)
      frame = 0
    } else {
      last = 0
      invalidate()
    }
  })
  invalidate()

  return {
    invalidate,
    /** Pulls the current product apart, or puts it back together. */
    open(on: boolean) {
      if (on !== wanted) burst(on ? 5 : 3)
      wanted = on
      invalidate()
    },
    burst,
    /** Which of the form's choices the last stop builds. */
    pick(index: number) {
      choice = index
      building?.pick(index)
      invalidate()
    },
  }
}
