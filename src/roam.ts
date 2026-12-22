/** Plain maths of walking and driving. A heading of 0 looks along +z, and turning left makes it grow. */
export type Mover = { x: number; z: number; heading: number; speed: number }
export type Solid = { x: number; z: number; r: number }

const { sin, cos, PI, hypot, abs, min, max, exp, atan2 } = Math
/** The shortest way from one angle to another. */
export const swing = (from: number, to: number) => atan2(sin(to - from), cos(to - from))

function go(m: Mover, dt: number) {
  m.x += sin(m.heading) * m.speed * dt
  m.z += cos(m.heading) * m.speed * dt
}

/** `x` and `z` are the wanted direction, up to length 1. */
export function walk(m: Mover, x: number, z: number, run: boolean, dt: number) {
  const push = min(1, hypot(x, z))
  if (push > 0.05) m.heading += swing(m.heading, atan2(x, z)) * (1 - exp(-12 * dt))
  m.speed += (push * (run ? 10 : 5.5) - m.speed) * (1 - exp(-10 * dt))
  go(m, dt)
}

/** `gas` and `left` run from -1 to 1. */
export function drive(m: Mover, gas: number, left: number, dt: number) {
  const braking = gas * m.speed < 0
  m.speed += gas * (braking ? 34 : 13) * dt
  m.speed *= exp(-(gas ? 0.35 : 1.3) * dt)
  m.speed = max(-7, min(24, m.speed))
  // a standing car cannot turn, a fast one turns less sharply, and in reverse it turns the other way
  m.heading += left * 2.1 * dt * (m.speed / (4 + abs(m.speed))) * (1 - 0.35 * abs(m.speed) / 24)
  go(m, dt)
}

/** Pushes a round body of radius `r` out of everything solid and back onto the island. True when it touched something. */
export function clear(m: { x: number; z: number }, r: number, solids: Solid[], edge: number) {
  let touched = false
  for (const s of solids) {
    const [dx, dz] = [m.x - s.x, m.z - s.z]
    const d = hypot(dx, dz)
    if (d >= r + s.r) continue
    touched = true
    m.x = s.x + (d ? dx / d : 1) * (r + s.r)
    m.z = s.z + (d ? dz / d : 0) * (r + s.r)
  }
  const far = hypot(m.x, m.z)
  if (far > edge - r) {
    touched = true
    m.x *= (edge - r) / far
    m.z *= (edge - r) / far
  }
  return touched
}

/** Middle of place `i` out of `n` on a ring around the centre; the entrance keeps a slot of its own at +z. */
export function placeAt(i: number, n: number, radius: number) {
  const angle = ((i + 1) / (n + 1)) * 2 * PI
  return { x: sin(angle) * radius, z: cos(angle) * radius, angle }
}

/** A smooth bump across the road; `angle` is the direction it is driven over. */
export type Hill = { x: number; z: number; angle: number; long: number; wide: number; tall: number }
/** How high the ground is at a point. */
export function rise(hills: Hill[], x: number, z: number) {
  let y = 0
  for (const h of hills) {
    const [dx, dz] = [x - h.x, z - h.z]
    const u = abs(dx * sin(h.angle) + dz * cos(h.angle)) / (h.long / 2)
    const v = abs(dx * cos(h.angle) - dz * sin(h.angle)) / (h.wide / 2)
    if (u < 1 && v < 1) y = max(y, h.tall * cos((u * PI) / 2) ** 2 * min(1, (1 - v) * 4))
  }
  return y
}

/** Height and upward speed over `ground`: whoever leaves a hill fast enough flies. Gives the speed of a landing. */
export function fall(b: { y: number; up: number }, ground: number, dt: number) {
  if (!dt) return 0
  const flying = b.y > ground + 0.05
  b.up -= 22 * dt
  const y = b.y + b.up * dt
  if (y > ground) {
    b.y = y
    return 0
  }
  const hit = flying ? -b.up : 0
  b.up = max(-14, min(14, (ground - b.y) / dt))
  b.y = ground
  return hit
}

/** Keeps a boat of radius `r` on a lake made of overlapping round `pools`. True when it touched the shore. */
export function keepIn(m: { x: number; z: number }, r: number, pools: Solid[]) {
  const depth = (p: Solid) => p.r - r - hypot(m.x - p.x, m.z - p.z)
  const best = pools.reduce((a, b) => (depth(b) > depth(a) ? b : a))
  const out = -depth(best)
  if (out <= 0) return false
  const d = hypot(m.x - best.x, m.z - best.z)
  m.x -= ((m.x - best.x) / d) * out
  m.z -= ((m.z - best.z) / d) * out
  return true
}
