import assert from 'node:assert/strict'
import { test } from 'node:test'
import { build, draw, launch, talk } from './acts.ts'

test('every bead of every act stays in the scene, has a colour, and some are always seen', () => {
  const n = 300
  for (const act of [talk(n), draw(n), launch(n), ...[0, 1, 2, 3].map((i) => {
    const act = build(n)
    act.pick(i)
    return act
  })]) {
    const out = { x: 0, y: 0, z: 0 }
    for (let t = 0; t < 25; t += 0.13) {
      let seen = 0
      for (let slot = 0; slot < n; slot++) {
        const r = act.place(slot, t, out)
        assert.ok(Number.isFinite(r) && r < 0.06, `radius ${r}`)
        assert.ok(Math.abs(out.x) < 0.75 && Math.abs(out.z) < 0.75 && out.y > -0.7 && Number.isFinite(out.y), `${t} ${JSON.stringify(out)}`)
        assert.ok([0, 1, 2, 3, 4].includes(act.tint(slot, t)))
        if (r > 0) seen++
      }
      assert.ok(seen > n / 2)
    }
  }
})
