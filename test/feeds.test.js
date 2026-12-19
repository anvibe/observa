import test from 'node:test'
import assert from 'node:assert/strict'
import { swpcTime, sdoUrl, goesUrl, epicFrames, thin, ago } from '../src/feeds.js'

test('reads capture times from NOAA file names', () => {
  assert.equal(swpcTime('/x/or_suvi-l2-ci171_g19_s20261219T195600Z_e20261219T200000Z_v1-0-2.png'), Date.UTC(2026, 11, 19, 19, 56))
  assert.equal(swpcTime('/images/animations/sdo-hmii/20261219_192838_512_HMII.jpg'), Date.UTC(2026, 11, 19, 19, 28, 38))
})
test('builds GOES addresses with the day of the year', () => {
  assert.match(goesUrl('GOES19', Date.UTC(2026, 11, 19, 19, 30), 678), /\/20263531930_GOES19-ABI-FD-GEOCOLOR-678x678\.jpg$/)
  assert.match(goesUrl('GOES18', Date.UTC(2027, 0, 1, 0, 0), 678), /\/20270010000_/)
})
test('builds EPIC addresses', () => {
  const [f] = epicFrames([{ image: 'epic_1b_20261217000831', date: '2026-12-17 00:03:42' }])
  assert.equal(f.url, 'https://epic.gsfc.nasa.gov/archive/natural/2026/12/17/jpg/epic_1b_20261217000831.jpg')
  assert.equal(f.t, Date.UTC(2026, 11, 17, 0, 3, 42))
})
test('thins a feed but always keeps the newest frame', () => {
  const frames = Array.from({ length: 360 }, (_, i) => ({ t: i * 240e3 }))
  const out = thin(frames, 3600e3)
  assert.equal(out.at(-1), frames.at(-1))
  assert.ok(out.length >= 24 && out.length <= 25)
})
test('describes age', () => {
  assert.equal(ago(8 * 60e3), '8 min ago'); assert.equal(ago(3600e3), '1 hour ago'); assert.equal(ago(68 * 3600e3), '3 days ago')
})
test('finds the large copy of a sunspot image', () => {
  assert.equal(sdoUrl('/images/animations/sdo-hmii/20261219_192838_512_HMII.jpg'), 'https://sdo.gsfc.nasa.gov/assets/img/browse/2026/12/19/20261219_192838_2048_HMII.jpg')
})
