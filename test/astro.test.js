import test from 'node:test'
import assert from 'node:assert/strict'
import * as A from 'astronomy-engine'
import { bodyState } from '../src/astro.js'

const dates = ['2026-01-03T04:00:00Z', '2026-06-21T12:00:00Z', '2026-12-19T20:00:00Z', '2027-08-02T10:00:00Z'].map((d) => new Date(d))

test('illumination matches the library for Moon, Mars and Venus', () => {
  for (const d of dates) for (const [id, b] of [['moon', 'Moon'], ['mars', 'Mars'], ['venus', 'Venus']])
    assert.ok(Math.abs(bodyState(id, d).illumination - A.Illumination(b, d).phase_fraction) < 0.005, `${id} ${d}`)
})

test('the near side of the Moon faces the viewer, with the right libration', () => {
  for (const d of dates) {
    const s = bodyState('moon', d).subViewer, l = A.Libration(d)
    assert.ok(Math.abs(s.lat - l.elat) < 0.5 && Math.abs(s.lon - l.elon) < 0.5, JSON.stringify([s, l]))
  }
})

test('the Sun is overhead on Earth where the clock says it is', () => {
  for (const d of dates) {
    const { lat, lon } = bodyState('earth', d).subSolar
    const mean = -15 * (d.getUTCHours() - 12)
    const diff = ((lon - mean + 540) % 360) - 180
    assert.ok(Math.abs(diff) < 4.5 && Math.abs(lat) < 23.5, `${lat} ${lon}`)
  }
  assert.ok(Math.abs(bodyState('earth', dates[1]).subSolar.lat - 23.43) < 0.05)
})

test('a waxing Moon is lit on the right, north up', () => {
  assert.ok(bodyState('moon', dates[2]).sunDir[0] > 0)
})

test('Mars turns once in about 24.6 hours', () => {
  const a = bodyState('mars', dates[2]).subViewer.lon
  const b = bodyState('mars', new Date(+dates[2] + 6 * 3600e3)).subViewer.lon
  const turned = (((a - b) % 360) + 360) % 360
  assert.ok(Math.abs(turned - 87.7) < 1, String(turned))
})

test('view basis is a right-handed rotation', () => {
  for (const id of ['sun', 'earth', 'moon', 'mars', 'venus']) {
    const [x, y, z] = bodyState(id, dates[0]).basis
    const det = x[0] * (y[1] * z[2] - y[2] * z[1]) - x[1] * (y[0] * z[2] - y[2] * z[0]) + x[2] * (y[0] * z[1] - y[1] * z[0])
    assert.ok(Math.abs(det - 1) < 1e-9)
  }
})
