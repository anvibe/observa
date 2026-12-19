import test from 'node:test'
import assert from 'node:assert/strict'
import { findWindow, planFlight, len, sub, dot, unit, cross, RE, RM } from '../src/flight.js'

for (const day of ['2026-12-19', '2027-03-01', '2027-06-20', '2027-09-14', '2028-02-29']) test(`a flight from ${day} reaches the Moon`, () => {
  const now = Date.parse(day + 'T20:00Z'), w = findWindow(now)
  assert.ok(w && w.ms > now, 'has a window')
  const f = planFlight(w), m = f.marks, alt = (T) => len(f.shipAt(T).r) - RE
  const moonAlt = (T) => len(sub(f.shipAt(T).r, f.moon(T))) - RM
  const order = ['maxq', 'sep', 'boostback', 'landburn', 'catch', 'orbit', 'refuel', 'depart', 'departed', 'fix', 'brake', 'lunar', 'lower', 'descent', 'final', 'land']
  order.reduce((a, b) => { assert.ok(m[a] < m[b], `${a} before ${b}`); return b })
  assert.ok(Math.abs(alt(m.orbit) - 200) < 1, 'orbit height')
  assert.ok(Math.abs(moonAlt(m.lunar) - 100) < 6, 'lunar orbit height')
  for (let T = m.orbit; T < m.depart; T += 60) assert.ok(alt(T) > 185 && alt(T) < 215, 'stays in orbit')
  for (let T = m.lunar; T < m.descent; T += 60) assert.ok(moonAlt(T) > 8, 'stays above the Moon')
  // Descends all the way, never under the landing spot, and touches down slowly
  const up = unit(sub(f.siteAt(m.land), f.moon(m.land))), above = (T) => dot(sub(f.shipAt(T).r, f.siteAt(T)), up)
  for (let T = m.final - 150; T < m.land; T += 1) assert.ok(above(T) > -0.0005, 'above ground')
  const a = f.shipAt(m.land - 0.1), b = f.siteAt(m.land - 0.1)
  assert.ok(len(sub(a.r, b)) < 0.002, 'lands on the spot')
  assert.ok((above(m.land - 1.5) - above(m.land - 0.5)) * 1000 < 1.6, 'touches down under 1.6 m/s')
  assert.ok(f.shipAt(m.land + 1).p > 40, 'fuel left')
  // The booster comes home
  const home = f.boosterAt(m.catch - 0.1)
  assert.ok(len(sub(home.r, f.padAt(m.catch - 0.1, 0.042))) < 0.003, 'booster at the tower')
  assert.ok(len(sub(home.v, cross(f.spin, home.r))) < 0.004 && home.p > 10, 'booster slow, fuel left')
  for (let T = m.sep; T < m.catch; T += 0.5) assert.ok(len(f.boosterAt(T).r) - RE > 0.02, 'booster above the mount')
  // No jumps in the path
  for (const [track, end] of [['shipAt', m.land], ['boosterAt', m.catch]]) for (let T = track === 'shipAt' ? 1 : m.sep + 1; T < Math.min(end, 9000); T += 7) {
    const p = f[track](T), q = f[track](T + 0.1)
    assert.ok(len(sub(sub(q.r, p.r), p.v.map((v) => v * 0.1))) < 0.003, `${track} smooth at ${T}`)
  }
  assert.ok(dot(unit(sub(f.siteAt(m.land), f.moon(m.land))), f.sun(m.land)) > 0.1, 'daylight at landing')
})
