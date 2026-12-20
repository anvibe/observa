// On foot after landing: the ride down, walking, jumping and the flag. No drawing here.
// Metres around the landing site: x east, y up, z south. A heading h points along (sin h, cos h) in x and z.
import { resetRover, pauseRover, stepRover, roverSolid, cleared, rover } from './rover.js'

export const FEET = 4.2, DOOR = 22.8, DECK = 0.14 // legs below the ship's base, door sill above it, thickness of the lift floor
export const EDGE = 1000
const LIFT = 5.95, RIDE = 11
const clamp = (n, a, b) => Math.min(b, Math.max(a, n)), smooth = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x) }
const turnTo = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a))

const fresh = () => ({ on: false, been: false, phase: 'out', t: 0, x: 0, y: 0, z: 0, vy: 0, air: false, heading: 0, pace: 0, stride: 0, steps: 0, out: 0, lift: DOOR + FEET, door: 0, inner: 0,
  yaw: 0, pitch: 0.3, zoom: 1, dist: 11, held: 0, flag: 'ship', planting: 0, spot: null, planted: 0, prints: [], kicks: [], far: false, show: null, wild: 0 })
export const walk = { ...fresh(), view: 'follow', keys: new Set(), stick: [0, 0], run: false }
if (typeof window !== 'undefined') window.__walk = walk

// The crowd on Earth: chosen as a view, or cut to for a moment. show: { cut, end } and wild are times in seconds
export const now = () => performance.now() / 1000
export const onEarth = () => walk.on && (walk.view === 'earth' || (!!walk.show && now() >= walk.show.cut))
export const resetWalk = () => { Object.assign(walk, fresh()); resetRover(); still() }
export const leaveWalk = () => { walk.on = false; walk.show = null; pauseRover(); still() }
export const still = () => { walk.keys.clear(); walk.stick = [0, 0] }
// out: the heading the door faces
export function startWalk(out, view = 'follow') {
  if (walk.been) { walk.on = true; walk.view = view; return } // back to where you stood
  resetRover(); Object.assign(walk, fresh(), { on: true, been: true, out, heading: out, yaw: out + Math.PI + 0.45, view })
}
export function skipRide() { if (walk.phase !== 'free') { walk.t = 99; walk.phase = 'off'; walk.lift = DECK; walk.door = walk.inner = 1; stand(12); free() } }
const stand = (r) => { walk.x = Math.sin(walk.out) * r; walk.z = Math.cos(walk.out) * r; walk.heading = walk.out }
const free = () => { Object.assign(walk, { phase: 'free', flag: 'hand', yaw: walk.out + 0.35, pitch: 0.16, dist: 5.5, y: 0 }) }

const onFeet = () => !rover.ride && (rover.state === 'box' || rover.state === 'out')
export function jumpUp(g) { if (onFeet() && walk.phase === 'free' && !walk.air && !walk.planting) { walk.vy = g < 2 ? 1.75 : 2.25; walk.air = true } }
export function plantFlag() { if (onFeet() && walk.phase === 'free' && walk.flag === 'hand' && !walk.air && !walk.planting) { walk.planting = 0.001; walk.pace = 0 } }
export function takeFlag() { if (onFeet() && walk.phase === 'free' && walk.flag === 'ground' && !walk.planting) { walk.flag = 'hand'; walk.spot = null } }
export const PLANT = 3.4

// Height of the drawn ground, read from the same triangles that are on screen
export function groundUnder(pos, seg, half, sx, sz) {
  const n = seg + 1, y0 = { v: 0 }, at = (x, z) => {
    const u = clamp((x / half + sx + 1) / 2 * seg, 0, seg - 1e-6), v = clamp((z / half + sz + 1) / 2 * seg, 0, seg - 1e-6), i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j
    const Y = (p, q) => pos[(q * n + p) * 3 + 1], A = Y(i, j), B = Y(i, j + 1), C = Y(i + 1, j + 1), D = Y(i + 1, j)
    return (a + b <= 1 ? A + (D - A) * a + (B - A) * b : C + (B - C) * (1 - a) + (D - C) * (1 - b)) * half - y0.v
  }
  y0.v = at(0, 0); return at
}

// Loose stones around the site, always in the same places
export function stones(mars, count = 420) {
  let s = mars ? 91 : 37; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647), list = []
  while (list.length < count) {
    const r = 17 + rnd() ** 1.6 * 330, a = rnd() * 6.2832, size = 0.05 + rnd() ** 7 * (mars ? 0.8 : 1.1) + rnd() * 0.09
    list.push({ x: Math.cos(a) * r, z: Math.sin(a) * r, size, turn: rnd() * 6.28, flat: 0.5 + rnd() * 0.4, tone: 0.75 + rnd() * 0.45 })
  }
  return list
}

// What cannot be walked through: the four feet, the lift, and big stones
export function blocks(out, rocks) {
  const list = [[Math.sin(out) * LIFT, Math.cos(out) * LIFT, 1.75]]
  for (let i = 0; i < 4; i++) { const a = out + Math.PI / 4 + (i * Math.PI) / 2; list.push([Math.sin(a) * 10, Math.cos(a) * 10, 1.75]) }
  for (const r of rocks) if (r.size > 0.3 && !cleared(out, r.x, r.z, r.size)) list.push([r.x, r.z, r.size * 1.05 + 0.2])
  return list
}

export function stepWalk(dt, { g, ground, solid, look = true }) {
  const w = walk; w.t += dt; w.kicks.length = 0
  const { out } = w, top = DOOR + FEET, aim = (yaw, pitch, dist, k) => { const f = 1 - Math.exp(-dt * k); if (!w.held) { w.yaw += turnTo(w.yaw, yaw) * f; w.pitch += (pitch - w.pitch) * f } w.dist += (dist - w.dist) * f }
  if (w.phase !== 'free') {
    const inside = w.view === 'inside'
    if (w.phase === 'out') {
      w.door = smooth(w.t / 1.5); w.inner = smooth((w.t - 1.3) / 1.5) // the outer door, then the golden one, then the way is free
      const f = clamp((w.t - 2.7) / 2.7, 0, 1), r = 2.4 + (LIFT - 2.4) * f; w.pace = f > 0 && f < 1 ? 1.34 : 0; stand(r); w.y = top
      aim(inside ? out : out + Math.PI + 0.45, inside ? 0.05 : 0.22, 9.5, 2); w.stride += w.pace * dt * 3.4
      if (w.t > 5.8) { w.phase = 'lift'; w.t = 0 }
    } else if (w.phase === 'lift') {
      const f = w.t / RIDE, e = f < 0.12 ? (f * f) / 0.2112 : f > 0.88 ? 1 - ((1 - f) ** 2) / 0.2112 : (f - 0.06) / 0.88
      w.lift = top + (DECK - top) * clamp(e, 0, 1); w.y = w.lift; w.pace = 0; stand(LIFT); aim(inside ? out + 0.2 : out + Math.PI + 0.8 - 1.1 * smooth(f * 1.4 - 0.3), inside ? 0.1 : 0.32 - 0.24 * f, 11 - 3 * f, 2)
      if (f >= 1) { w.phase = 'off'; w.t = 0 }
    } else {
      w.pace = 1.6; const r = Math.hypot(w.x, w.z) + w.pace * dt, was = w.stride; stand(r); w.y = r < LIFT + 1.2 ? DECK : ground(w.x, w.z); w.stride += (Math.PI * w.pace * dt) / 0.9; if (r > LIFT + 1.2) prints(was, ground)
      aim(inside ? out : out + 0.35, inside ? 0.1 : 0.16, 5.5, 1.4)
      if (r > 12) { const { yaw, pitch, dist } = w; free(); Object.assign(w, { yaw, pitch, dist }) }
    }
    return
  }
  const key = (...c) => (c.some((k) => w.keys.has(k)) ? 1 : 0)
  let f = key('KeyW', 'ArrowUp') - key('KeyS', 'ArrowDown') - w.stick[1], s = key('KeyD', 'ArrowRight') - key('KeyA', 'ArrowLeft') + w.stick[0]
  if (!w.planting && !w.air && stepRover(dt, { g, ground, solid }, { f, s })) return
  w.dist += (5.5 - w.dist) * (1 - Math.exp(-dt * 2))
  if (w.planting) {
    w.planting += dt; w.pace = 0
    if (!w.spot) { const x = w.x + Math.sin(w.heading) * 0.78, z = w.z + Math.cos(w.heading) * 0.78; w.spot = { x, z, y: ground(x, z), heading: w.heading } }
    if (w.planting >= PLANT) { w.planting = 0; w.flag = 'ground'; w.planted = w.t }
    return
  }
  const push = Math.min(1, Math.hypot(f, s)), fast = key('ShiftLeft', 'ShiftRight') || w.run || Math.hypot(...w.stick) > 0.92, want = push * (fast ? 4.6 : 2)
  if (push > 0.05) {
    w.show = null // whoever walks wants to see the way
    const to = w.yaw + Math.atan2(-s, f); w.heading += turnTo(w.heading, to) * (1 - Math.exp(-dt * (w.air ? 1.5 : 9)))
    if (look && !w.held) w.yaw -= (s / Math.max(push, 1)) * dt * (f < -0.3 ? 0 : 0.9) // the view swings round into a turn
  }
  w.pace += (want - w.pace) * (1 - Math.exp(-dt * (w.air ? 0.4 : want > w.pace ? 5 : 7))); if (w.pace < 0.02 && !push) w.pace = 0
  let x = w.x + Math.sin(w.heading) * w.pace * dt, z = w.z + Math.cos(w.heading) * w.pace * dt
  for (const [a, b, r] of [...solid, ...roverSolid()]) { const dx = x - a, dz = z - b, d = Math.hypot(dx, dz), R = r + 0.3; if (d < R) { const k = d > 1e-6 ? R / d : 1; x = a + (d > 1e-6 ? dx * k : R); z = b + dz * k } }
  const away = Math.hypot(x, z); w.far = away >= EDGE - 1; if (away > EDGE) { x *= EDGE / away; z *= EDGE / away }
  w.x = x; w.z = z; const floor = ground(x, z)
  if (w.air) {
    w.y += w.vy * dt - (g * dt * dt) / 2; w.vy -= g * dt
    if (w.y <= floor && w.vy < 0) { w.y = floor; w.air = false; w.vy = 0; mark(-1, ground); mark(1, ground) }
  } else { w.y = floor; if (w.pace) { const was = w.stride; w.stride += (Math.PI * w.pace * dt) / (0.5 + 0.24 * w.pace); prints(was, ground) } }
}

// A foot touches the ground each half turn of the stride
function prints(was, ground) { const n = (v) => Math.floor(v / Math.PI + 0.5); if (n(walk.stride) > n(was)) { walk.steps++; mark(n(walk.stride) % 2 ? 1 : -1, ground) } }
function mark(side, ground) {
  const h = walk.heading, x = walk.x + Math.cos(h) * 0.15 * side + Math.sin(h) * 0.16, z = walk.z - Math.sin(h) * 0.15 * side + Math.cos(h) * 0.16, p = { x, z, y: ground(x, z), heading: h }
  walk.prints.push(p); if (walk.prints.length > 900) walk.prints.shift(); walk.kicks.push(p)
}
