import assert from 'node:assert/strict'
import { test } from 'node:test'
import { clear, drive, fall, keepIn, placeAt, rise, swing, walk, type Mover } from './roam.ts'

const DT = 1 / 60
const at = (heading = 0): Mover => ({ x: 0, z: 0, heading, speed: 0 })

test('walking goes where it is pointed, and stops when let go', () => {
  const m = at()
  for (let i = 0; i < 120; i++) walk(m, 1, 0, false, DT)
  assert.ok(m.x > 7 && Math.abs(m.z) < 1.2 && Math.abs(swing(m.heading, Math.PI / 2)) < 0.01)
  for (let i = 0; i < 120; i++) walk(m, 0, 0, false, DT)
  assert.ok(m.speed < 0.01)
})

test('the car turns left with `left`, not at all while standing, and mirrored in reverse', () => {
  const still = at()
  drive(still, 0, 1, DT)
  assert.equal(still.heading, 0)
  const ahead = at(Math.PI) // looks along -z, so left is -x
  const back = at()
  for (let i = 0; i < 60; i++) {
    drive(ahead, 1, 1, DT)
    drive(back, -1, 1, DT)
  }
  assert.ok(ahead.heading > Math.PI && ahead.x < 0 && ahead.z < 0)
  assert.ok(back.heading < 0 && back.z < 0)
  for (let i = 0; i < 2000; i++) drive(ahead, 1, 0, DT)
  assert.ok(ahead.speed <= 24)
})

test('nothing is walked through, not even from its exact middle, and nobody leaves the island', () => {
  const tree = { x: 3, z: 0, r: 1 }
  for (const m of [{ x: 2.5, z: 0.1 }, { x: 3, z: 0 }]) {
    assert.ok(clear(m, 0.5, [tree], 50))
    assert.ok(Math.hypot(m.x - 3, m.z) > 1.499)
  }
  const far = { x: 80, z: 0 }
  assert.ok(clear(far, 1, [], 50) && far.x === 49)
  assert.ok(!clear({ x: 0, z: 0 }, 0.5, [tree], 50))
})

test('places keep their distance and leave the entrance free', () => {
  const all = Array.from({ length: 8 }, (_, i) => placeAt(i, 8, 52))
  for (const [i, p] of all.entries()) {
    assert.ok(Math.hypot(p.x, p.z - 52) > 30)
    for (const q of all.slice(i + 1)) assert.ok(Math.hypot(p.x - q.x, p.z - q.z) > 30)
  }
})

test('a fast car flies off a hill and lands again, a slow one stays on it', () => {
  const hills = [{ x: 0, z: 20, angle: 0, long: 11, wide: 9, tall: 1.7 }]
  assert.ok(Math.abs(rise(hills, 0, 20) - 1.7) < 1e-9 && rise(hills, 0, 26) === 0 && rise(hills, 5, 20) === 0)
  const highest = (speed: number) => {
    const b = { y: 0, up: 0 }
    let gap = 0
    for (let z = 0; z < 80; z += speed * DT) {
      const ground = rise(hills, 0, z)
      fall(b, ground, DT)
      assert.ok(b.y >= ground)
      gap = Math.max(gap, b.y - ground)
    }
    assert.equal(b.y, 0)
    return gap
  }
  assert.ok(highest(20) > 1.5)
  assert.ok(highest(3) < 0.05)
})

test('a boat stays on the lake and can pass from one pool to the next', () => {
  const pools = [{ x: 0, z: 0, r: 12 }, { x: 14, z: 0, r: 9 }]
  const boat = { x: 0, z: 30 }
  assert.ok(keepIn(boat, 2, pools))
  assert.ok(Math.abs(boat.z - 10) < 1e-9)
  const through = { x: 0, z: 0 }
  for (let i = 0; i < 200; i++) {
    through.x += 0.2
    keepIn(through, 2, pools)
  }
  assert.ok(Math.abs(through.x - 21) < 0.3)
})
