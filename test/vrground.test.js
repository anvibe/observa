import test from 'node:test'
import assert from 'node:assert/strict'
import { paintFragment } from '../src/vrground.js'

test('the headset ground is painted from the same shader as the flight', () => {
  assert.ok(paintFragment.includes('float far = uFar;')); assert.ok(paintFragment.includes('float relief(vec2 p)')); assert.ok(!paintFragment.includes('length(V) * uM'))
})
