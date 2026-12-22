import assert from 'node:assert/strict'
import test from 'node:test'
import { cut, skinOf } from './cls.ts'

const area = ({ p }: { p: number[] }) => {
  let sum = 0
  for (let i = 0; i < p.length; i += 9) {
    const [a, b, c, d, e, f] = [0, 1, 2, 3, 4, 5].map((k) => p[i + 3 + k] - p[i + (k % 3)])
    sum += Math.hypot(b * f - c * e, c * d - a * f, a * e - b * d) / 2
  }
  return sum
}

test('the shell has the size of the real car, and cutting loses none of it', () => {
  const skin = skinOf()
  const reach = (k: number) => skin.p.filter((_, i) => i % 3 === k).reduce(([a, b], v) => [Math.min(a, v), Math.max(b, v)], [9, -9])
  assert.ok(Math.abs(reach(0)[1] * 2 - 1.88) < 0.04, `width ${reach(0)[1] * 2}`)
  assert.ok(Math.abs(reach(1)[1] - 1.41) < 0.02, `height ${reach(1)[1]}`)
  assert.ok(Math.abs(reach(2)[1] - reach(2)[0] - 4.996) < 0.02, `length ${reach(2)}`)
  assert.ok(skin.p.every(Number.isFinite) && skin.n.every(Number.isFinite))

  const [inside, rest, edge] = cut(skin, (_x, y, z) => 0.37 - Math.hypot(z - 1.634, y - 0.33))
  assert.ok(edge.length > 20 && edge.every((e) => e.length === 2))
  assert.ok(Math.abs(area(inside) + area(rest) - area(skin)) < 1e-6)
})
