// The show: which part of the flight is on screen, how fast time runs, and from where we watch.
import { findWindow, planFlight } from './flight.js'

export const PHASES = [
  { id: 'launch', name: 'Launch' }, { id: 'return', name: 'Booster' }, { id: 'orbit', name: 'Orbit' }, { id: 'depart', name: 'Departure' },
  { id: 'cruise', name: 'Cruise' }, { id: 'moon', name: 'Moon orbit' }, { id: 'landing', name: 'Landing' },
]
export const VIEWS = [['auto', 'Director'], ['inside', 'Astronaut'], ['follow', 'Follow'], ['onboard', 'On board'], ['ground', 'Ground'], ['map', 'Map']]

export const mission = { plan: null, s: 0, T: -12, playing: false, real: false, view: 'auto', yaw: 0, pitch: 0, zoom: 1, total: 1, parts: [], seek: 0 }
if (typeof window !== 'undefined') window.__mission = mission

export function script(m) {
  const P = (T0, T1, dur, phase, shot, title, text, ease) => ({ T0, T1, dur, phase, shot, title, text, ease })
  return [
    P(-12, 13, 25, 'launch', 'pad', 'Liftoff', '33 engines lift 5,300 tonnes'),
    P(13, 42, 12, 'launch', 'low', 'Climbing', 'Leaning out over the Atlantic'),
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
    P(m.refuel + 420, m.depart - 15, 8, 'orbit', 'orbit', 'Waiting for the right moment', 'The burn has to begin on time to meet the Moon'),
    P(m.depart - 15, m.departed + 12, 19, 'depart', 'burn', 'Leaving Earth', 'A burn of just over four minutes'),
    P(m.departed + 12, m.departed + 60000, 17, 'cruise', 'leaving', 'Earth falls away', 'Slowing all the way, as gravity pulls back', 2.2),
    P(m.departed + 60000, m.brake - 16000, 15, 'cruise', 'map', `Coasting for ${Math.round((m.brake - m.departed) / 43200) / 2} days`, 'Aiming at where the Moon will be'),
    P(m.brake - 16000, m.brake - 50, 14, 'moon', 'arrive', 'The Moon ahead', 'Its gravity now pulls harder than Earth’s', 0.5),
    P(m.brake - 50, m.lunar + 25, 13, 'moon', 'burn', 'Braking', 'Without this burn it would fly past'),
    P(m.lunar + 25, m.descent - 25, 17, 'moon', 'orbit', 'Around the Moon', 'About 100 km above the craters'),
    P(m.descent - 25, m.final - 30, 25, 'landing', 'chase', 'Powered descent', 'Steered with the method Apollo used'),
    P(m.final - 30, m.final + 14, 16, 'landing', 'onboard', 'Final approach', 'Turning upright'),
    P(m.final + 14, m.land + 7, 42, 'landing', 'touchdown', 'Touchdown', 'Less than one metre per second at the end'),
    P(m.land + 7, m.land + 60, 26, 'landing', 'landed', 'On the Moon', ''),
  ]
}

export function prepare() {
  if (mission.plan) return
  const win = findWindow(Date.now())
  if (!win) throw new Error('no window')
  const plan = planFlight(win)
  mission.parts = script(plan.marks); let s = 0
  for (const p of mission.parts) { p.s = s; s += p.dur }
  mission.parts.at(-1).text = plan.site.name + ', on real terrain'
  mission.total = s; mission.plan = plan; jump(0)
}
export const partAt = (s) => { let p = mission.parts[0]; for (const x of mission.parts) if (x.s <= s + 1e-6) p = x; return p }
export function timeAt(s) { const p = partAt(s), f = Math.min(1, Math.max(0, (s - p.s) / p.dur)); return p.T0 + (p.T1 - p.T0) * (p.ease ? (p.ease > 1 ? f ** p.ease : 1 - (1 - f) ** (1 / p.ease)) : f) }
export function showAt(T) { const p = mission.parts.find((x) => T <= x.T1) || mission.parts.at(-1), f = Math.min(1, Math.max(0, (T - p.T0) / (p.T1 - p.T0))); return p.s + p.dur * (p.ease ? (p.ease > 1 ? f ** (1 / p.ease) : 1 - (1 - f) ** p.ease) : f) }
export function jump(s) { mission.s = Math.min(mission.total, Math.max(0, s)); mission.T = timeAt(mission.s); mission.seek++ }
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
