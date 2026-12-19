// A flight from Cape Canaveral to the Moon or Mars, worked out from gravity, thrust and drag.
// Units: km, seconds, tonnes. Axes: Earth-centred, J2000 equator. T is seconds after liftoff.
import * as A from 'astronomy-engine'
import { latLonToLocal } from './astro.js'
import { MARS, findMarsWindow, orbitOf, reachMars, toAir, glide, marsAir, BELLY } from './mars.js'

export const RE = 6371, RM = 1737.4
const MU_E = 398600.4418, MU_S = 1.32712440018e11, G0 = 9.80665e-3, DEG = Math.PI / 180, DAY = 86400
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
export const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s]
export const add = (a, b, s = 1) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s]
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
export const len = (a) => Math.hypot(a[0], a[1], a[2])
export const unit = (a) => mul(a, 1 / (len(a) || 1))
const clamp = (n, a, b) => Math.min(b, Math.max(a, n))
const flat = (v, up) => add(v, up, -dot(v, up)) // part of v along the ground

export const PAD = { lat: 28.6083, lon: -80.6041 }
// Flat ground a few km from the Apollo landings. x east, z south of the terrain's centre, in km; h in metres
export const SITES = [
  { id: 'apollo-15', name: 'Hadley Rille', lat: 26.132, lon: 3.634, km: 90, x: -8.848, z: 0.996, h: -1917 },
  { id: 'apollo-17', name: 'Taurus–Littrow', lat: 20.191, lon: 30.772, km: 70, x: 4.785, z: 2.962, h: -2742 },
  { id: 'apollo-11', name: 'Sea of Tranquility', lat: 0.674, lon: 23.473, km: 70, x: 4.329, z: -8.796, h: -2013 },
]
// Public figures for a Starship-size rocket, rounded. The lunar ship has no flaps or heat shield.
export const ROCKET = {
  booster: { dry: 275, prop: 3400, reserve: 390, thrust: 74, isp: 335, engines: 33, length: 71 },
  ship: { dry: 120, prop: 1500, payload: 50, thrust: 13.8, isp: 362, engines: 6, length: 52 },
}
export const MOON = { id: 'moon', name: 'the Moon', body: A.Body.Moon, R: RM, mu: 4902.8, sites: SITES }
const ORBIT = 200, LUNAR = 100

// Body axes as columns: longitude 0, north, 90° west
export function axesOf(body, ms) {
  const x = A.RotationAxis(body, new Date(ms)), north = unit([x.north.x, x.north.y, x.north.z])
  const node = unit(cross([0, 0, 1], north)), w = x.spin * DEG
  const prime = add(mul(node, Math.cos(w)), cross(north, node), Math.sin(w))
  return [prime, north, mul(cross(north, prime), -1)]
}
export const turn = (m, v) => add(add(mul(m[0], v[0]), m[1], v[1]), m[2], v[2])
const geoMoon = (ms) => { const v = A.GeoMoon(new Date(ms)); return mul([v.x, v.y, v.z], A.KM_PER_AU) }
export const sunDir = (ms) => { const v = A.GeoVector(A.Body.Sun, new Date(ms), true); return unit([v.x, v.y, v.z]) }
export const enu = (up, north) => { const e = unit(cross(north, up)); return { e, n: cross(up, e), u: up } }
export const padUp = (ms) => turn(axesOf(A.Body.Earth, ms), latLonToLocal(PAD.lat, PAD.lon))
export const placeOn = (s, R) => { // exact place of the landing spot on the sphere
  const lat = s.lat - (s.z / R) / DEG, lon = s.lon + (s.x / R / Math.cos(s.lat * DEG)) / DEG
  return latLonToLocal(lat, lon)
}

// First launch time that gives daylight at both ends and an eastward path that meets the Moon
export function findWindow(now, to = 'moon', days = 45) {
  if (to === 'mars') return findMarsWindow(now)
  const TRIP = 3.25 * DAY * 1000, step = 12 * 60e3
  let spare = null
  for (let ms = Math.ceil(now / step) * step + 3600e3; ms < now + days * DAY * 1000; ms += step) {
    const ax = axesOf(A.Body.Earth, ms), up = turn(ax, latLonToLocal(PAD.lat, PAD.lon))
    const day = Math.asin(dot(up, sunDir(ms))) / DEG
    if (day < 10) continue
    const m = unit(geoMoon(ms + TRIP)), n = unit(cross(up, m)), s = dot(n, ax[1]) < 0 ? -1 : 1
    const g = enu(up, ax[1]), path = cross(mul(n, s), up), az = Math.atan2(dot(path, g.e), dot(path, g.n)) / DEG
    if (az < 66 || az > 108) continue
    const ma = axesOf(A.Body.Moon, ms + TRIP), sun = sunDir(ms + TRIP), later = sunDir(ms + TRIP + DAY * 1000), mb = axesOf(A.Body.Moon, ms + TRIP + DAY * 1000)
    for (const site of SITES) {
      const el = Math.asin(dot(turn(ma, placeOn(site, RM)), sun)) / DEG
      if (dot(turn(mb, placeOn(site, RM)), later) < Math.sin(el * DEG)) continue // the Sun must be climbing there
      if (el > 9 && el < 48) return { ms, site, az, sun: el }
      if (el > 5 && !spare) spare = { ms, site, az, sun: el }
    }
  }
  return spare
}

export function planFlight(win) {
  const t0 = win.ms, mars = win.to === 'mars', dest = mars ? MARS : MOON, { mu: MU_M, R: RD } = dest; let site = win.site
  // "moon" below is the body we fly to, seen from the Earth's centre
  const earthWay = mars && orbitOf(A.Body.Earth, t0, win.trip / DAY + 4), marsWay = mars && orbitOf(A.Body.Mars, t0, win.trip / DAY + 4)
  const sunAt = (T) => mul(earthWay(T), -1)
  // The Moon's path, sampled and joined smoothly
  const MS = 900, count = Math.ceil((6 * DAY) / MS) + 3, moonAt = []
  if (!mars) for (let i = 0; i < count; i++) moonAt.push(geoMoon(t0 + (i - 1) * MS * 1000))
  const moon = mars ? (T) => sub(marsWay(T), earthWay(T)) : (T) => {
    const x = T / MS + 1, i = clamp(Math.floor(x), 1, count - 3), f = x - i, [a, b, c, d] = [moonAt[i - 1], moonAt[i], moonAt[i + 1], moonAt[i + 2]]
    return [0, 1, 2].map((k) => b[k] + 0.5 * f * (c[k] - a[k] + f * (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k] + f * (3 * (b[k] - c[k]) + d[k] - a[k]))))
  }
  const moonV = (T) => mul(sub(moon(T + 30), moon(T - 30)), 1 / 60)
  const earthAxes = (T) => axesOf(A.Body.Earth, t0 + T * 1000), moonAxes = (T) => axesOf(dest.body, t0 + T * 1000)
  const padLocal = latLonToLocal(PAD.lat, PAD.lon), ax0 = earthAxes(0), north = ax0[1]
  const SPIN = 7.292115e-5, spin = mul(north, SPIN)
  const padAt = (T, h = 0) => { // turn the pad with the Earth
    const p = turn(ax0, padLocal), a = SPIN * T, side = cross(north, p), along = dot(north, p)
    return mul(add(add(mul(p, Math.cos(a)), side, Math.sin(a)), north, along * (1 - Math.cos(a))), RE + h)
  }
  let weight = 1 // 0 leaves out the pull of the body we fly to
  const pull = (r, T) => {
    const d = len(r), g = mul(r, -MU_E / d ** 3), m = moon(T), q = sub(m, r), dq = len(q), dm = len(m)
    let a = add(add(g, q, (weight * MU_M) / dq ** 3), m, (-weight * MU_M) / dm ** 3)
    if (mars) { const S = sunAt(T), w = sub(S, r); a = add(add(a, w, MU_S / len(w) ** 3), S, -MU_S / len(S) ** 3) }
    return a
  }
  const free = (f) => { weight = 0; try { return f() } finally { weight = 1 } }
  const step = (s, dt, push) => { // Runge–Kutta; push is a steady acceleration
    const f = (r, v, T) => { const a = pull(r, T); return push ? add(a, push) : a }
    const { r, v, T } = s, a1 = f(r, v, T), v2 = add(v, a1, dt / 2), a2 = f(add(r, v, dt / 2), v2, T + dt / 2)
    const v3 = add(v, a2, dt / 2), a3 = f(add(r, v2, dt / 2), v3, T + dt / 2), v4 = add(v, a3, dt), a4 = f(add(r, v3, dt), v4, T + dt)
    return { ...s, T: T + dt,
      r: [0, 1, 2].map((i) => r[i] + (dt / 6) * (v[i] + 2 * v2[i] + 2 * v3[i] + v4[i])),
      v: [0, 1, 2].map((i) => v[i] + (dt / 6) * (a1[i] + 2 * a2[i] + 2 * a3[i] + a4[i])) }
  }
  const stride = (s) => clamp(0.011 * Math.min(Math.sqrt(len(s.r) ** 3 / MU_E), Math.sqrt(len(sub(s.r, moon(s.T))) ** 3 / MU_M)), 1, mars ? 21600 : 900)
  const coast = (s, until, log) => {
    for (let i = 0; i < 40000; i++) {
      if (log) log(s)
      const dt = stride(s)
      if (typeof until === 'number') { if (s.T + dt >= until) return step(s, until - s.T) } else if (until(s)) return s
      s = step(s, dt)
    }
    throw new Error('lost')
  }
  const air = (h) => 1.225 * Math.exp(-Math.max(h, 0) / 7.6)
  const drag = (s, m, area) => { // acceleration in km/s²
    const w = sub(s.v, cross(spin, s.r)), v = len(w), q = 0.5 * air(len(s.r) - RE) * (v * 1000) ** 2
    return { a: mul(w, v ? (-q * area) / (m * 1000) / 1000 / v : 0), q, w }
  }
  const { booster: B, ship: S } = ROCKET
  const flow = (e) => (e.thrust * 1000) / (e.isp * 9.80665) // tonnes per second

  const ship = [], boost = [], marks = {}
  const put = (track, s, axis, fire = 0, n = 0, extra) => track.push({ T: s.T, r: s.r, v: s.v, m: s.m, p: s.p, axis, fire, n, ...extra })

  function ascend(normal) {
    ship.length = boost.length = 0
    let s = { T: 0, r: padAt(0), v: cross(spin, padAt(0)), m: B.dry + B.prop + S.dry + S.prop + S.payload, p: B.prop }, q0 = 0
    const ahead = (up) => unit(cross(normal, up))
    // First stage: straight up, then lean over the ocean
    while (s.p > B.reserve) {
      const up = unit(s.r), lean = s.T < 9 ? 0 : 59 * DEG * Math.min(1, (s.T - 9) / 150) ** 0.95
      const side = clamp(-dot(s.v, normal) * 2 - dot(s.r, normal) * 0.02, -0.12, 0.12) * smooth((s.T - 9) / 30)
      const axis = unit(add(add(mul(up, Math.cos(lean)), ahead(up), Math.sin(lean)), normal, side))
      const { a, q } = drag(s, s.m, 24)
      if (q > q0) { q0 = q; marks.maxq = s.T }
      const fire = Math.min(s.T > 45 && s.T < 72 ? 0.8 : 1, (3.2 * 9.80665 * s.m) / (B.thrust * 1000))
      const n = s.p - B.reserve < 60 ? 13 : 33
      put(ship, s, axis, fire, n, { q })
      s = step(s, 0.25, add(a, axis, (fire * B.thrust) / s.m))
      const used = flow(B) * fire * 0.25; s.m -= used; s.p -= used
    }
    marks.sep = s.T
    const back = { ...s, m: B.dry + s.p }
    // Second stage steers to a circular orbit
    s = { ...s, m: S.dry + S.prop + S.payload, p: S.prop }
    const goal = RE + ORBIT, vc = Math.sqrt(MU_E / goal)
    for (let i = 0; i < 4000; i++) {
      const up = unit(s.r), r = len(s.r), vr = dot(s.v, up), fwd = ahead(up), vt = dot(s.v, fwd)
      if (vt >= vc - 0.0005) break
      const fire = Math.min(1, (3 * 9.80665 * s.m) / (S.thrust * 1000)), a = (fire * S.thrust) / s.m, ve = S.isp * G0
      const tgo = Math.max(4, (s.m / (flow(S) * fire)) * (1 - Math.exp(-(vc - vt) / ve)) * 1.02)
      const need = (6 * (goal - r)) / tgo ** 2 - (4 * vr) / tgo + MU_E / r ** 2 - vt ** 2 / r
      const lift = clamp(need / a, -0.35, 0.72), off = clamp((-dot(s.v, normal) * 0.06 - dot(s.r, normal) * 0.0008) / a, -0.2, 0.2)
      const axis = unit(add(add(mul(up, lift), normal, off), fwd, Math.sqrt(1 - lift * lift - off * off)))
      put(ship, s, axis, fire, 6)
      const dt = tgo < 8 ? 0.1 : 0.5
      s = step(s, dt, add(drag(s, s.m, 24).a, axis, a))
      s.m -= flow(S) * fire * dt; s.p -= flow(S) * fire * dt
    }
    marks.orbit = s.T
    return { s, back }
  }

  // The booster turns round, flies back and is caught by the tower
  function flyBack(s) {
    const CATCH = 0.042, GATE = 0.15
    const fall = (x) => { // where it would come down, without air
      let { r, v } = x, t = 0
      while (len(r) > RE + 2 && t < 600) { const g = mul(r, -MU_E / len(r) ** 3), dt = 4; r = add(add(r, v, dt), g, (dt * dt) / 2); v = add(v, mul(add(g, mul(r, -MU_E / len(r) ** 3)), 0.5), dt); t += dt }
      return flat(sub(padAt(x.T + t), r), unit(r))
    }
    const start = s.T, axis0 = ship.find((x) => x.T >= s.T - 0.3).axis
    let mode = 'turn', axis = axis0, tgo = 0, last = false
    for (let i = 0; i < 6000; i++) {
      const up = unit(s.r), h = len(s.r) - RE, d = drag(s, s.m, mode === 'turn' || mode === 'back' ? 40 : 105)
      const down = mul(unit(d.w), -1)
      let push = d.a, fire = 0, n = 0, want = axis
      if (mode === 'turn') { want = unit(add(unit(fall(s)), up, 0.12)); if (s.T > start + 13) mode = 'back' }
      if (mode === 'back') {
        const miss = fall(s)
        want = unit(add(unit(miss), up, 0.12)); n = 13
        if (len(miss) < 3 || dot(miss, axis) < 0 || s.p < 70) { mode = 'fall'; marks.boostback = s.T } else { fire = clamp(len(miss) / 60, 0.25, 1); axis = want; push = add(push, want, (fire * 25) / s.m) }
      }
      if (mode === 'fall') {
        want = h > 45 ? unit(add(up, down, 0.35)) : down
        if (h < 40) { // grid fins guide it towards the tower
          const vr = -dot(d.w, up), t = Math.max(6, h / Math.max(vr, 0.15)), off = flat(sub(padAt(s.T), s.r), up), w = flat(d.w, up)
          const a = mul(add(off, w, -t), 2.4 / t ** 2), cap = clamp(d.q / 2.2e6, 0, 0.012), k = len(a)
          push = add(push, k > cap ? mul(a, cap / k) : a)
          if (h < 8 && h - GATE < (vr * vr) / (2 * 0.0185)) { mode = 'land'; tgo = (2.1 * (h - GATE)) / vr; marks.landburn = s.T }
        }
      }
      const dt = mode === 'land' ? 0.05 : 0.25
      if (mode === 'land') {
        if (!last && tgo < 0.6) { last = true; tgo = 13 }
        const goal = padAt(s.T, last ? CATCH : GATE), off = sub(goal, s.r), a = add(add(mul(off, 6 / tgo ** 2), d.w, -4 / tgo), up, ((last ? 0.001 : 0.014) * 2) / tgo)
        const thrust = sub(add(a, up, MU_E / len(s.r) ** 2), d.a)
        want = unit(add(thrust, up, last ? 0.03 : 0.008)); fire = clamp((len(thrust) * s.m) / 29, 0.1, 1); n = !last && tgo > 5 ? 13 : 3
        push = a; tgo -= dt
        // gravity is part of the answer already
        push = add(push, up, MU_E / len(s.r) ** 2)
        if (tgo < 0.35) { s.p = Math.max(s.p, 0); put(boost, { ...s, r: goal }, up, 0, 0); marks.catch = s.T; break }
      }
      axis = slew(axis, want, (mode === 'turn' ? 14 : 9) * DEG * dt * (mode === 'land' ? 3 : 1))
      if (mode !== 'land' || i % 2) put(boost, s, axis, fire, n)
      s = step(s, dt, push)
      const used = ((fire * (mode === 'back' ? 25 : 29) * 1000) / (B.isp * 9.80665)) * dt; s.m -= used; s.p -= used
      if (h < -0.1) throw new Error('booster lost')
    }
  }

  // Burn along a direction until done; the last step is shortened to finish exactly
  const burn = (s, { aim, thrust, n, left, dt = 2, log }) => {
    for (let i = 0; i < 4000; i++) {
      const axis = unit(aim(s)), a = thrust / s.m, togo = left(s)
      if (togo <= 0) return s
      if (log) put(ship, s, axis, thrust / S.thrust, n)
      const h = Math.min(dt, Math.max(togo / a, 1e-4)); s = step(s, h, mul(axis, a))
      const used = ((thrust * 1000) / (S.isp * 9.80665)) * h; s.m -= used; s.p -= used
      if (togo / a <= dt) { if (log) put(ship, s, axis, 0, 0); return s }
    }
    throw new Error('burn')
  }

  let TRIP = 3.25 * DAY, plan, vinf = win.vinf
  // Speed needed at a distance: enough for a trip of about three days, or to leave the Earth for good
  const speed = (r) => Math.sqrt((2 * MU_E) / r + (mars ? dot(vinf, vinf) : -MU_E / (6571 + 384400 * 0.5 + 18000)))
  const FILL = mars ? 1100 : S.prop // tonnes after refuelling; a lighter ship slows better in thin air
  const FIXED = mars ? 3 * DAY : 0.9 * DAY
  const tools = mars && { dest, t0, trip: win.trip, coast, free, place: moon, placeV: moonV, step, spin: mul(moonAxes(0)[1], 7.088218e-5), sun: (T) => unit(sub(sunAt(T), moon(T))) }
  let found = null
  for (let round = 0; round < 3; round++) {
    const up0 = unit(padAt(0)); let normal = unit(cross(up0, mars ? vinf : moon(TRIP)))
    if (dot(normal, north) < 0) normal = mul(normal, -1)
    const { s: inOrbit, back } = ascend(normal)
    // Leave Earth: only the moment of departure is free
    const leave = (T) => {
      let s = coast({ ...inOrbit, m: S.dry + S.payload + FILL, p: FILL }, T)
      return burn(s, { aim: (x) => x.v, thrust: S.thrust, n: 6, left: (x) => speed(len(x.r)) - len(x.v) })
    }
    const missAngle = (T) => { // on a plain ellipse, how far ahead of the Moon it arrives
      const s = leave(T), h = cross(s.r, s.v), e = sub(mul(cross(s.v, h), 1 / MU_E), unit(s.r)), el = len(e), p = dot(h, h) / MU_E, peri = unit(e)
      if (mars) { const out = Math.acos(-1 / el), q = cross(unit(h), peri); let d = Math.atan2(dot(vinf, q), dot(vinf, peri)) - out; return { d: ((d + 3 * Math.PI) % (2 * Math.PI)) - Math.PI } }
      const a = p / (1 - el * el), time = (nu) => { const E = 2 * Math.atan(Math.sqrt((1 - el) / (1 + el)) * Math.tan(nu / 2)); return Math.sqrt(a ** 3 / MU_E) * (E - el * Math.sin(E)) }
      const R0 = len(moon(TRIP)), nu = Math.acos(clamp((p / R0 - 1) / el, -1, 1)), now = Math.acos(clamp(dot(peri, unit(s.r)), -1, 1)) * Math.sign(dot(s.r, s.v))
      const at = s.T + time(nu) - time(now), k = unit(h), q = cross(k, peri), m = moon(at)
      let d = Math.atan2(dot(m, q), dot(m, peri)) - nu; d = ((d + 3 * Math.PI) % (2 * Math.PI)) - Math.PI
      return { d, at }
    }
    let T = marks.orbit + 5400, d
    const rate = (2 * Math.PI) / 5301
    for (let i = 0; i < 7; i++) { d = missAngle(T); let move = d.d / rate; if (i === 0 && move < 0) move += 5301; T += move; if (Math.abs(move) < 0.05) break }
    plan = { normal, T, inOrbit, back, leave }
    if (mars) { // fold most of the course correction into the departure itself
      const out = leave(T); found = reachMars(coast(out, out.T + FIXED), tools); if (len(found.dv) < 0.012 || round === 2) break
      vinf = add(vinf, found.dv); continue
    }
    const again = Math.abs(d.at - TRIP) > 900 && round < 2; TRIP = d.at
    if (!again) break
  }
  flyBack(plan.back)
  const { T: go, inOrbit, leave } = plan
  marks.depart = go; marks.refuel = (marks.orbit + go) / 2
  { // refuel in daylight: the sunlit moment closest to the middle of the wait
    const lit = [], light = sunDir(t0)
    coast(inOrbit, go - 900, (x) => { if (x.T > marks.orbit + 900 && dot(unit(x.r), light) > 0.35) lit.push(x.T) })
    const mid = marks.refuel; if (lit.length) marks.refuel = lit.reduce((a, b) => (Math.abs(b - mid) < Math.abs(a - mid) ? b : a))
  }
  const log = (s) => put(ship, s, unit(s.v))
  coast(inOrbit, marks.refuel, log)
  const full = coast({ ...inOrbit }, go); full.m = S.dry + S.payload + FILL; full.p = FILL
  coast({ ...coast(inOrbit, marks.refuel), m: full.m, p: full.p }, go, log)
  let s = burn(full, { aim: (x) => x.v, thrust: S.thrust, n: 6, log: true, left: (x) => speed(len(x.r)) - len(x.v) })
  marks.departed = s.T
  const FIX = s.T + FIXED; marks.fix = FIX; if (mars) site = found.site
  const before = coast(s, FIX, log)

  // Small course correction: aim for a low pass that also crosses the landing spot
  const local = placeOn(site, RD), ground = RD + site.h / 1000
  const siteAt = (T, h = 0) => add(moon(T), turn(moonAxes(T), local), ground + h)
  const rel = (y) => ({ r: sub(y.r, moon(y.T)), v: sub(y.v, moonV(y.T)) })
  const correct = (trim) => {
    marks.trim = len(trim) * 1000
    s = burn(before, { aim: () => trim, thrust: 0.4, n: 1, dt: 1, log: true, left: (y) => len(trim) - dot(sub(y.v, before.v), unit(trim)) + dot(mul(pull(before.r, before.T), y.T - before.T), unit(trim)) })
  }
  let span, pole, AHEAD = 0
  const reachMoon = () => {
    const entry = (dv) => {
      const e = coast({ ...before, v: add(before.v, dv) }, (x) => len(sub(x.r, moon(x.T))) < 60000 || x.T > 6 * DAY - 9e3)
      const r = sub(e.r, moon(e.T)), v = sub(e.v, moonV(e.T)), h = cross(r, v), vinf2 = dot(v, v) - (2 * MU_M) / len(r)
      const ecc = sub(mul(cross(v, h), 1 / MU_M), unit(r)), el = len(ecc), k = unit(h), pe = unit(ecc), q = cross(k, pe)
      const into = add(mul(pe, 1 / el), q, Math.sqrt(1 - 1 / el ** 2)) // direction it arrives along
      return { b: mul(cross(into, k), len(h) / Math.sqrt(vinf2)), into, vinf2, T: e.T }
    }
    const e1 = unit(flat(cross(plan.normal, before.v), unit(before.v))), e2 = unit(plan.normal)
    let x = [0, 0], arrive = TRIP + 12000, low = RM + LUNAR, reach = 0
    for (let i = 0; i < 14; i++) {
      const at = (p) => entry(add(mul(e1, p[0]), e2, p[1]))
      const e = at(x), spot = unit(sub(siteAt(arrive), moon(arrive)))
      let side = unit(flat(spot, e.into)); if (dot(cross(side, e.into), moonAxes(arrive)[1]) > 0) side = mul(side, -1)
      const want = mul(side, low * Math.sqrt(1 + (2 * MU_M) / (low * e.vinf2)))
      const u = side, w = cross(e.into, side), err = sub(want, e.b), f = [dot(err, u), dot(err, w)], D = 1e-5
      if (Math.hypot(...f) < 0.3) {
        const c = coast({ ...before, v: add(before.v, add(mul(e1, x[0]), e2, x[1])) }, (y) => y.T > e.T && dot(sub(y.r, moon(y.T)), sub(y.v, moonV(y.T))) > 0)
        const rp = len(sub(c.r, moon(c.T))); reach = c.T; arrive = c.T + 9500
        if (Math.abs(rp - RM - LUNAR) < 1.5) break
        low -= rp - RM - LUNAR; continue
      }
      const ja = mul(sub(at([x[0] + D, x[1]]).b, e.b), 1 / D), jb = mul(sub(at([x[0], x[1] + D]).b, e.b), 1 / D)
      const a = dot(ja, u), b = dot(jb, u), c = dot(ja, w), d = dot(jb, w), det = a * d - b * c
      x = [x[0] + (f[0] * d - b * f[1]) / det, x[1] + (a * f[1] - c * f[0]) / det]
    }
    if (!reach) throw new Error('no arrival')
    correct(add(mul(e1, x[0]), e2, x[1]))

    // Brake into lunar orbit, half the burn before the lowest point and half after
    const THRUST = 6.9, vp = Math.sqrt(2 * MU_M / (RM + LUNAR) + 0.8), half = ((vp - Math.sqrt(MU_M / (RM + LUNAR))) / (THRUST / s.m)) * 0.46
    s = coast(s, reach - half, (y) => put(ship, y, unit(cross(y.v, e2))))
    marks.brake = s.T
    s = burn(s, { aim: (y) => mul(rel(y).v, -1), thrust: THRUST, n: 3, dt: 1, log: true, left: (y) => { const { r, v } = rel(y); return len(v) - Math.sqrt(MU_M / len(r)) } })
    marks.lunar = s.T

    // Angle left to the landing spot, along the orbit
    AHEAD = 15.2 * DEG
    const toGo = (y) => { const { r, v } = rel(y), k = unit(cross(r, v)), u = unit(r), g = unit(sub(siteAt(y.T), moon(y.T))), a = Math.atan2(dot(g, cross(k, u)), dot(g, u)); return (a + 2 * Math.PI) % (2 * Math.PI) }
    const until = (angle, y, log) => { // coast to an exact angle
      let prev = null
      y = coast(y, (z) => { const g = toGo(z) - angle, hit = prev !== null && prev > 0 && g <= 0 && prev < 1; prev = g; return hit }, log)
      for (let i = 0; i < 4; i++) { const { r, v } = rel(y), g = toGo(y) - angle; y = step(y, (g * len(r)) / len(v)) }
      return y
    }
    const track = (y) => put(ship, y, unit(mul(rel(y).v, -1)))
    s = coast(s, s.T + 1500, track)
    s = until(Math.PI + AHEAD, s, track); marks.lower = s.T
    { // lower one side of the orbit to 15 km above the ground
      const { r } = rel(s), ra = len(r), rp = ground + 15, v1 = Math.sqrt(2 * MU_M * (1 / ra - 1 / (ra + rp)))
      s = burn(s, { aim: (y) => mul(rel(y).v, -1), thrust: 1.2, n: 1, dt: 1, log: true, left: (y) => len(rel(y).v) - v1 })
    }
    s = until(AHEAD, s, track); marks.descent = s.T
    pole = unit(cross(rel(s).r, rel(s).v)); span = (2.02 * AHEAD * ground) / len(rel(s).v)
  }
  const throughAir = () => {
    const first = reachMars(before, tools); correct(first.dv)
    // A last touch ten days out: small errors grow over half a year
    s = coast(s, first.Ta - 10 * DAY, log); const late = reachMars(s, tools, first); marks.touch = s.T; s = { ...s, v: add(s.v, late.dv) }; marks.late = len(late.dv) * 1000
    s = toAir(s, s.T + 400 * DAY, tools, log); marks.brake = s.T
    pole = unit(cross(rel(s).r, rel(s).v)); let top = 0
    const end = glide(s, site, tools, (y, axis, push, q) => { if (q > top) { top = q; marks.hot = y.T } put(ship, y, axis, 0, 0, { push, quick: 9 }) })
    s = { ...end.s }; span = end.time; marks.descent = s.T
  }
  if (mars) throughAir(); else reachMoon()

  // Powered descent, steered the way Apollo was: aim at a point and a speed at a chosen time
  const descend = (tgo, aimAt, end, dt) => {
    while (tgo > end) {
      const { r, v } = rel(s), up = unit(r), g = aimAt(s.T, tgo)
      const want = add(mul(sub(g.r, r), 6 / tgo ** 2), add(mul(sub(s.v, moonV(s.T)), -4), g.v, -2), 1 / tgo)
      const push = add(want, up, MU_M / len(r) ** 2), wind = sub(sub(s.v, moonV(s.T)), moving2(r)), fast = len(wind)
      const drop = mars ? mul(wind, (-0.5 * marsAir(len(r) - RD) * fast * 1000 * 90) / (s.m * 1000)) : [0, 0, 0] // air helps a little, engines first
      const thrust = sub(push, drop), force = len(thrust) * s.m, n = clamp(Math.ceil(force / 2.3), 1, 6)
      put(ship, s, unit(thrust), force / S.thrust, n, { push, quick: 9 })
      s = step(s, dt, push); s.p -= ((force * 1000) / (S.isp * 9.80665)) * dt; s.m = S.dry + S.payload + s.p; tgo -= dt
    }
    return tgo
  }
  const moving2 = (r) => cross(mars ? tools.spin : [0, 0, 0], r)
  const spot = (T) => sub(siteAt(T), moon(T)), moving = (T) => mul(sub(siteAt(T + 1), siteAt(T - 1)), 0.5) // the ground moves with the Moon
  const turning = (T) => mul(sub(spot(T + 20), spot(T - 20)), 1 / 40)
  const from = unit(flat(mul(rel(s).v, -1), unit(rel(s).r)))
  const end1 = s.T + span, up1 = unit(sub(siteAt(end1), moon(end1))), behind = unit(flat(from, up1))
  descend(span, () => ({ r: add(add(spot(end1), up1, 0.9), behind, 0.55), v: add(add(turning(end1), up1, -0.034), behind, -0.022) }), 0.6, 0.5)
  marks.final = s.T
  const end2 = s.T + 46, up2 = unit(sub(siteAt(end2), moon(end2)))
  descend(46, () => ({ r: add(spot(end2), up2, 0.05), v: add(turning(end2), up2, -0.0035) }), 0.4, 0.2)
  { // last metres, straight down
    const T1 = s.T, h1 = dot(sub(s.r, siteAt(T1)), up2), drift = flat(sub(s.r, siteAt(T1)), up2), v1 = 0.0035, v2 = 0.0009, dur = (2 * h1) / (v1 + v2)
    const force = (MU_M / ground ** 2) * s.m
    for (let t = 0; t < dur; t += 0.25) {
      const h = h1 - v1 * t + ((v1 - v2) * t * t) / (2 * dur), T = T1 + t, k = 1 - smooth(t / dur)
      put(ship, { ...s, T, r: add(add(siteAt(T), up2, h), drift, k), v: add(moving(T), up2, -(v1 - ((v1 - v2) * t) / dur)), p: s.p - ((force * 1000) / (S.isp * 9.80665)) * t }, up2, force / S.thrust, 1)
    }
    s = { ...s, T: T1 + dur, p: s.p - ((force * 1000) / (S.isp * 9.80665)) * dur }
    marks.land = s.T; put(ship, { ...s, r: siteAt(s.T), v: moving(s.T) }, up2, 0, 0)
  }
  marks.end = marks.land + 60

  // Turn gently: begin rotating before each burn so the ship is already pointing the right way
  const ease = (track) => {
    for (let i = track.length - 2; i >= 0; i--) if (track[i].fire === 0) track[i].axis = slew(track[i + 1].axis, track[i].axis, (track[i].quick || 1.2) * DEG * (track[i + 1].T - track[i].T))
  }
  ease(ship)

  const find = (track, T) => { let a = 0, b = track.length - 1; while (b - a > 1) { const m = (a + b) >> 1; if (track[m].T <= T) a = m; else b = m } return a }
  const read = (track, T) => {
    const i = find(track, T), a = track[i], b = track[i + 1], dt = b.T - a.T, f = clamp((T - a.T) / (dt || 1), 0, 1), f2 = f * f, f3 = f2 * f
    const r = [0, 1, 2].map((k) => (2 * f3 - 3 * f2 + 1) * a.r[k] + (f3 - 2 * f2 + f) * dt * a.v[k] + (3 * f2 - 2 * f3) * b.r[k] + (f3 - f2) * dt * b.v[k])
    const mix = (x, y) => x + (y - x) * f
    return { r, v: [0, 1, 2].map((k) => mix(a.v[k], b.v[k])), axis: unit([0, 1, 2].map((k) => mix(a.axis[k], b.axis[k]))), m: mix(a.m, b.m), p: mix(a.p, b.p), fire: a.fire && b.fire ? mix(a.fire, b.fire) : a.fire, n: a.n, q: a.q || 0, push: a.push || null }
  }
  const shipAt = (T) => {
    if (T <= 0) { const r = padAt(T); return { r, v: cross(spin, r), axis: unit(r), m: ship[0].m, p: B.prop, fire: T > -3 ? clamp((T + 3) / 2, 0, 1) * 0.9 : 0, n: T > -3 ? 33 : 0, q: 0 } }
    if (T >= marks.land) { const r = siteAt(T); return { r, v: moving(T), axis: unit(sub(r, moon(T))), m: s.m, p: s.p, fire: 0, n: 0, q: 0 } }
    return read(ship, T)
  }
  const boosterAt = (T) => {
    if (T < marks.sep) return null
    if (T >= marks.catch) { const r = padAt(T, 0.042); return { r, v: cross(spin, r), axis: unit(r), p: boost.at(-1).p, fire: 0, n: 0, q: 0 } }
    return read(boost, T)
  }
  const sun = mars ? (T) => unit(sub(sunAt(T), shipAt(T).r)) : (T) => sunDir(t0 + T * 1000)
  return { to: dest.id, dest, t0, window: win, site, marks, ship, boost, shipAt, boosterAt, padAt, siteAt, moon, moonV, spin, earthAxes, moonAxes, sun, sunAt: mars ? sunAt : null, marsWay, earthWay, normal: plan.normal, pole }
}

function smooth(x) { x = clamp(x, 0, 1); return x * x * (3 - 2 * x) }
function slew(from, to, max) {
  const c = clamp(dot(from, to), -1, 1), a = Math.acos(c)
  if (a <= max) return to
  let side = add(to, from, -c); if (len(side) < 1e-6) side = cross(from, Math.abs(from[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0])
  return add(mul(from, Math.cos(max)), unit(side), Math.sin(max))
}
