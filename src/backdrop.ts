import * as THREE from 'three'
import { Reflector } from 'three/addons/objects/Reflector.js'

const vertex = `
  varying vec3 vWorld;
  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    vWorld = world.xyz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`

/** An illuminated architectural studio that sits behind the interactive products. */
export function mountBackdrop(scene: THREE.Scene) {
  const focus = { value: 0 }
  const time = { value: 0 }
  const wall = new THREE.Mesh(
    new THREE.PlaneGeometry(64, 30),
    new THREE.ShaderMaterial({
      uniforms: { focus, time },
      vertexShader: vertex,
      fragmentShader: `
        uniform float focus;
        uniform float time;
        varying vec3 vWorld;
        void main() {
          vec2 p = vWorld.xy - vec2(focus, 0.0);
          float key = exp(-dot(p * vec2(0.33, 0.47), p * vec2(0.33, 0.47)));
          float beam = exp(-pow((p.x + p.y * 0.26 + 2.2) / 1.5, 2.0)) * exp(-pow(p.y / 5.0, 2.0));
          float fill = exp(-dot((p + vec2(2.0, 2.0)) * 0.58, (p + vec2(2.0, 2.0)) * 0.58));
          vec3 color = vec3(0.47, 0.475, 0.49);
          color += vec3(0.055) * key;
          color += vec3(0.19, 0.095, 0.024) * beam * (0.96 + 0.04 * sin(time * 0.35));
          color += vec3(0.03, 0.029, 0.027) * fill;
          gl_FragColor = vec4(color, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    }),
  )
  wall.position.set(0, 0, -16)
  scene.add(wall)

  // A planar reflection captures the animated scene in the floor from the reflected camera.
  const floor = new Reflector(new THREE.PlaneGeometry(64, 54), {
    textureWidth: 512,
    textureHeight: 512,
    multisample: 0,
    clipBias: 0.002,
    shader: {
      uniforms: {
        color: { value: new THREE.Color('#d7d7da') },
        tDiffuse: { value: null },
        textureMatrix: { value: new THREE.Matrix4() },
        focus,
        time,
        texel: { value: new THREE.Vector2(1 / 512, 1 / 512) },
      },
      vertexShader: `
        uniform mat4 textureMatrix;
        varying vec3 vWorld;
        varying vec4 vReflection;
        void main() {
          vec4 world = modelMatrix * vec4(position, 1.0);
          vWorld = world.xyz;
          vReflection = textureMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * viewMatrix * world;
        }
      `,
      fragmentShader: `
        uniform float focus;
        uniform float time;
        uniform sampler2D tDiffuse;
        uniform vec2 texel;
        varying vec3 vWorld;
        varying vec4 vReflection;
        void main() {
          vec2 p = vWorld.xz;
          vec2 centered = p - vec2(focus, -1.65);
          float light = exp(-dot(centered * vec2(0.49, 0.3), centered * vec2(0.49, 0.3)));
          float goldPool = exp(-pow((centered.x + 2.9) * 1.3, 2.0) - pow((centered.y + 3.2) * 0.32, 2.0));
          goldPool += 0.62 * exp(-pow((centered.x - 0.5) * 1.6, 2.0) - pow((centered.y + 3.8) * 0.4, 2.0));
          vec2 grid = abs(fract(p / 1.6 + 0.5) - 0.5) / max(fwidth(p / 1.6), vec2(0.001));
          float seam = 1.0 - min(min(grid.x, grid.y), 1.0);
          float fade = exp(-dot(centered * 0.21, centered * 0.21));

          // A slightly rough metallic floor keeps a soft, rather than perfectly mirrored, reflection.
          vec2 uv = vReflection.xy / vReflection.w;
          vec2 spread = texel * vec2(3.0, 1.4);
          vec3 reflection = texture2D(tDiffuse, uv).rgb * 0.4;
          reflection += texture2D(tDiffuse, uv + vec2(spread.x, 0.0)).rgb * 0.15;
          reflection += texture2D(tDiffuse, uv - vec2(spread.x, 0.0)).rgb * 0.15;
          reflection += texture2D(tDiffuse, uv + vec2(0.0, spread.y)).rgb * 0.15;
          reflection += texture2D(tDiffuse, uv - vec2(0.0, spread.y)).rgb * 0.15;
          float edgeFade = smoothstep(0.0, 0.04, uv.x) * smoothstep(0.0, 0.04, uv.y)
            * smoothstep(0.0, 0.04, 1.0 - uv.x) * smoothstep(0.0, 0.04, 1.0 - uv.y);

          vec3 color = vec3(0.38, 0.38, 0.395) + vec3(0.035) * light;
          color = mix(color, reflection, edgeFade * (0.22 + 0.43 * fade));
          color += vec3(0.19, 0.09, 0.018) * goldPool;
          color *= 1.0 - 0.055 * seam * fade;
          gl_FragColor = vec4(color, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    },
  })
  floor.rotation.x = -Math.PI / 2
  floor.position.set(0, -2.05, -12)
  const floorUniforms = (floor.material as THREE.ShaderMaterial).uniforms
  const renderReflection = floor.onBeforeRender
  let reflectionPending = true
  let lastReflection = -Infinity
  floor.onBeforeRender = function (...args) {
    if (!reflectionPending) return
    reflectionPending = false
    renderReflection.apply(this, args)
  }
  scene.add(floor)

  const room = new THREE.Group()
  const panelMaterial = new THREE.MeshStandardMaterial({
    color: '#b8b8ba', metalness: 0.17, roughness: 0.53, envMapIntensity: 0.78,
  })
  const edgeMaterial = new THREE.MeshBasicMaterial({ color: '#f1f1f2', transparent: true, opacity: 0.55 })
  const goldMaterial = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffe4ad').multiplyScalar(2.2) })
  const haloMaterial = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec2 vUv;
      void main() {
        float glow = exp(-pow((vUv.x - 0.5) * 5.2, 2.0));
        float fade = smoothstep(0.0, 0.025, vUv.y) * smoothstep(0.0, 0.025, 1.0 - vUv.y);
        gl_FragColor = vec4(vec3(1.0, 0.55, 0.17), glow * fade * 0.36);
        #include <colorspace_fragment>
      }
    `,
  })

  // Tall metallic wall panels, with a warm strip at a recessed join.
  const positions = [-5.2, -3.22, -1.28, 0.66, 2.60, 4.54, 6.48]
  const panelHeight = 8.5
  for (const [i, x] of positions.entries()) {
    const panel = new THREE.Group()
    const width = 1.89
    panel.position.set(x, 2.18, -7.4 - (i % 3) * 0.13)
    panel.add(new THREE.Mesh(new THREE.BoxGeometry(width, panelHeight, 0.22), panelMaterial))
    const stripX = -width * 0.5 + 0.035
    const gold = i === 1
    if (gold) {
      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.055, 8.4, 0.017), goldMaterial)
      strip.position.set(stripX, 0, 0.13)
      panel.add(strip)
      const glow = new THREE.Mesh(new THREE.PlaneGeometry(0.86, 8.45), haloMaterial)
      glow.position.set(stripX, 0, 0.145)
      panel.add(glow)
    } else {
      const edge = new THREE.Mesh(new THREE.BoxGeometry(0.013, 8.4, 0.015), edgeMaterial)
      edge.position.set(stripX, 0, 0.125)
      panel.add(edge)
    }
    room.add(panel)
  }
  scene.add(room)

  const rimLight = new THREE.PointLight('#ffc27e', 19, 16, 2)
  rimLight.position.set(-2.7, 2.5, -2.6)
  const fillLight = new THREE.PointLight('#ffffff', 9, 15, 2)
  fillLight.position.set(2.2, 1.3, 3.2)
  const floorLight = new THREE.PointLight('#ffc27e', 8, 9, 2)
  floorLight.position.set(-2.6, -1.2, -4.8)
  scene.add(rimLight, fillLight, floorLight)


  return {
    resize(x: number, width: number, height: number) {
      focus.value = x
      floorUniforms.focus.value = x
      // Keep the recessed gold strip just behind the left edge of the large crystal.
      const narrow = width < height || width <= 700
      const strip = narrow ? -0.42 : -0.375
      room.position.x = 4.13 + strip * (width / height) * 9.65
      rimLight.position.x = x - 2.7
      fillLight.position.x = x + 2.2
      floorLight.position.x = x - 2.6
      const scale = Math.min(0.48, 768 / Math.max(width, height))
      const targetWidth = Math.max(256, Math.round(width * scale))
      const targetHeight = Math.max(256, Math.round(height * scale))
      floor.getRenderTarget().setSize(targetWidth, targetHeight)
      floorUniforms.texel.value.set(1 / targetWidth, 1 / targetHeight)
      reflectionPending = true
    },
    update(seconds: number, changing: boolean) {
      time.value = seconds
      floorUniforms.time.value = seconds
      rimLight.intensity = 19 + Math.sin(seconds * 0.35) * 0.8
      // Reuse the blurred reflection between updates, more often while scrolling.
      if (reflectionPending || seconds === 0 || seconds - lastReflection >= (changing ? 1 / 30 : 1 / 15) - 0.0001) {
        reflectionPending = true
        lastReflection = seconds
      }
    },
  }
}
