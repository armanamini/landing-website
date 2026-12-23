import assert from 'node:assert/strict'
import { test } from 'node:test'
import { asLook, CHOICES, randomLook } from './person.ts'

test('a stored look is only taken as far as it is valid', () => {
  const plain = asLook(null)
  assert.equal(plain.hair, 'short')
  assert.deepEqual(asLook('x'), plain)
  const odd = asLook({ hair: 'toString', skin: 5, top: '#ff5a1f', name: 'ا'.repeat(40), glasses: 'yes' })
  assert.equal(odd.hair, 'short')
  assert.equal(odd.skin, plain.skin)
  assert.equal(odd.top, '#ff5a1f')
  assert.equal(odd.name.length, 14)
  assert.equal(odd.glasses, false)
  for (let i = 0; i < 50; i++) {
    const look = randomLook('سارا')
    assert.deepEqual(asLook(JSON.parse(JSON.stringify(look))), look)
    assert.ok(look.car in CHOICES.car.values)
  }
})
