import '@fontsource-variable/estedad'
import './world.css'
import * as THREE from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import page from '../index.html?raw'
import { loose, pencil, products, rocket } from './models.ts'
import { cls63, outdoors } from './cls.ts'
import { LAKE, park, type Ride } from './park.ts'
import { asLook, CHOICES, person, randomLook, type Look } from './person.ts'
import { clear, drive, fall, placeAt, rise, swing, walk, type Hill, type Mover, type Solid } from './roam.ts'
import { scenery, sparks, type Weather } from './scenery.ts'
import { draw, spell, type Kind } from './screens.ts'

const $ = <T extends Element = HTMLElement>(selector: string) => document.querySelector<T>(selector)!
const fa = (n: number) => n.toLocaleString('fa')
const { sin, cos, PI, hypot, min, max, exp } = Math
const RING = 50 // middle of the round road
const OUT = 68 // where the places stand
const EDGE = 105
const NEAR = 11.5

// ── what there is to see comes from the page itself, so both always say the same ──

const source = new DOMParser().parseFromString(page, 'text/html')
const brand = source.querySelector<HTMLImageElement>('.brand img')!.alt
const COLOURS = ['#6a3dff', '#dd4309', '#00875f', '#1f3bff'] // for the sections that bring none of their own
const KINDS: Kind[] = ['site', 'app', 'shop', 'panel'] // the demos, in the order of the page
const stops = [...source.querySelectorAll<HTMLElement>('.details article:not([data-panel=redesign]), .process article, #start')].map((s, i) => ({
  title: s.querySelector('h2, h3')!.textContent!,
  text: s.querySelector('p')?.textContent ?? 'بگو چه لازم داری تا شروع کنیم.',
  items: [...s.querySelectorAll('li')].map((li) => li.textContent!),
  order: s.dataset.panel ? source.querySelector<HTMLElement>(`.choices [data-id="${s.dataset.panel}"]`) : null,
  tint: s.style.getPropertyValue('--tint') || COLOURS[i % COLOURS.length],
  isForm: s.id === 'start',
}))

function start() {
  const host = $('.view')
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
  const touch = matchMedia('(pointer: coarse)').matches

  // ── light and lens ─────────────────────────────────────────

  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' })
  renderer.toneMapping = THREE.NeutralToneMapping
  renderer.shadowMap.enabled = true
  renderer.shadowMap.autoUpdate = false
  host.append(renderer.domElement)
  const scene = new THREE.Scene()
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture
  const sun = new THREE.DirectionalLight()
  sun.castShadow = true
  sun.shadow.mapSize.set(touch ? 1024 : 1536, touch ? 1024 : 1536)
  sun.shadow.normalBias = 0.06
  Object.assign(sun.shadow.camera, { left: -38, right: 38, top: 38, bottom: -38, near: 1, far: 130 })
  scene.add(sun, sun.target)
  const camera = new THREE.PerspectiveCamera(48, 1, 0.3, 900)
  const nature = scenery(scene, sun, touch)
  const { glow } = nature

  // as sharp as a fixed number of pixels allows, so a big screen costs no more than a small one
  let budget = touch ? 1.1e6 : 2e6
  function resize() {
    renderer.setPixelRatio(min(devicePixelRatio, 2, Math.sqrt(budget / (innerWidth * innerHeight))))
    renderer.setSize(innerWidth, innerHeight)
    camera.aspect = innerWidth / innerHeight
    camera.fov = camera.aspect < 1 ? 62 : 48
    camera.updateProjectionMatrix()
  }
  addEventListener('resize', resize)
  resize()

  // ── ground ─────────────────────────────────────────────────

  const matte = (color: string, roughness = 0.9, k = 0) => {
    const m = new THREE.MeshStandardMaterial({ color, roughness })
    return glow(m, k)
  }
  const solids: Solid[] = []
  function add(g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0, parent: THREE.Object3D = scene, shade = true) {
    const mesh = new THREE.Mesh(g, m)
    mesh.position.set(x, y, z)
    mesh.castShadow = shade
    mesh.receiveShadow = true
    parent.add(mesh)
    return mesh
  }
  const flat = (g: THREE.BufferGeometry) => g.rotateX(-PI / 2)
  const box = (w: number, h: number, d: number, r = 0.2) => new RoundedBoxGeometry(w, h, d, 2, r)
  const road = glow(new THREE.MeshStandardMaterial({ color: '#474d6b', roughness: 0.9 }), 0, 0.45)
  add(flat(new THREE.RingGeometry(RING - 5, RING + 5, 160)), road, 0, 0.03, 0, scene, false)
  add(flat(new THREE.PlaneGeometry(9, 98 - RING - 4)), road, 0, 0.025, (98 + RING) / 2, scene, false)
  const dash = new THREE.InstancedMesh(flat(new THREE.PlaneGeometry(0.28, 2.4)), matte('#ffffff', 0.9, 0.5), 72)
  const spot = new THREE.Object3D()
  for (let i = 0; i < 72; i++) {
    const a = (i / 72) * 2 * PI
    spot.position.set(sin(a) * RING, 0.05, cos(a) * RING)
    spot.rotation.y = a + PI / 2
    spot.updateMatrix()
    dash.setMatrixAt(i, spot.matrix)
  }
  dash.receiveShadow = true
  scene.add(dash)
  for (const r of [RING - 5, RING + 5]) add(flat(new THREE.RingGeometry(r - 0.18, r + 0.18, 128)), matte('#ffffff', 0.9, 0.3), 0, 0.045, 0, scene, false)

  /** Text on a clear plane, `h` high; it is as wide as its words. */
  function words(text: string, h: number, weight = 900) {
    const canvas = document.createElement('canvas')
    const c = canvas.getContext('2d')!
    const font = `${weight} 150px 'Estedad Variable'`
    c.font = font
    canvas.width = Math.ceil(c.measureText(text).width) + 24
    canvas.height = 240
    c.font = font
    c.direction = 'rtl'
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    c.fillStyle = '#fff'
    c.fillText(text, canvas.width / 2, 124)
    const map = new THREE.CanvasTexture(canvas)
    map.colorSpace = THREE.SRGBColorSpace
    map.anisotropy = 8
    return { map, w: (h * canvas.width) / canvas.height, h }
  }
  function sign(text: string, h: number, color: string, parent: THREE.Object3D, x: number, y: number, z: number, neon = true) {
    const { map, w } = words(text, h)
    const ink = new THREE.MeshBasicMaterial({ map, color, transparent: true, toneMapped: false })
    // like a neon sign after dark
    const [day, dark] = [new THREE.Color(color), new THREE.Color(color).lerp(new THREE.Color('#fff'), 0.45).multiplyScalar(1.25)]
    if (neon) nature.changes.push((n) => ink.color.lerpColors(day, dark, n))
    return add(new THREE.PlaneGeometry(w, h), ink, x, y, z, parent, false)
  }

  // ── the gate: whoever walks through this browser window is on the site ──

  const GATE = 73
  const white = matte('#ffffff', 0.4, 0.12)
  for (const x of [-7.6, 7.6]) {
    add(box(1.1, 8.6, 1.1, 0.35), white, x, 4.3, GATE)
    solids.push({ x, z: GATE, r: 0.9 })
  }
  add(box(16.4, 2.5, 1.2, 0.5), matte('#ffffff', 0.4, 0.5), 0, 8.6, GATE)
  ;['#ff5a1f', '#ffc02e', '#12a37a'].forEach((c, i) => add(new THREE.SphereGeometry(0.36, 24, 16), matte(c, 0.3, 1.2), -7.1 + i * 1.05, 8.6, GATE + 0.6))
  add(box(10.4, 1.5, 0.3, 0.14), matte('#e6ebf5', 0.9, 0.5), 2, 8.6, GATE + 0.55)
  sign(`شهربازی ${brand}`, 1.7, '#0d0d14', scene, 2, 8.55, GATE + 0.72, false)

  // ── the name in the middle, out of cubes that give way ─────

  const COUNT = 1100
  const WIDE = 20
  const name = spell(brand, COUNT, 2)
  const side = name.gap * WIDE
  const cubes = new THREE.InstancedMesh(new RoundedBoxGeometry(side * 0.94, side * 0.94, side * 0.94, 1, side * 0.12), matte('#ffffff', 0.35, 0.75), COUNT)
  cubes.castShadow = cubes.receiveShadow = true
  cubes.frustumCulled = false
  scene.add(cubes)
  const hue = new THREE.Color()
  const bits = name.points.map(([x, y, z], i) => {
    // the colours of the demos, from right to left
    cubes.setColorAt(i, hue.set(stops[min(3, Math.floor((0.5 - x) * 4))].tint).offsetHSL(0, 0, (Math.random() - 0.5) * 0.12))
    const home = new THREE.Vector3(x * WIDE, (y + name.h / 2) * WIDE + side, z * WIDE)
    return { home, p: home.clone(), v: new THREE.Vector3(), turn: 0 }
  })
  let restless = true
  function crumble(who: Mover, reach: number, dt: number) {
    const hit = hypot(who.x, who.z) < WIDE / 2 + reach
    if (!hit && !restless) return
    restless = false
    const push = 6 + Math.abs(who.speed) * 1.4
    bits.forEach((b, i) => {
      const [dx, dy, dz] = [b.p.x - who.x, b.p.y - 0.8, b.p.z - who.z]
      const d = hypot(dx, dy, dz)
      if (d < reach) {
        const k = ((reach - d) / reach) * push * dt * 22
        b.v.x += (dx / (d + 0.1)) * k + sin(who.heading) * who.speed * dt * 2
        b.v.y += (Math.abs(dy) / (d + 0.1)) * k + k * 0.4
        b.v.z += (dz / (d + 0.1)) * k + cos(who.heading) * who.speed * dt * 2
      }
      b.v.x += ((b.home.x - b.p.x) * 9 - b.v.x * 2.6) * dt
      b.v.y += ((b.home.y - b.p.y) * 9 - b.v.y * 2.6) * dt
      b.v.z += ((b.home.z - b.p.z) * 9 - b.v.z * 2.6) * dt
      b.p.addScaledVector(b.v, dt)
      if (b.p.y < side / 2) {
        b.p.y = side / 2
        b.v.y *= -0.4
      }
      const off = b.p.distanceTo(b.home)
      if (off > 0.01 || b.v.lengthSq() > 0.001) restless = true
      spot.position.copy(b.p)
      spot.rotation.set(off * 0.9, off * 0.7, 0)
      spot.updateMatrix()
      cubes.setMatrixAt(i, spot.matrix)
    })
    cubes.instanceMatrix.needsUpdate = true
  }

  // ── the places ─────────────────────────────────────────────

  type Show = (near: number, t: number, dt: number) => void
  function shade(o: THREE.Object3D) {
    o.traverse((m) => {
      m.castShadow = true
      if (m instanceof THREE.Mesh && m.material instanceof THREE.MeshStandardMaterial) glow(m.material, 0.35)
    })
    return o
  }
  function demo(kind: Kind, parent: THREE.Group): Show {
    const { body, open } = products[kind]()
    shade(body)
    body.scale.setScalar(2.5)
    parent.add(body)
    add(new THREE.CylinderGeometry(3, 3.3, 0.5, 48), white, 0, 0.25, 0, parent)
    return (near, t) => {
      open(near)
      body.position.set(0, 5 + (calm ? 0 : sin(t * 1.1) * 0.12), 0)
      body.rotation.set(-0.04, (calm ? 0 : sin(t * 0.5) * 0.25 * (1 - near)) - near * 0.3, 0.03)
    }
  }
  const shows: ((parent: THREE.Group, tint: string) => Show)[] = [
    ...KINDS.map((kind) => (parent: THREE.Group) => demo(kind, parent)),
    (parent, tint) => {
      // two bubbles in talk
      const bubbles = [[-1.4, 5.6, tint, 5.4], [1.5, 2.7, '#1b1a24', 4.6]].map(([x, y, c, w], i) => {
        const b = new THREE.Group()
        b.position.set(x as number, y as number, i * 0.6)
        parent.add(b)
        add(box(w as number, 2.5, 0.9, 0.44), matte(c as string, 0.3, 0.5), 0, 0, 0, b)
        add(box(0.8, 0.8, 0.7, 0.2), matte(c as string, 0.3, 0.5), (i ? 1 : -1) * 1.5, -1.15, 0, b).rotation.z = PI / 4
        const dots = [-1, 0, 1].map((k) => add(new THREE.SphereGeometry(0.27, 20, 14), white, k * 1.05, 0, 0.5, b))
        return { b, dots, y: y as number }
      })
      return (near, t) =>
        bubbles.forEach(({ b, dots, y }, i) => {
          const speaks = sin(t * 1.4) > 0 === !i ? near : 0
          b.position.y = y + (calm ? 0 : sin(t + i * 2) * 0.1)
          b.scale.setScalar(b.scale.x + (1 + speaks * 0.1 - b.scale.x) * 0.1)
          dots.forEach((d, k) => (d.position.y = max(0, sin(t * 8 - k * 0.9)) * 0.4 * speaks))
        })
    },
    (parent, tint) => {
      // a pencil that lays out a page on a board
      add(box(9, 6.2, 0.4, 0.18), white, 0, 4, -0.6, parent)
      const parts = [[2.9, 6.2, 1.6, 0.4], [-2.9, 6.2, 1.4, 0.4], [2.2, 5, 3.2, 0.5], [2.7, 4.2, 2.2, 0.5], [-1.9, 4.3, 3.6, 2], [2.8, 2, 2.2, 1.3], [0, 2, 2.2, 1.3], [-2.8, 2, 2.2, 1.3]].map(([x, y, w, h], i) => {
        const bar = new THREE.Group()
        bar.position.set(x + w / 2, y, -0.36)
        parent.add(bar)
        add(box(w, h, 0.16, 0.07), matte([tint, '#1b1a24', '#ffc02e'][i % 3], 0.4, 0.5), -w / 2, 0, 0, bar)
        return { bar, x, y, w }
      })
      const pen = shade(pencil())
      pen.scale.setScalar(13)
      parent.add(pen)
      let done = 0
      return (near, t, dt) => {
        done = near > 0.5 ? done + dt * 1.6 : 0
        const at = done % (parts.length + 2.5)
        parts.forEach(({ bar }, i) => (bar.scale.x = max(0.001, near > 0.5 ? min(1, max(0, at - i)) : 1)))
        const now = parts[min(parts.length - 1, Math.floor(at))]
        const goal = near > 0.5 && at < parts.length ? now.x + now.w / 2 - (at % 1) * now.w : 4.6
        pen.position.x += (goal - pen.position.x) * 0.15
        pen.position.y += ((goal === 4.6 ? 1.2 + (calm ? 0 : sin(t) * 0.1) : now.y) - pen.position.y) * 0.15
        pen.position.z = 0
      }
    },
    (parent) => {
      // a rocket that takes off for every visitor and is put together again
      const { body, build } = rocket()
      shade(body)
      build(1)
      body.scale.setScalar(13)
      const lift = new THREE.Group()
      lift.add(body)
      parent.add(lift)
      add(new THREE.CylinderGeometry(2.6, 3.1, 0.7, 48), matte('#1b1a24'), 0, 0.35, 0, parent)
      const fire = new THREE.Mesh(new THREE.ConeGeometry(0.75, 3.4, 24).rotateX(PI).translate(0, -1.9, 0), new THREE.MeshBasicMaterial({ color: new THREE.Color('#ff8a1f').multiplyScalar(2) }))
      fire.position.y = -3.8
      lift.add(fire)
      let c = 0
      return (near, t, dt) => {
        c = near > 0.5 || c > 0 ? (c + dt) % 10 : 0
        const flight = max(0, c - 1.6)
        lift.position.y = c > 6 ? 5 : 5 + flight ** 2 * 3
        lift.position.x = c > 0.6 && c < 1.6 ? sin(t * 70) * 0.05 : 0
        lift.visible = c < 5 || c > 6
        fire.visible = c > 0.6 && c < 5
        fire.scale.set(1, 0.8 + sin(t * 40) * 0.2, 1)
        build(c > 6 ? min(1, (c - 6) / 2.4) : 1)
      }
    },
    (parent, tint) => {
      // the pointer, about to press
      const arrow = shade(loose(['cursor', tint, 0, 0, 0, 0]))
      arrow.scale.setScalar(3.6)
      parent.add(arrow)
      const button = add(box(6, 1.1, 2.6, 0.5), matte('#1b1a24', 0.4), 0, 0.75, 0, parent)
      return (near, t) => {
        const press = near * max(0, sin(t * 3)) ** 3
        arrow.position.set(0.6, 5.4 - press * 1.3 + (calm ? 0 : sin(t) * 0.1), 0)
        arrow.rotation.set(0, sin(t * 0.8) * 0.3, 0.5)
        button.scale.y = 1 - press * 0.35
      }
    },
  ]
  const places = stops.map((stop, i) => {
    const at = placeAt(i, stops.length, OUT)
    const group = new THREE.Group()
    group.position.set(at.x, 0, at.z)
    group.rotation.y = at.angle + PI // faces the middle
    scene.add(group)
    add(flat(new THREE.CircleGeometry(10.5, 64)), matte(stop.tint, 0.9, 0.12), 0, 0.02, 0, group, false)
    const pale = `#${new THREE.Color(stop.tint).lerp(new THREE.Color('#fff'), 0.3).getHexString()}`
    for (const [r, w] of [[10.3, 0.4], [7.6, 0.12], [5.2, 0.12]]) add(flat(new THREE.RingGeometry(r - w, r + w, 80)), matte(pale, 0.9, 1.1), 0, 0.05, 0, group, false)
    add(flat(new THREE.PlaneGeometry(6, 5)), matte(stop.tint, 0.9, 0.12), 0, 0.022, 10.5, group, false)
    const title = sign(stop.title, 3, stop.tint, group, 0, 10.4, 0)
    const back = title.clone()
    back.rotation.y = PI
    group.add(back)
    solids.push({ x: at.x, z: at.z, r: 3.5 })
    return { ...stop, ...at, near: 0, seen: false, show: shows[i % shows.length](group, stop.tint) }
  })

  // ── hills to jump from ─────────────────────────────────────

  const hills: Hill[] = [1.5, 4.5, 7.5].map((k) => {
    const a = (k / 9) * 2 * PI
    return { x: sin(a) * RING, z: cos(a) * RING, angle: a + PI / 2, long: 12, wide: 9, tall: 1.8 }
  })
  const chevrons = document.createElement('canvas')
  chevrons.width = chevrons.height = 256
  const pen = chevrons.getContext('2d')!
  pen.fillStyle = '#ffffff'
  pen.fillRect(0, 0, 256, 256)
  pen.strokeStyle = '#ff5a1f'
  pen.lineWidth = 26
  for (let y = -64; y < 400; y += 64) {
    pen.beginPath()
    pen.moveTo(-10, y)
    pen.lineTo(128, y - 56)
    pen.lineTo(266, y)
    pen.stroke()
  }
  const stripes = matte('#ffffff', 0.6, 0.45)
  stripes.map = new THREE.CanvasTexture(chevrons)
  stripes.map.colorSpace = THREE.SRGBColorSpace
  stripes.map.anisotropy = 8
  for (const h of hills) {
    const g = flat(new THREE.PlaneGeometry(h.wide, h.long, 24, 36))
    const at = g.attributes.position
    for (let i = 0; i < at.count; i++) at.setY(i, rise([{ ...h, x: 0, z: 0, angle: 0 }], at.getX(i), at.getZ(i)) + 0.06)
    g.computeVertexNormals()
    add(g, stripes, h.x, 0, h.z).rotation.y = h.angle
  }

  // ── the switch between day and night ───────────────────────

  const SWITCH = 20
  const track = new THREE.Shape().absarc(-2.6, 0, 2.3, PI / 2, PI * 1.5).absarc(2.6, 0, 2.3, -PI / 2, PI / 2)
  const rail = matte('#8fb1ff', 0.5, 0.8)
  add(flat(new THREE.ExtrudeGeometry(track, { depth: 0.16, bevelSize: 0.1, bevelThickness: 0.08, curveSegments: 32 })), rail, 0, 0, SWITCH)
  const knob = add(new THREE.CylinderGeometry(1.85, 1.95, 0.4, 48), matte('#fff6d8', 0.4, 0.9), 0, 0.4, SWITCH)
  nature.changes.push((n) => {
    knob.position.x = 2.6 - n * 5.2
    rail.color.set('#8fb1ff').lerp(hue.set('#6a3dff'), n)
  })
  const nightButton = $('#night')
  function flip() {
    nightButton.textContent = nature.flip() ? 'حالت روز' : 'حالت شب'
  }
  nightButton.addEventListener('click', flip)
  const skies: [Weather, string][] = [['sun', 'هوای بارانی'], ['rain', 'هوای برفی'], ['snow', 'هوای آفتابی']]
  let sky = 0
  const weatherButton = $('#weather')
  /** Sun, rain, snow and round again; the button names what comes next. */
  function turnWeather() {
    sky = (sky + 1) % skies.length
    nature.change(skies[sky][0])
    weatherButton.textContent = skies[sky][1]
  }
  weatherButton.addEventListener('click', turnWeather)
  const caption = sign('حالت شب', 1.5, '#1b3a7a', scene, 0, 0.06, SWITCH + 3.5)
  caption.rotation.x = -PI / 2

  // ── lamps, trees, grass and clouds ─────────────────────────

  const lamps = Array.from({ length: 9 }, (_, i): [number, number] => {
    const a = ((i + 0.5) / 9) * 2 * PI
    return [sin(a) * (RING + 6), cos(a) * (RING + 6)]
  })
  nature.light(lamps)
  for (const [x, z] of lamps) solids.push({ x, z, r: 0.3 })
  const open = (x: number, z: number, room: number) => {
    const d = hypot(x, z)
    return Math.abs(d - RING) > 5 + room && !(Math.abs(x) < 4.7 + room && z > RING) && places.every((p) => hypot(p.x - x, p.z - z) > 10.7 + room)
  }
  // everything that stands somewhere in the park, before the plants fill what is left
  const booths = Array.from({ length: 9 }, (_, i) => {
    const angle = ((i + 0.5) / 9) * 2 * PI
    return { x: sin(angle) * (RING + 12.5), z: cos(angle) * (RING + 12.5), angle: angle + PI }
  })
  const [spots, pines]: [number, number, number][][] = [[], []]
  const plants: [number, number][] = []
  const RIDES = [[23, -14, 14], [22, 15, 9], [31.5, 1, 9], [8, -29, 24], [1, -18, 8]]
  for (let i = 0; i < 5200 && pines.length < (touch ? 120 : 190); i++) {
    // the same garden for everybody, and a wood of pines around it
    const [a, d] = [i * 2.39996, 12 + ((i * 7.31) % 84)]
    const [x, z] = [sin(a) * d, cos(a) * d]
    if (!open(x, z, 4) || (Math.abs(x) < 13 && z > 0) || hypot(x, z) < 15) continue
    if ([...LAKE, ...booths.map((b) => ({ ...b, r: 3.5 }))].some((l) => hypot(l.x - x, l.z - z) < l.r + 2.6)) continue
    if (RIDES.some(([p, q, room]) => hypot(p - x, q - z) < room)) continue
    if (plants.some(([p, q]) => hypot(p - x, q - z) < (d > 78 ? 3.6 : 5.5))) continue
    plants.push([x, z])
    const size = 0.8 + ((i * 0.37) % 0.7)
    if (d < 78 && plants.length % 3 === 0) spots.push([x, z, size])
    else pines.push([x, z, size * (d > 78 ? 1.35 : 1.05)])
  }
  const fair = park(scene, nature, booths, pines)
  solids.push(...fair.solids, ...pines.map(([x, z, size]) => ({ x, z, r: 0.45 * size })))
  nature.grow((x, z) => open(x, z, 0.4) && !(Math.abs(x) < 5.4 && Math.abs(z - SWITCH) < 5) && !(Math.abs(x) < 11 && Math.abs(z) < 2) && fair.solids.every((s) => hypot(s.x - x, s.z - z) > s.r + 0.7))
  const trunks = new THREE.InstancedMesh(box(0.5, 2, 0.5, 0.12), matte('#8a5d3e'), spots.length)
  const crowns = new THREE.InstancedMesh(box(1, 1, 1, 0.16), matte('#ffffff', 0.8, 0.06), spots.length * 3)
  spots.forEach(([x, z, s], i) => {
    solids.push({ x, z, r: 0.55 })
    spot.rotation.set(0, i, 0)
    spot.scale.setScalar(s)
    spot.position.set(x, s, z)
    spot.updateMatrix()
    trunks.setMatrixAt(i, spot.matrix)
    ;[[0, 2.9, 0, 2.6], [0.7, 4.3, 0.4, 1.7], [-0.6, 4.1, -0.5, 1.3]].forEach(([dx, y, dz, w], k) => {
      spot.position.set(x + dx * s, y * s, z + dz * s)
      spot.scale.setScalar(w * s)
      spot.updateMatrix()
      crowns.setMatrixAt(i * 3 + k, spot.matrix)
      crowns.setColorAt(i * 3 + k, hue.set((i % 6 === 2 ? ['#ff8fb8', '#ffb3cf', '#ff77a8'] : ['#2fa866', '#4cc07a', '#8fdc86'])[(i + k) % 3]))
    })
  })
  for (const m of [trunks, crowns]) m.castShadow = m.receiveShadow = true
  scene.add(trunks, crowns)
  const clouds = Array.from({ length: 9 }, (_, i) => {
    const c = new THREE.Group()
    for (const [x, y, w] of [[0, 0, 5], [4, -0.6, 3.6], [-3.8, -0.7, 3.2]]) add(box(w * 1.5, w * 0.7, w, 0.7), white, x, y, 0, c, false)
    c.position.set(sin(i * 2.4) * (60 + i * 14), 38 + (i % 3) * 8, cos(i * 2.4) * (60 + i * 14))
    c.scale.setScalar(1.5)
    scene.add(c)
    return c
  })

  // ── the visitor and the car ────────────────────────────────

  const me = person()
  scene.add(me.body)
  const walker: Mover = { x: 0, z: 89, heading: 0, speed: 0 }
  const wheels = cls63(outdoors(renderer))
  wheels.body.rotation.order = 'YXZ'
  scene.add(wheels.body)
  const beam = new THREE.SpotLight('#ffe2ad', 0, 48, 0.62, 0.8, 1.5)
  beam.position.set(0, 0.8, 2.9)
  beam.target.position.set(0, 0, 14)
  wheels.body.add(beam, beam.target)
  nature.changes.push((n) => {
    beam.intensity = n * 150
    wheels.shine(n)
  })
  const motor: Mover = { x: 7.4, z: 63.5, heading: PI, speed: 0 }
  const parked: Solid = { x: motor.x, z: motor.z, r: 1.7 }
  const feet = { y: 0, up: 0 }
  const tyres = { y: 0, up: 0 }
  let riding = false
  let aboard: Ride | null = null
  const guest: Mover = { x: 0, z: 0, heading: 0, speed: 0 }
  let steps = 0

  const label = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, toneMapped: false }))
  nature.changes.push((n) => label.material.color.set('#0d0d14').lerp(hue.set('#ffffff'), n))
  scene.add(label)
  let look: Look
  function dress(next: Look) {
    look = next
    me.dress(look)
    wheels.paint(look.car)
    label.material.map?.dispose()
    label.visible = !!look.name
    if (!look.name) return
    const { map, w, h } = words(look.name, 0.45, 700)
    label.material.map = map
    label.material.needsUpdate = true
    label.scale.set(w, h, 1)
  }

  // ── others ─────────────────────────────────────────────────

  const crowd = Array.from({ length: touch ? 4 : 8 }, (_, i) => {
    const one = person()
    const style = randomLook('')
    // curls are many small pieces, too many for people in passing
    one.dress(style.hair === 'curly' ? { ...style, hair: 'short' } : style)
    scene.add(one.body)
    return { one, a: (i / 8) * 2 * PI + 0.3, way: i % 2 ? 1 : -1, lane: i % 3 ? RING - 6.6 : RING + 7.6, aside: 0, stride: i, pace: 1.3 + (i % 4) * 0.25, turn: 0 }
  })
  function stroll(who: Mover, dt: number) {
    for (const c of crowd) {
      const r = c.lane + c.aside
      const [x, z] = [sin(c.a) * r, cos(c.a) * r]
      const d = hypot(who.x - x, who.z - z)
      // steps out of the way of the car, and stops to greet whoever walks up
      const fled = riding && d < 7 ? Math.sign(c.lane - RING) * 3 : 0
      c.aside += (fled - c.aside) * (1 - exp(-6 * dt))
      const meets = !riding && !aboard && !dressing && d < 4
      if (meets) clear(walker, 0.4, [{ x, z, r: 0.5 }], EDGE)
      if (meets) c.one.wave(clock)
      else {
        c.one.settle()
        c.a += (c.way * c.pace * dt) / c.lane
        c.stride += c.pace * dt * 2.4
        c.one.pose(c.stride, 0.42)
      }
      c.turn += swing(c.turn, meets ? Math.atan2(who.x - x, who.z - z) : c.a + (c.way * PI) / 2) * (1 - exp(-8 * dt))
      c.one.body.position.set(x, 0, z)
      c.one.body.rotation.y = c.turn
    }
  }

  const R = 0.95
  const beach = document.createElement('canvas')
  beach.width = 384
  beach.height = 8
  ;['#1f3bff', '#ffffff', '#ff5a1f', '#ffffff', '#ffc02e', '#ffffff', '#12a37a', '#ffffff'].forEach((c, i) => {
    const p = beach.getContext('2d')!
    p.fillStyle = c
    p.fillRect(i * 48, 0, 48, 8)
  })
  const skin = matte('#ffffff', 0.35, 0.4)
  skin.map = new THREE.CanvasTexture(beach)
  skin.map.colorSpace = THREE.SRGBColorSpace
  const balls = [[-6.5, 60], [9, 9], [-9, 33]].map(([x, z]) => ({ x, z, vx: 0, vz: 0, y: 0, up: 0, mesh: add(new THREE.SphereGeometry(R, 40, 28), skin, x, R, z) }))
  const axis = new THREE.Vector3()
  function bounce(who: Mover, high: number, dt: number) {
    for (const b of balls) {
      const reach = R + (riding ? 1.7 : 0.4)
      const [dx, dz] = [b.x - who.x, b.z - who.z]
      const d = hypot(dx, dz) || 1
      if (d < reach && Math.abs(b.y - high) < 2) {
        const kick = Math.abs(who.speed) * 1.35 + 1.5
        b.x = who.x + (dx / d) * reach
        b.z = who.z + (dz / d) * reach
        b.vx = (dx / d) * kick
        b.vz = (dz / d) * kick
        b.up = max(b.up, Math.abs(who.speed) * 0.55)
      }
      b.x += b.vx * dt
      b.z += b.vz * dt
      const was = { x: b.x, z: b.z }
      if (clear(b, R, solids, EDGE)) {
        // thrown back along the way it was pushed out
        const [nx, nz] = [b.x - was.x, b.z - was.z]
        const l = hypot(nx, nz) || 1
        const into = min(0, (b.vx * nx + b.vz * nz) / l) * 1.7
        b.vx -= (into * nx) / l
        b.vz -= (into * nz) / l
      }
      const hit = fall(b, rise(hills, b.x, b.z), dt)
      if (hit > 2) b.up = hit * 0.6
      const slow = exp(-(b.y > 0.05 ? 0.1 : 0.7) * dt)
      b.vx *= slow
      b.vz *= slow
      const v = hypot(b.vx, b.vz)
      if (v > 0.01) b.mesh.rotateOnWorldAxis(axis.set(b.vz / v, 0, -b.vx / v), (v * dt) / R)
      b.mesh.position.set(b.x, b.y + R, b.z)
    }
  }

  const cubelets = sparks(scene, 520, matte('#ffffff', 0.8, 1.6))
  let party = 0
  let dust = 0

  // ── dressing up ────────────────────────────────────────────

  const form = $<HTMLFormElement>('#look')
  const STORE = 'visitor'
  for (const [key, { label: title, values }] of Object.entries(CHOICES)) {
    const set = document.createElement('fieldset')
    const legend = document.createElement('legend')
    legend.textContent = title
    set.append(legend)
    for (const [value, called] of Object.entries(values)) {
      const option = document.createElement('label')
      const input = Object.assign(document.createElement('input'), { type: 'radio', name: key, value })
      const face = document.createElement('span')
      if (value.startsWith('#')) {
        face.className = 'colour'
        face.style.setProperty('--c', value)
        input.ariaLabel = option.title = called
      } else face.textContent = called
      option.append(input, face)
      set.append(option)
    }
    $('#choices').append(set)
  }
  function fillIn(next: Look) {
    for (const [key, value] of Object.entries(next)) {
      const field = form.elements.namedItem(key)
      if (field instanceof HTMLInputElement && field.type === 'checkbox') field.checked = !!value
      else (field as HTMLInputElement | RadioNodeList).value = String(value)
    }
    dress(next)
  }
  const readForm = () => asLook({ ...Object.fromEntries(new FormData(form)), glasses: (form.elements.namedItem('glasses') as HTMLInputElement).checked })
  let stored: unknown = null
  try {
    stored = JSON.parse(localStorage.getItem(STORE) ?? 'null')
  } catch {
    // blocked or broken storage: start with the default look
  }
  fillIn(asLook(stored))
  form.addEventListener('input', () => dress(readForm()))
  $('#random').addEventListener('click', () => fillIn(randomLook(look.name)))
  let dressing = true
  let arriving = false // walks through the gate by itself the first time
  let fresh = true
  form.addEventListener('submit', (e) => {
    e.preventDefault()
    try {
      localStorage.setItem(STORE, JSON.stringify(look))
    } catch {
      // the look then lasts for this visit only
    }
    dressing = false
    me.settle()
    document.body.classList.remove('dressing')
    if (fresh) {
      arriving = true
      yaw = PI
    }
    fresh = false
    ;(document.activeElement as HTMLElement | null)?.blur()
  })
  $('#change').addEventListener('click', () => {
    if (riding || aboard) ride()
    dressing = true
    keys.clear()
    walker.speed = 0
    document.body.classList.add('dressing')
  })

  // ── controls ───────────────────────────────────────────────

  const keys = new Set<string>() // by place on the keyboard, so they work in every language
  const dialog = $<HTMLDialogElement>('dialog')
  const busy = () => dressing || dialog.open
  addEventListener('keydown', (e) => {
    if (busy() || e.metaKey || e.ctrlKey || e.altKey) return
    if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault()
    keys.add(e.code)
    if (e.repeat) return
    if (e.code === 'KeyE') ride()
    if (e.code === 'KeyN') flip()
    if (e.code === 'KeyB') turnWeather()
    if (e.code === 'Space') hop()
    if (e.code === 'Enter' && !(e.target as Element).closest('button, a, summary')) visit()
  })
  addEventListener('keyup', (e) => keys.delete(e.code))
  addEventListener('blur', () => keys.clear())

  function hop() {
    if (!busy() && !riding && !aboard && feet.y < rise(hills, walker.x, walker.z) + 0.05) feet.up = 8.2
  }
  // a tap that does not drag is a jump too
  let tapped = 0
  host.addEventListener('pointerup', () => performance.now() - tapped < 250 && hop())
  let yaw = PI
  let pitch = 0.28
  let dragged = -9
  let clock = 0
  host.addEventListener('pointerdown', (e) => {
    host.setPointerCapture(e.pointerId)
    tapped = performance.now()
    $<HTMLDetailsElement>('details').open = false
  })
  host.addEventListener('pointermove', (e) => {
    if (!host.hasPointerCapture(e.pointerId)) return
    if (dressing) {
      walker.heading += e.movementX * 0.012
      return
    }
    yaw -= e.movementX * 0.006
    pitch = max(0.06, min(1.1, pitch + e.movementY * 0.004))
    if (hypot(e.movementX, e.movementY) > 3) tapped = 0
    dragged = clock
  })

  const stick = $('#stick')
  const lever = { x: 0, y: 0 }
  function pull(x: number, y: number) {
    const far = max(1, hypot(x, y))
    lever.x = x / far
    lever.y = y / far
    $('#stick i').style.translate = `${lever.x * 2.2}rem ${-lever.y * 2.2}rem`
  }
  const grab = (e: PointerEvent) => {
    if (!stick.hasPointerCapture(e.pointerId)) return
    const { left, top, width } = stick.getBoundingClientRect()
    pull((e.clientX - left - width / 2) / (width * 0.36), -(e.clientY - top - width / 2) / (width * 0.36))
  }
  stick.addEventListener('pointerdown', (e) => {
    stick.setPointerCapture(e.pointerId)
    grab(e)
  })
  stick.addEventListener('pointermove', grab)
  for (const end of ['pointerup', 'pointercancel']) stick.addEventListener(end, () => pull(0, 0))

  const closeToCar = () => hypot(walker.x - motor.x, walker.z - motor.z) < 4.2
  const closeToRide = () => fair.rides.find(({ board: [x, z] }) => hypot(walker.x - x, walker.z - z) < 4)
  function getOff() {
    if (!aboard) return
    const [x, z] = aboard.board
    aboard.leave?.()
    aboard = null
    scene.add(me.body)
    me.body.rotation.set(0, 0, 0)
    Object.assign(walker, { x, z, speed: 0 })
    Object.assign(feet, { y: 0, up: 0 })
    clear(walker, 0.4, solids, EDGE)
  }
  /** Gets on or off whatever is there: the car or one of the rides. */
  function ride() {
    if (aboard) return getOff()
    const to = riding || closeToCar() ? null : closeToRide()
    if (to) {
      aboard = to
      arriving = false
      to.call?.()
      to.seat.add(me.body)
      me.body.position.set(0, 0, 0)
      me.body.rotation.set(0, 0, 0)
      if (!to.follows) yaw = PI
      return
    }
    if (!riding && !closeToCar()) return
    riding = !riding
    motor.speed = walker.speed = 0
    arriving = false
    if (riding) {
      wheels.seat.add(me.body)
      me.body.position.set(0, 0, 0)
      me.body.rotation.set(0, 0, 0)
      return
    }
    scene.add(me.body)
    // out on the driver's side
    walker.x = motor.x + cos(motor.heading) * 2.3
    walker.z = motor.z - sin(motor.heading) * 2.3
    walker.heading = motor.heading
    Object.assign(parked, { x: motor.x, z: motor.z })
    clear(walker, 0.4, solids, EDGE)
  }
  $('#ride').addEventListener('click', ride)

  // ── places on the screen ───────────────────────────────────

  let here: (typeof places)[number] | null = null
  const card = $('#card')
  const see = $('#see')
  const rideButton = $('#ride')
  const rideKey = Object.assign(document.createElement('kbd'), { textContent: 'E' })
  const seeKey = Object.assign(document.createElement('kbd'), { textContent: 'Enter' })
  const count = () => ($('#count').textContent = `${fa(places.filter((p) => p.seen).length)} از ${fa(places.length)} بخش`)
  count()
  const ticks = places.map((p) => {
    const li = document.createElement('li')
    const b = Object.assign(document.createElement('button'), { type: 'button', textContent: p.title })
    b.style.setProperty('--tint', p.tint)
    b.addEventListener('click', () => {
      // straight there, with the car if one sits in it
      getOff()
      const who = riding ? motor : walker
      const k = (OUT - 10) / OUT
      Object.assign(who, { x: p.x * k, z: p.z * k, heading: p.angle, speed: 0 })
      yaw = p.angle
      arriving = false
      $<HTMLDetailsElement>('details').open = false
      b.blur()
    })
    li.append(b)
    $('#places').append(li)
    return b
  })
  // the rides are not part of the page, so they are listed apart and not counted
  for (const { title, board: [x, z] } of fair.rides) {
    const li = document.createElement('li')
    const b = Object.assign(document.createElement('button'), { type: 'button', textContent: title, className: 'ride' })
    b.addEventListener('click', () => {
      getOff()
      if (riding) ride()
      Object.assign(walker, { x, z, speed: 0, heading: yaw })
      arriving = false
      $<HTMLDetailsElement>('details').open = false
      b.blur()
    })
    li.append(b)
    $('#places').append(li)
  }
  function arrive(p: typeof here) {
    here = p
    card.hidden = !p
    if (!p) return
    card.style.setProperty('--place', p.tint)
    card.querySelector('h2')!.textContent = p.title
    card.querySelector('p')!.textContent = p.text
    see.hidden = !p.order && !p.isForm
    see.replaceChildren(p.isForm ? 'رفتن به فرم سفارش' : 'دیدن دمو', seeKey)
    if (p.seen) return
    p.seen = true
    ticks[places.indexOf(p)].classList.add('seen')
    count()
    if (!places.every((q) => q.seen)) return
    // fireworks need a dark sky
    if (!nature.isNight()) flip()
    party = 7
    hint.textContent = 'همه‌ی بخش‌ها را دیدی، این هم آتش‌بازی تو'
    hint.classList.remove('gone')
  }
  /** Opens what the place has to show. */
  function visit() {
    if (!here) return
    if (here.isForm) return location.assign('./#start')
    if (!here.order) return
    const kind = KINDS[places.indexOf(here)]
    dialog.style.setProperty('--place', here.tint)
    dialog.querySelector('.screen')!.replaceChildren(draw[kind]())
    dialog.querySelector('h2')!.textContent = here.title
    dialog.querySelector('p')!.textContent = here.text
    dialog.querySelector('ul')!.replaceChildren(...here.items.map((s) => Object.assign(document.createElement('li'), { textContent: s })))
    const link = dialog.querySelector('a')!
    link.textContent = 'مشاوره رایگان و ثبت سفارش'
    link.href = `./?kind=${encodeURIComponent(here.order.dataset.kind!)}#start`
    keys.clear()
    dialog.showModal()
  }
  see.addEventListener('click', visit)
  dialog.addEventListener('click', (e) => e.target === dialog && dialog.close())
  const hint = $('#hint')
  hint.textContent = touch ? 'با دسته راه برو، صفحه را بکش تا بچرخی، بزن تا بپری' : 'با W A S D راه برو، با Shift بدو، با Space بپر، با E سوار شو و با موس دور و بر را ببین'

  // ── one frame ──────────────────────────────────────────────

  const eye = new THREE.Vector3()
  const aim = new THREE.Vector3()
  const lens = { x: 0, y: 0 }
  let jump = true
  let travelled = 0

  function step(dt: number) {
    clock += dt
    const down = (...codes: string[]) => codes.some((c) => keys.has(c))
    let right = Number(down('KeyD', 'ArrowRight')) - Number(down('KeyA', 'ArrowLeft')) + lever.x
    let ahead = Number(down('KeyW', 'ArrowUp')) - Number(down('KeyS', 'ArrowDown')) + lever.y
    if (busy()) right = ahead = 0
    if (right || ahead) arriving = false
    aboard?.steer?.(right, ahead, dt)
    fair.tick(dt, clock)
    if (aboard) {
      aboard.seat.getWorldPosition(spotAt)
      aboard.seat.getWorldDirection(ahead3)
      Object.assign(guest, { x: spotAt.x, z: spotAt.z, heading: Math.atan2(ahead3.x, ahead3.z), speed: aboard.speed() })
    }
    const who = aboard ? guest : riding ? motor : walker
    const before = { x: who.x, z: who.z }

    if (dressing) me.wave(clock)
    else if (aboard) me.pose(0, 0, true)
    else if (riding) {
      drive(motor, max(-1, min(1, ahead)), max(-1, min(1, -right)), dt)
      if (clear(motor, 1.9, solids, EDGE)) motor.speed *= exp(-9 * dt)
      wheels.roll(motor.speed * dt, -right)
      me.pose(0, 0, true)
    } else {
      if (arriving) {
        ahead = 0.8
        arriving = walker.z > GATE - 6
      }
      walk(walker, sin(yaw) * ahead + sin(yaw - PI / 2) * right, cos(yaw) * ahead + cos(yaw - PI / 2) * right, down('ShiftLeft', 'ShiftRight'), dt)
      clear(walker, 0.4, [...solids, parked], EDGE)
      steps += walker.speed * dt * 2.1
      me.pose(steps, min(0.95, walker.speed * 0.13))
    }
    if (keys.size || lever.x || lever.y || Math.abs(who.speed) > 0.1 || party || clock - dragged < 0.1 || dressing || aboard) active = clock
    travelled += hypot(who.x - before.x, who.z - before.z)
    if ((travelled > 14 || aboard) && !party) hint.classList.add('gone')

    const flies = riding ? tyres : feet
    const ground = rise(hills, who.x, who.z)
    // a push off the ground has to survive this frame
    if (flies.up > 7 && !riding && !aboard) flies.y = max(flies.y, ground + 0.06)
    const hit = fall(flies, ground, dt)
    if (!riding) fall(tyres, rise(hills, motor.x, motor.z), dt)
    const high = aboard ? spotAt.y : flies.y
    dust = aboard ? 0 : dust + Math.abs(who.speed) * dt
    if (flies.y < ground + 0.1 && (hit > 6 || (dust > 1.1 && Math.abs(who.speed) > (riding ? 7 : 8)))) {
      const back = riding ? 1.9 : 0.2
      cubelets.burst(who.x - sin(who.heading) * back, high + 0.2, who.z - cos(who.heading) * back, hit > 6 ? 18 : riding ? 3 : 1, { color: '#f3ead6', power: hit > 6 ? 5 : 1.6, size: riding ? 0.3 : 0.16, span: 0.7, drop: -0.6 })
      dust = 0
    }
    if (party) {
      const old = party
      party = max(0, party - dt)
      if (Math.floor(old * 2.2) !== Math.floor(party * 2.2)) {
        const [side, far] = [(Math.random() - 0.5) * 26, 20 + Math.random() * 14]
        const colour = stops[Math.floor(Math.random() * stops.length)].tint
        cubelets.burst(who.x + sin(yaw) * far + cos(yaw) * side, 11 + Math.random() * 8, who.z + cos(yaw) * far - sin(yaw) * side, 80, { color: colour, power: 15, size: 0.42, span: 2.2, drop: 5 })
      }
    }
    cubelets.tick(dt)
    stroll(who, dt)
    bounce(who, high, dt)
    const presses = !aboard && Math.abs(who.x) < 5 && Math.abs(who.z - SWITCH) < 2.6
    if (presses && !pressed) flip()
    pressed = presses

    wheels.body.position.set(motor.x, tyres.y, motor.z)
    wheels.body.rotation.y = motor.heading
    const slope = (rise(hills, motor.x + sin(motor.heading) * 1.4, motor.z + cos(motor.heading) * 1.4) - rise(hills, motor.x - sin(motor.heading) * 1.4, motor.z - cos(motor.heading) * 1.4)) / 2.8
    const airborne = tyres.y > rise(hills, motor.x, motor.z) + 0.1
    wheels.body.rotation.x += (-Math.atan(airborne ? tyres.up * 0.03 : slope) - wheels.body.rotation.x) * (1 - exp(-(airborne ? 4 : 14) * dt))
    if (!riding && !aboard) {
      me.body.position.set(walker.x, feet.y + Math.abs(sin(steps)) * min(0.06, walker.speed * 0.01), walker.z)
      me.body.rotation.y = walker.heading
    }
    label.position.set(who.x, high + (riding ? 2.1 : aboard ? 1.75 : 2.2), who.z)
    if (!aboard) crumble(who, riding ? 3.4 : 1.7, dt)

    let closest: typeof here = null
    for (const p of places) {
      const near = !dressing && !aboard && hypot(p.x - who.x, p.z - who.z) < NEAR
      if (near) closest = p
      p.near += ((near ? 1 : 0) - p.near) * (1 - exp(-4 * dt))
      p.show(p.near, clock, dt)
    }
    if (closest !== here) arrive(closest)
    const offer = riding || aboard ? 'پیاده شو' : dressing ? '' : closeToCar() ? 'سوار CLS 63 شو' : closeToRide() ? `سوار ${closeToRide()!.title} شو` : ''
    if (rideButton.dataset.offer !== offer) {
      rideButton.dataset.offer = offer
      rideButton.hidden = !offer
      rideButton.replaceChildren(offer, rideKey)
    }
    if (!calm) for (const c of clouds) c.position.x = c.position.x > 190 ? -190 : c.position.x + dt * 0.8

    // the camera follows, and slowly turns to where the visitor is heading
    let slide = { x: 0, y: 0 }
    if (dressing) {
      const tall = innerWidth < innerHeight
      // stands before the visitor, who fills what the form leaves free
      eye.set(walker.x, 1.2, walker.z + (tall ? 7 : 5.2))
      aim.set(walker.x, tall ? 1.1 : 1.45, walker.z)
      const { width, height } = form.getBoundingClientRect()
      slide = tall ? { x: 0, y: height / 2 } : { x: width / 2, y: 0 }
    } else {
      const moving = Math.abs(who.speed) > 0.6 || aboard?.follows
      if (moving && clock - dragged > 1.2) {
        const back = swing(yaw, who.heading + (aboard?.aside ?? 0))
        if (aboard ? aboard.follows : riding ? who.speed > 0 : Math.abs(back) < 2.2) yaw += back * (1 - exp(-(riding || aboard ? 2.6 : 1) * dt))
      }
      const lift = high * (aboard ? 1 : 0.7)
      // steps back before a demo, so that all of it is in the picture
      const wide = here ? here.near : 0
      const far = wide * 5 + (aboard ? aboard.far : riding ? 9.5 + Math.abs(motor.speed) * 0.12 : 7) * (camera.aspect < 1 ? 1.15 : 1)
      eye.set(who.x - sin(yaw) * cos(pitch) * far, lift + (riding ? 2 : (aboard?.above ?? 1.6)) + sin(pitch) * far, who.z - cos(yaw) * cos(pitch) * far)
      aim.set(who.x + sin(yaw) * 2, lift + (aboard ? 1 : riding ? 1.2 : 1.7) + wide * 2.3, who.z + cos(yaw) * 2)
    }
    const ease = jump ? 1 : 1 - exp(-(dressing ? 5 : 9) * dt)
    camera.position.lerp(eye, ease)
    target.lerp(aim, jump ? 1 : 1 - exp(-12 * dt))
    camera.lookAt(target)
    lens.x += (slide.x - lens.x) * ease
    lens.y += (slide.y - lens.y) * ease
    camera.setViewOffset(innerWidth, innerHeight, lens.x, lens.y, innerWidth, innerHeight)
    jump = false
    nature.tick(clock, dt, who.x, who.z, aboard || high > 0.6 ? 0.01 : riding ? 3 : 1.3, camera)
  }
  const target = new THREE.Vector3()
  const spotAt = new THREE.Vector3()
  const ahead3 = new THREE.Vector3()
  // rain and snow reach everything but the visitor and the car
  for (const o of scene.children) if (o !== me.body && o !== wheels.body) o.traverse((m) => m instanceof THREE.Mesh && [m.material].flat().forEach((x) => x instanceof THREE.MeshStandardMaterial && glow(x, 0)))
  let pressed = false
  let active = 0 // when somebody last did something

  let last = 0
  let slow = 0
  let odd = false
  renderer.setAnimationLoop((now) => {
    // 60 pictures a second are plenty, also on screens that ask for 120, and half of that while nobody does anything
    if (now - last < (clock - active > 4 ? 30 : 10)) return
    const dt = (now - last) / 1000
    last = now
    // a device that keeps missing frames gets fewer pixels; longer gaps are a throttled tab
    slow = clock - active < 4 && dt > 0.028 && dt < 0.12 ? slow + 1 : max(0, slow - 1)
    if (slow > 40 && budget > 6e5) {
      budget *= 0.6
      slow = 0
      resize()
    }
    // the world stands still behind an open demo
    if (dialog.open) return
    step(min(0.05, dt))
    // shadows are drawn anew every other time
    renderer.shadowMap.needsUpdate = odd = !odd
    renderer.render(scene, camera)
  })
}

// the words are cut out of the page font, so it has to be there first
Promise.all([document.fonts.load("900 40px 'Estedad Variable'", brand), document.fonts.load("900 40px 'Peyda'")]).then(() => {
  try {
    start()
  } catch (error) {
    console.warn(error)
    const note = document.createElement('div')
    note.className = 'failed'
    note.innerHTML = '<h1>این مرورگر سه‌بعدی را نشان نمی‌دهد</h1><a class="solid" href="./">دیدن سایت معمولی</a>'
    document.body.replaceChildren(note)
  }
})
