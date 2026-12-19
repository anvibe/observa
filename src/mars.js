// The way to Mars: the real launch window, half a year around the Sun, and a landing through thin air.
// Same units and axes as flight.js, which supplies the tools.
import * as A from 'astronomy-engine'
import { add, sub, mul, dot, cross, unit, len, turn, axesOf, enu, padUp, sunDir, placeOn } from './flight.js'

const DEG = Math.PI / 180, DAY = 86400, MU_S = 1.32712440018e11, MU_E = 398600.4418
// Flat ground near the landing spots of two rovers. x east, z south of the terrain's centre, in km; h in metres
export const MARS = {
  id: 'mars', name: 'Mars', body: A.Body.Mars, R: 3389.5, mu: 42828.37,
  sites: [
    { id: 'jezero', name: 'Jezero crater', lat: 18.41, lon: 77.69, km: 90, x: -5.332, z: -1.348, h: -2632 },
    { id: 'gale', name: 'Gale crater', lat: -5.2, lon: 137.8, km: 200, x: 14.453, z: 40.495, h: -3245 },
  ],
}
const TOP = 130 // height where the air is first felt, km
const flat = (v, up) => add(v, up, -dot(v, up)), clamp = (n, a, b) => Math.min(b, Math.max(a, n))
const state = (body, ms) => { const s = A.HelioState(body, new Date(ms)), k = A.KM_PER_AU; return { r: [s.x * k, s.y * k, s.z * k], v: [s.vx * k / DAY, s.vy * k / DAY, s.vz * k / DAY] } }

// A body's path around the Sun, joined smoothly
export function orbitOf(body, t0, days) {
  const H = 21600, list = Array.from({ length: Math.ceil((days * DAY) / H) + 3 }, (_, i) => state(body, t0 + (i - 1) * H * 1000))
  return (T) => {
    const x = T / H + 1, i = clamp(Math.floor(x), 0, list.length - 2), f = x - i, a = list[i], b = list[i + 1], f2 = f * f, f3 = f2 * f
    return [0, 1, 2].map((k) => (2 * f3 - 3 * f2 + 1) * a.r[k] + (f3 - 2 * f2 + f) * H * a.v[k] + (3 * f2 - 2 * f3) * b.r[k] + (f3 - f2) * H * b.v[k])
  }
}

// One full trip around the Sun, for the map
export const loopOf = (body, t0, days) => Array.from({ length: 181 }, (_, i) => state(body, t0 + (i / 180) * days * DAY * 1000).r)

// The path around the Sun that joins two places in a given time (Lambert's problem)
function join(r1, r2, dt) {
  const a = len(r1), b = len(r2), c = cross(r1, r2); let th = Math.acos(dot(r1, r2) / a / b)
  if (c[2] * Math.cos(23.44 * DEG) - c[1] * Math.sin(23.44 * DEG) < 0) th = 2 * Math.PI - th
  const K = Math.sin(th) * Math.sqrt((a * b) / (1 - Math.cos(th))); let lo = -30, hi = 39.4, y = 1
  for (let i = 0; i < 48; i++) {
    const z = (lo + hi) / 2, q = Math.sqrt(Math.abs(z))
    const C = z > 1e-6 ? (1 - Math.cos(q)) / z : z < -1e-6 ? (Math.cosh(q) - 1) / -z : 0.5, S = z > 1e-6 ? (q - Math.sin(q)) / q ** 3 : z < -1e-6 ? (Math.sinh(q) - q) / q ** 3 : 1 / 6
    y = a + b + (K * (z * S - 1)) / Math.sqrt(C)
    const t = y < 0 ? -1 : ((y / C) ** 1.5 * S + K * Math.sqrt(y)) / Math.sqrt(MU_S)
    if (t < dt) lo = z; else hi = z
  }
  const f = 1 - y / a, g = K * Math.sqrt(y / MU_S), h = 1 - y / b
  return [mul(add(r2, r1, -f), 1 / g), mul(add(mul(r2, h), r1, -1), 1 / g)]
}

// Mars is only in reach every 26 months: try every day and trip length, then pick the hour over the pad
export function findMarsWindow(now) {
  const day = DAY * 1000, at = (body) => Array.from({ length: 1130 }, (_, i) => state(body, now + i * day)), E = at(A.Body.Earth), M = at(A.Body.Mars)
  let best = null
  for (let d = 2; d < 800; d += 2) for (let t = 120; t < 320; t += 5) {
    const [v1, v2] = join(E[d].r, M[d + t].r, t * DAY), out = sub(v1, E[d].v), vi = len(out), inn = sub(v2, M[d + t].v), va = len(inn)
    const dusk = Math.acos(dot(unit(inn), unit(mul(M[d + t].r, -1)))) / DEG // the wider this is, the closer to sunset it lands
    const cost = Math.sqrt(vi * vi + (2 * MU_E) / 6571) + 0.25 * va + t / 100 + 0.05 * Math.max(0, dusk - 116) // fuel, speed at Mars, time, light
    if (!best || cost < best.cost) best = { cost, d, trip: t * DAY, vinf: out }
  }
  let pick = null
  for (let ms = now + (best.d - 1) * day; ms < now + (best.d + 2) * day; ms += 12 * 60e3) {
    const north = axesOf(A.Body.Earth, ms)[1], up = padUp(ms), el = Math.asin(dot(up, sunDir(ms))) / DEG
    let n = unit(cross(up, best.vinf)); if (dot(n, north) < 0) n = mul(n, -1)
    const g = enu(up, north), path = cross(n, up), az = Math.atan2(dot(path, g.e), dot(path, g.n)) / DEG
    const score = Math.abs(az - 90) + Math.max(0, 14 - el) * 8
    if (!pick || score < pick.score) pick = { score, ms, az, sun: el }
  }
  return { to: 'mars', ms: pick.ms, az: pick.az, sun: pick.sun, trip: best.trip, vinf: best.vinf }
}

// Coast to the top of the air, to within a few metres
export function toAir(s, until, k, log) {
  const high = (x) => len(sub(x.r, k.place(x.T))) - k.dest.R - TOP; let prev = s
  let e = k.coast(s, (x) => { const hit = high(x) < 0 || x.T > until; if (!hit) prev = x; return hit }, log)
  if (high(e) < 0) { let a = 0, b = e.T - prev.T; for (let i = 0; i < 24; i++) { const c = (a + b) / 2; if (high(k.step(prev, c)) < 0) b = c; else a = c } e = k.step(prev, b) }
  return e
}

// After the departure burn: find the correction that ends at the landing spot, then fly it
export function reachMars(before, k, known) {
  const { dest, coast, free, place, placeV, sun } = k, { R, mu } = dest
  // Without Mars's pull the path past it is almost straight, which makes aiming easy
  const pass = (dv, Ta) => { const e = free(() => coast({ ...before, v: add(before.v, dv) }, Ta)); return { d: sub(e.r, place(Ta)), v: sub(e.v, placeV(Ta)) } }
  let dv = [0, 0, 0], J = null
  const aim = (goal, Ta) => {
    for (let i = 0; i < 12; i++) {
      const p = pass(dv, Ta), err = sub(goal(p), p.d); if (len(err) < 0.05) return p
      if (!J || len(err) > 2e5) J = [0, 1, 2].map((i) => { const x = [0, 0, 0]; x[i] = 1e-4; return mul(sub(pass(add(dv, x), Ta).d, p.d), 1e4) })
      const det = dot(J[0], cross(J[1], J[2])); dv = [0, 1, 2].map((i) => dv[i] + dot(err, cross(J[(i + 1) % 3], J[(i + 2) % 3])) / det)
    }
    return pass(dv, Ta)
  }
  let Ta = known?.Ta || k.trip, p = aim(() => [0, 0, 0], Ta), into = unit(p.v)
  const w1 = unit(cross(into, Math.abs(into[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0])), w2 = cross(into, w1)
  const spot = (s, T) => turn(axesOf(dest.body, k.t0 + T * 1000), placeOn(s, R)), angle = (d) => Math.atan2(dot(d, w2), dot(d, w1))
  // Landing spots lie on a ring around the arrival path. Pick the place and hour with good light
  let ring = Math.cos(66 * DEG), pick = known || null
  if (!known) for (const s of dest.sites) for (let T = Ta - 46000; T < Ta + 46000; T += 900) {
    const a = dot(spot(s, T), into) - ring, b = dot(spot(s, T + 900), into) - ring; if (a * b > 0) continue
    const t = T + (900 * a) / (a - b), u = spot(s, t), el = Math.asin(dot(u, sun(t))) / DEG, later = dot(spot(s, t + 1800), sun(t))
    const score = Math.abs(el - 32) + (later < Math.sin(el * DEG) ? 8 : 0) + (dest.sites.indexOf(s) ? 6 : 0)
    if (!pick || score < pick.score) pick = { score, site: s, T: t, phi: angle(u), el }
  }
  if (!pick) throw new Error('no landing spot in reach')
  const { site } = pick; let b = known?.b || 0, last = null, phi = known ? known.phi : pick.phi; if (!known) Ta = pick.T - 400
  const GAMMA = -13.5 * DEG, ve = Math.sqrt(dot(p.v, p.v) + (2 * mu) / (R + TOP)); if (!b) b = ((R + TOP) * ve * Math.cos(GAMMA)) / len(p.v)
  for (let i = 0; i < 24; i++) {
    const u = add(mul(w1, Math.cos(phi)), w2, Math.sin(phi)); aim((q) => mul(unit(flat(u, unit(q.v))), b), Ta)
    const e = toAir({ ...before, v: add(before.v, dv) }, Ta + 9e4, k)
    const r = sub(e.r, place(e.T)), v = sub(e.v, placeV(e.T)), want = (R + TOP) * len(v) * Math.cos(GAMMA), got = len(cross(r, v))
    b = clamp(b + (want - got) / len(p.v), R, 3 * R)
    if (dot(r, v) > 0 || len(r) > R + TOP + 1 || Math.abs(want - got) / len(p.v) > 12) continue // not at the right angle yet
    const land = glide(e, site, k), now = spot(site, land.T), miss = len(sub(land.dir, now)) * R; last = { e, land, miss, gamma: Math.asin(dot(unit(r), unit(v))) / DEG }
    if (miss < 0.3) break
    // Same ring angle, nearest time the spot crosses it; then turn the approach to face the spot
    const c = dot(land.dir, into), rate = (dot(spot(site, land.T + 300), into) - dot(now, into)) / 300
    const shift = clamp((c - dot(now, into)) / rate, -3000, 3000); Ta += shift
    phi += angle(spot(site, land.T + shift)) - angle(land.dir)
  }
  if (!last || last.miss > 8) throw new Error('no arrival')
  return { dv, site, Ta, b, phi, el: pick.el, miss: last.miss, gamma: last.gamma }
}

// Through the air belly first, holding the nose up for lift, until the engines have to take over
export const BELLY = { area: 560, lift: 0.36, push: 0.82 * 13.8 }
export const marsAir = (h) => 0.02 * Math.exp(-Math.max(h, -5) / 11.1)
export function glide(s, site, k, log) {
  const { dest, place, placeV, step, spin } = k, floor = site.h / 1000; let peak = 0, dt = 0.5
  for (let i = 0; i < 4000; i++) {
    const r = sub(s.r, place(s.T)), up = unit(r), h = len(r) - dest.R, w = sub(sub(s.v, placeV(s.T)), cross(spin, r)), v = len(w), head = unit(w), g = dest.mu / len(r) ** 2
    const vr = dot(w, up), along = len(flat(w, up)), over = h - floor, q = (0.5 * marsAir(h) * (v * 1000) ** 2 * BELLY.area) / (s.m * 1e6)
    const rise = unit(flat(up, head)), need = g - (along * along) / len(r) // lift that keeps the height steady
    // Hold a height that falls as it slows down
    const hold = 9 + 7.5 * Math.max(0, v - 1.1), wish = clamp((hold - h) * 0.03, -0.35, 0.12), k2 = q * BELLY.lift
    const share = h > 75 ? 0 : clamp((need + (wish - vr) * 0.045) / (k2 * Math.max(dot(rise, up), 0.2) + 1e-9), -1, 1)
    const push = add(mul(head, -q), rise, k2 * share); peak = Math.max(peak, q)
    const time = Math.max(1, (over - 0.9) / (0.46 * Math.max(-vr, 0.02)))
    if (v < 1.4 && vr < -0.02 && ((1.3 * v) / time + g) * s.m > BELLY.push) return { s, T: s.T + time + 46, time, dir: unit(add(add(r, unit(flat(w, up)), along * time * 0.46), cross(spin, r), time + 46)), peak, v, h: over }
    if (over < 0.5) throw new Error('too low')
    if (log) log(s, unit(add(mul(head, Math.cos(1.13)), rise, Math.sin(1.13))), push, q)
    s = step(s, dt, push)
  }
  throw new Error('skipped out')
}
