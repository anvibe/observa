// The rover: locked in a box beside the ship, freed with a small game, then driven. No drawing here.
// Same axes as walk.js: x east, y up, z south, and a heading h points along (sin h, cos h).
import { walk, EDGE } from './walk.js'

export const BOX = { half: [1.15, 1.65], high: 1.7, floor: 0.2 }, BOLTS = 4, WHEEL = 0.41, AXLE = 1.15, TRACK = 0.88, ROLL = 5.4, TRACKS = 2600
const TOP = 9, BACK = 2.6, REACH = 4.3, STEP_IN = 3.3, SEAT = 0.42
const clamp = (n, a, b) => Math.min(b, Math.max(a, n)), smooth = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x) }
const round = (a) => Math.atan2(Math.sin(a), Math.cos(a))

// state: box (shut), lock (the game is on), opening, out. ride: null, in (climbing on), on, off (climbing down)
const fresh = () => ({ state: 'box', t: 0, bolts: 0, misses: 0, dot: 0, way: 1, arc: 2, wide: 0.9, flash: null, lid: 0, walls: 0, unfold: 0, ride: null, sit: 0, side: 1, from: null,
  x: 0, y: 0, z: 0, heading: 0, vx: 0, vz: 0, vy: 0, air: false, speed: 0, steer: 0, spin: 0, pitch: 0, roll: 0, driven: 0, last: 0, spray: 0, tracks: [], laid: 0, brake: false, hit: 0, home: null })
export const rover = fresh()
if (typeof window !== 'undefined') window.__rover = rover
export const resetRover = () => Object.assign(rover, fresh())
export const pauseRover = () => { rover.brake = false; rover.vx = rover.vz = rover.speed = 0; if (rover.state === 'lock') rover.state = 'box' }

// A short walk from the lift, a little to one side; the rover comes out across the view
export const boxAt = (out) => ({ x: Math.sin(out) * 12 + Math.sin(out + 0.24) * 14, z: Math.cos(out) * 12 + Math.cos(out + 0.24) * 14, heading: out + 1.75 })
// No loose stones where the box stands and where the rover rolls out
export function cleared(out, x, z, size = 0) { const b = boxAt(out), dx = x - b.x, dz = z - b.z, s = Math.sin(b.heading), c = Math.cos(b.heading), along = clamp(dx * s + dz * c, 0, ROLL); return Math.hypot(dx - s * along, dz - c * along) < 4.4 + size }
export function placeRover(out) { if (!rover.home) { const b = boxAt(out); rover.home = b; Object.assign(rover, { x: b.x, z: b.z, y: BOX.floor, heading: b.heading }) } }
export const roverSolid = () => { const r = rover, b = r.home; return !b ? [] : [[b.x, b.z, r.state === 'out' ? 1.85 : 2.1], ...(r.state === 'out' && !r.ride ? [[r.x, r.z, 1.45]] : [])] }
export const toBox = () => (rover.home ? Math.hypot(walk.x - rover.home.x, walk.z - rover.home.z) : Infinity)
export const toRover = () => (rover.state === 'out' ? Math.hypot(walk.x - rover.x, walk.z - rover.z) : Infinity)

// What the main button does here, or null when the rover has nothing to offer
export function roverCan() {
  const r = rover; if (walk.phase !== 'free' || walk.planting || walk.air) return null
  if (r.state === 'lock') return 'stop'
  if (r.state === 'opening') return 'wait'
  if (r.ride) return r.ride === 'on' ? 'leave' : 'wait'
  return r.state === 'box' && toBox() < REACH ? 'open' : toRover() < STEP_IN ? 'drive' : null
}
export function roverDo() {
  const can = roverCan()
  if (can === 'open') startLock(); else if (can === 'stop') return stopDot(); else if (can === 'drive') getIn(); else if (can === 'leave') getOut()
  return can
}

// The lock: a dot runs round a ring, and each bolt lets go when the dot is stopped inside the arc
const arcOf = (bolts, misses) => Math.min(1.5, [0.95, 0.8, 0.68, 0.58][bolts] * 1.18 ** misses)
function nextBolt() { const r = rover; r.misses = 0; r.way = r.bolts % 2 ? -1 : 1; r.wide = arcOf(r.bolts, 0); r.arc = round(r.dot + r.way * (2.4 + ((r.bolts * 1.9) % 2.2))) }
function startLock() { const r = rover; r.state = 'lock'; r.t = 0; r.flash = null; r.dot = -Math.PI / 2; walk.pace = 0; nextBolt() }
export function closeLock() { if (rover.state === 'lock') rover.state = 'box' } // bolts that are free stay free
export function stopDot() {
  const r = rover; if (r.state !== 'lock' || r.t < 0.25) return null
  const good = Math.abs(round(r.dot - r.arc)) <= r.wide / 2 + 0.07 // a little kinder than it looks
  r.flash = { good, t: r.t }
  if (!good) { r.misses++; r.wide = arcOf(r.bolts, r.misses); return 'miss' }
  r.bolts++; if (r.bolts >= BOLTS) { r.state = 'opening'; r.t = 0; const b = r.home; r.from = { a: Math.atan2(walk.x - b.x, walk.z - b.z), d: toBox() }; return 'opened' }
  nextBolt(); return 'free'
}
function getIn() { const r = rover, dx = walk.x - r.x, dz = walk.z - r.z; r.side = dx * Math.cos(r.heading) - dz * Math.sin(r.heading) >= 0 ? 1 : -1; r.ride = 'in'; r.sit = 0; r.from = { x: walk.x, y: walk.y, z: walk.z, heading: walk.heading }; walk.pace = 0 }
function getOut() { const r = rover; r.vx = r.vz = r.speed = 0; r.brake = false; r.ride = 'off'; r.sit = 1; r.from = null }
const seat = () => { const r = rover, s = Math.sin(r.heading), c = Math.cos(r.heading), x = SEAT * r.side; return { x: r.x + c * x - s * 0.15, y: r.y, z: r.z - s * x - c * 0.15 } }

// Moves everything about the rover. True while it decides where the astronaut is
export function stepRover(dt, { g, ground, solid }, input) {
  const r = rover, w = walk; placeRover(w.out); r.t += dt
  const aim = (yaw, pitch, dist, k) => { const f = 1 - Math.exp(-dt * k); if (!w.held) { w.yaw += round(yaw - w.yaw) * f; w.pitch += (pitch - w.pitch) * f } w.dist += (dist - w.dist) * f }, inside = w.view === 'inside'
  if (r.state === 'lock') {
    r.dot = round(r.dot + r.way * (2.3 + r.bolts * 0.45) * dt); w.pace = 0
    const to = Math.atan2(r.home.x - w.x, r.home.z - w.z); w.heading += round(to - w.heading) * (1 - Math.exp(-dt * 6)); aim(inside ? to : to - 0.3, inside ? 0.12 : 0.2, 5.5, 2.5); return true
  }
  if (r.state === 'opening') { opening(dt, ground, aim, inside); return true }
  if (!r.ride) return false
  if (r.ride !== 'on') {
    r.sit = clamp(r.sit + (r.ride === 'in' ? dt : -dt) / 1, 0, 1); const at = seat(), c = Math.cos(r.heading), s = Math.sin(r.heading)
    if (!r.from) { const x = r.x + c * 1.8 * r.side, z = r.z - s * 1.8 * r.side; r.from = { x, z, y: ground(x, z), heading: r.heading } }
    const k = smooth(r.sit), mix = (a, b) => a + (b - a) * k; w.x = mix(r.from.x, at.x); w.z = mix(r.from.z, at.z); w.y = mix(r.from.y, at.y) + Math.sin(Math.PI * k) * 0.45; w.heading = r.from.heading + round(r.heading - r.from.heading) * k; w.pace = 0
    if (r.ride === 'in' && r.sit >= 1) r.ride = 'on'
    if (r.ride === 'off' && r.sit <= 0) { r.ride = null; w.y = ground(w.x, w.z); w.vy = 0 }
    aim(r.ride === 'off' ? w.yaw : r.heading, inside ? 0.1 : 0.2, r.ride === 'off' ? 5.5 : 7.5, 2); return true
  }
  drive(dt, g, ground, solid, input); Object.assign(w, seat()); const was = w.heading; w.heading = r.heading; w.pace = 0; w.far = Math.hypot(r.x, r.z) >= EDGE - 2
  if (inside && !w.held) w.yaw += round(r.heading - was)
  if (inside ? !w.held && Math.abs(r.speed) > 1 : true) aim(r.heading, inside ? 0.1 : 0.2, 7.5, inside ? 1.5 : Math.abs(r.speed) > 0.5 ? 2.2 : 0.4)
  return true
}

// The lid swings back, the walls fall, the rover lifts its mast and rolls out by itself
function opening(dt, ground, aim, inside) {
  const r = rover, w = walk, b = r.home, T = r.t, fall = (x) => { x = clamp(x, 0, 1); return x < 0.8 ? (x / 0.8) ** 2 : 1 - 0.035 * Math.sin(((x - 0.8) / 0.2) * Math.PI) }
  r.lid = smooth((T - 0.5) / 1.3); r.walls = fall((T - 1.5) / 1.7); r.unfold = smooth((T - 3) / 1.2)
  const way = smooth((T - 4) / 3) * ROLL, s = Math.sin(b.heading), c = Math.cos(b.heading), was = Math.hypot(r.x - b.x, r.z - b.z)
  r.x = b.x + s * way; r.z = b.z + c * way; r.heading = b.heading; r.speed = (way - was) / dt; r.spin += (way - was) / WHEEL; const down = (d) => BOX.floor * (1 - clamp((way + d - BOX.half[1]) / BOX.high, 0, 1)) + ground(b.x + s * (way + d), b.z + c * (way + d))
  const front = down(AXLE), rear = down(-AXLE); r.y = (front + rear) / 2; r.pitch = Math.atan2(rear - front, 2 * AXLE); if (way > 3.4) lay(way - was, ground)
  // Step back, out of the way of the walls and of the rover
  const f = smooth((T - 0.1) / 1.5), off = round(r.from.a - b.heading), to = Math.abs(off) < 1.3 ? (off < 0 ? -1.3 : 1.3) : off, a = b.heading + off + (to - off) * f, d = r.from.d + (Math.max(r.from.d, 5.3) - r.from.d) * f, x = b.x + Math.sin(a) * d, z = b.z + Math.cos(a) * d
  const go = Math.hypot(x - w.x, z - w.z); w.pace = Math.min(2, go / dt); w.stride -= (Math.PI * go) / 0.7; w.x = x; w.z = z; w.y = ground(x, z); const look = Math.atan2(b.x + (r.x - b.x) * 0.8 - x, b.z + (r.z - b.z) * 0.8 - z); w.heading += round(look - w.heading) * (1 - Math.exp(-dt * 5))
  aim(look - (inside ? 0 : 0.08), inside ? 0.14 : 0.4, 8, 2.5)
  if (T > 7.2) { r.state = 'out'; r.speed = r.pitch = 0; w.pace = 0; r.y = ground(r.x, r.z) }
}

function drive(dt, g, ground, solid, { f, s }) {
  const r = rover, brake = r.brake || walk.keys.has('Space'); let sin = Math.sin(r.heading), cos = Math.cos(r.heading), vf = r.vx * sin + r.vz * cos, vs = r.vx * cos - r.vz * sin
  if (Math.hypot(f, s) > 0.05) walk.show = null
  f = clamp(f, -1, 1); s = clamp(s, -1, 1)
  if (!r.air) {
    const want = brake ? 0 : f > 0 ? f * TOP : f * BACK, rate = brake ? 7 : f && want * vf >= 0 && Math.abs(want) > Math.abs(vf) ? 3.4 : f ? 5 : 1.5
    vf += clamp(want - vf, -rate * dt, rate * dt); vs *= Math.exp(-dt * (g < 2 ? 3.2 : 4.5)) // soft ground: it slides a little in a fast turn
    r.steer += ((-s * 0.52) / (1 + (vf * vf) / 20) - r.steer) * (1 - Math.exp(-dt * 7)); const turn = (vf * Math.tan(r.steer)) / AXLE * dt // all four wheels steer
    const vx = sin * vf + cos * vs, vz = cos * vf - sin * vs; r.heading += turn; r.vx = vx; r.vz = vz
  }
  let x = r.x + r.vx * dt, z = r.z + r.vz * dt
  for (const [a, b, R0] of [...solid, ...roverSolid()]) {
    const dx = x - a, dz = z - b, d = Math.hypot(dx, dz) || 1e-6, R = R0 + 1.2; if (d >= R) continue
    const nx = dx / d, nz = dz / d, into = r.vx * nx + r.vz * nz; x = a + nx * R; z = b + nz * R; if (into < 0) { r.vx -= nx * into * 1.25; r.vz -= nz * into * 1.25; if (into < -1) r.hit = Math.min(1, -into / 6) }
  }
  const away = Math.hypot(x, z); if (away > EDGE) { x *= EDGE / away; z *= EDGE / away; r.vx *= 0.9; r.vz *= 0.9 }
  const gone = Math.hypot(x - r.x, z - r.z); r.x = x; r.z = z; sin = Math.sin(r.heading); cos = Math.cos(r.heading); r.speed = r.vx * sin + r.vz * cos; if (Math.abs(r.speed) < 0.02 && !f) r.vx = r.vz = r.speed = 0
  r.spin += (r.speed * dt) / WHEEL; r.driven += gone
  const at = (a, b) => ground(x + sin * a + cos * b, z + cos * a - sin * b), [fl, fr, bl, br] = [at(AXLE, TRACK), at(AXLE, -TRACK), at(-AXLE, TRACK), at(-AXLE, -TRACK)], floor = (fl + fr + bl + br) / 4
  const free = r.y + r.vy * dt - (g * dt * dt) / 2; r.vy -= g * dt
  if (free > floor + 0.004) { r.air = true; r.y = free } else { if (r.air && r.vy < -0.7) walk.kicks.push({ x, y: floor, z, heading: r.heading, spray: 4 }); r.vy = clamp((floor - r.y) / dt, -3, 3); r.y = floor; r.air = false }
  const k = 1 - Math.exp(-dt * (r.air ? 1 : 10)); r.pitch += (Math.atan2((bl + br - fl - fr) / 2, 2 * AXLE) - r.pitch) * k; r.roll += (Math.atan2((fl + bl - fr - br) / 2, 2 * TRACK) - r.roll) * k
  if (!r.air) {
    lay(gone, ground); r.spray += gone
    if (r.spray > 0.35) { r.spray = 0; if (Math.abs(r.speed) > 1.2) for (const b of [-1, 1]) { const px = x - sin * AXLE + cos * TRACK * b, pz = z - cos * AXLE - sin * TRACK * b; walk.kicks.push({ x: px, y: ground(px, pz), z: pz, heading: r.heading + (r.speed > 0 ? Math.PI : 0), spray: Math.abs(r.speed) }) } }
  }
}
// Wheel tracks, one piece every 40 cm on each side. Old pieces are used again
function lay(gone, ground) {
  const r = rover; r.last += gone; if (r.last < 0.4) return; r.last = 0; const s = Math.sin(r.heading), c = Math.cos(r.heading)
  for (const b of [-1, 1]) { const x = r.x - s * AXLE + c * TRACK * b, z = r.z - c * AXLE - s * TRACK * b; r.tracks[r.laid++ % TRACKS] = { x, z, y: ground(x, z), heading: r.heading } }
}
