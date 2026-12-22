import * as THREE from 'three'

const { sin, cos, PI, min, max, random } = Math
const SHORE = 107.3 // where the sand meets the water

export type Weather = 'sun' | 'rain' | 'snow'

/** Everything around the places: sky, sea, meadow and lamps, by day and by night and in every weather. */
export function scenery(scene: THREE.Scene, sun: THREE.DirectionalLight, touch: boolean) {
  const night = { value: 0 }
  const time = { value: 0 }
  const who = { value: new THREE.Vector3() } // x, z and how far it presses the grass down

  const snow = { value: 0 } // how much lies on the ground
  const wet = { value: 0 }
  const gloom = { value: 0 } // how much the clouds hide the sky

  /** Lets a material shine in its own colours once it is dark, get wet in the rain and white in the snow. */
  function glow<M extends THREE.Material>(m: M, k: number, cover = 1) {
    if (m.userData.weathered) return m
    m.userData.weathered = true
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, { uNight: night, uSnow: snow, uWet: wet, uGlow: { value: k }, uCover: { value: cover } })
      s.fragmentShader = `uniform float uNight, uGlow, uSnow, uWet, uCover;\n${s.fragmentShader}`.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        float skyward = inverseTransformDirection(normal, viewMatrix).y;
        diffuseColor.rgb *= 1. - .3 * uWet * smoothstep(.2, .6, skyward);
        roughnessFactor = mix(roughnessFactor, .16, uWet * smoothstep(.6, .95, skyward) * .85);
        totalEmissiveRadiance += diffuseColor.rgb * uNight * uGlow;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.84, .89, .97), uCover * smoothstep(1.3 - uSnow, 1.6 - uSnow, skyward) * step(.01, uSnow));`)
    }
    return m
  }
  const matte = (color: string, k = 0, map: THREE.Texture | null = null) => glow(new THREE.MeshStandardMaterial({ color, map, roughness: 0.9 }), k)
  function paint(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void) {
    const canvas = Object.assign(document.createElement('canvas'), { width: w, height: h })
    draw(canvas.getContext('2d')!)
    const map = new THREE.CanvasTexture(canvas)
    map.colorSpace = THREE.SRGBColorSpace
    map.anisotropy = 8
    return map
  }
  const flat = (g: THREE.BufferGeometry) => g.rotateX(-PI / 2)
  const spot = new THREE.Object3D()
  const hue = new THREE.Color()

  // ── sky ────────────────────────────────────────────────────

  const DAY = { top: '#2f74f5', mid: '#8cc6ff', low: '#ffeeda', sea: '#1d7fe0', shoal: '#7fe6e0', light: '#ffeed6' }
  const DARK = { top: '#05071f', mid: '#18237a', low: '#4a56c8', sea: '#0a1150', shoal: '#2f56c9', light: '#8fa6ff' }
  const now = Object.fromEntries(Object.entries(DAY).map(([k, v]) => [k, { value: new THREE.Color(v) }])) as Record<keyof typeof DAY, { value: THREE.Color }>
  const sunAt = { value: new THREE.Vector3() }
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(700, 48, 24),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: { top: now.top, mid: now.mid, low: now.low, uNight: night, gloom, time, sunAt },
      vertexShader: 'varying vec3 d; void main() { d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: `
        uniform vec3 top, mid, low, sunAt; uniform float uNight, gloom, time; varying vec3 d;
        float hash(vec3 p) { return fract(sin(dot(p, vec3(12.9, 78.2, 37.7))) * 43758.5); }
        void main() {
          vec3 v = normalize(d);
          vec3 c = mix(mix(low, mid, smoothstep(-.02, .2, v.y)), top, smoothstep(.12, .75, v.y));
          float s = dot(v, sunAt);
          // by day a sun with a warm haze around it, by night a moon
          c += mix(vec3(1., .75, .45) * pow(max(s, 0.), 8.) * .35, vec3(.3, .4, 1.) * pow(max(s, 0.), 24.) * .4, uNight);
          c = mix(c, mix(vec3(3., 2.6, 2.), vec3(1.5, 1.55, 1.9), uNight), smoothstep(.9975, .9982, s));
          c = mix(c, mix(vec3(.5, .56, .66), vec3(.05, .06, .12), uNight) * (1.25 - v.y * .5), gloom * .92);
          vec3 g = floor(v * 130.);
          float star = step(.9965, hash(g)) * smoothstep(.45, .1, length(fract(v * 130.) - .5));
          c += star * uNight * (1. - gloom) * smoothstep(.02, .3, v.y) * (.9 + .6 * sin(time * 2. + hash(g.zxy) * 40.)) * 1.6;
          gl_FragColor = vec4(c, 1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }),
  )
  sky.frustumCulled = false
  sky.renderOrder = -1
  const fog = new THREE.Fog(DAY.low, 90, 420)
  scene.fog = fog
  scene.add(sky)

  // ── sea and island ─────────────────────────────────────────

  const sea = new THREE.Mesh(
    flat(new THREE.CircleGeometry(690, 96)),
    new THREE.ShaderMaterial({
      uniforms: { deep: now.sea, shoal: now.shoal, low: { value: fog.color }, uNight: night, gloom, time },
      vertexShader: 'varying vec3 p; void main() { vec4 w = modelMatrix * vec4(position, 1.); p = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: `
        uniform vec3 deep, shoal, low; uniform float uNight, gloom, time; varying vec3 p;
        void main() {
          float a = atan(p.x, p.z), r = length(p.xz);
          float out_ = r - ${SHORE.toFixed(1)} + sin(a * 23. + time * .4) * .5 + sin(a * 57. - time * .7) * .25;
          vec3 c = mix(shoal, deep, smoothstep(0., 34., out_));
          float swell = sin(p.x * .35 + time) * sin(p.z * .3 - time * .8) + sin((p.x + p.z) * .9 + time * 1.7) * .4;
          c = mix(c, vec3(dot(c, vec3(.3, .5, .2))) * vec3(.75, .9, 1.05), gloom * .7);
          c *= 1. + swell * .05;
          float line = abs(fract(out_ / 6. + time * .11) - .5);
          float foam = smoothstep(.09, .04, line) * smoothstep(15., 1., out_) + smoothstep(.7, .2, out_);
          c = mix(c, vec3(mix(1., .55, uNight)), clamp(foam, 0., 1.) * .8);
          c += step(1.24, swell) * mix(.25, .5, uNight) * smoothstep(200., 40., length(p - cameraPosition));
          c = mix(c, low, smoothstep(90., 420., length(p - cameraPosition)));
          gl_FragColor = vec4(c, 1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }),
  )
  sea.position.y = -0.9
  scene.add(sea)
  const meadow = paint(1024, 1024, (c) => {
    c.fillStyle = '#66b46c'
    c.fillRect(0, 0, 1024, 1024)
    for (let i = 0; i < 260; i++) {
      const [x, y, r] = [random() * 1024, random() * 1024, 30 + random() * 80]
      const g = c.createRadialGradient(x, y, 0, x, y, r)
      const tone = ['86,170,104', '128,200,120', '160,205,112'][i % 3]
      g.addColorStop(0, `rgba(${tone},0.5)`)
      g.addColorStop(1, `rgba(${tone},0)`)
      c.fillStyle = g
      c.fillRect(x - r, y - r, 2 * r, 2 * r)
    }
  })
  const ground = new THREE.Mesh(flat(new THREE.CircleGeometry(98, 96)), matte('#ffffff', 0, meadow))
  const beach = new THREE.Mesh(new THREE.LatheGeometry([[114, -2.2], [110, -1.5], [106, -0.2], [103, -0.02], [97, -0.02]].map(([x, y]) => new THREE.Vector2(x, y)), 96), matte('#f7dfae'))
  beach.material.side = THREE.DoubleSide
  ground.receiveShadow = beach.receiveShadow = true
  scene.add(ground, beach)

  // ── grass that sways and gives way ─────────────────────────

  function grow(free: (x: number, z: number) => boolean) {
    const LOTS = touch ? 4500 : 14000
    const blades: number[] = []
    for (const [a, x, z, h] of [[0.3, 0, 0, 1], [2.3, 0.16, 0.08, 0.75], [4.4, -0.13, 0.12, 0.85], [1.4, 0.05, -0.17, 0.6]]) blades.push(x - cos(a) * 0.06, 0, z - sin(a) * 0.06, x + cos(a) * 0.06, 0, z + sin(a) * 0.06, x + sin(a) * 0.12, h, z - cos(a) * 0.12)
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(blades, 3))
    g.setAttribute('normal', new THREE.Float32BufferAttribute(blades.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3))
    const m = new THREE.MeshStandardMaterial({ roughness: 1, side: THREE.DoubleSide })
    m.userData.weathered = true
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, { time, who, uSnow: snow })
      s.vertexShader = `uniform float time; uniform vec3 who; varying float vTip;\n${s.vertexShader}`.replace('#include <begin_vertex>', `
        vec3 transformed = position;
        vec2 root = instanceMatrix[3].xz, away = root - who.xy;
        float d = length(away), press = smoothstep(who.z, who.z * .3, d);
        vec2 bend = vec2(sin(time * 1.7 + root.x * .22 + root.y * .15), cos(time * 1.3 + root.y * .25)) * .16 + away / (d + .05) * press * .8;
        transformed.xz += bend * position.y * position.y;
        transformed.y *= 1. - press * .65;
        vTip = position.y;`)
      s.fragmentShader = `varying float vTip; uniform float uSnow;\n${s.fragmentShader}`
        .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= mix(.8, 1.12, vTip);\ndiffuseColor.rgb = mix(diffuseColor.rgb, vec3(.8, .86, .94), uSnow * mix(.35, .95, vTip));')
        // both sides of a blade are lit like the ground under it
        .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize((viewMatrix * vec4(0., 1., 0., 0.)).xyz);')
    }
    const grass = new THREE.InstancedMesh(g, m, LOTS)
    const petals = new THREE.InstancedMesh(new THREE.BoxGeometry(0.13, 0.13, 0.13), matte('#ffffff', 0.7), 420)
    let [n, f] = [0, 0]
    for (let tries = 0; n < LOTS && tries < LOTS * 8; tries++) {
      const [a, r] = [random() * 2 * PI, Math.sqrt(random()) * 97]
      const [x, z] = [sin(a) * r, cos(a) * r]
      // grows in patches
      if (sin(x * 0.21 + 1) + sin(z * 0.19) + sin((x + z) * 0.11) + random() * 1.6 < 0.3 || !free(x, z)) continue
      const h = 0.35 + random() * 0.4
      spot.position.set(x, 0, z)
      spot.rotation.set(0, 0, 0)
      spot.scale.set(1.3, h, 1.3)
      spot.updateMatrix()
      grass.setMatrixAt(n, spot.matrix)
      grass.setColorAt(n++, hue.set(['#63b56c', '#7cc474', '#4fa564', '#98cb70'][n % 4]))
      if (f < 420 && n % 8 === 0) {
        spot.position.set(x + 0.12, h * 0.75, z)
        spot.rotation.set(random(), random() * 3, random())
        spot.scale.setScalar(0.8 + random() * 0.7)
        spot.updateMatrix()
        petals.setMatrixAt(f, spot.matrix)
        petals.setColorAt(f++, hue.set(['#ffffff', '#ff8fb8', '#ffd04a', '#8f7bff'][f % 4]))
      }
    }
    grass.count = n
    petals.count = f
    grass.receiveShadow = true
    grass.frustumCulled = false
    scene.add(grass, petals)
  }

  // ── lamps ──────────────────────────────────────────────────

  function light(at: [x: number, z: number][]) {
    const posts = new THREE.InstancedMesh(new THREE.BoxGeometry(0.2, 4.4, 0.2).translate(0, 2.2, 0), matte('#2a2d47'), at.length)
    const bulbs = new THREE.InstancedMesh(new THREE.BoxGeometry(0.62, 0.62, 0.62).translate(0, 4.6, 0), matte('#ffc069', 1.9), at.length)
    const halo = paint(128, 128, (c) => {
      const g = c.createRadialGradient(64, 64, 0, 64, 64, 64)
      g.addColorStop(0, '#fff')
      g.addColorStop(0.4, '#666')
      g.addColorStop(1, '#000')
      c.fillStyle = g
      c.fillRect(0, 0, 128, 128)
    })
    // shortcut: painted light on the ground instead of real lamps, replace when the lamps have to light people too
    const pools = new THREE.InstancedMesh(flat(new THREE.PlaneGeometry(15, 15)), new THREE.MeshBasicMaterial({ map: halo, color: '#000', blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false }), at.length)
    at.forEach(([x, z], i) => {
      spot.position.set(x, 0, z)
      spot.rotation.set(0, Math.atan2(x, z), 0)
      spot.scale.setScalar(1)
      spot.updateMatrix()
      posts.setMatrixAt(i, spot.matrix)
      bulbs.setMatrixAt(i, spot.matrix)
      spot.position.y = 0.07
      spot.updateMatrix()
      pools.setMatrixAt(i, spot.matrix)
    })
    const halos = new THREE.Points(
      new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(at.flatMap(([x, z]) => [x, 4.6, z]), 3)),
      new THREE.PointsMaterial({ map: halo, size: 5.5, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false }),
    )
    posts.castShadow = true
    scene.add(posts, bulbs, pools, halos)
    changes.push((n) => {
      pools.material.color.set('#ffb765').multiplyScalar(n * 0.3)
      halos.material.color.set('#ffb765').multiplyScalar(n * 0.55)
    })
  }

  // ── fireflies ──────────────────────────────────────────────

  const flies = new THREE.Points(
    new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(Array.from({ length: 260 }, () => {
      const [a, r] = [random() * 2 * PI, Math.sqrt(random()) * 94]
      return [sin(a) * r, 0.5 + random() * 3.2, cos(a) * r]
    }).flat(), 3)),
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { time, uNight: night },
      vertexShader: `uniform float time, uNight; varying float on;
        void main() {
          float k = position.x * 7. + position.z * 3.;
          vec4 p = modelViewMatrix * vec4(position + vec3(sin(time * .5 + k), sin(time * .8 + k * 2.) * .5, cos(time * .4 + k)) * 1.2, 1.);
          on = uNight * (.5 + .5 * sin(time * 2.2 + k));
          gl_Position = projectionMatrix * p;
          gl_PointSize = min(26., 190. / -p.z);
        }`,
      fragmentShader: `varying float on; void main() { float d = length(gl_PointCoord - .5); gl_FragColor = vec4(vec3(1.6, 1.5, .5) * on * smoothstep(.5, 0., d), 1.); }`,
    }),
  )
  flies.frustumCulled = false
  scene.add(flies)

  // ── rain and snow, in a box that travels with the camera ───

  const falling = { rain: { value: 0 }, snow: { value: 0 } }
  const cloudburst = (n: number, copies: number) => {
    const g = new THREE.BufferGeometry()
    const at = Array.from({ length: n }, () => [random(), random(), random()]).flatMap((p) => Array(copies).fill(p).flat())
    g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3))
    return g.setAttribute('end', new THREE.Float32BufferAttribute(at.map((_, i) => i % copies).slice(0, n * copies), 1))
  }
  const fall = (amount: { value: number }, vertexShader: string, fragmentShader: string) =>
    new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { time, amount, uNight: night }, vertexShader: `uniform float time, amount, uNight; attribute float end; varying float vA;
      const vec3 BOX = vec3(44., 26., 44.);
      vec3 around(vec3 p) { return cameraPosition + mod(p - cameraPosition + BOX * .5, BOX) - BOX * .5; }
      ${vertexShader}`, fragmentShader: `uniform float amount, uNight; varying float vA; ${fragmentShader}` })
  const count = touch ? 1100 : 2600
  const rain = new THREE.LineSegments(cloudburst(count, 2), fall(falling.rain, `void main() {
      vec3 p = around(position * BOX + vec3(1.6, -23., .8) * time) + end * vec3(-.05, .75, -.025);
      vA = end; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); }`,
    'void main() { gl_FragColor = vec4(mix(vec3(.86, .91, 1.), vec3(.5, .6, .9), uNight), amount * mix(.5, .08, vA)); }'))
  const flakes = new THREE.Points(cloudburst(count, 1), fall(falling.snow, `void main() {
      vec3 p = position * BOX + vec3(sin(time * .7 + position.y * 30.) * .8, -1.9 * time * (.7 + position.x * .6), cos(time * .6 + position.x * 30.) * .8);
      vec4 v = viewMatrix * vec4(around(p), 1.);
      vA = 1.; gl_Position = projectionMatrix * v; gl_PointSize = min(22., (70. + 60. * position.z) / -v.z); }`,
    'void main() { gl_FragColor = vec4(vec3(mix(1., .75, uNight)), amount * .9 * smoothstep(.5, .25, length(gl_PointCoord - .5))); }'))
  // each drop on the ground opens a small ring somewhere else
  const rings = new THREE.Points(cloudburst(touch ? 200 : 500, 1), fall(falling.rain, `void main() {
      float t = time * 1.8 + position.y * 9.;
      vec3 p = around(vec3(fract(position.x + floor(t) * .37), 0., fract(position.z + floor(t) * .61)) * BOX);
      p.y = .09; vA = fract(t);
      vec4 v = viewMatrix * vec4(p, 1.);
      gl_Position = projectionMatrix * v; gl_PointSize = 260. * vA / -v.z; }`,
    'void main() { float d = length(gl_PointCoord - .5); gl_FragColor = vec4(1., 1., 1., amount * (1. - vA) * .55 * smoothstep(.12, 0., abs(d - .36))); }'))
  for (const o of [rain, flakes, rings]) {
    o.frustumCulled = false
    scene.add(o)
  }

  // ── day and night ──────────────────────────────────────────

  const changes: ((n: number) => void)[] = []
  const [a, b] = [new THREE.Vector3(-38, 27, 14), new THREE.Vector3(16, 26, -36)]
  const shine = new THREE.Vector3()
  let level = -1
  let goal = 0
  let weather: Weather = 'sun'
  const near = (u: { value: number }, to: number, by: number) => (u.value += max(-by, min(by, to - u.value)))
  return {
    glow,
    /** What other surfaces need to know to look right in this light. */
    air: { time, night, snow, wet, gloom, sunAt, top: now.top, mid: now.mid, low: now.low },
    change: (to: Weather) => (weather = to),
    isNight: () => goal === 1,
    grow,
    light,
    changes,
    /** Turns to night or back, and tells which it will be. */
    flip: () => !!(goal = 1 - goal),
    tick(t: number, dt: number, x: number, z: number, reach: number, camera: THREE.Camera) {
      time.value = t
      who.value.set(x, z, reach)
      sky.position.copy(camera.position)
      near(falling.rain, weather === 'rain' ? 1 : 0, dt * 0.7)
      near(falling.snow, weather === 'snow' ? 1 : 0, dt * 0.5)
      rain.visible = rings.visible = falling.rain.value > 0
      flakes.visible = falling.snow.value > 0
      near(wet, weather === 'rain' ? 1 : 0, dt * 0.35)
      near(snow, weather === 'snow' ? 1 : 0, dt * 0.16)
      const dim = gloom.value
      near(gloom, weather === 'sun' ? 0 : weather === 'rain' ? 1 : 0.75, dt * 0.6)
      const next = level < 0 ? goal : max(0, min(1, level + Math.sign(goal - level) * dt * 0.7))
      if (next !== level || dim !== gloom.value) {
        level = next
        const n = level * level * (3 - 2 * level)
        const g = gloom.value
        night.value = n
        for (const key of Object.keys(DAY) as (keyof typeof DAY)[]) now[key].value.set(DAY[key]).lerp(hue.set(DARK[key]), n)
        fog.color.copy(now.low.value).lerp(hue.setRGB(0.6 - n * 0.54, 0.67 - n * 0.6, 0.79 - n * 0.65), g * 0.92)
        fog.near = 90 - g * 55
        fog.far = 420 - g * 200
        sun.color.copy(now.light.value).lerp(hue.set('#dfe6f2'), g * (1 - n))
        // goes down on one side while the moon comes up on the other
        sun.intensity = (n < 0.5 ? 2.9 - n * 5.2 : 0.3 + (n - 0.5) * 2.8) * (1 - g * 0.6)
        shine.copy(n < 0.5 ? a : b)
        scene.environmentIntensity = 0.62 - n * 0.32 + g * (1 - n) * 0.12
        for (const change of changes) change(n)
      }
      sun.position.set(x + shine.x, shine.y, z + shine.z)
      sun.target.position.set(x, 0, z)
      sunAt.value.copy(shine).normalize()
      return night.value
    },
  }
}

// ── small cubes: dust behind the wheels and fireworks ────────

/** `burst` throws cubes from a point; they fade by shrinking. */
export function sparks(scene: THREE.Scene, count: number, material: THREE.Material) {
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), material, count)
  mesh.frustumCulled = false
  const spot = new THREE.Object3D()
  const hue = new THREE.Color()
  const all = Array.from({ length: count }, () => ({ p: new THREE.Vector3(), v: new THREE.Vector3(), life: 0, span: 1, size: 0, drop: 0 }))
  all.forEach((_, i) => mesh.setColorAt(i, hue.set('#fff')))
  scene.add(mesh)
  let next = 0
  return {
    burst(x: number, y: number, z: number, n: number, { color, power, size, span, drop }: { color: string; power: number; size: number; span: number; drop: number }) {
      for (let i = 0; i < n; i++) {
        const b = all[next]
        b.p.set(x, y, z)
        b.v.randomDirection().multiplyScalar(power * (0.6 + random() * 0.4))
        Object.assign(b, { life: span * (0.7 + random() * 0.3), span, size: size * (0.6 + random() * 0.6), drop })
        mesh.setColorAt(next, hue.set(color).offsetHSL(0, 0, (random() - 0.5) * 0.15))
        next = (next + 1) % count
      }
      mesh.instanceColor!.needsUpdate = true
    },
    tick(dt: number) {
      all.forEach((b, i) => {
        b.life = max(0, b.life - dt)
        b.v.multiplyScalar(Math.exp(-1.6 * dt))
        b.v.y -= b.drop * dt
        b.p.addScaledVector(b.v, dt)
        spot.position.copy(b.p)
        spot.rotation.set(b.life * 5, b.life * 4, 0)
        spot.scale.setScalar(b.size * min(1, (b.life / b.span) * 1.6))
        spot.updateMatrix()
        mesh.setMatrixAt(i, spot.matrix)
      })
      mesh.instanceMatrix.needsUpdate = true
    },
  }
}
