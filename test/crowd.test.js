import test from 'node:test'
import assert from 'node:assert/strict'
import { frameCrowd, heard, SHORE } from '../src/crowd.js'
import * as F from '../src/flight.js'

for (const to of ['moon', 'mars']) test(`the crowd's camera keeps the rocket in frame: ${to}`, () => {
  const p = F.planFlight(F.findWindow(Date.UTC(2026, 11, 20), to)), m = p.marks
  for (const [at, from, end] of [[p.shipAt, -10, m.sep + 60], [p.boosterAt, m.sep + 1, m.catch]]) for (let T = from; T < end; T += 1) {
    const pad = p.padAt(T), g = F.enu(F.unit(pad), p.earthAxes(T)[1]), d = F.sub(at(T).r, F.add(F.add(pad, g.e, SHORE.e), g.n, SHORE.n)), far = F.len(d)
    const el = (Math.asin(F.dot(d, g.u) / far) * 180) / Math.PI, s = frameCrowd(el, far)
    assert.ok(Math.abs(el - s.aim) < s.fov * 0.47, `T${T.toFixed(0)}: rocket at ${el.toFixed(1)}, aim ${s.aim.toFixed(1)}, fov ${s.fov.toFixed(1)}`)
  }
})

test('the sound reaches the shore half a minute after the engines light', () => {
  const p = F.planFlight(F.findWindow(Date.UTC(2026, 11, 20)))
  let first = -10; while (first < 100 && heard(p, first) === 0) first += 0.25
  assert.ok(first > 26 && first < 31, `first heard at ${first}`); assert.ok(heard(p, 33) > 0.5, 'loud soon after')
  const quiet = p.marks.landburn + 8; let back = quiet; while (back < quiet + 90 && heard(p, back) < 0.05) back += 0.5
  assert.ok(back > p.marks.landburn + 20 && back < p.marks.catch + 32, `booster heard at ${back}`)
})
