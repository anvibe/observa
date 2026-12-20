import test from 'node:test'
import assert from 'node:assert/strict'
import { mission, prepare, showAt, partAt } from '../src/mission.js'
import { commentary, moments, moodAt, speakFor } from '../src/commentary.js'
import { cast } from '../src/narrator.js'

for (const to of ['moon', 'mars']) test(`the commentary fits the flight: ${to}`, () => {
  Object.assign(mission, { to, plan: null }); prepare()
  const { plan, parts, total } = mission, lines = commentary(plan, parts, showAt)
  if (process.env.SHOW) for (const l of lines) console.log(l.s.toFixed(1), l.who, l.text)
  lines.forEach((l, i) => { const next = lines[i + 1]?.s ?? total, need = l.text.length < 6 ? 0.5 : speakFor(l.text); assert.ok(l.s + need <= next + 0.05, `"${l.text}" at ${l.s.toFixed(1)} needs ${need.toFixed(1)} s, next is at ${next.toFixed(1)}`); assert.doesNotMatch(l.text, /NaN|undefined/) })
  const all = lines.map((l) => l.text).join(' '); assert.match(all, /Ten .*One .*Liftoff/); assert.match(all, to === 'mars' ? /people on Mars/ : /landed on the Moon/); if (to === 'mars') assert.doesNotMatch(all, /Moon/)
  for (const x of moments(plan, showAt)) assert.ok(x.s >= 0 && x.s < total)
  assert.deepEqual([-5, 10, plan.marks.refuel, plan.marks.land + 5].map((T) => moodAt(plan, T, partAt(showAt(T)).phase)), ['hold', 'rise', 'wide', 'home'])
})

test('voices: three different people, no joke voices', () => {
  const v = (name, lang = 'en-US') => ({ name, lang }), c = cast([v('Zarvox'), v('Samantha'), v('Thomas', 'fr-FR'), v('Daniel', 'en-GB'), v('Google US English'), v('Samantha (Enhanced)')])
  assert.equal(new Set([c.host, c.control, c.crew]).size, 3); assert.ok([c.host, c.control, c.crew].every((x) => !/Zarvox|Thomas/.test(x.name))); assert.equal(c.host.name, 'Samantha (Enhanced)')
  assert.equal(cast([]).host, undefined); assert.equal(cast([v('Samantha')]).crew.name, 'Samantha')
})
