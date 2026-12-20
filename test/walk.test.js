import test from 'node:test'
import assert from 'node:assert/strict'
import { walk, startWalk, stepWalk, skipRide, jumpUp, plantFlag, takeFlag, leaveWalk, resetWalk, groundUnder, stones, blocks, onEarth, now, DOOR, FEET } from '../src/walk.js'

const flat = () => 0, run = (s, world = {}, each) => { for (let t = 0; t < s; t += 1 / 60) { stepWalk(1 / 60, { g: 1.62, ground: flat, solid: [], ...world }); each?.() } }
const ready = (out = 0.7) => { resetWalk(); startWalk(out); skipRide() }

test('the ride goes from the door to the ground and hands over control', () => {
  resetWalk(); startWalk(1.1); let last = walk.y || DOOR + FEET
  run(30, {}, () => { assert.ok(walk.y <= last + 1e-6, 'never goes up'); last = walk.y })
  assert.equal(walk.phase, 'free'); assert.ok(Math.abs(walk.y) < 1e-9); assert.equal(walk.flag, 'hand')
  assert.ok(Math.abs(Math.atan2(walk.x, walk.z) - 1.1) < 1e-6, 'straight out of the door')
})
test('both doors are open before the astronaut passes them', () => {
  resetWalk(); startWalk(0); let saw = 0
  run(6, {}, () => { const r = Math.hypot(walk.x, walk.z); if (walk.inner > 0) assert.ok(walk.door > 0.9, 'outer door first'); if (r > 3.4) { saw++; assert.equal(walk.inner, 1, 'golden door') } if (r > 3.8) assert.equal(walk.door, 1, 'outer door') })
  assert.ok(saw > 30); skipRide(); assert.equal(walk.inner, 1); resetWalk(); assert.equal(walk.inner, 0)
})
test('jumps match the gravity', () => {
  for (const g of [1.62, 3.73]) {
    ready(); jumpUp(g); const v = walk.vy; let top = 0, t = 0; while (walk.air) { stepWalk(1 / 60, { g, ground: flat, solid: [] }); top = Math.max(top, walk.y); t += 1 / 60 }
    assert.ok(Math.abs(top - v * v / 2 / g) < 0.02, 'height'); assert.ok(Math.abs(t - 2 * v / g) < 0.04, 'time in the air')
  }
})
test('keys walk the right way and leave footprints', () => {
  ready(0); walk.yaw = 0; walk.held = 9; const { x, z } = walk
  walk.keys.add('KeyW'); run(3); assert.ok(walk.z - z > 4 && Math.abs(walk.x - x) < 0.5, 'forward follows the view'); assert.ok(walk.prints.length >= 4)
  walk.keys.clear(); run(1); const x2 = walk.x; walk.keys.add('KeyD'); run(2); assert.ok(walk.x < x2 - 2, 'right of the view'); walk.keys.clear()
})
test('the ship, the lift and big stones are solid', () => {
  for (const mars of [false, true]) {
    const solid = blocks(0.7, stones(mars)); assert.deepEqual(stones(mars)[5], stones(mars)[5])
    ready(); assert.ok(solid.every(([a, b, r]) => Math.hypot(walk.x - a, walk.z - b) > r + 0.3), 'starts clear')
    for (let i = 0; i < 12; i++) { walk.yaw = i * 2.4; walk.keys.add('KeyW').add('ShiftLeft'); run(4, { solid }); for (const [a, b, r] of solid.slice(0, 5)) assert.ok(Math.hypot(walk.x - a, walk.z - b) > r + 0.25) }
  }
  ready()
})
test('the flag can be planted, taken and planted again', () => {
  ready(); plantFlag(); run(1); assert.ok(walk.planting > 0); run(3); assert.equal(walk.flag, 'ground'); const first = { ...walk.spot }
  assert.ok(Math.hypot(first.x - walk.x, first.z - walk.z) < 1); takeFlag(); assert.equal(walk.spot, null)
  walk.keys.add('KeyW'); run(3); walk.keys.clear(); run(1); plantFlag(); run(4); assert.ok(Math.hypot(walk.spot.x - first.x, walk.spot.z - first.z) > 3)
  const at = walk.x; leaveWalk(); startWalk(0.7); assert.equal(walk.x, at, 'comes back to the same place'); assert.equal(walk.flag, 'ground')
})
test('nobody walks beyond the safe distance', () => { ready(0); walk.z = 995; walk.yaw = 0; walk.held = 99; walk.keys.add('KeyW').add('ShiftLeft'); run(6); assert.ok(Math.hypot(walk.x, walk.z) <= 1000.001); assert.ok(walk.far); ready() })
test('feet follow the drawn triangles', () => {
  const seg = 8, n = seg + 1, pos = new Float32Array(n * n * 3); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) pos.set([(i / seg) * 2 - 1, ((i * 7 + j * 3) % 5) * 0.01, (j / seg) * 2 - 1], (j * n + i) * 3)
  const at = groundUnder(pos, seg, 1000, 0, 0), y = (i, j) => (pos[(j * n + i) * 3 + 1] - pos[(4 * n + 4) * 3 + 1]) * 1000
  assert.ok(Math.abs(at(0, 0)) < 1e-6); assert.ok(Math.abs(at(250, 500) - y(5, 6)) < 1e-3); assert.ok(Math.abs(at(125, 125) - (y(5, 4) + y(4, 5)) / 2) < 1e-3, 'middle of the shared edge')
})
test('the picture cuts to Earth and comes back', () => {
  resetWalk(); startWalk(0); skipRide(); walk.view = 'follow'; assert.equal(onEarth(), false)
  walk.show = { cut: now() + 5, end: Infinity }; assert.equal(onEarth(), false, 'not before its time'); walk.show.cut = now() - 1; assert.equal(onEarth(), true)
  walk.keys.add('KeyW'); run(0.1); walk.keys.clear(); assert.equal(onEarth(), false, 'walking brings you back')
  walk.view = 'earth'; assert.equal(onEarth(), true); leaveWalk(); assert.equal(onEarth(), false); walk.view = 'follow'; resetWalk()
})
