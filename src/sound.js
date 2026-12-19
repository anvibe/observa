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
