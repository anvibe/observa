import test from 'node:test'
import assert from 'node:assert/strict'
import { walk, startWalk, stepWalk, skipRide, plantFlag, jumpUp, leaveWalk, resetWalk, stones, blocks, EDGE } from '../src/walk.js'
import { rover, roverCan, roverDo, closeLock, stopDot, boxAt, cleared, toBox, toRover, BOLTS, TRACKS } from '../src/rover.js'

const flat = () => 0, run = (s, world = {}, each) => { for (let t = 0; t < s; t += 1 / 60) { stepWalk(1 / 60, { g: 1.62, ground: flat, solid: [], ...world }); each?.() } }
const atBox = (turn = Math.PI, out = 0.7) => { resetWalk(); startWalk(out); skipRide(); const b = boxAt(out), a = out + turn; walk.x = b.x + Math.sin(a) * 3; walk.z = b.z + Math.cos(a) * 3; run(0.1) }
const win = () => { for (let i = 0; i < 4000 && rover.state === 'lock'; i++) { run(1 / 60); if (rover.t > 0.3 && Math.abs(Math.atan2(Math.sin(rover.dot - rover.arc), Math.cos(rover.dot - rover.arc))) < 0.05) stopDot() } }
const open = (turn) => { atBox(turn); roverDo(); win(); run(8) }
const aboard = () => { open(); walk.x = rover.x + Math.cos(rover.heading) * 2.2; walk.z = rover.z - Math.sin(rover.heading) * 2.2; assert.equal(roverDo(), 'drive'); run(1.2); assert.equal(rover.ride, 'on') }

test('the box only opens from close by, and nothing stands in the way of it', () => {
  resetWalk(); startWalk(0.7); run(1); assert.equal(roverCan(), null); skipRide(); run(0.1); assert.equal(roverCan(), null); assert.ok(toBox() > 8 && toBox() < 20)
  atBox(); assert.equal(roverCan(), 'open')
  { const b = boxAt(0.7); for (const [d, can] of [[6, 'open'], [8, null]]) { walk.x = b.x + d; walk.z = b.z; assert.equal(roverCan(), can, `${d} m away`) } }
  for (const mars of [false, true]) for (const out of [0, 2, 4]) { const b = boxAt(out); for (const [x, z, r] of blocks(out, stones(mars))) assert.ok(Math.hypot(x - b.x, z - b.z) > r + 3, 'clear round the box'); assert.ok(cleared(out, b.x, b.z)) }
})
test('every bolt needs the dot in the arc, and a miss makes the arc wider', () => {
  atBox(); roverDo(); assert.equal(rover.state, 'lock'); assert.equal(stopDot(), null, 'the press that opened the lock does not count')
  run(0.3); rover.dot = rover.arc + 2; const { wide } = rover; assert.equal(stopDot(), 'miss'); assert.equal(rover.bolts, 0); assert.ok(rover.wide > wide)
  rover.dot = rover.arc; assert.equal(stopDot(), 'free'); assert.equal(rover.bolts, 1)
  closeLock(); assert.equal(rover.state, 'box'); roverDo(); run(0.3); assert.equal(rover.bolts, 1, 'a free bolt stays free'); rover.dot = rover.arc; stopDot()
  for (let i = 2; i < BOLTS; i++) { assert.equal(rover.state, 'lock'); rover.dot = rover.arc; stopDot() } assert.equal(rover.state, 'opening')
})
test('the astronaut steps clear of the walls and the rover comes out', () => {
  for (let turn = 0; turn < 6.28; turn += 0.5) {
    atBox(turn); roverDo(); win(); assert.equal(rover.state, 'opening'); let walls = 0
    run(8, {}, () => { if (rover.walls > 0.9) { walls++; assert.ok(toBox() > 3.5, 'not under a wall') } assert.ok(Math.hypot(walk.x - rover.x, walk.z - rover.z) > 1.6, 'not run over') })
    assert.ok(walls > 60); assert.equal(rover.state, 'out'); assert.ok(Math.abs(rover.y) < 1e-9); assert.ok(Math.hypot(rover.x - rover.home.x, rover.z - rover.home.z) > 5)
  }
})
test('the rover drives, steers the right way, brakes and leaves tracks', () => {
  aboard(); const h = rover.heading, { x, z } = rover; walk.keys.add('KeyW'); run(4); assert.ok(rover.speed > 7 && rover.speed <= 9.001); assert.ok((rover.x - x) * Math.sin(h) + (rover.z - z) * Math.cos(h) > 12); assert.ok(rover.laid > 40)
  walk.keys.add('KeyD'); run(1); assert.ok(rover.heading < h - 0.2, 'right is right'); walk.keys.clear(); walk.keys.add('Space'); run(2); assert.equal(rover.speed, 0); walk.keys.clear()
  walk.keys.add('KeyS'); run(2); assert.ok(rover.speed < -2 && rover.speed > -3); walk.keys.clear(); run(4); assert.equal(rover.speed, 0)
  walk.keys.add('KeyW'); walk.keys.add('KeyA'); run(120); walk.keys.clear(); assert.ok(rover.tracks.length <= TRACKS)
})
test('on the rover you cannot jump or plant, and getting out puts you beside it', () => {
  aboard(); jumpUp(1.62); plantFlag(); assert.ok(!walk.air && !walk.planting); assert.equal(roverDo(), 'leave'); run(1.5); assert.equal(rover.ride, null); assert.ok(toRover() > 1.6 && toRover() < 3); assert.equal(roverCan(), 'drive'); plantFlag(); assert.ok(walk.planting)
})
test('the rover stops at solid things and at the edge of the safe area', () => {
  aboard(); const solid = [[rover.x + Math.sin(rover.heading) * 20, rover.z + Math.cos(rover.heading) * 20, 1.5]]; walk.keys.add('KeyW'); run(6, { solid }, () => assert.ok(Math.hypot(rover.x - solid[0][0], rover.z - solid[0][1]) > 2.6))
  rover.x = 990; rover.z = 0; rover.heading = Math.PI / 2; run(5); assert.ok(Math.hypot(rover.x, rover.z) <= EDGE + 0.001); assert.ok(walk.far); walk.keys.clear()
})
test('it flies over a ridge and lands again', () => {
  aboard(); rover.x = 0; rover.z = 100; rover.heading = 0; const ground = (x, z) => (z > 112 && z < 130 ? (z - 112) * 0.25 : 0); let flew = 0, top = 0; walk.keys.add('KeyW')
  run(12, { ground }, () => { if (rover.air) flew++; top = Math.max(top, rover.y); assert.ok(Number.isFinite(rover.y)) }); walk.keys.clear(); assert.ok(flew > 30); assert.ok(top > 4); run(6, { ground }); assert.equal(rover.air, false)
})
test('leaving and coming back keeps the rover, a new landing locks it again', () => {
  aboard(); const { x } = rover; leaveWalk(); startWalk(0.7); run(0.1); assert.equal(rover.x, x); assert.equal(rover.ride, 'on'); resetWalk(); assert.equal(rover.state, 'box'); assert.equal(rover.bolts, 0)
})
