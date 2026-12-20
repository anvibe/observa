import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'

globalThis.createImageBitmap ??= () => {}
const { windowAt, halfOf } = await import('../src/textures.js')

test('every place on the Moon is well inside the window chosen for it, and the window exists', () => {
  for (let u = 0; u < 1; u += 0.01) for (let v = 0; v <= 1; v += 0.02) {
    const { col, row } = windowAt(u, v)
    const x = ((u - col / 8 + 1) % 1) * 4, y = (v - (1 - (row + 2) / 4)) * 2
    assert.ok(x > 0.24 && x < 0.76, `${u} ${v}: ${x}`)
    assert.ok(v < 0.25 || v > 0.75 || (y > 0.24 && y < 0.76), `${u} ${v}: ${y}`)
    assert.ok(existsSync(new URL(`../public/textures/moon/${col}-${row}.webp`, import.meta.url)))
  }
})

test('the window in use stays until the view is well past it', () => {
  const now = windowAt(0.25, 0.5)
  assert.equal(windowAt(0.25 + 0.6 / 8, 0.5, now), now)
  assert.notEqual(windowAt(0.25 + 0.7 / 8, 0.5, now), now)
  const edge = windowAt(0.99, 0.5)
  assert.equal(windowAt(0.01, 0.5, edge), edge)
})

test('every smaller map for phones is there', () => {
  for (const name of ['earth_day', 'earth_night', 'earth_clouds', 'cape_near', 'cape_wide', 'mars', 'moon_4k', 'moon_normal', 'cape_pad'])
    assert.ok(existsSync(new URL(`../public/textures/${halfOf(name)}.webp`, import.meta.url)), name)
})
