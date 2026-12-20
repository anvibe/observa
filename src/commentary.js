// What is said during the flight, as on a live broadcast. Times are seconds of the show, not of the mission.
// host: the presenter, control: mission control, crew: on board.
export const speakFor = (text) => text.split(/\s+/).length / 2.7 + 0.35 // about how long a line takes to say

const COUNT = ['Ten', 'Nine', 'Eight', 'Seven', 'Six', 'Five', 'Four', 'Three', 'Two', 'One']
const HEIGHTS = [[500, 'Five hundred metres.'], [200, 'Two hundred metres.'], [100, 'One hundred metres.'], [50, 'Fifty metres.'], [20, 'Twenty metres.'], [10, 'Ten metres.']]
const size = (a) => Math.hypot(...a), from = (a, b) => a.map((v, i) => v - b[i])

export function commentary(plan, parts, showAt) {
  const m = plan.marks, mars = plan.to === 'mars', goal = mars ? 'Mars' : 'the Moon', lines = [], at = (T, more = 0) => showAt(T) + more, part = (title, more = 0) => parts.find((p) => p.title === title).s + more
  const say = (who) => (s, text) => lines.push({ s, who, text }), host = say('host'), control = say('control'), crew = say('crew')
  const days = Math.round((m.brake - m.departed) / (mars ? 86400 : 43200)) / (mars ? 1 : 2), call = Math.round(size(plan.moon(m.land)) / 299792.458 / 60)

  host(0.1, 'This is it.')
  COUNT.forEach((n, i) => control(at(-10 + i), n))
  host(at(0), `Liftoff! We have liftoff! Thirty-three engines, and we are on our way to ${goal}!`)
  control(at(6.4), 'The tower is clear.')
  host(at(8.6), 'Five thousand tonnes, climbing on a column of fire, out over the Atlantic.')
  control(part('Climbing', 2.8), 'All engines healthy.')
  host(part('From the shore', 0.3), 'Look at that crowd! On the shore, the roar is only just arriving.')
  control(part('Thickest air', 0.2), 'Coming up on Max Q.')
  control(Math.max(at(m.maxq), part('Thickest air', 2.6)), 'The air is pushing hardest right now.')
  crew(part('Thickest air', 6.8), 'It is shaking hard up here, but it flies beautifully!')
  host(part('Leaving the air behind', 1.2), 'Look at that sky. Blue, dark blue, and now black.')
  control(part('Separation', 1.2), 'Stand by for separation.')
  host(at(m.sep), 'Separation! The ship is on its own now, and its engines are burning bright.')
  crew(at(m.sep, 7), 'Goodbye, booster. Thanks for the lift!')
  host(part('Booster turns back', 0.3), 'And now the wild part. The booster turns around, and flies itself home.')
  host(part('Booster falling', 0.4), 'A steel tower as tall as a twenty-storey building, falling from the edge of space.')
  control(part('Booster falling', 7.4), 'Grid fins are steering. On course for the tower.')
  control(at(m.landburn), 'Landing burn!')
  host(at(m.landburn, 1.8), 'Thirteen engines light up, to stop a falling skyscraper.')
  host(part('The catch', 1), 'Come on. Come on. Gently now.')
  control(part('The catch', 6), 'Tower arms are ready.')
  host(part('The catch', 11), 'Slowly. Slowly.')
  host(at(m.catch), 'They caught it! The tower caught the booster! Unbelievable!')
  host(part('Reaching orbit', 0.4), 'Now eyes on the ship, racing to twenty-eight thousand kilometres an hour.')
  control(at(m.orbit), 'Engines off. We are in orbit.')
  crew(at(m.orbit, 3.6), 'We are floating. And the Earth, oh, it is beautiful.')
  host(part('Refuelling', 0.3), 'Time to fill the tanks. Two ships, high above the Earth, gently joining together.')
  control(at(m.refuel), 'Contact. Fuel is flowing.')
  control(part('Waiting for the right moment', 0.3), `Crew, are you go for ${goal}?`)
  crew(part('Waiting for the right moment', 3.9), 'We are go. Let’s do it!')
  control(at(m.depart), 'Ignition!')
  host(at(m.depart, 1.5), `This is the moment! We are leaving the Earth, and heading for ${goal}!`)
  crew(at(m.depart, 9.4), 'I can see the whole planet getting smaller.')
  control(at(m.departed), 'Engines off. Right on target.')
  host(part('Earth falls away', 3), 'There it goes. Everyone you have ever known, on one small blue ball.')
  crew(part('Earth falls away', 11), 'It is so quiet out here.')

  if (mars) {
    const cruise = parts.find((p) => p.title.includes('days around')).s
    host(cruise + 0.5, `${days} days around the Sun. There are no shortcuts to Mars.`)
    crew(cruise + 8, 'Weeks go by. At least the tomatoes are growing.')
    host(cruise + 15, 'Mars is moving too, so they aim at where it will be.')
    host(part('Between two worlds', 0.5), 'Out here, both worlds are only points of light.')
    crew(part('Between two worlds', 6), 'That bright one is home.')
    host(part('Mars ahead', 0.8), 'And there it is. Mars!')
    host(part('Mars ahead', 5), 'No stopping in orbit. They are going straight in.')
    crew(part('Mars ahead', 10.5), 'Strapped in. We are ready.')
    crew(part('Turning belly first', 0.5), 'Turning belly first. Heat shield forward.')
    host(part('Turning belly first', 5.2), `A message home takes ${call} minutes now. They are on their own.`)
    host(part('Through the air', 2), 'Here comes the fire!')
    crew(Math.max(at(m.hot), part('Through the air', 6)), 'It is bright orange outside the window!')
    host(part('Through the air', 17), 'The air itself is the brake. Hold on. Hold on!')
    host(part('Gliding', 0.5), 'They are through! And now the whole ship is flying like a glider.')
    crew(part('Gliding', 8.5), 'I can see the crater! That is our landing site!')
    host(part('Flip and burn', 0.4), 'Still far too fast. Get ready for the flip.')
    crew(at(m.descent), 'Engines on! Flipping!')
    host(at(m.descent, 2.4), 'From falling flat, to standing on its engines!')
    host(part('Final approach', 0.5), 'Nothing this heavy can land here on parachutes. It has to be the engines.')
    crew(part('Final approach', 9), 'Legs are out. Looking good.')
  } else {
    const cruise = parts.find((p) => p.title.startsWith('Coasting')).s
    host(cruise + 0.5, `${days} days of coasting now, through nothing but darkness.`)
    crew(cruise + 8, 'Earth behind us. The Moon ahead.')
    crew(part('The Moon ahead', 0.5), 'There it is. The Moon. It fills the window.')
    host(part('The Moon ahead', 6.5), 'From here on, its gravity is pulling them in.')
    control(part('Braking', 0.6), 'Stand by to brake.')
    host(at(m.brake, 0.2), 'Engines on! If this fails, they fly right past the Moon.')
    control(at(m.lunar), 'Burn complete. Welcome to lunar orbit.')
    host(part('Around the Moon', 2.4), 'One hundred kilometres below them, craters billions of years old.')
    crew(part('Around the Moon', 8.6), 'I could look at this forever.')
    control(part('Around the Moon', 13.2), 'You are go for landing.')
    host(at(m.descent), 'Here we go. Down to the Moon!')
    control(at(m.descent, 5.4), 'Engines are good. Speed is coming down.')
    crew(at(m.descent, 11.6), 'I can see the landing site!')
    host(at(m.descent, 17), 'No air. No parachutes. Only the engines can stop them.')
    control(part('Final approach', 1), 'Turning upright.')
    host(part('Final approach', 4.5), 'Every heart in mission control is racing right now.')
  }

  // Heights read out on the way down, at the moments the ship really passes them
  const down = part('Touchdown'), T0 = parts.find((p) => p.title === 'Touchdown').T0, calls = []
  const height = (T) => { const c = plan.moon(T); return (size(from(plan.shipAt(T).r, c)) - size(from(plan.siteAt(T), c))) * 1000 }
  for (const [h, text] of HEIGHTS) { if (height(T0) < h) continue; let T = T0; while (T < m.land && height(T) > h) T += 0.1; if (T < m.land - 2.2) calls.push({ s: at(T), who: 'crew', text }) }
  lines.push(...calls)
  // The presenter fills the longest pauses between them
  const stops = [down, ...calls.map((c) => c.s), at(m.land)], gaps = stops.slice(1).map((b, i) => ({ a: stops[i] + (i ? 1.8 : 0.3), b })).sort((x, y) => y.b - y.a - x.b + x.a)
  ;[`Almost there. The last stretch down to ${goal}.`, 'Gently. Gently. Nobody is breathing here.'].forEach((text, i) => { const g = gaps[i]; if (g && g.b - g.a > speakFor(text) + 0.4) host(g.a + (g.b - g.a - speakFor(text)) / 2, text) })
  crew(at(m.land), 'Contact! Engines off.')
  host(at(m.land, 2.2), mars ? 'We are on Mars! There are people on Mars!' : 'We are on the Moon! The ship has landed on the Moon!')
  if (mars) host(at(m.land, 8), `It takes ${call} minutes before the Earth even knows.`)
  host(at(m.land, mars ? 13.6 : 9.4), 'And now, somebody has to open that door.')
  return lines.sort((a, b) => a.s - b.s)
}

// Sounds that belong to a moment. near: only where you could hear it at once, so not from the far shore
export const moments = (plan, showAt) => { const m = plan.marks; return [
  { s: showAt(-3), fx: 'ignite', near: true }, { s: showAt(0.5), fx: 'cheer' }, { s: showAt(m.sep), fx: 'clunk', near: true }, { s: showAt(m.sep) + 0.8, fx: 'cheer' },
  { s: showAt(m.catch), fx: 'clang', near: true }, { s: showAt(m.catch) + 0.4, fx: 'cheer' }, { s: showAt(m.refuel), fx: 'clunk' }, { s: showAt(m.departed) + 2.4, fx: 'clap' }, { s: showAt(m.land) + 1.8, fx: 'cheer' },
].sort((a, b) => a.s - b.s) }

// Which music fits: hold, rise, wide, tense or home
export function moodAt(plan, T, phase, over) {
  const m = plan.marks; if (over || T > m.land) return 'home'
  if (T < -0.5) return 'hold'; if (phase === 'launch' || phase === 'depart' || phase === 'entry' && T > m.brake) return 'rise'
  if (phase === 'return') return T > m.catch ? 'home' : 'tense'
  return phase === 'landing' ? 'tense' : 'wide'
}
