// Follows the show: speaks the lines with the browser's own voices, shows them as captions, and picks music and effects.
import { mission, partAt, showAt } from './mission.js'
import { commentary, moments, moodAt, speakFor } from './commentary.js'
import { walk } from './walk.js'
import { rover } from './rover.js'
import { soundOn, score, effect, radio, duck, loadClip, playClip } from './sound.js'

export const caption = { who: '', text: '', until: 0 }
const NAMES = { host: 'Live', control: 'Mission control', crew: 'Crew' }, TONE = { host: [1.1, 1.06], control: [1.04, 0.88], crew: [1.06, 1] }
const st = { plan: null, seek: -1, lines: [], fx: [], i: 0, j: 0, wait: null, after: null, quoted: false, busy: 0, now: null, was: false, foot: '' }
const speech = typeof window !== 'undefined' ? window.speechSynthesis : null, clock = () => performance.now() / 1000

// The best three different English voices this browser has
const NOVELTY = /albert|bad news|bahh|bells|boing|bubbles|cellos|good news|jester|organ|superstar|trinoids|whisper|wobble|zarvox|fred|junior|kathy|ralph|eddy|flo\b|grandma|grandpa|reed|rocko|sandy|shelley/i
export function cast(list) {
  const rank = (v) => (/natural|premium|enhanced|neural|siri/i.test(v.name) ? 6 : 0) + (/google/i.test(v.name) ? 4 : 0) + (/samantha|daniel|ava|evan|zoe|tom|allison|nathan|karen|moira|serena|aaron|nicky|alex|guy|aria|jenny/i.test(v.name) ? 3 : 0) + (/en[-_]US/i.test(v.lang) ? 1 : 0)
  const good = list.filter((v) => /^en/i.test(v.lang) && !NOVELTY.test(v.name)).sort((a, b) => rank(b) - rank(a)), seen = new Set(), all = good.filter((v) => { const n = v.name.replace(/\(.*/, '').trim(); return !seen.has(n) && seen.add(n) })
  return { host: all[0], control: all[1] || all[0], crew: all[2] || all[0] }
}
const ARMSTRONG = `${import.meta.env?.BASE_URL || './'}audio/armstrong-1969.mp3` // NASA, public domain
let live = null, clip = null
const short = (l) => !!l && l.text.length < 6 // the numbers of the countdown never wait for each other
function stop() { const was = live; live = null; clip?.stop(); clip = null; if (was || speech?.speaking) speech?.cancel(); st.busy = 0; st.now = null; duck(false); radio(false) }
function speak(line) {
  stop(); const len = speakFor(line.text); st.now = line; st.busy = clock() + len; Object.assign(caption, { who: line.name || NAMES[line.who], text: line.text, until: clock() + len + 1.1 })
  clip = line.clip ? playClip(line.clip, 1.5, () => { clip = null; st.busy = 0; st.now = null; duck(false) }) : null
  if (clip) { st.busy = clock() + clip.length + 0.5; caption.until = st.busy; duck(true); return }
  if (!soundOn() || !speech) return
  const voice = cast(speech.getVoices())[line.who]; if (!voice) return
  const u = new SpeechSynthesisUtterance(line.text.replace(/[[\]]/g, '')), loud = line.text.includes('!'); u.voice = voice; u.lang = voice.lang; u.rate = TONE[line.who][0] + (loud ? 0.05 : 0); u.pitch = TONE[line.who][1] + (loud ? 0.1 : 0)
  u.onend = u.onerror = () => { if (live !== u) return; live = null; st.busy = 0; st.now = null; duck(false); radio(false) }
  live = u; st.busy = clock() + len * 2; duck(true); if (line.who !== 'host') radio(true, line.text.length > 6); speech.speak(u)
}
// Safari only speaks later if something was said during a click
export function wakeVoice() { if (!speech) return; speech.getVoices(); const u = new SpeechSynthesisUtterance(' '); u.volume = 0; speech.speak(u) }
export function hush() { stop(); st.wait = st.after = null; caption.until = 0; score(null); st.plan = null }

// What the rover does, once for each landing
let heard = {}
function onRover() {
  if (rover.state === 'box' && !rover.bolts) heard = {}
  const r = rover, once = (id, sure, line, fx) => { if (!sure || heard[id]) return; heard[id] = true; if (fx) effect(...fx); if (line && !st.wait) st.wait = line }
  once('lid', r.state === 'opening' && r.t > 0.5, { who: 'crew', text: 'All four bolts are free. The box is opening!' }, ['clunk', 0.5])
  once('down', r.walls > 0.8, null, ['clang', 0.5])
  once('go', r.ride === 'on' && Math.abs(r.speed) > 1.5, { who: 'host', text: `And there it goes! We are driving on ${mission.to === 'mars' ? 'Mars' : 'the Moon'}!` })
  if (r.hit) { effect('clunk', 0.5); r.hit = 0 }
}

// On foot there is no timeline, so what you do sets the words
function onFoot() {
  const now = !walk.on ? '' : walk.flag === 'ground' ? 'flag' : walk.phase === 'free' ? 'free' : 'out', mars = mission.to === 'mars', goal = mars ? 'Mars' : 'the Moon'
  if (now === st.foot) return; const before = st.foot; st.foot = now; if (!now || (before === 'flag' && now === 'free')) return
  if (now === 'out') st.wait = { who: 'crew', text: 'Opening the door. Here I go.' }
  if (now === 'free') { st.wait = { who: 'crew', text: `My boots are on ${goal}!` }; effect('clap') }
  if (now === 'out' && before === '') st.quoted = walk.flag === 'ground'
  if (now === 'flag' && before) {
    if (st.quoted) st.wait = { who: 'host', text: 'The flag is up! What a day. What a view!' }
    else { st.wait = mars ? { who: 'crew', text: 'From the blue planet to the red one. Hello, Mars.' } : { who: 'crew', name: 'Neil Armstrong, 1969', clip: ARMSTRONG, text: 'That’s one small step for [a] man, one giant leap for mankind.' }; st.quoted = true; st.cut = !mars
      const call = Math.round(Math.hypot(...mission.plan.moon(mission.plan.marks.land)) / 299792.458 / 60); st.after = { who: 'host', wild: true, text: mars ? `${call} minutes later, the words reach home. The whole Earth is going crazy!` : 'Listen to that! The whole Earth is going crazy!' } }
  }
  if (now !== 'flag') { st.after = null; walk.show = null }
}

export function narrate() {
  const { plan, s, playing } = mission; if (!plan) return
  if (st.plan !== plan) { st.plan = plan; st.lines = commentary(plan, mission.parts, showAt); st.fx = moments(plan, showAt); st.seek = -1 }
  if (st.seek !== mission.seek) { st.seek = mission.seek; stop(); st.wait = st.after = null; caption.until = 0; const next = (l) => { const i = l.findIndex((x) => x.s >= s - 0.05); return i < 0 ? l.length : i }; st.i = next(st.lines); st.j = next(st.fx) }
  const over = s >= mission.total - 0.01
  if (st.was && !playing && !over) { const k = st.lines.indexOf(st.now || st.wait); if (k >= 0) st.i = k; stop(); st.wait = null; caption.until = 0 } // said again from the start when the flight goes on
  st.was = playing
  if (playing) {
    while (st.i < st.lines.length && st.lines[st.i].s <= s) { st.wait = st.lines[st.i++]; st.late = clock() + (short(st.wait) || short(st.now) ? 0 : 1.6) }
    while (st.j < st.fx.length && st.fx[st.j].s <= s) { const f = st.fx[st.j++]; if (!(f.near && mission.view === 'crowd')) effect(f.fx, mission.view === 'crowd' ? 1 : 0.5) }
  }
  if ((live || clip) && !soundOn()) stop()
  onFoot(); if (walk.on) onRover()
  if (walk.on && mission.to === 'moon') loadClip(ARMSTRONG)
  if (st.after && !st.wait && clock() > st.busy) { st.wait = st.after; st.after = null; walk.wild = clock(); walk.show = { cut: clock(), end: clock() + 12 }; effect('party', 1) } // the words are out: Earth goes wild
  if (walk.show && clock() > walk.show.end) walk.show = null
  if (st.wait && (clock() > st.busy || clock() > st.late)) {
    const l = st.wait; st.wait = null; speak(l)
    if (st.cut && l.clip) { st.cut = false; walk.show = { cut: clock() + (clip ? 3.9 : 2), end: Infinity } } // half of the sentence on the Moon, half among the people listening
  }
  score(playing || walk.on || over ? moodAt(plan, mission.T, partAt(s).phase, over) : 'still')
}
