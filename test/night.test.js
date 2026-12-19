import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as A from 'astronomy-engine'
import { nightWindow, sightings, observerAt, altAz, skyMatrix, direction, compass, findCities, nearestCity, TARGETS } from '../src/night.js'

const rome = observerAt({ lat: 41.9, lon: 12.5 }), now = Date.parse('2026-12-19T20:40:00Z')
const close = (a, b, min, label) => assert.ok(Math.abs(a - b) < min * 60e3, `${label}: ${new Date(a).toISOString()}`)

test('tonight in Rome runs from sunset to sunrise', () => {
  const w = nightWindow(now, rome)
  close(w.start, Date.parse('2026-12-19T15:40:00Z'), 6, 'sunset'); close(w.end, Date.parse('2026-12-20T06:34:00Z'), 6, 'sunrise')
})
test('in daytime it looks ahead to the coming night', () => {
  const noon = Date.parse('2026-12-19T11:00:00Z'), w = nightWindow(noon, rome)
  assert.ok(w.start > noon && w.end > w.start)
})
test('polar day and polar night do not break it', () => {
  const tromso = observerAt({ lat: 69.65, lon: 18.96 })
  assert.equal(nightWindow(now, tromso).kind, 'polar-night')
  const june = nightWindow(Date.parse('2026-06-21T12:00:00Z'), tromso)
  assert.equal(june.kind, 'midnight-sun')
  assert.ok(sightings(june, tromso).every((s) => !s.visible))
})
test('every sighting is up, in the dark, between rising and setting', () => {
  for (const [lat, lon] of [[41.9, 12.5], [-33.9, 151.2], [64.1, -21.9], [0, 0]]) for (const d of ['2026-12-19', '2027-04-10', '2027-08-12']) {
    const obs = observerAt({ lat, lon }), w = nightWindow(Date.parse(d + 'T12:00:00Z'), obs)
    for (const s of sightings(w, obs)) {
      if (!s.visible) { assert.ok(s.why, s.id); continue }
      assert.ok(s.best.alt >= s.low && altAz(A.Body.Sun, s.best.t, obs).alt <= s.dark, `${s.id} ${lat} ${d}`)
      assert.ok(s.best.alt <= s.top.alt + 0.6, `${s.id} above its highest point`)
      if (s.rise && s.set) assert.ok(s.rise < s.top.t && s.top.t < s.set, s.id)
    }
  }
})
test('the star field turns to match the planets', () => {
  for (const { body, id } of TARGETS) {
    const e = A.Equator(body, new Date(now), rome, false, true), m = skyMatrix(now, rome), { ra, dec } = e
    const a = (ra * Math.PI) / 12, b = (dec * Math.PI) / 180, v = [Math.cos(b) * Math.cos(a), Math.cos(b) * Math.sin(a), Math.sin(b)]
    const got = [0, 1, 2].map((i) => m[0][i] * v[0] + m[1][i] * v[1] + m[2][i] * v[2])
    const h = A.Equator(body, new Date(now), rome, true, true), hor = A.Horizon(new Date(now), rome, h.ra, h.dec)
    const want = direction(hor.altitude, hor.azimuth), dot = got.reduce((s, g, i) => s + g * want[i], 0)
    assert.ok(dot > Math.cos((0.1 * Math.PI) / 180), `${id} ${dot}`)
  }
})
test('compass points', () => { assert.equal(compass(225), 'south-west'); assert.equal(compass(359), 'north') })
test('finds cities in other spellings and the nearest one', () => {
  const data = JSON.parse(readFileSync(new URL('../public/sky/cities.json', import.meta.url)))
  for (const [q, n, tz] of [['Roma', 'Rome', 'Europe/Rome'], ['milano', 'Milan', 'Europe/Rome'], ['firenze', 'Florence', 'Europe/Rome'], ['New Yo', 'New York City', 'America/New_York'], ['tromso', 'Tromsø', 'Europe/Oslo'], ['lodz', 'Łódź', 'Europe/Warsaw'], ['sao paulo', 'São Paulo', 'America/Sao_Paulo']]) {
    const [c] = findCities(data, q); assert.deepEqual([c?.name, c?.tz], [n, tz], q)
  }
  assert.equal(nearestCity(data, 45.47, 9.19).tz, 'Europe/Rome')
})
