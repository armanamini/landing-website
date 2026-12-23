/** The three moving scenes of the work steps, as plain maths: where each bead is at a given second.
 *  Everything is measured in the width of the scene, from its centre. */
import { fill } from './swarm.ts'

export type Spot = { x: number; y: number; z: number }
export type Act = {
  h: number
  /** the moment to show when motion is turned off */
  rest: number
  /** Writes the bead's place at second `t` into `out` and returns its radius; -1 means: jump there, unseen. */
  place(slot: number, t: number, out: Spot): number
  /** Which of the stop's colours it has. */
  tint(slot: number, t: number): number
}

const { PI, sin, cos, abs, min, max, hypot, floor, sqrt } = Math
const clamp = (v: number) => min(1, max(0, v))
const ease = (v: number) => clamp(v) ** 2 * (3 - 2 * clamp(v))
/** Distance inside a rounded box; negative outside. */
const box = (x: number, y: number, w: number, h: number, r: number) => {
  const dx = abs(x) - w + r
  const dy = abs(y) - h + r
  return r - hypot(max(dx, 0), max(dy, 0)) - min(max(dx, dy), 0)
}
const dice = (n: number) => Array.from({ length: n }, () => [Math.random(), Math.random(), Math.random()])

// ── talk: two bubbles take turns ─────────────────────────────

const BUBBLES = [
  { x: -0.12, y: 0.17, w: 0.36, h: 0.2, tail: [-0.38, -0.12], dot: 0.15 },
  { x: 0.17, y: -0.2, w: 0.31, h: 0.165, tail: [0.42, -0.43], dot: 0.125 },
]
export function talk(n: number): Act {
  const depth = (x: number, y: number, b: (typeof BUBBLES)[0]) => {
    const [tx, ty] = b.tail
    const side = Math.sign(tx - b.x)
    const down = b.y - b.h + 0.06 - y // a tail that narrows towards its tip
    const span = b.y - b.h + 0.06 - ty
    const from = tx - side * 0.15 * (1 - down / span)
    const tail = down > 0 && down < span && (x - from) * side > 0 && (tx - x) * side > 0
    return max(box(x - b.x, y - b.y, b.w, b.h, 0.14), tail ? 0.004 : -1)
  }
  const fliers = floor(n * 0.05)
  const { points, gap } = fill((x, y) => BUBBLES.some((b) => depth(x, y, b) > 0), n - fliers, 0.5, 0.44, 2)
  const beads = points.map(([x, y, z]) => {
    const who = depth(x, y, BUBBLES[0]) > 0 ? 0 : 1
    const b = BUBBLES[who]
    const dot = [-1, 0, 1].findIndex((k) => hypot(x - b.x - k * b.dot, y - b.y) < 0.045)
    // blown up like a cushion
    return { x, y, z: Math.sign(z) * 0.075 * sqrt(clamp(depth(x, y, b) / 0.12)), who, dot }
  })
  const loose = dice(fliers)
  /** 1 while the first one speaks, 0 while the second does. */
  const first = (t: number) => ease(0.5 + 2.2 * sin((t * 2 * PI) / 4.6))
  return {
    h: 0.88,
    rest: 1.1,
    place(slot, t, out) {
      const turn = first(t)
      const bead = beads[slot]
      if (!bead) {
        // words on their way across
        const [a, b, c] = loose[slot - beads.length]
        const f = (t * 0.6 + a) % 1
        const [from, to] = turn > 0.5 ? BUBBLES : [BUBBLES[1], BUBBLES[0]]
        const bow = sin(f * PI)
        out.x = from.x + (to.x - from.x) * f + bow * (turn > 0.5 ? 0.3 : -0.36) + (b - 0.5) * 0.08
        out.y = from.y + (to.y - from.y) * f + (c - 0.5) * 0.08
        out.z = 0.1 + bow * 0.25
        return f < 0.05 ? -1 : gap * 0.6 * bow
      }
      const b = BUBBLES[bead.who]
      const speaks = bead.who ? 1 - turn : turn
      const size = 0.9 + speaks * 0.14
      out.x = b.tail[0] + (bead.x - b.tail[0]) * size
      out.y = b.tail[1] + (bead.y - b.tail[1]) * size + sin(t * 1.3 + bead.who * 2) * 0.008
      out.z = bead.z * (0.6 + speaks * 0.7) + speaks * 0.12
      if (bead.dot >= 0) {
        const hop = max(0, sin(t * 8 - (2 - bead.dot) * 0.9)) * speaks
        out.y += hop * 0.055
        out.z += 0.03 + hop * 0.05
      }
      return gap * 0.52
    },
    tint: (slot) => {
      const bead = beads[slot]
      return !bead ? 2 : bead.dot >= 0 ? 3 : bead.who
    },
  }
}

// ── draw: a pencil lays out a page ───────────────────────────

type Part = { x: number; y: number; w: number; h: number; r: number; tint: number }
const PARTS: Part[] = [
  { x: 0.33, y: 0.25, w: 0.07, h: 0.022, r: 0.02, tint: 0 },
  { x: -0.33, y: 0.25, w: 0.06, h: 0.022, r: 0.02, tint: 2 },
  { x: 0.22, y: 0.135, w: 0.18, h: 0.028, r: 0.02, tint: 0 },
  { x: 0.27, y: 0.055, w: 0.13, h: 0.028, r: 0.02, tint: 0 },
  { x: 0.31, y: -0.035, w: 0.09, h: 0.03, r: 0.03, tint: 2 },
  { x: -0.2, y: 0.06, w: 0.2, h: 0.13, r: 0.04, tint: 1 },
  { x: 0.28, y: -0.2, w: 0.12, h: 0.075, r: 0.03, tint: 3 },
  { x: 0, y: -0.2, w: 0.12, h: 0.075, r: 0.03, tint: 3 },
  { x: -0.28, y: -0.2, w: 0.12, h: 0.075, r: 0.03, tint: 3 },
]
export function draw(n: number): Act & { pen(t: number, out: Spot): void } {
  const frame = (x: number, y: number) => abs(box(x, y, 0.47, 0.33, 0.07) - 0.012) < 0.012
  const part = (x: number, y: number) => PARTS.findIndex((p) => box(x - p.x, y - p.y, p.w, p.h, p.r) > 0)
  const { points, gap } = fill((x, y) => frame(x, y) || part(x, y) >= 0, n, 0.5, 0.36)
  const path = points
    .map(([x, y]) => {
      const i = part(x, y)
      if (i < 0) return { x, y, tint: 0, key: ((Math.atan2(y, x) + 1.75 * PI) % (2 * PI)) / 7 } // round the frame first
      const row = floor((PARTS[i].y + PARTS[i].h - y) / (gap * 3))
      const along = (PARTS[i].x + PARTS[i].w - x) / (PARTS[i].w * 2)
      return { x, y, tint: PARTS[i].tint, key: 1 + i + (row + (row % 2 ? 1 - along : along)) / 40 }
    })
    .sort((a, b) => a.key - b.key)
  const loose = dice(n)
  const CYCLE = 8
  const done = (t: number) => {
    const c = t % CYCLE
    return c > 7.4 ? 0 : clamp((c - 0.5) / 5)
  }
  return {
    h: 0.78,
    rest: 6.4,
    place(slot, t, out) {
      if (slot < done(t) * n) {
        out.x = path[slot].x
        out.y = path[slot].y
        // a glint runs over the finished page
        const wave = (t % CYCLE) - 5.9 - (0.5 - out.x) * 0.7
        out.z = path[slot].tint ? 0.05 : 0
        if (wave > 0 && wave < 0.5) out.z += sin(wave * 2 * PI) * 0.09
        return gap * 0.54
      }
      // not used yet: drifts around the page
      const [a, b, c] = loose[slot]
      const angle = a * 2 * PI + t * (0.35 + b * 0.3)
      const reach = 0.5 + b * b * 0.12
      out.x = cos(angle) * reach
      out.y = sin(angle) * reach * 0.36 - 0.02 + (c - 0.5) * 0.06
      out.z = sin(angle) * -0.45
      return gap * (0.15 + c * 0.35)
    },
    tint: (slot, t) => (slot < done(t) * n ? path[slot].tint : slot % 4),
    pen(t, out) {
      const p = done(t)
      const at = path[min(n - 1, floor(p * n))]
      const away = p >= 1 || p <= 0
      out.x = away ? 0.5 : at.x
      out.y = away ? -0.3 + sin(t * 2) * 0.02 : at.y
      out.z = away ? 0.3 : 0.05
    },
  }
}

// ── launch: a rocket is put together, takes off and circles the globe ──

export const LAUNCH = { cycle: 12, light: 2.4, go: 3.4, globe: 5, end: 11.2 }
/** Height gained by the rocket at second `c` of the cycle. */
export const climb = (c: number) => max(0, c - LAUNCH.go) ** 2 * 1.1
/** The rocket's way around the globe. */
export function orbit(c: number, out: Spot) {
  const a = c * 1.5
  out.x = cos(a) * 0.53
  out.y = sin(a) * 0.2 + cos(a) * 0.12
  out.z = sin(a) * -0.5
}
export const NOZZLE = -0.3
export function launch(n: number): Act {
  const rand = dice(n)
  const ball = rand.map((_, i) => {
    const y = 1 - (2 * (i + 0.5)) / n
    const a = i * PI * (3 - sqrt(5))
    const r = sqrt(1 - y * y)
    const [x, z] = [cos(a) * r, sin(a) * r]
    return { x, y, z, land: sin(x * 3.1 + 1) + sin(y * 4.3 - z * 2.2) + cos(z * 3.7 + x * 2) > 0.75 }
  })
  const onGlobe = (slot: number, c: number) => c > LAUNCH.globe + rand[slot][0] * 0.5 && c < LAUNCH.end + rand[slot][0] * 0.3
  const trails = (slot: number) => rand[slot][1] < 0.07
  const flame = (slot: number, c: number) => {
    const age = (c * 1.3 + rand[slot][0]) % 1
    const lit = c - age / 1.3
    return rand[slot][1] < 0.6 && lit > LAUNCH.light && lit < LAUNCH.globe - 0.3 ? { age, lit } : null
  }
  return {
    h: 1.1,
    rest: 8.3,
    place(slot, t, out) {
      const c = t % LAUNCH.cycle
      const [a, b, d] = rand[slot]
      if (onGlobe(slot, c)) {
        if (trails(slot)) {
          orbit(c - 0.12 - d * 0.7, out)
          out.x += (a - 0.5) * 0.05 * d
          out.y += (b * 14 - 0.5) * 0.05 * d
          return 0.012 * (1.1 - d)
        }
        const { x, y, z } = ball[slot]
        const s = t * 0.55
        const [x2, z2] = [x * cos(s) + z * sin(s), z * cos(s) - x * sin(s)]
        out.x = 0.37 * (x2 * 0.96 - y * 0.28)
        out.y = 0.37 * (y * 0.96 + x2 * 0.28)
        out.z = 0.37 * z2
        return ball[slot].land ? 0.0155 : 0.009
      }
      const fire = flame(slot, c)
      const way = b * 137 // any angle
      if (fire) {
        const { age, lit } = fire
        const fall = NOZZLE + climb(lit) - 0.02 - age * 0.42
        const floor = -0.5 + d * 0.1
        const spread = min(0.4, 0.025 + age * 0.07 + max(0, floor - fall) * 1.6)
        out.x = cos(way) * spread * (0.4 + d)
        out.z = sin(way) * spread * (0.4 + d)
        out.y = max(fall, floor)
        return age < 0.05 ? -1 : 0.009 + age * 0.011
      }
      // the cloud on the ground
      const x = (a - 0.5) * 2
      const rush = ease((c - LAUNCH.light) / 1.5) * 0.12
      out.x = x * (0.42 + rush)
      out.y = -0.53 + d * 0.13 * (0.55 + 0.45 * abs(cos(x * 5))) * sqrt(1 - x * x * 0.9)
      out.z = sin(way) * 0.17 * sqrt(1 - x * x * 0.9)
      return 0.008 + ((b * 31) % 1) * 0.012
    },
    tint(slot, t) {
      const c = t % LAUNCH.cycle
      if (onGlobe(slot, c)) return trails(slot) ? 1 : ball[slot].land ? 3 : 4
      const fire = flame(slot, c)
      return !fire || fire.age > 0.7 ? 0 : fire.age < 0.3 ? 2 : 1
    },
  }
}

// ── build: the thing picked in the form, put together from the same beads ──

type Shape = { inside(x: number, y: number): boolean; tint(x: number, y: number): number }
const within = (x: number, y: number, cx: number, cy: number, w: number, h: number, r = 0.02) => box(x - cx, y - cy, w, h, r) > 0
const BARS = [0.34, 0.52, 0.42, 0.74]
const FLOOR = -0.4
const bar = (x: number) => floor((x + 0.44) / 0.22)
/** In the order of the choices in the form. Tint 0 is the body; the others stand out of it. */
const SHAPES: Shape[] = [
  {
    // a browser window
    inside: (x, y) => within(x, y, 0, 0, 0.47, 0.34, 0.06),
    tint: (x, y) =>
      y > 0.23 ? (within(x, y, -0.33, 0.285, 0.08, 0.026) ? 3 : 2)
      : within(x, y, -0.21, 0.04, 0.18, 0.13, 0.03) ? 1
      : within(x, y, 0.22, 0.12, 0.17, 0.032) || within(x, y, 0.27, 0.02, 0.12, 0.032) ? 2
      : within(x, y, 0.3, -0.08, 0.09, 0.036) ? 3
      : [-0.29, 0, 0.29].some((c) => within(x, y, c, -0.225, 0.11, 0.055)) ? 4
      : 0,
  },
  {
    // a phone
    inside: (x, y) => within(x, y, 0, 0, 0.235, 0.44, 0.07),
    tint: (x, y) =>
      within(x, y, 0, 0.38, 0.06, 0.018) ? 2
      : within(x, y, 0, 0.2, 0.17, 0.11, 0.04) ? 1
      : [0.015, -0.095, -0.205].some((c) => within(x, y, 0, c, 0.17, 0.036)) ? 4
      : within(x, y, 0, -0.335, 0.12, 0.036) ? 3
      : 0,
  },
  {
    // a shopping bag with its handle and a heart
    inside: (x, y) => (y < 0.18 && y > -0.44 && abs(x) < 0.33 - y * 0.12) || (y >= 0.18 && abs(hypot(x, (y - 0.18) * 0.8) - 0.17) < 0.026),
    tint: (x, y) => {
      if (y >= 0.18) return 0
      const heart = hypot(abs(x) - 0.085, y + 0.07) < 0.088 || (y < -0.08 && abs(x) < (y + 0.29) * 0.8)
      return heart ? 0 : 3
    },
  },
  {
    // a bar chart
    inside: (x, y) => within(x, y, 0, FLOOR - 0.035, 0.47, 0.022) || (bar(x) >= 0 && bar(x) < 4 && within(x, y, -0.33 + bar(x) * 0.22, FLOOR + BARS[bar(x)] / 2, 0.075, BARS[bar(x)] / 2, 0.03)),
    tint: (x, y) => (y < FLOOR - 0.01 ? 0 : [2, 4, 3, 1][bar(x)]),
  },
]
export function build(n: number): Act & { pick(i: number): void } {
  function prepare(s: Shape) {
    const { points, gap } = fill(s.inside, n, 0.5, 0.46, 2)
    return { gap, beads: points.map(([x, y, z]) => ({ x, y, z: Math.sign(z) * 0.05, tint: s.tint(x, y) })) }
  }
  const all: ReturnType<typeof prepare>[] = []
  let now = 0
  const current = () => all[now] ??= prepare(SHAPES[now])
  let from = -9
  let fresh = false
  return {
    h: 0.94,
    rest: 9,
    pick(i) {
      fresh ||= i !== now
      now = i
    },
    place(slot, t, out) {
      if (fresh || t < from) {
        from = fresh ? t : -9
        fresh = false
      }
      const { gap, beads } = current()
      let { x, y, z, tint } = beads[slot]
      if (now === 3) {
        // the bars never stop measuring
        if (tint) y = FLOOR + (y - FLOOR) * (0.72 + 0.28 * sin(t * 1.4 + bar(x) * 1.7))
      } else if (tint && z > 0) z += 0.045 + 0.02 * sin(t * 2 + y * 9 - x * 4)
      if (now === 2) {
        // the bag swings from its handle
        const a = sin(t * 1.7) * 0.09
        const dy = y - 0.35
        ;[x, y] = [x * cos(a) - dy * sin(a), 0.35 + x * sin(a) + dy * cos(a)]
      }
      // a full turn while it is put together, then a slow sway
      const turn = sin(t * 0.7) * 0.5 + 2 * PI * (1 - clamp((t - from) / 1.3)) ** 3
      out.x = x * cos(turn) + z * sin(turn)
      out.z = z * cos(turn) - x * sin(turn)
      out.y = y + sin(t * 1.1) * 0.012
      return gap * 0.54
    },
    tint: (slot) => current().beads[slot].tint,
  }
}
