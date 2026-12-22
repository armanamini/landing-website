import assert from 'node:assert/strict'
import { test } from 'node:test'
import { fill, where } from './swarm.ts'

test('fill returns the asked number of points, all inside', () => {
  const ring = (x: number, y: number) => Math.hypot(x / 3, y) < 1 && Math.hypot(x / 3, y) > 0.8
  for (const layers of [1, 2]) {
    for (const n of [50, 700, 1600]) {
      const { points, gap } = fill(ring, n, 3.2, 1.2, layers)
      assert.equal(points.length, n)
      assert.equal(new Set(points.map(String)).size, n)
      assert.ok(gap > 0 && points.every(([x, y]) => ring(x, y)))
    }
  }
  assert.throws(() => fill(() => false, 10, 1, 1))
})

test('where rests on a section and moves over one screen', () => {
  const tops = [0, 1000, 2500]
  assert.equal(where(-20, tops, 1000), 0)
  assert.equal(where(500, tops, 1000), 0.5)
  assert.equal(where(1400, tops, 1000), 1)
  assert.equal(where(2000, tops, 1000), 1.5)
  assert.equal(where(2500, tops, 1000), 2)
  assert.equal(where(9000, tops, 1000), 2)
})
