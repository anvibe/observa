// The show: which part of the flight is on screen, how fast time runs, and from where we watch.
import { findWindow, planFlight } from './flight.js'
import { walk, resetWalk, leaveWalk } from './walk.js'

const PHASES = (to) => [
  { id: 'launch', name: 'Launch' }, { id: 'return', name: 'Booster' }, { id: 'orbit', name: 'Orbit' }, { id: 'depart', name: 'Departure' },
  { id: 'cruise', name: 'Cruise' }, to === 'mars' ? { id: 'entry', name: 'Mars entry' } : { id: 'moon', name: 'Moon orbit' }, { id: 'landing', name: 'Landing' },
]
export const PLACES = [['moon', 'Moon', 'the Moon'], ['mars', 'Mars', 'Mars']]
export const VIEWS = [['auto', 'Director'], ['inside', 'Astronaut'], ['follow', 'Follow'], ['onboard', 'On board'], ['ground', 'Ground'], ['crowd', 'Crowd'], ['map', 'Map']]

export const mission = { to: 'moon', phases: PHASES('moon'), plan: null, s: 0, T: -12, playing: false, real: false, view: 'auto', yaw: 0, pitch: 0, zoom: 1, total: 1, parts: [], seek: 0, bright: false }
if (typeof window !== 'undefined') window.__mission = mission

export function script(m, to) {
  const P = (T0, T1, dur, phase, shot, title, text, ease) => ({ T0, T1, dur, phase, shot, title, text, ease })
  const start = [
    P(-12, 13, 25, 'launch', 'pad', 'Liftoff', '33 engines lift 5,300 tonnes'),
    P(13, 25, 7, 'launch', 'low', 'Climbing', 'Leaning out over the Atlantic'),
    P(25, 42, 9, 'launch', 'crowd', 'From the shore', 'The sound takes half a minute to get here'),
    P(42, 72, 11, 'launch', 'onboard', 'Thickest air', 'The air pushes hardest on the rocket here'),
    P(72, m.sep - 6, 8, 'launch', 'inside', 'Leaving the air behind', 'The sky turns black'),
    P(m.sep - 6, m.sep + 15, 19, 'launch', 'split', 'Separation', 'The ship lights its engines and pushes away'),
    P(m.sep + 15, m.boostback + 8, 9, 'return', 'boost', 'Booster turns back', '13 engines reverse its course'),
    P(m.boostback + 8, m.landburn - 12, 13, 'return', 'boostfall', 'Booster falling', 'Grid fins steer it towards the tower'),
    P(m.landburn - 12, m.landburn + 12, 13, 'return', 'boost', 'Landing burn', 'From faster than sound to a hover'),
    P(m.landburn + 12, m.catch + 6, m.catch + 6 - m.landburn - 12, 'return', 'tower', 'The catch', 'Two arms close around the booster'),
    P(m.catch + 6, m.orbit + 6, 12, 'orbit', 'chase', 'Reaching orbit', 'Engines stop at 28,000 km/h'),
    P(m.orbit + 6, m.refuel - 500, 11, 'orbit', 'orbit', 'In orbit', 'Once around the Earth every 88 minutes'),
    P(m.refuel - 500, m.refuel + 420, 15, 'orbit', 'refuel', 'Refuelling', 'A real mission needs many tanker flights for this'),
    P(m.refuel + 420, m.depart - 15, 8, 'orbit', 'orbit', 'Waiting for the right moment', to === 'mars' ? 'The burn has to begin on time to reach Mars' : 'The burn has to begin on time to meet the Moon'),
    P(m.depart - 15, m.departed + 12, 19, 'depart', 'burn', 'Leaving Earth', to === 'mars' ? 'Fast enough to never come back' : 'A burn of just over four minutes'),
    P(m.departed + 12, m.departed + 60000, 17, 'cruise', 'leaving', 'Earth falls away', 'Slowing all the way, as gravity pulls back', 2.2),
  ]
  if (to === 'mars') return [...start,
    P(m.departed + 60000, m.brake - 60 * 86400, 22, 'cruise', 'map', `${Math.round((m.brake - m.departed) / 86400)} days around the Sun`, 'Mars is moving too, so it aims far ahead'),
    P(m.brake - 60 * 86400, m.brake - 3 * 86400, 11, 'cruise', 'between', 'Between two worlds', 'Both planets are only points of light'),
    P(m.brake - 3 * 86400, m.brake - 500, 15, 'entry', 'arrive', 'Mars ahead', 'There is no stopping in orbit first', 0.3),
    P(m.brake - 500, m.brake + 45, 12, 'entry', 'entry', 'Turning belly first', 'The heat shield faces forward'),
    P(m.brake + 45, m.brake + 175, 24, 'entry', 'entry', 'Through the air', 'Friction does most of the braking'),
    P(m.brake + 175, m.descent - 25, 18, 'entry', 'glide', 'Gliding', 'The body itself gives enough lift to stay up'),
    P(m.descent - 25, m.descent + 16, 22, 'landing', 'flip', 'Flip and burn', 'The thin air cannot slow it any further'),
    P(m.descent + 16, m.final + 8, 18, 'landing', 'onboard', 'Final approach', 'Turning upright'),
    P(m.final + 8, m.land + 7, m.land - m.final - 10, 'landing', 'touchdown', 'Touchdown', 'Less than one metre per second at the end'),
    P(m.land + 7, m.land + 60, 14, 'landing', 'landed', 'On Mars', ''),
  ]
  return [...start,
    P(m.departed + 60000, m.brake - 16000, 15, 'cruise', 'map', `Coasting for ${Math.round((m.brake - m.departed) / 43200) / 2} days`, 'Aiming at where the Moon will be'),
    P(m.brake - 16000, m.brake - 50, 14, 'moon', 'arrive', 'The Moon ahead', 'Its gravity now pulls harder than Earth’s', 0.5),
    P(m.brake - 50, m.lunar + 25, 13, 'moon', 'burn', 'Braking', 'Without this burn it would fly past'),
    P(m.lunar + 25, m.descent - 25, 17, 'moon', 'orbit', 'Around the Moon', 'About 100 km above the craters'),
    P(m.descent - 25, m.final - 30, 25, 'landing', 'chase', 'Powered descent', 'Steered with the method Apollo used'),
    P(m.final - 30, m.final + 14, 16, 'landing', 'onboard', 'Final approach', 'Turning upright'),
    P(m.final + 14, m.land + 7, 42, 'landing', 'touchdown', 'Touchdown', 'Less than one metre per second at the end'),
    P(m.land + 7, m.land + 60, 14, 'landing', 'landed', 'On the Moon', ''),
  ]
}

const plans = {}
export function prepare() {
  if (mission.plan) return
  const { to } = mission, win = plans[to]?.window || findWindow(Date.now(), to)
  if (!win) throw new Error('no window')
  const plan = (plans[to] ??= planFlight(win))
  mission.parts = script(plan.marks, to); mission.phases = PHASES(to); let s = 0
  for (const p of mission.parts) { p.s = s; s += p.dur }
  const call = Math.round(Math.hypot(...plan.moon(plan.marks.land)) / 299792.458 / 60)
  mission.parts.at(-1).text = plan.site.name + (to === 'mars' ? `. A call home takes ${call} min` : ', on real terrain')
  mission.total = s; mission.plan = plan; jump(0)
}
export function flyTo(to) { if (to === mission.to) return; resetWalk(); Object.assign(mission, { to, plan: null, playing: false, view: mission.view === 'map' ? 'auto' : mission.view, yaw: 0, pitch: 0, zoom: 1 }) }
export const partAt = (s) => { let p = mission.parts[0]; for (const x of mission.parts) if (x.s <= s + 1e-6) p = x; return p }
export function timeAt(s) { const p = partAt(s), f = Math.min(1, Math.max(0, (s - p.s) / p.dur)); return p.T0 + (p.T1 - p.T0) * (p.ease ? (p.ease > 1 ? f ** p.ease : 1 - (1 - f) ** (1 / p.ease)) : f) }
export function showAt(T) { const p = mission.parts.find((x) => T <= x.T1) || mission.parts.at(-1), f = Math.min(1, Math.max(0, (T - p.T0) / (p.T1 - p.T0))); return p.s + p.dur * (p.ease ? (p.ease > 1 ? f ** (1 / p.ease) : 1 - (1 - f) ** p.ease) : f) }
export function jump(s) { mission.s = Math.min(mission.total, Math.max(0, s)); mission.T = timeAt(mission.s); mission.seek++; if (walk.on) leaveWalk(); if (walk.been && mission.plan && mission.T < mission.plan.marks.land) resetWalk() }
export function advance(dt) {
  if (!mission.playing) return
  if (mission.real) { mission.T = Math.min(mission.T + dt, mission.parts.at(-1).T1); mission.s = showAt(mission.T) }
  else { mission.s = Math.min(mission.s + dt, mission.total); mission.T = timeAt(mission.s) }
  if (mission.s >= mission.total - 1e-3) mission.playing = false
}
export const rate = () => { if (mission.real) return 1; const a = timeAt(mission.s), p = partAt(mission.s), e = Math.min(mission.s + 0.05, p.s + p.dur - 1e-3), b = Math.max(p.s, e - 0.1); return (timeAt(e) - timeAt(b)) / Math.max(e - b, 1e-3) || a * 0 + 1 }
export function clock(T) {
  const s = Math.abs(T < 0 ? Math.ceil(-T) : Math.floor(T)), d = Math.floor(s / 86400), z = (n) => String(n).padStart(2, '0')
  return `T${T < 0 ? '−' : '+'}${d ? `${d}d ` : ''}${z(Math.floor(s / 3600) % 24)}:${z(Math.floor(s / 60) % 60)}:${z(s % 60)}`
}
