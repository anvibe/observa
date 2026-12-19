import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, statSync } from 'node:fs'

const read = (f) => JSON.parse(readFileSync(new URL(f, import.meta.url)))
const places = read('../src/places.json'), heights = read('../src/terrain.json')

test('every place has its terrain files and a height range', () => {
  assert.equal(new Set(places.map((p) => p.id)).size, places.length)
  for (const { id } of places) {
    assert.ok(heights[id] && heights[id][1] > heights[id][0], id)
    for (const ext of ['png', 'webp']) assert.ok(statSync(new URL(`../public/terrain/${id}.${ext}`, import.meta.url)).size > 1e4, id)
  }
})
test('heights match known summits', () => {
  const near = (id, top, by) => assert.ok(Math.abs(heights[id][1] - top) < by, `${id} ${heights[id][1]}`)
  near('everest', 8849, 150); near('matterhorn', 4634, 200); near('fuji', 3776, 60); near('etna', 3350, 100); near('olympus-mons', 21230, 300)
})
