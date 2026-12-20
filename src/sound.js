// All sound is generated here, apart from one historic recording: a quiet drone for each body, and music, engines and effects for the flight.
let ctx, master, filter, verb, drone, hall, voices = [], on = false, chosen = false, last = 90
const RATIOS = [0.5, 1, 1.5, 2.005, 3.01]

function build() {
  ctx = new AudioContext()
  master = ctx.createGain(); master.gain.value = 0
  filter = ctx.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.value = 420; filter.Q.value = 0.6
  // Soft reverb from decaying noise
  const len = ctx.sampleRate * 5, ir = ctx.createBuffer(2, len, ctx.sampleRate)
  for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 3 }
  verb = ctx.createConvolver(); verb.buffer = ir; drone = ctx.createGain()
  const limit = ctx.createDynamicsCompressor(); limit.threshold.value = -10; limit.ratio.value = 12; limit.attack.value = 0.004; limit.release.value = 0.2
  filter.connect(drone); drone.connect(master); drone.connect(verb); verb.connect(master); master.connect(limit); limit.connect(ctx.destination)
  hall = ctx.createGain(); hall.gain.value = 0.35; hall.connect(verb)
  voices = RATIOS.map((r, i) => {
    const o = ctx.createOscillator(), g = ctx.createGain(), lfo = ctx.createOscillator(), depth = ctx.createGain()
    o.type = i < 2 ? 'sine' : 'triangle'
    const level = 0.16 / (i + 1)
    g.gain.value = level; lfo.frequency.value = 0.03 + i * 0.017; depth.gain.value = level * 0.7
    lfo.connect(depth); depth.connect(g.gain); o.connect(g); g.connect(filter); o.start(); lfo.start()
    return { o, r }
  })
}
// Engine noise: a deep body, a roar that small speakers can play, and the crackle of a big rocket
let roar, noise
const gainOf = (v, to) => { const g = ctx.createGain(); g.gain.value = v; g.connect(to); return g }
function band(type, f, q = 0.7) { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; return b }
function loop(seconds, fill) {
  const n = Math.round(ctx.sampleRate * seconds), b = ctx.createBuffer(2, n, ctx.sampleRate), x = 4000
  for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); fill(d, n); for (let i = 0; i < x; i++) d[i] = d[i] * (i / x) + d[n - x + i] * (1 - i / x) }
  const s = ctx.createBufferSource(); s.buffer = b; s.loop = true; s.loopEnd = (n - x) / ctx.sampleRate; s.start(); return s
}
const white = () => (noise ??= (() => { const n = ctx.sampleRate * 3, b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0); for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1; return b })())
export function rumble(level) {
  if (!ctx) return
  if (!roar) {
    if (!level) return
    const brown = loop(5, (d, n) => { let y = 0; for (let i = 0; i < n; i++) { y = y * 0.98 + (Math.random() * 2 - 1) * 0.14; d[i] = y } })
    const snap = loop(7, (d, n) => { let e = 0, sign = 1; for (let i = 0; i < n; i++) { if (Math.random() < 34 / ctx.sampleRate) { e = 0.3 + Math.random() ** 3 * 0.9; sign = Math.random() < 0.5 ? -1 : 1 } e *= 0.9975; d[i] = e * (sign * 0.4 + Math.random() * 1.2 - 0.6) } })
    roar = { deep: gainOf(0, master), mid: gainOf(0, master), snap: gainOf(0, master) }
    const low = band('lowpass', 170), mid = band('bandpass', 420, 0.5), hi = band('bandpass', 1300, 0.4)
    brown.connect(low); low.connect(roar.deep); brown.connect(mid); mid.connect(roar.mid); snap.connect(hi); hi.connect(roar.snap)
  }
  if (voiceRoom) level *= 0.35
  const t = ctx.currentTime, flutter = 0.92 + 0.08 * Math.sin(t * 9) * Math.sin(t * 5.3)
  roar.deep.gain.setTargetAtTime(level * 1.5 * flutter, t, 0.15); roar.mid.gain.setTargetAtTime(level * 1.1 * flutter, t, 0.2); roar.snap.gain.setTargetAtTime(level * level * 0.8, t, 0.25)
}

// The rover's electric motors, heard through the seat
let motors = null
export function motor(speed, push = 0) {
  if (!ctx) return
  if (!motors) { if (!speed) return; const out = gainOf(0, master), lp = band('lowpass', 700); lp.connect(out); motors = { out, lp, all: [[1, 'sawtooth'], [1.503, 'triangle'], [4, 'sine']].map(([k, type], i) => { const o = ctx.createOscillator(); o.type = type; o.connect(gainOf([0.3, 0.4, 0.12][i], lp)); o.start(); return { o, k } }) } }
  const t = ctx.currentTime, v = Math.min(1, Math.abs(speed) / 9); for (const { o, k } of motors.all) o.frequency.setTargetAtTime((46 + v * 118) * k, t, 0.08)
  motors.lp.frequency.setTargetAtTime(300 + v * 900, t, 0.1); motors.out.gain.setTargetAtTime(speed && on ? (0.05 + v * 0.1 + push * 0.03) * (voiceRoom ? 0.45 : 1) : 0, t, 0.12)
}

// Music: written note by note a moment ahead, so that it can change with the flight
const hz = (n) => 440 * 2 ** ((n - 69) / 12)
const MOODS = { // bpm, loudness, chords (root, third, fifth from a bass note)
  still: { bpm: 52, level: 0.3, chords: [[50, 57, 62, 65], [46, 53, 62, 65]] },
  hold: { bpm: 100, level: 0.42, chords: [[38, 50, 57, 62]], pulse: 1, tick: 1 },
  rise: { bpm: 126, level: 0.46, chords: [[50, 57, 62, 65], [46, 58, 62, 65], [41, 57, 60, 65], [48, 55, 60, 64]], run: 1, drum: 1 },
  tense: { bpm: 108, level: 0.4, chords: [[50, 57, 62, 64], [50, 56, 62, 65], [46, 53, 58, 62], [45, 52, 57, 61]], pulse: 1, run: 0.6 },
  wide: { bpm: 62, level: 0.5, chords: [[41, 57, 60, 67], [46, 58, 62, 69], [50, 57, 65, 69], [48, 55, 64, 67]], bell: 1 },
  home: { bpm: 76, level: 0.55, chords: [[41, 57, 60, 65], [48, 55, 60, 64], [46, 58, 62, 65], [41, 57, 65, 69]], bell: 1, warm: 1 },
}
let band2 = null
function note(type, f, t, len, level, { attack = 0.01, cut = 1800, to = band2.out, wet = 0.5, detune = 0 } = {}) {
  const o = ctx.createOscillator(), g = ctx.createGain(), lp = band('lowpass', cut); o.type = type; o.frequency.value = f; o.detune.value = detune
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(level, t + attack); g.gain.setTargetAtTime(0, t + Math.max(attack, len * 0.6), len * 0.22)
  o.connect(lp); lp.connect(g); g.connect(to); if (wet) { const w = gainOf(wet, hall); band2.sends.push([w, t + len * 2]); g.connect(w) } o.start(t); o.stop(t + len * 2)
}
function thump(t, level, f = 92) {
  const o = ctx.createOscillator(), g = gainOf(0, band2.out); o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(38, t + 0.22); g.gain.setValueAtTime(level, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.5); o.connect(g); o.start(t); o.stop(t + 0.55)
}
export function score(mood) {
  if (!ctx) return
  const t = ctx.currentTime
  if (!band2) { if (!mood) return; band2 = { mood: null, next: 0, step: 0, sends: [] }; band2.duck = gainOf(1, master); band2.out = gainOf(0, band2.duck) }
  if (mood !== band2.mood) { band2.mood = mood; drone.gain.setTargetAtTime(mood ? 0 : 1, t, 1); band2.out.gain.setTargetAtTime(mood ? MOODS[mood].level : 0, t, mood ? 0.8 : 0.3); band2.step = 0; band2.next = Math.max(band2.next, t + 0.05) }
  if (!mood || !on) return
  const M = MOODS[mood], beat = 60 / M.bpm / 2; if (band2.next < t - 0.5) band2.next = t + 0.05 // the tab slept
  band2.sends = band2.sends.filter(([w, end]) => end > t || w.disconnect())
  while (band2.next < t + 0.18) { // half beats, eight to a bar
    const at = band2.next, i = band2.step % 8, bar = Math.floor(band2.step / 8), c = M.chords[bar % M.chords.length], slow = beat * 8
    if (i === 0) { for (const [k, n] of c.entries()) for (const d of [-6, 6]) note(M.warm || mood === 'rise' ? 'sawtooth' : 'triangle', hz(n), at, slow * 1.15, k ? 0.05 : 0.09, { attack: Math.min(slow * 0.35, 1.2), cut: M.warm ? 1100 : mood === 'rise' ? 900 : 1400, detune: d, wet: 0.8 }); note('sine', hz(c[0] - (c[0] > 45 ? 12 : 0)), at, slow, 0.2, { attack: 0.05, wet: 0 }) }
    if (M.run) { const n = c[[1, 2, 3, 2, 1, 3, 2, 3][i]] + 12; note('sawtooth', hz(n), at, beat * 1.1, 0.075 * M.run * (i % 4 ? 0.75 : 1), { cut: 1500, wet: 0.35 }); if (!(i % 2)) note('triangle', hz(c[0]), at, beat * 1.5, 0.16 * M.run, { cut: 600, wet: 0 }) }
    if (M.pulse && (i === 0 || i === 4 || (M.tick && i % 2 === 0))) { thump(at, i ? 0.3 : 0.5, 70); if (i === 0) thump(at + beat * 0.7, 0.22, 64) }
    if (M.drum) { if (i === 0 || i === 3 || i === 6) thump(at, i ? 0.5 : 0.8); if (bar % 4 === 3 && i > 3) thump(at, 0.25 + i * 0.05, 130) }
    if (M.bell && (i * 5 + bar * 3) % 7 < 2) { const n = c[1 + ((i + bar) % 3)] + 24; note('sine', hz(n), at, 2.4, 0.055, { attack: 0.006, cut: 6000, wet: 1 }); note('sine', hz(n) * 2.76, at, 0.5, 0.01, { attack: 0.004, cut: 9000, wet: 0.6 }) }
    band2.next += beat; band2.step++
  }
}
// Music steps back while somebody speaks
export function duck(down) { if (ctx && band2) band2.duck.gain.setTargetAtTime(down ? 0.5 : 1, ctx.currentTime, down ? 0.12 : 0.5); voiceRoom = down }
let voiceRoom = false, hiss = null
// The hiss and beep of a radio line
export function radio(open, beep) {
  if (!ctx) return
  if (!hiss) { if (!open) return; const s = ctx.createBufferSource(), b = band('bandpass', 2100, 0.7); s.buffer = white(); s.loop = true; hiss = gainOf(0, master); s.connect(b); b.connect(hiss); s.start() }
  const t = ctx.currentTime; hiss.gain.setTargetAtTime(open && on ? 0.028 : 0, t, 0.04)
  if (open && beep && on) { const o = ctx.createOscillator(), g = gainOf(0, master); o.frequency.value = 2525; g.gain.setValueAtTime(0.035, t); g.gain.setValueAtTime(0, t + 0.13); o.connect(g); o.start(t); o.stop(t + 0.15) }
}
function burst(t, len, f, q, level, type = 'bandpass') {
  const s = ctx.createBufferSource(), b = band(type, f, q), g = gainOf(0, master); s.buffer = white(); g.gain.setValueAtTime(level, t); g.gain.exponentialRampToValueAtTime(0.0008, t + len); s.connect(b); b.connect(g); g.connect(hall); s.start(t, Math.random() * 2, len + 0.05)
}
function people(t, seconds, level, voices) { // many single hand claps, and whoops that slide up and down
  for (let i = 0, n = seconds * 60; i < n; i++) { const x = Math.random() ** 1.4; burst(t + x * seconds, 0.035, 900 + Math.random() * 1500, 1.4, level * 0.22 * (1 - x * 0.75) * (0.4 + Math.random())) }
  for (let i = 0; i < voices; i++) {
    const at = t + Math.random() ** 1.6 * seconds * 0.6, len = 0.5 + Math.random() * 0.9, f = 240 + Math.random() * 330, o = ctx.createOscillator(), g = gainOf(0, hall), v = band('bandpass', 850 + Math.random() * 700, 1.6); o.type = 'sawtooth'
    o.frequency.setValueAtTime(f, at); o.frequency.linearRampToValueAtTime(f * 1.45, at + len * 0.35); o.frequency.linearRampToValueAtTime(f * 0.9, at + len); g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(level * 0.09, at + 0.08); g.gain.linearRampToValueAtTime(0, at + len); o.connect(v); v.connect(g); g.connect(master); o.start(at); o.stop(at + len)
  }
}
export function effect(name, level = 0.5) {
  if (!ctx || !on) return; const t = ctx.currentTime + 0.02
  if (name === 'cheer') people(t, 6, level, 26)
  if (name === 'party') { // thousands of people, and fireworks over the water
    people(t, 10, level * 0.8, 60)
    for (const [f, a] of [[700, 0.2], [1500, 0.1]]) { const s = ctx.createBufferSource(), b = band('bandpass', f, 0.6), g = gainOf(0, master); s.buffer = white(); s.loop = true; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(a * level, t + 0.5); g.gain.setTargetAtTime(a * level * 0.5, t + 3, 2); g.gain.setTargetAtTime(0, t + 8, 1.4); s.connect(b); b.connect(g); g.connect(hall); s.start(t); s.stop(t + 14) }
    for (let i = 0; i < 18; i++) { const at = t + 1.1 + i * 0.5 + Math.random() * 0.25; burst(at, 1.1, 130, 0.6, 0.8 * level, 'lowpass'); burst(at + 0.3, 0.7, 3200, 0.8, 0.035 * level) }
  }
  if (name === 'free' || name === 'miss') { const good = name === 'free', g = gainOf(0, hall); g.connect(master); g.gain.setValueAtTime(good ? 0.12 : 0.07, t); g.gain.exponentialRampToValueAtTime(0.0005, t + (good ? 0.7 : 0.25)); for (const f of good ? [523 * 2 ** (level * 4 / 12), 1046 * 2 ** (level * 4 / 12)] : [150, 158]) { const o = ctx.createOscillator(); o.type = good ? 'sine' : 'triangle'; o.frequency.value = f; o.connect(g); o.start(t); o.stop(t + 0.8) } if (good) burst(t, 0.12, 700, 1.5, 0.6) }
  if (name === 'clap') people(t, 4, level * 0.8, 4)
  if (name === 'ignite') { burst(t, 2.6, 220, 0.5, 1.4, 'lowpass'); burst(t, 0.7, 1200, 0.5, 0.35) }
  if (name === 'clunk') { burst(t, 0.5, 160, 0.8, 1.3, 'lowpass'); burst(t, 0.09, 900, 2, 0.5) }
  if (name === 'clang') { burst(t, 0.9, 190, 0.8, 1.3, 'lowpass'); for (const [f, a] of [[311, 0.09], [523, 0.06], [847, 0.045], [1290, 0.03]]) { const o = ctx.createOscillator(), g = gainOf(0, hall); g.connect(master); o.frequency.value = f; g.gain.setValueAtTime(a, t); g.gain.exponentialRampToValueAtTime(0.0005, t + 1.8); o.connect(g); o.start(t); o.stop(t + 1.9) } }
}
export function tune(note) {
  if (!ctx) return
  while (note > 115) note /= 2
  voices.forEach(({ o, r }) => o.frequency.setTargetAtTime(note * r, ctx.currentTime, 0.9))
}
// A recording: fetched ahead of time, then played through the same mixer. play returns a way to stop it, or null when it is not there
const clips = {}
export function loadClip(url) { if (ctx && !clips[url]) { clips[url] = {}; fetch(url).then((r) => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer() }).then((b) => ctx.decodeAudioData(b)).then((b) => { clips[url].sound = b }).catch(() => { delete clips[url] }) } }
export function playClip(url, level, done) {
  const b = on && clips[url]?.sound; if (!b) return null
  const s = ctx.createBufferSource(); s.buffer = b; s.connect(gainOf(level, master)); s.onended = done; s.start()
  return { length: b.duration, stop: () => { s.onended = null; s.stop() } }
}
export const soundOn = () => on
export function setSound(yes, note = last) {
  if (!ctx) { if (!yes) return; build(); voices.forEach(({ o, r }) => { o.frequency.value = 90 * r }) }
  on = yes; last = note; ctx.resume(); tune(note)
  master.gain.cancelScheduledValues(ctx.currentTime)
  master.gain.setTargetAtTime(on ? 0.5 : 0, ctx.currentTime, on ? 0.4 : 0.1)
}
export function chooseSound(yes, note) { chosen = true; setSound(yes, note) } // the sound button: from now on only this decides
export function flightSound() { if (chosen || on) return false; setSound(true); return true } // a launch is never silent by itself
