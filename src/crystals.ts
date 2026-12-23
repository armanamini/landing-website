import * as THREE from 'three'
import studioUrl from './crystals.webp'

// The three cuts have slightly different perspectives. Coordinates are in the
// original studio artwork, clockwise from the top, then the nearest corner.
type Point = [number, number]
type Cut = [Point, Point, Point, Point, Point, Point, Point]
const cuts: Cut[] = [
  [[363, 54], [523, 163], [523, 355], [359, 420], [194, 357], [194, 162], [365, 291]],
  [[724, 265], [813, 320], [813, 430], [722, 467], [621, 435], [621, 326], [726, 400]],
  [[887, 455], [941, 488], [941, 561], [882, 582], [822, 562], [822, 491], [888, 540]],
]

// Offsets from the original artwork into the lossless 568 x 384 atlas.
const atlasOffsets: Point[] = [[-184, -44], [-259, -255], [-460, -221]]

function cutGlass(points: Cut, index: number) {
  const [dx, dy] = atlasOffsets[index]
  const shape = new THREE.BufferGeometry()
  const width = points[1][0] - points[5][0]
  const cx = points[5][0] + width / 2
  const cy = (points[0][1] + points[3][1]) / 2
  // Depth along the viewing axis for the two upright facets and the underside.
  const depth = [0.26, -0.18, 0.18, -0.26, 0.18, -0.18, 0.62]
  const positions = points.flatMap(([x, y], i) => [(x - cx) / width, (cy - y) / width, depth[i]])
  shape.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  shape.setAttribute('uv', new THREE.Float32BufferAttribute(points.flatMap(([x, y]) => [(x + dx) / 568, 1 - (y + dy) / 384]), 2))
  shape.setIndex([0, 5, 4, 0, 4, 6, 0, 6, 2, 0, 2, 1, 6, 4, 3, 6, 3, 2])
  return shape
}

export function createCrystals(invalidate: () => void) {
  const light = new THREE.TextureLoader().load(studioUrl, () => {
    material.visible = true
    invalidate()
  })
  light.colorSpace = THREE.SRGBColorSpace
  const geometries = cuts.map(cutGlass)
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    uniforms: { light: { value: light } },
    vertexShader: `
      varying vec2 vUv;
      varying vec2 vLocal;
      void main() {
        vUv = uv;
        vLocal = position.xy;
        // Keep the projection local to each crystal so moving one off axis
        // does not shear its vertical edges. Retain depth for occlusion.
        vec4 center = modelViewMatrix * vec4(0., 0., 0., 1.);
        vec4 delta = modelViewMatrix * vec4(position, 0.);
        vec4 clip = projectionMatrix * (center + delta);
        gl_Position = projectionMatrix * center;
        gl_Position.xy += (projectionMatrix * delta).xy;
        gl_Position.z = clip.z * gl_Position.w / clip.w;
      }
    `,
    fragmentShader: `
      uniform sampler2D light;
      varying vec2 vUv;
      varying vec2 vLocal;
      void main() {
        vec3 reflection = texture2D(light, vUv).rgb;
        // Keep the polished perimeter, central ridge and rear edge. The
        // broad panes transmit the moving room and objects behind them.
        float x = abs(vLocal.x - 0.018);
        float y = vLocal.y;
        float inner = min(0.35 - abs(vLocal.x), 0.39 - 0.60 * x - y);
        inner = min(inner, y + 0.415 - 0.36 * x);
        inner = min(inner, abs(y + 0.16 + 0.39 * x) - 0.023);
        inner = min(inner, x - 0.022);
        float clear = smoothstep(0.0, 0.043, inner);
        float glint = smoothstep(0.69, 0.95, reflection.r);
        float alpha = mix(1.0, 0.30, clear * (1.0 - glint));
        gl_FragColor = vec4(reflection, alpha);
        #include <colorspace_fragment>
      }
    `,
  })
  material.visible = false
  return (index: number) => new THREE.Mesh(geometries[index], material)
}

// Centers and widths in the 1672 x 941 composition, scaled as a unit on phones.
export const heroCrystals = cuts.map(([top, right, , bottom, , left]) => ({
  x: (left[0] + right[0]) / 2,
  y: (top[1] + bottom[1]) / 2,
  width: right[0] - left[0],
}))
