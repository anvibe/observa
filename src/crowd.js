// People watching the launch from the NASA Causeway, a real viewing place across the Banana River. Metres: -Z looks at the pad, +X is right.
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { RE, add, sub, mul, dot, cross, len, unit, enu } from './flight.js'

export const SHORE = { e: -1.03, n: -10.3, up: 0.0022 } // km from the pad
const clamp = (n, a, b) => Math.min(b, Math.max(a, n)), smooth = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x) }, DEG = 180 / Math.PI
export const EYE = 2.97 // a raised camera: heads sit just under the horizon

// How a camera operator frames it: a long lens over the heads at first, wider as the rocket climbs, then up and close on the rocket alone.
// elevation in degrees, distance in km
export function frameCrowd(elevation, distance) {
  const wide = clamp((elevation + 1) / 0.52, 5, 56), close = clamp((0.15 / Math.max(distance, 0.1)) * DEG * 14, 1.4, 56), k = smooth(Math.max((elevation - 34) / 12, (distance - 22) / 12))
  const fov = Math.exp(Math.log(wide) * (1 - k) + Math.log(close) * k), aim = Math.max(0.14 * fov * (1 - k) + elevation * k, elevation - 0.36 * fov * (1 - k))
  return { fov, aim, back: 1.75 / Math.tan((0.2 * wide) / DEG) }
}

// Where they stand, with axes towards the pad
export function shoreAt(plan, T) {
  const pad = plan.padAt(T), g = enu(unit(pad), plan.earthAxes(T)[1]), u = unit(add(add(pad, g.e, SHORE.e), g.n, SHORE.n)), site = mul(u, RE + SHORE.up), d = sub(pad, site), f = unit(add(d, u, -dot(d, u)))
  return { site, u, f, r: cross(f, u) }
}
// On the shore you hear what the engines did a while ago: sound covers a kilometre in three seconds.
// Both ends are taken at the moment the sound was made, because the Earth turns on meanwhile.
export function heard(plan, T) {
  let best = 0
  for (const at of [plan.shipAt, plan.boosterAt]) {
    let t = T; for (let i = 0; i < 8 && t !== null; i++) { const p = at(t); t = p ? T - Math.min(len(sub(p.r, shoreAt(plan, t).site)), 400) / 0.343 : null }
    const p = t === null || t < -3 ? null : at(t); if (p?.fire) best = Math.max(best, p.fire * Math.exp(-len(sub(p.r, plan.padAt(t))) / 14) * (at === plan.shipAt ? 0.75 : 0.4))
  }
  return best
}

const V = (a) => new THREE.Vector3(...a), UP = new THREE.Vector3(0, 1, 0)
const SKIN = ['#f0c8a4', '#e0ac82', '#c98d62', '#a56c45', '#7a4b30', '#57351f'], HAIR = ['#1c1512', '#3a2618', '#6b4526', '#a67c45', '#d0b07a', '#8d8a86']
const SHIRT = ['#e9e6df', '#27415f', '#b7402f', '#5c7f95', '#d9a441', '#41624a', '#2a2b2f', '#c98b9b', '#8fb3c4', '#7a3f4f', '#dedac9', '#d66f3c'], LEGS = ['#2d3b52', '#4a4f57', '#9c8a6b', '#6f7f8c', '#22242a', '#b9ad95']

function body(rnd, pose, at) {
  const pick = (list) => list[Math.floor(rnd() * list.length)], skin = pick(SKIN), hair = pick(HAIR), shirt = pick(SHIRT), trousers = pick(LEGS), shorts = rnd() < 0.5, long = rnd() < 0.4, cap = rnd() < 0.35, parts = [], screens = []
  const add = (g, color) => { const c = new THREE.Color(color), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) c.toArray(a, i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); g.deleteAttribute('uv'); parts.push(g.index ? g.toNonIndexed() : g) }
  const limb = (a, b, r, color, r2 = r) => { const p = V(a), q = V(b), d = q.clone().sub(p), l = d.length(); add(new THREE.CapsuleGeometry(1, l / r, 3, 9).scale(r, r, (r + r2) / 2).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, d.normalize())).translate(...p.add(q).multiplyScalar(0.5).toArray()), color) }
  const ball = (x, y, z, sx, sy, sz, color, seg = 12) => add(new THREE.SphereGeometry(1, seg, Math.ceil(seg * 0.75)).scale(sx, sy, sz).translate(x, y, z), color), box = (w, h, d, x, y, z, color) => add(new THREE.BoxGeometry(w, h, d).translate(x, y, z), color)
  const sit = pose === 'sit', drop = sit ? -0.46 : 0, lean = (rnd() - 0.5) * 0.06
  for (const s of [-1, 1]) {
    const hip = [s * 0.095, 0.9 + drop, 0], knee = sit ? [s * 0.13, 0.5, -0.42] : [s * 0.11, 0.5, -0.02 + lean * s], foot = sit ? [s * 0.13, 0.09, -0.5] : [s * 0.12, 0.09, 0.02]
    limb(hip, knee, 0.083, trousers); limb(knee, foot, 0.06, shorts ? skin : trousers); box(0.095, 0.075, 0.25, foot[0], 0.04, foot[2] - 0.05, rnd() < 0.5 ? '#e6e4df' : '#2c2d31')
  }
  ball(0, 0.95 + drop, 0, 0.17, 0.13, 0.125, trousers); ball(0, 1.12 + drop, 0.005, 0.16, 0.2, 0.115, shirt); ball(0, 1.32 + drop, 0.005, 0.2, 0.17, 0.12, shirt); ball(0, 1.44 + drop, 0, 0.13, 0.05, 0.08, shirt)
  const y = 1.63 + drop; limb([0, 1.45 + drop, 0], [0, 1.54 + drop, -0.01], 0.05, skin); ball(0, y, -0.01, 0.085, 0.115, 0.1, skin, 14); for (const s of [-1, 1]) ball(s * 0.086, y - 0.005, 0, 0.014, 0.03, 0.02, skin, 6)
  if (cap) { ball(0, y + 0.035, 0, 0.098, 0.095, 0.112, shirt === '#e9e6df' ? '#27415f' : pick(SHIRT), 14); box(0.13, 0.012, 0.1, 0, y + 0.045, -0.145, '#2a2b2f') } else ball(0, y + 0.026, 0.02, 0.099, 0.112, 0.104, hair, 14)
  if (long) ball(0, y - 0.09, 0.062, 0.088, 0.16, 0.05, hair)
  const arms = { // elbow and hand, right side positive
    phone: [[0.25, 1.28, -0.2], [0.06, 1.62, -0.36]], high: [[0.27, 1.55, -0.16], [0.05, 1.92, -0.24]], camera: [[0.25, 1.27, -0.16], [0.07, 1.57, -0.2]], tripod: [[0.26, 1.2, -0.1], [0.1, 1.42, -0.3]],
    down: [[0.26, 1.12, 0.03], [0.25, 0.86, -0.04]], hips: [[0.36, 1.15, 0.08], [0.17, 1.0, 0.0]], kid: [[0.28, 1.2, -0.12], [0.12, 1.38, -0.16]], sit: [[0.28, 1.12, -0.1], [0.17, 1.05, -0.32]],
  }
  for (const s of [-1, 1]) {
    let [e, h] = arms[pose] || arms.down
    if (pose === 'point') [e, h] = s > 0 ? [[0.34, 1.5, -0.2], [0.36, 1.74, -0.42]] : arms.hips; if (pose === 'shade') [e, h] = s > 0 ? [[0.34, 1.5, -0.1], [0.08, 1.69, -0.13]] : arms.down; if (pose === 'cheer') [e, h] = [[0.34, 1.6, -0.02], [0.3 + rnd() * 0.1, 1.92, -0.05]]
    const E = [e[0] * s, e[1] + drop, e[2]], H = [h[0] * s, h[1] + drop, h[2]], S = [s * 0.195, 1.385 + drop, 0], mid = E.map((v, i) => S[i] + (v - S[i]) * 0.62)
    limb(S, mid, 0.056, shirt); limb(mid, E, 0.043, skin); limb(E, H, 0.037, skin); ball(...H, 0.04, 0.045, 0.04, skin, 8)
  }
  if (pose === 'phone' || pose === 'high') { const [px, py, pz] = pose === 'phone' ? [0, 1.67, -0.39] : [0, 1.98, -0.26]; box(0.16, 0.08, 0.01, px, py, pz, '#15161a'); screens.push(new THREE.PlaneGeometry(0.145, 0.07).translate(px, py, pz + 0.008)) }
  if (pose === 'camera') { box(0.14, 0.1, 0.07, 0, 1.6, -0.19, '#1a1b1e'); limb([0, 1.6, -0.22], [0, 1.625, -0.42], 0.042, '#1a1b1e') }
  if (pose === 'tripod') { for (const a of [0.3, 2.4, 4.5]) limb([0, 1.4, -0.45], [Math.cos(a) * 0.42, 0.02, -0.45 + Math.sin(a) * 0.42], 0.014, '#2a2b2f'); box(0.15, 0.13, 0.12, 0, 1.52, -0.36, '#1a1b1e'); limb([0, 1.53, -0.42], [0, 1.575, -0.78], 0.052, '#e4e1da'); limb([0, 1.575, -0.8], [0, 1.585, -0.9], 0.068, '#1a1b1e') }
  if (sit) { const c = pick(['#2f5d7c', '#a83c2e', '#3f6b4c']); box(0.52, 0.03, 0.46, 0, 0.36, -0.12, c); add(new THREE.BoxGeometry(0.52, 0.5, 0.03).rotateX(-0.2).translate(0, 0.66, 0.16), c); for (const s of [-1, 1]) { limb([s * 0.27, 0.02, -0.34], [s * 0.27, 0.9, 0.2], 0.012, '#b9bbbd'); limb([s * 0.27, 0.02, 0.2], [s * 0.27, 0.56, -0.34], 0.012, '#b9bbbd') } }
  const place = new THREE.Matrix4().compose(new THREE.Vector3(at.x, at.y || 0, at.z), new THREE.Quaternion().setFromAxisAngle(UP, at.turn), new THREE.Vector3(at.size * at.wide, at.size, at.size * at.wide))
  return [mergeGeometries(parts).applyMatrix4(place), ...screens.map((g) => g.applyMatrix4(place))]
}
// Everybody is built twice, calm and with the arms up, and the difference is kept, so one number raises all arms
const UPPED = { phone: 'high', high: 'high', down: 'cheer', hips: 'cheer', shade: 'cheer', point: 'cheer', cheer: 'cheer' }
let born = 0
function person(rnd, pose, out, at) {
  const seed = 1 + (++born * 7919) % 99991, dice = () => { let s = seed; return () => ((s = (s * 16807) % 2147483647) / 2147483647) }
  const calm = body(dice(), pose, at), wild = body(dice(), UPPED[pose] || pose, at), eager = at.kid ? 1 : rnd() < 0.25 ? 0.5 : 0, phase = at.phase ?? rnd() * 6.28, hop = pose === 'sit' || pose === 'tripod' ? 0 : 0.55 + 0.45 * ((phase * 7) % 1)
  calm.forEach((g, i) => {
    const p = g.attributes.position, q = wild[i].attributes.position, who = new Float32Array(p.count * 3), rise = new Float32Array(p.count * 3)
    for (let j = 0; j < p.count; j++) { who.set([phase, eager, hop], j * 3); if (p.count === q.count) rise.set([q.getX(j) - p.getX(j), q.getY(j) - p.getY(j), q.getZ(j) - p.getZ(j)], j * 3) }
    g.setAttribute('who', new THREE.BufferAttribute(who, 3)); g.setAttribute('rise', new THREE.BufferAttribute(rise, 3)); (i ? out.screens : out.list).push(g)
  })
  return phase
}

function observaFlag() { // the app's own colours: ring, star and name on black
  const c = Object.assign(document.createElement('canvas'), { width: 1024, height: 540 }), x = c.getContext('2d'), t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8
  const draw = () => {
    x.fillStyle = '#101216'; x.fillRect(0, 0, 1024, 540); x.fillStyle = '#e8a552'; x.fillRect(0, 0, 1024, 14); x.fillRect(0, 526, 1024, 14)
    x.strokeStyle = '#f3f1ec'; x.lineWidth = 15; x.beginPath(); x.arc(512, 206, 98, 0, 7); x.stroke()
    const a = -Math.PI / 4, px = 512 + Math.cos(a) * 98, py = 206 + Math.sin(a) * 98; x.fillStyle = '#101216'; x.beginPath(); x.arc(px, py, 36, 0, 7); x.fill(); x.fillStyle = '#f3f1ec'; x.beginPath(); x.arc(px, py, 22, 0, 7); x.fill()
    const font = getComputedStyle(document.body).fontFamily; x.font = `500 112px ${font}`; x.textBaseline = 'middle'
    const word = [...'OBSERVA'], gap = 26, wide = word.reduce((n, l) => n + x.measureText(l).width, gap * (word.length - 1)); let at = 512 - wide / 2
    for (const l of word) { x.fillText(l, at, 428); at += x.measureText(l).width + gap }
    t.needsUpdate = true
  }
  draw(); document.fonts?.ready.then(draw); return t
}
function grass(rnd) {
  const c = Object.assign(document.createElement('canvas'), { width: 512, height: 512 }), x = c.getContext('2d'); x.fillStyle = '#6d7345'; x.fillRect(0, 0, 512, 512)
  for (let i = 0; i < 9000; i++) { x.fillStyle = `hsla(${58 + rnd() * 34} ${22 + rnd() * 22}% ${22 + rnd() * 30}% / .5)`; x.fillRect(rnd() * 512, rnd() * 512, 1 + rnd() * 2, 2 + rnd() * 7) }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(44, 26); t.anisotropy = 16; return t
}

// Engines seen from far away: too bright for the eye, so the light spills over
export function makeGlare() {
  const c = Object.assign(document.createElement('canvas'), { width: 128, height: 128 }), x = c.getContext('2d'), r = x.createRadialGradient(64, 64, 0, 64, 64, 64)
  for (const [at, color] of [[0, 'rgba(255,252,236,1)'], [0.1, 'rgba(255,240,190,.95)'], [0.24, 'rgba(255,190,96,.5)'], [0.5, 'rgba(255,150,60,.15)'], [1, 'rgba(255,130,40,0)']]) r.addColorStop(at, color)
  x.fillStyle = r; x.fillRect(0, 0, 128, 128); const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false, fog: false })); s.frustumCulled = false; s.renderOrder = 5; return s
}

// The evening of the landing: a giant screen at the water's edge, fireworks over the river, paper in the air
export const SCREEN = { w: 16, h: 9, y: 7.3, z: -21 }
function makeParty(rnd) {
  const g = new THREE.Group(), { w, h, y, z } = SCREEN, dark = new THREE.MeshStandardMaterial({ color: '#15171b', roughness: 0.7 }), add = (o) => { o.frustumCulled = false; g.add(o); return o }, box = (a, b, c, x, y2, z2) => new THREE.BoxGeometry(a, b, c).translate(x, y2, z2)
  add(new THREE.Mesh(mergeGeometries([box(w + 0.7, h + 0.7, 0.5, 0, y, z - 0.3), box(w + 0.7, 1.15, 0.5, 0, y - h / 2 - 0.85, z - 0.3), ...[-1, 1].flatMap((s) => [box(0.35, 16, 0.35, s * (w / 2 + 0.6), 4.6, z - 0.4), box(0.2, 16, 0.2, s * (w / 2 + 1.5), 4.6, z - 0.4), ...Array.from({ length: 9 }, (_, i) => box(1.1, 0.1, 0.12, s * (w / 2 + 1.05), i * 1.5 - 0.4, z - 0.4))])]), dark))
  const picture = { map: { value: null } }
  add(new THREE.Mesh(new THREE.PlaneGeometry(w, h).translate(0, y, z), new THREE.ShaderMaterial({ uniforms: picture, vertexShader: 'varying vec2 vU; void main() { vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'varying vec2 vU; uniform sampler2D map; void main() { gl_FragColor = vec4(min(texture2D(map, vU).rgb * 1.12 + .012, 1.), 1.); }' }))) // already in screen colours
  const c = Object.assign(document.createElement('canvas'), { width: 1600, height: 100 }), x = c.getContext('2d'), sign = new THREE.CanvasTexture(c); sign.colorSpace = THREE.SRGBColorSpace; sign.anisotropy = 8
  g.say = (text) => { if (g.said === text) return; g.said = text; x.fillStyle = '#0b0c0f'; x.fillRect(0, 0, 1600, 100); x.font = `500 50px ${getComputedStyle(document.body).fontFamily}`; x.textBaseline = 'middle'; x.fillStyle = '#e8a552'; x.beginPath(); x.arc(40, 50, 12, 0, 7); x.fill(); x.fillStyle = '#f3f1ec'; x.fillText(text, 72, 53); sign.needsUpdate = true }
  add(new THREE.Mesh(new THREE.PlaneGeometry(w, 1).translate(0, y - h / 2 - 0.8, z), new THREE.MeshBasicMaterial({ map: sign })))

  const time = { value: 0 }, since = { value: 0 }, tall = { value: 800 }, points = (n, fill, names, vertexShader, fragmentShader, blending) => {
    const q = new THREE.BufferGeometry(), a = new Float32Array(n * 4), b = new Float32Array(n * 4); for (let i = 0; i < n; i++) { const [p, r] = fill(i); a.set(p, i * 4); b.set(r, i * 4) }
    q.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); q.setAttribute(names[0], new THREE.BufferAttribute(a, 4)); q.setAttribute(names[1], new THREE.BufferAttribute(b, 4))
    return add(new THREE.Points(q, new THREE.ShaderMaterial({ uniforms: { uTime: time, uSince: since, uTall: tall }, vertexShader, fragmentShader, transparent: true, depthWrite: false, blending })))
  }
  // Each shell: rises, bursts, falls; a new round every five seconds
  const shells = Array.from({ length: 10 }, (_, i) => ({ x: (i % 2 ? 1 : -1) * (22 + rnd() * 34), y: 30 + rnd() * 16, z: -85 - rnd() * 40, at: i * 0.5 + rnd() * 0.3, tint: i % 4 }))
  points(10 * 170, (i) => { const s = shells[i % 10], u = rnd() * 2 - 1, a = rnd() * 6.28, r = Math.sqrt(1 - u * u), v = (0.75 + rnd() * 0.35) * 15; return [[s.x, s.y, s.z, s.at], [Math.cos(a) * r * v, u * v, Math.sin(a) * r * v, s.tint]] }, ['shell', 'fly'],
    `attribute vec4 shell, fly; uniform float uSince, uTall; varying vec3 vC; varying float vA;
    void main() { float round = floor(max(uSince - shell.w, 0.) / 5.), t = mod(uSince - shell.w, 5.), b = t - .9; vec3 p = shell.xyz; p.x += sin(round * 2.4 + shell.w * 9.) * 14. * min(round, 1.); vA = 0.;
      if (uSince > shell.w) { if (b < 0.) { p.y *= 1. - pow(-b / .9, 2.) * .95; p.x += fly.x * .006; p.y -= abs(fly.y) * .22; vA = .05; } else { p += fly.xyz * (1. - exp(-b * 1.5)); p.y -= b * b * 1.9; vA = exp(-b * 1.25) * (1. - smoothstep(2.4, 3.2, b)) * (b < 1. ? 1. : .55 + .45 * sin(b * 60. + fly.x * 9.)); } }
      vC = fly.w < .5 ? vec3(1., .66, .26) : fly.w < 1.5 ? vec3(1., .95, .86) : fly.w < 2.5 ? vec3(.45, .68, 1.) : vec3(1., .34, .26); vC = mix(vC, vec3(1.), (b < 0. ? 0. : exp(-b * 5.) * .7));
      vec4 w = modelViewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * w; gl_PointSize = clamp(uTall * (b < 0. ? .45 : 1.15) / -w.z, 1.5, 16.) * (vA > .003 ? 1. : 0.); }`,
    'varying vec3 vC; varying float vA; void main() { float d = length(gl_PointCoord - .5) * 2.; gl_FragColor = vec4(vC * vA * smoothstep(1., .1, d) * 2.4, 1.); }', THREE.AdditiveBlending)
  points(700, () => [[(rnd() - 0.5) * 34, rnd() * 11, 5 - rnd() * 24, rnd()], [0.7 + rnd() * 0.7, rnd() * 6.28, 2 + rnd() * 5, Math.floor(rnd() * 4)]], ['spot', 'spin'],
    `attribute vec4 spot, spin; uniform float uTime, uSince, uTall; varying vec3 vC;
    void main() { float fall = uSince * spin.x, h = 11. + spot.y - fall; vec3 p = vec3(spot.x + sin(uTime * 1.3 + spin.y) * .5, mod(h, 11.), spot.z + cos(uTime * 1.1 + spin.y) * .4); float on = step(0., uSince) * step(h, 11.);
      vC = (spin.w < .5 ? vec3(.91, .65, .32) : spin.w < 1.5 ? vec3(.95) : spin.w < 2.5 ? vec3(.72, .25, .18) : vec3(.3, .48, .7)) * (.35 + .65 * abs(sin(uTime * spin.z + spin.y)));
      vec4 w = modelViewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * w; gl_PointSize = on * clamp(uTall * .075 / max(-w.z, 1.), 0., 14.) * (.5 + .5 * abs(cos(uTime * spin.z * .8 + spin.y))); }`,
    'varying vec3 vC; void main() { gl_FragColor = vec4(vC, 1.); }', THREE.NormalBlending)
  g.update = (t, s) => { time.value = t % 1000; since.value = s }
  g.show = (texture, pixels) => { picture.map.value = texture; tall.value = pixels }
  g.flash = (s) => { let k = 0; if (s > 0) for (const q of shells) { const b = ((s - q.at) % 5) - 0.9; if (s > q.at && b > 0) k += Math.exp(-b * 4) } return k }
  return g
}

export function makeCrowd() {
  const g = new THREE.Group(), out = { list: [], screens: [] }; let s = 4242; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647)
  const std = (more) => new THREE.MeshStandardMaterial({ roughness: 0.95, ...more }), put = (geo, m, x = 0, y = 0, z = 0, cast = true) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = cast; o.receiveShadow = true; o.frustumCulled = false; g.add(o); return o }
  const poses = ['phone', 'phone', 'phone', 'high', 'high', 'camera', 'shade', 'down', 'down', 'hips', 'point', 'cheer'], taken = []
  const place = (x, z, pose) => { taken.push([x, z]); const turn = (rnd() - 0.5) * 0.5, size = 0.93 + rnd() * 0.12; return person(rnd, pose, out, { x, z, turn, size, wide: 0.95 + rnd() * 0.16 }) }
  for (const x of [-7.4, -2.6, 1.5, 3.4, 9.8, -13]) place(x, -0.6 - rnd(), 'tripod')
  for (const [x, z] of [[-4.6, 0.6], [-3.9, 0.7], [5.6, 0.5], [6.4, 0.8], [12, 0.3]]) place(x, z, 'sit')
  for (const x of [-0.6, 7.6, -9.6]) { const turn = 0, phase = place(x, 0.2, 'kid'); person(rnd, rnd() < 0.5 ? 'cheer' : 'point', out, { x, z: 0.24, y: 1.0, turn, size: 0.6, wide: 1.05, phase }) } // children on shoulders
  for (let i = 0; i < 900 && out.list.length < 104; i++) { const x = (rnd() - 0.5) * 62, z = -rnd() * 12.5 - 0.4; if (taken.every(([a, b]) => Math.hypot(x - a, (z - b) * 0.8) > 0.85)) { if (rnd() < 0.12) { taken.push([x, z]); person(rnd, rnd() < 0.5 ? 'down' : 'cheer', out, { x, z, turn: (rnd() - 0.5) * 0.5, size: 0.62 + rnd() * 0.15, wide: 1.1, kid: true }) } else place(x, z, poses[Math.floor(rnd() * poses.length)]) } }
  const time = { value: 0 }, joy = { value: 0 }, wild = { value: 0 }, folk = std({ vertexColors: true }), move = (sh) => {
    sh.uniforms.uTime = time; sh.uniforms.uJoy = joy; sh.uniforms.uWild = wild
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 who, rise; uniform float uTime, uJoy, uWild;').replace('#include <begin_vertex>', '#include <begin_vertex>\n  transformed += rise * smoothstep(0., 1., uWild * 1.5 - who.z * .5) * (.9 + .1 * sin(uTime * 7. + who.x * 3.));\n  transformed.x += sin(uTime * .9 + who.x) * .012 * position.y; transformed.z += sin(uTime * .7 + who.x * 2.) * .008 * position.y;\n  transformed.y += max(who.y * uJoy * .16, who.z * uWild * .34) * pow(abs(sin(uTime * (4.2 + uWild * who.z) + who.x)), 1.5);')
  }
  folk.onBeforeCompile = move; const people = put(mergeGeometries(out.list), folk); people.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }); people.customDepthMaterial.onBeforeCompile = move

  // What the phones show
  const shot = Object.assign(document.createElement('canvas'), { width: 64, height: 32 }), x2 = shot.getContext('2d'), sky = x2.createLinearGradient(0, 0, 0, 32); sky.addColorStop(0, '#4f86bd'); sky.addColorStop(0.75, '#c9dcea'); sky.addColorStop(0.8, '#3d5a66'); x2.fillStyle = sky; x2.fillRect(0, 0, 64, 32); x2.fillStyle = '#fff'; x2.fillRect(31, 12, 2, 8); x2.fillStyle = '#ffb04a'; x2.fillRect(30, 20, 4, 5)
  const map = new THREE.CanvasTexture(shot); map.colorSpace = THREE.SRGBColorSpace
  const glass = new THREE.MeshBasicMaterial({ map }); glass.onBeforeCompile = move; put(mergeGeometries(out.screens), glass, 0, 0, 0, false)

  put(new THREE.PlaneGeometry(320, 190).rotateX(-Math.PI / 2).translate(0, 0, 78), std({ map: grass(rnd) }), 0, 0, 0, false)
  const stone = new THREE.DodecahedronGeometry(0.6, 0), rocks = new THREE.InstancedMesh(stone, std({ color: '#8f8b82' }), 900), o = new THREE.Object3D(); rocks.castShadow = rocks.receiveShadow = true; rocks.frustumCulled = false
  for (let i = 0; i < 900; i++) { const d = rnd(); o.position.set((rnd() - 0.5) * 320, -0.15 - d * 2.1, -16.6 - d * 3.2); o.rotation.set(rnd() * 6, rnd() * 6, rnd() * 6); o.scale.set(0.6 + rnd(), 0.5 + rnd() * 0.6, 0.6 + rnd()); o.updateMatrix(); rocks.setMatrixAt(i, o.matrix) } g.add(rocks)
  // Tufts of grass and two cabbage palms
  const blade = new THREE.BufferGeometry(); blade.setAttribute('position', new THREE.Float32BufferAttribute(Array.from({ length: 7 }, (_, i) => { const a = i * 0.9, l = 0.07 + (i % 3) * 0.03; return [Math.cos(a) * 0.02 - 0.012, 0, Math.sin(a) * 0.02, Math.cos(a) * 0.02 + 0.012, 0, Math.sin(a) * 0.02, Math.cos(a) * l, 0.2 + (i % 4) * 0.05, Math.sin(a) * l] }).flat(), 3)); blade.computeVertexNormals()
  const tufts = new THREE.InstancedMesh(blade, std({ color: '#7d8350', side: THREE.DoubleSide }), 5000); tufts.frustumCulled = false; tufts.receiveShadow = true
  for (let i = 0; i < 5000; i++) { o.position.set((rnd() - 0.5) * 60, 0, rnd() * 22 - 16.5); o.rotation.set(0, rnd() * 6, 0); o.scale.setScalar(0.5 + rnd() * (o.position.z < -14 ? 2.4 : 0.8)); o.updateMatrix(); tufts.setMatrixAt(i, o.matrix) } g.add(tufts)
  for (const [x, z, h] of [[-15.5, -9, 8.5], [17, -7, 7.2], [-27, -4, 9.5]]) {
    put(new THREE.CylinderGeometry(0.17, 0.24, h, 12).translate(0, h / 2, 0), std({ color: '#7c6a55' }), x, 0, z); const fronds = []
    for (let i = 0; i < 30; i++) { const f = new THREE.PlaneGeometry(0.75, 2.5, 4, 6).translate(0, 1.25, 0), p = f.attributes.position; for (let j = 0; j < p.count; j++) { const t = p.getY(j) / 2.5; p.setXYZ(j, p.getX(j) * Math.sin(Math.min(1, t * 1.15 + 0.08) * 2.9) * 1.25, p.getY(j), -Math.abs(p.getX(j)) * 0.5 - t * t * 1.3) } f.rotateX(-0.15 - rnd() * 1.6).rotateY(i * 2.4).translate(0, h, 0); fronds.push(f) }
    const m = mergeGeometries(fronds); m.computeVertexNormals(); put(m, std({ color: '#5d6f3a', side: THREE.DoubleSide }), x, 0, z)
  }
  put(new THREE.CylinderGeometry(0.035, 0.05, 7.4, 12).translate(0, 3.7, 0), std({ color: '#d5d7d9', metalness: 0.6, roughness: 0.4 }), -5.4, 0, -3)
  const cloth = new THREE.PlaneGeometry(2.5, 1.32, 28, 10).translate(1.25, 0, 0), rest = cloth.attributes.position.array.slice(), flag = put(cloth, std({ map: observaFlag(), side: THREE.DoubleSide }), -5.36, 6.6, -3)

  const party = makeParty(rnd); party.visible = false; g.add(party); g.party = party
  g.update = (t, lift, since = null) => { // since: seconds since everybody went wild, below 0 while they still listen; null when there is no big screen
    party.visible = since !== null; wild.value = since === null ? 0 : smooth(since / 0.8); if (party.visible) party.update(t, since) // lift: seconds since the engines lit
    time.value = t % 1000; joy.value = since !== null ? 0 : smooth(lift / 4) * (1 - 0.7 * smooth((lift - 30) / 30))
    const p = flag.geometry.attributes.position; for (let i = 0; i < p.count; i++) { const x = rest[i * 3], f = x / 2.5; p.setXYZ(i, x * 0.96, rest[i * 3 + 1] - f * f * 0.28 + Math.sin(x * 2.4 - t * 4.4) * 0.03 * f, Math.sin(x * 2.9 - t * 5) * 0.17 * f + Math.sin(x * 5.3 - t * 7 + rest[i * 3 + 1]) * 0.04 * f) } p.needsUpdate = true; flag.geometry.computeVertexNormals()
  }
  return g
}
