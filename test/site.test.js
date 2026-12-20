import test from 'node:test'
import assert from 'node:assert/strict'
import { canGrow, RING, SPAN } from '../src/site.js'

const green = [52, 74, 56]
test('trees only grow on wild green land', () => {
  assert.ok(canGrow(-800, 300, green))
  assert.ok(!canGrow(0, 0, green), 'not on the pad')
  assert.ok(!canGrow(150, 100, green), 'not inside the ring road')
  assert.ok(!canGrow(...RING[3], green), 'not on the ring road')
  assert.ok(!canGrow(5, 482, green), 'not in the hangar')
  assert.ok(!canGrow(-800, 300, [45, 66, 80]), 'not in the water')
  assert.ok(!canGrow(-800, 300, [220, 205, 170]), 'not on the sand')
  assert.ok(!canGrow(SPAN / 2, 0, green), 'not past the edge')
})
