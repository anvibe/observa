// A quiet generated drone, tuned a little differently for each body. No audio files.
let ctx, master, filter, voices = []
const RATIOS = [0.5, 1, 1.5, 2.005, 3.01]

function build() {
  ctx = new AudioContext()
  master = ctx.createGain(); master.gain.value = 0
  filter = ctx.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.value = 420; filter.Q.value = 0.6
  // Soft reverb from decaying noise
  const len = ctx.sampleRate * 5, ir = ctx.createBuffer(2, len, ctx.sampleRate)
  for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 3 }
  const verb = ctx.createConvolver(); verb.buffer = ir
  filter.connect(master); filter.connect(verb); verb.connect(master); master.connect(ctx.destination)
  voices = RATIOS.map((r, i) => {
    const o = ctx.createOscillator(), g = ctx.createGain(), lfo = ctx.createOscillator(), depth = ctx.createGain()
    o.type = i < 2 ? 'sine' : 'triangle'
    const level = 0.16 / (i + 1)
    g.gain.value = level; lfo.frequency.value = 0.03 + i * 0.017; depth.gain.value = level * 0.7
    lfo.connect(depth); depth.connect(g.gain); o.connect(g); g.connect(filter); o.start(); lfo.start()
    return { o, r }
  })
}
// Engine noise for the launch: filtered noise that follows the thrust
let roar
export function rumble(level) {
  if (!ctx) return
  if (!roar) {
    if (!level) return
    const n = ctx.sampleRate * 4, b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0), src = ctx.createBufferSource(), low = ctx.createBiquadFilter(); let y = 0
    for (let i = 0; i < n; i++) { y = y * 0.97 + (Math.random() * 2 - 1) * 0.16; d[i] = y }
    for (let i = 0; i < 4000; i++) d[i] = d[i] * (i / 4000) + d[n - 4000 + i] * (1 - i / 4000)
    src.buffer = b; src.loop = true; src.loopEnd = (n - 4000) / ctx.sampleRate; low.type = 'lowpass'; low.frequency.value = 260
    roar = ctx.createGain(); roar.gain.value = 0; src.connect(low); low.connect(roar); roar.connect(master); src.start()
  }
  roar.gain.setTargetAtTime(level * 1.5, ctx.currentTime, 0.15)
}
export function tune(note) {
  if (!ctx) return
  while (note > 115) note /= 2
  voices.forEach(({ o, r }) => o.frequency.setTargetAtTime(note * r, ctx.currentTime, 0.9))
}
export function setSound(on, note) {
  if (!ctx) { if (!on) return; build(); voices.forEach(({ o, r }) => { o.frequency.value = 90 * r }) }
  ctx.resume(); tune(note)
  master.gain.cancelScheduledValues(ctx.currentTime)
  master.gain.setTargetAtTime(on ? 0.5 : 0, ctx.currentTime, on ? 1.2 : 0.3)
}
