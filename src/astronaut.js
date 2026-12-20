// The astronaut, the crew lift and the flag. Metres; the astronaut faces +Z with its feet at the origin.
import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'
import { walk, stones, PLANT, DOOR, FEET, DECK } from './walk.js'
import { rover, cleared, placeRover } from './rover.js'
import { makeBox, makeBuggy, makeTracks } from './buggy.js'

const clamp = (n, a, b) => Math.min(b, Math.max(a, n)), smooth = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x) }
const std = (color, roughness = 0.85, metalness = 0, more) => new THREE.MeshStandardMaterial({ color, roughness, metalness, ...more })
const put = (to, geo, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; o.frustumCulled = false; to.add(o); return o }
const block = (w, h, d, r = 0.03) => new RoundedBoxGeometry(w, h, d, 4, Math.min(r, w / 2.1, h / 2.1, d / 2.1))
const limb = (to, r, len, m) => put(to, new THREE.CapsuleGeometry(r, len, 6, 20), m, 0, -len / 2, 0)
const joint = (to, x, y, z) => { const g = new THREE.Group(); g.position.set(x, y, z); to.add(g); return g }
const cuff = (to, r, y, m, t = 0.014) => put(to, new THREE.TorusGeometry(r, t, 10, 28).rotateX(Math.PI / 2), m, 0, y, 0)

function makeAstronaut() {
  const g = new THREE.Group(), body = joint(g, 0, 0, 0), hips = joint(body, 0, 0.92, 0), chest = joint(hips, 0, 0, 0)
  const suit = std('#dcdad4', 0.92), seam = std('#8f9297', 0.7, 0.2), dark = std('#2a2c30', 0.7, 0.1), glass = std('#b98a3c', 0.1, 1), amber = std('#e5a84b', 0.7)
  put(hips, block(0.39, 0.25, 0.3, 0.11), suit, 0, 0.02, 0); cuff(hips, 0.185, 0.14, seam)
  put(chest, block(0.5, 0.6, 0.36, 0.15), suit, 0, 0.36, 0); put(chest, block(0.27, 0.17, 0.1, 0.02), seam, 0, 0.33, 0.2)
  for (const x of [-0.07, 0, 0.07]) put(chest, block(0.035, 0.035, 0.03, 0.006), x ? dark : amber, x, 0.36, 0.25)
  put(chest, block(0.5, 0.74, 0.25, 0.06), suit, 0, 0.42, -0.27); put(chest, block(0.4, 0.16, 0.02, 0.008), dark, 0, 0.55, -0.4); put(chest, block(0.4, 0.03, 0.02, 0.008), amber, 0, 0.4, -0.4) // backpack
  for (const s of [-1, 1]) { put(chest, block(0.05, 0.5, 0.03, 0.01), seam, s * 0.16, 0.42, 0.185); const hose = new THREE.CatmullRomCurve3([[0.1, 0.28, 0.24], [0.24, 0.2, 0.2], [0.29, 0.24, 0], [0.22, 0.28, -0.2]].map(([x, y, z]) => new THREE.Vector3(x * s, y, z))); put(chest, new THREE.TubeGeometry(hose, 20, 0.018, 8), dark) }
  const head = joint(chest, 0, 0.82, 0.01)
  cuff(head, 0.135, -0.14, seam, 0.026); put(head, new THREE.SphereGeometry(0.175, 40, 28), suit)
  put(head, new THREE.SphereGeometry(0.18, 48, 28, -1.2 - Math.PI / 2 + Math.PI, 2.4, 0.85, 1.12), glass); for (const s of [-1, 1]) put(head, block(0.04, 0.09, 0.1, 0.015), seam, s * 0.175, 0.03, 0)
  const arms = [-1, 1].map((s) => {
    const a = joint(chest, s * 0.285, 0.53, 0); put(a, new THREE.SphereGeometry(0.1, 24, 16), suit); limb(a, 0.078, 0.27, suit); cuff(a, 0.08, -0.12, s < 0 ? amber : seam)
    const b = joint(a, 0, -0.29, 0); limb(b, 0.066, 0.22, suit); cuff(b, 0.068, -0.22, seam, 0.016); put(b, block(0.1, 0.13, 0.085, 0.035), dark, 0, -0.31, 0); put(b, block(0.035, 0.08, 0.04, 0.015), dark, -s * 0.055, -0.3, 0.025); return { a, b, s }
  })
  const legs = [-1, 1].map((s) => {
    const a = joint(hips, s * 0.115, -0.02, 0); limb(a, 0.112, 0.34, suit); cuff(a, 0.112, -0.2, s < 0 ? amber : seam)
    const b = joint(a, 0, -0.4, 0); limb(b, 0.096, 0.3, suit); put(b, block(0.12, 0.13, 0.05, 0.02), seam, 0, 0, 0.1); put(b, block(0.165, 0.13, 0.31, 0.045), suit, 0, -0.415, 0.045); put(b, block(0.175, 0.04, 0.33, 0.015), dark, 0, -0.48, 0.045); return { a, b, s }
  })
  g.mats = [suit, seam, dark, glass, amber]

  const at = { lean: 0, crouch: 0 }
  g.pose = (dt, time, calm) => {
    const { pace, stride, planting: P } = walk, moon = walk.light, A = clamp(pace * 0.2, 0, 0.62) * (pace > 0 ? 1 : 0), k = 1 - Math.exp(-dt * 12), to = (o, v) => { o.rotation.x += (v - o.rotation.x) * k }, air = walk.air
    const work = P ? smooth(P / 0.6) * smooth((PLANT - P) / 0.7) : 0, hit = P > 0.6 && P < 2.1 ? Math.abs(Math.sin((P - 0.6) * Math.PI * 2)) : 0
    const lean = clamp(pace * 0.035, 0, 0.16) + (walk.phase === 'free' ? 0.03 : 0) + work * 0.2 + (air ? 0.08 : 0)
    at.lean += (lean - at.lean) * k; at.crouch += (work * (0.2 + hit * 0.12) - at.crouch) * k
    legs.forEach(({ a, b, s }) => { const q = stride + (s < 0 ? Math.PI : 0), bend = at.crouch * 2.1; to(a, air ? -0.35 + s * 0.16 : -Math.sin(q) * A - bend); to(b, air ? 0.75 : 0.05 + A * 1.5 * Math.max(0, Math.cos(q)) + bend * 2) })
    const sit = rover.ride ? smooth(rover.sit) : 0, holding = walk.flag === 'hand' && !sit
    if (sit) legs.forEach(({ a, b, s }) => { a.rotation.x = -1.45 * sit; b.rotation.x = 1.4 * sit; a.rotation.z = s * 0.06 * sit })
    else legs.forEach(({ a }) => { a.rotation.z = 0 })
    arms.forEach(({ a, b, s }) => {
      const q = stride + (s < 0 ? Math.PI : 0), grip = holding && s < 0; let x = air ? -0.5 : Math.sin(q) * A * 0.75 - 0.08, y = air ? -0.7 : -0.32 - A * 0.6, z = s * (air ? 0.6 : 0.17)
      if (grip) { x = -0.5; y = -1.05; z = -0.12 }
      if (work) { x += (-1.15 + hit * 0.28 - x) * work; y += (-0.5 - y) * work; z += (s * -0.22 - z) * work }
      if (sit) { const stick = s !== rover.side; x = stick ? -0.62 : -0.5; y = stick ? -0.78 : -0.7; z = s * (stick ? 0.02 : 0.1) } // the hand on the middle side holds the stick
      to(a, x); to(b, y); a.rotation.z += (z - a.rotation.z) * k
    })
    const sway = calm ? 0 : Math.sin(time * 1.3) * 0.004, hop = pace * (moon ? 0.045 : 0.02) * Math.cos(stride) ** 2
    body.position.y = air ? 0.02 : hop - (1 - Math.cos(A)) * 0.78 * Math.sin(stride) ** 2 - (1 - Math.cos(at.crouch * 2.1)) * 0.8 + sway
    chest.rotation.x = at.lean; chest.rotation.y = Math.sin(stride) * A * 0.18; head.rotation.x = -at.lean * 0.7 + work * 0.3; head.rotation.y = calm || pace ? 0 : Math.sin(time * 0.37) * 0.25
  }
  return g
}

function flagCloth(back) { // the amber band sits at the pole on both sides
  const c = Object.assign(document.createElement('canvas'), { width: 960, height: 600 }), x = c.getContext('2d')
  x.fillStyle = '#e3dfd5'; x.fillRect(0, 0, 960, 600); x.fillStyle = '#e09a35'; x.fillRect(back ? 890 : 0, 0, 70, 600); x.translate(back ? -70 : 0, 0)
  x.strokeStyle = x.fillStyle = '#16171a'; x.lineWidth = 11; x.beginPath(); x.arc(505, 255, 118, 0, 7); x.stroke(); x.beginPath(); x.arc(598, 168, 34, 0, 7); x.fill()
  x.font = "500 62px 'Figtree Variable', sans-serif"; x.textAlign = 'center'; x.letterSpacing = '22px'; x.fillText('OBSERVA', 526, 488)
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t
}

function makeFlag() {
  const g = new THREE.Group(), metal = std('#c9ccd0', 0.35, 0.8), W = 1.5, H = 0.94, map = flagCloth(false), back = flagCloth(true); back.wrapS = THREE.RepeatWrapping; back.repeat.x = -1
  put(g, new THREE.CylinderGeometry(0.016, 0.016, 2.75, 14).translate(0, 1.0, 0), metal); put(g, new THREE.SphereGeometry(0.028, 16, 12), metal, 0, 2.38, 0)
  const rod = put(g, new THREE.CylinderGeometry(0.009, 0.009, W, 8).rotateZ(Math.PI / 2).translate(W / 2, 0, 0), metal, 0, 2.33, 0)
  const geo = new THREE.PlaneGeometry(W, H, 36, 20).translate(W / 2, -H / 2, 0), from = geo.attributes.position.array.slice(), cloth = new THREE.Group(); cloth.position.y = 2.32; g.add(cloth)
  // +Z sees the pole on its left; from behind, the picture is mirrored back so the name reads on both sides
  const a = put(cloth, geo, std('#fff', 0.95, 0, { map, emissive: '#fff', emissiveMap: map, emissiveIntensity: 0.1, side: THREE.FrontSide })), b = put(cloth, geo, std('#fff', 0.95, 0, { map: back, emissive: '#fff', emissiveMap: back, emissiveIntensity: 0.1, side: THREE.BackSide })); b.castShadow = false; a.material.shadowSide = THREE.DoubleSide
  g.wave = (open, swing, time, wind) => {
    const p = geo.attributes.position
    for (let i = 0; i < p.count; i++) {
      const x = from[i * 3] / W, y = -from[i * 3 + 1] / H, free = 0.12 + 0.88 * y
      const fold = Math.sin(x * 34) * 0.035 * (1 - open), crease = (Math.sin(x * 11 + y * 2.2) * 0.022 + Math.sin(x * 23 - y * 5) * 0.008) * open
      p.setXYZ(i, x * W * (0.07 + 0.93 * open), from[i * 3 + 1] - crease * 0.4, fold + crease * free + (swing * x * y * 0.5 + (wind ? Math.sin(x * 7 - time * 3.1 + y) * 0.03 * x * wind : 0)) * open)
    }
    p.needsUpdate = true; geo.computeVertexNormals(); rod.scale.x = 0.07 + 0.93 * open
  }
  return g
}

const CARRY = 0.42, BAR = CARRY + 2.41 + 0.45 // the flag is held this far off the floor; the bar over the lift stays clear of the top of its pole

// A floor with rails on two cables, let down from a beam over the door. Part of the ship, so it uses the ship's own axes; the door faces -X.
export function makeLift(m) {
  const g = new THREE.Group(), car = new THREE.Group(), floor = std('#6f7378', 0.7, 0.4), rail = std('#e0a040', 0.6, 0.2), X = -5.95
  put(g, block(3.4, 0.26, 0.3, 0.05), m.dark, -5.55, 27.5, -0.95); put(g, block(3.4, 0.26, 0.3, 0.05), m.dark, -5.55, 27.5, 0.95); put(g, block(0.3, 0.2, 2.1, 0.04), m.grey, X, 27.5, 0)
  put(car, block(2.1, DECK, 2.2, 0.03), floor, 0, -DECK / 2, 0)
  for (const z of [-1.05, 1.05]) { for (const y of [0.55, 1.08]) put(car, new THREE.CylinderGeometry(0.026, 0.026, 2.05, 10).rotateZ(Math.PI / 2), rail, 0, y, z); for (const x of [-1, 0, 1]) put(car, new THREE.CylinderGeometry(0.024, 0.024, 1.1, 10), rail, x, 0.54, z); put(car, new THREE.CylinderGeometry(0.035, 0.035, BAR + 0.05, 10), m.grey, 0, (BAR - 0.05) / 2, z) }
  put(car, new THREE.CylinderGeometry(0.035, 0.035, 2.1, 10).rotateX(Math.PI / 2), m.grey, 0, BAR, 0); car.position.x = X; g.add(car)
  const ropes = [-0.75, 0.75].map((z) => put(g, new THREE.CylinderGeometry(0.014, 0.014, 1, 6).translate(0, -0.5, 0), m.dark, X, 27.4, z))
  g.set = (high) => { const y = high - FEET; car.position.y = y; for (const r of ropes) r.scale.y = Math.max(0.01, 27.4 - y - BAR) }
  g.set(DOOR + FEET); return g
}

const printVertex = /* glsl */ `varying vec2 vP; void main() { vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.); }`
const printFragment = /* glsl */ `varying vec2 vP; uniform vec3 uTint;
void main() { // a boot sole: two rounded pads with ridges
  vec2 p = vP; float toe = length((p - vec2(0., .055)) / vec2(.085, .115)), heel = length((p - vec2(0., -.10)) / vec2(.068, .078)), d = min(toe, heel);
  float in1 = smoothstep(1.02, .9, d), rim = smoothstep(1.3, 1.04, d) * (1. - in1), bars = smoothstep(-.2, .5, sin(p.y * 250.));
  float a = in1 * (.34 + .3 * bars) ; gl_FragColor = vec4(mix(uTint, vec3(0.), step(.01, in1)), max(a, rim * .16));
  #include <colorspace_fragment>
}`

// Everything that stands on the ground around the ship
export function makeSurface(mars, ground) {
  const g = new THREE.Group(), man = makeAstronaut(), flag = makeFlag(), box = makeBox(), buggy = makeBuggy(), tracks = makeTracks(mars, ground), rocks = stones(mars), o = new THREE.Object3D(), turn = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2); let swept = null; g.add(man, flag, box, buggy, tracks)
  const raw = new THREE.IcosahedronGeometry(1, 4); raw.deleteAttribute('normal'); raw.deleteAttribute('uv'); const shape = mergeVertices(raw), p = shape.attributes.position, v = new THREE.Vector3()
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const n = 0.86 + 0.2 * Math.sin(v.x * 3.1 + v.y * 2.3) * Math.cos(v.z * 2.7 + v.x) + 0.09 * Math.sin(v.y * 7 + v.z * 6); p.setXYZ(i, v.x * n, v.y * n, v.z * n) } shape.computeVertexNormals()
  const heap = new THREE.InstancedMesh(shape, std('#fff', 1), rocks.length), tint = new THREE.Color(mars ? '#a5836a' : '#77746d'), c = new THREE.Color(); heap.castShadow = heap.receiveShadow = true; heap.frustumCulled = false
  rocks.forEach((r, i) => { o.position.set(r.x, ground(r.x, r.z) + r.size * 0.12, r.z); o.rotation.set(0, r.turn, 0); o.scale.set(r.size, r.size * r.flat, r.size * (0.75 + r.flat * 0.4)); o.updateMatrix(); heap.setMatrixAt(i, o.matrix); heap.setColorAt(i, c.copy(tint).multiplyScalar(r.tone)) }); g.add(heap)
  const MAX = 900, soles = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.3, 0.46).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ vertexShader: printVertex, fragmentShader: printFragment, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8, uniforms: { uTint: { value: new THREE.Color(mars ? '#c98d62' : '#a5a29a') } } }), MAX); soles.count = 0; soles.frustumCulled = false; g.add(soles)
  // Grains kicked up by each step fall back in clean arcs
  const N = 620, grain = new THREE.InstancedMesh(new THREE.TetrahedronGeometry(0.013), std(mars ? '#b5805a' : '#8d8a83', 1), N), fly = Array.from({ length: N }, () => ({ t: 9 })); let next = 0, drawn = null; grain.frustumCulled = false; g.add(grain)
  const up = new THREE.Vector3(0, 1, 0), n = new THREE.Vector3(), q = new THREE.Quaternion(), hand = new THREE.Vector3()
  g.man = man; g.flag = flag; g.rocks = rocks; g.grains = fly
  g.update = (dt, time, grav, calm) => {
    const w = walk; man.visible = w.been; flag.visible = w.been && (w.flag === 'ground' || !!w.planting || (w.flag === 'hand' && w.view !== 'inside') || (w.flag === 'ship' && w.view !== 'inside'))
    soles.visible = grain.visible = box.visible = buggy.visible = tracks.visible = w.been; walk.light = !mars
    if (!w.been) return
    if (swept !== w.out) { // make room for the box
      swept = w.out; const zero = new THREE.Matrix4().makeScale(0, 0, 0); rocks.forEach((r, i) => { if (cleared(w.out, r.x, r.z, r.size)) heap.setMatrixAt(i, zero) }); heap.instanceMatrix.needsUpdate = true
    }
    placeRover(w.out); const b = rover.home; box.position.set(b.x, ground(b.x, b.z), b.z); box.rotation.y = b.heading; box.update(); buggy.update(dt, calm); tracks.update()
    const hide = w.on && w.view === 'inside'; for (const m of man.mats) if (m.colorWrite === hide) { m.colorWrite = m.depthWrite = !hide } // from inside the helmet only the shadow is left
    man.position.set(w.x, w.y, w.z); if (rover.ride === 'on') man.quaternion.copy(buggy.q); else man.rotation.set(0, w.heading, 0); man.pose(dt, time, calm)
    // The flag: carried rolled up, pushed into the ground, then opened
    const a = w.heading, side = -0.36, held = (x, y, z) => hand.set(w.x + Math.cos(a) * x + Math.sin(a) * z, w.y + y, w.z - Math.sin(a) * x + Math.cos(a) * z)
    if (rover.ride && w.flag === 'hand') { // it flies from the back of the rover
      flag.quaternion.copy(buggy.q); flag.position.set(-0.4 * rover.side, 0.72, -1.3).applyQuaternion(buggy.q).add(buggy.position); flag.quaternion.multiply(turn); flag.wave(smooth(rover.sit), calm ? 0 : Math.sin(time * 5) * Math.min(1, Math.abs(rover.speed) / 8) * 0.5, time, mars && !calm ? 1 : 0)
    } else if (w.spot) {
      const P = w.flag === 'ground' ? PLANT : w.planting, f = smooth(P / 0.6), push = clamp((P - 0.6) / 1.5, 0, 1), stepDown = (Math.floor(push * 3) + smooth((push * 3) % 1)) / 3, open = smooth((P - 2.1) / 1.1), since = w.flag === 'ground' ? w.t - w.planted + 0.3 : 0
      held(side, CARRY, 0.3); flag.position.lerpVectors(hand, v.set(w.spot.x, w.spot.y + CARRY * (1 - Math.min(1, stepDown)), w.spot.z), f); flag.rotation.set(0, w.spot.heading + Math.PI * f, w.flag === 'ground' ? 0 : Math.sin(P * 19) * 0.012 * (push > 0 && push < 1 ? 1 : 0))
      flag.wave(open, calm || since > 14 ? 0 : Math.sin((P + since) * 3.2) * Math.exp(-since * 0.34), time, mars && !calm ? 1 : 0)
    } else { held(side, CARRY, 0.3); flag.position.copy(hand); flag.rotation.set(0.05, a, 0); flag.wave(0, 0, time, 0) }
    // Footprints
    const last = w.prints.at(-1); if (last !== drawn) { drawn = last; soles.count = w.prints.length
      w.prints.forEach((s, i) => { const e = 0.3; n.set(ground(s.x - e, s.z) - ground(s.x + e, s.z), 2 * e, ground(s.x, s.z - e) - ground(s.x, s.z + e)).normalize(); o.position.set(s.x, s.y + 0.006, s.z); o.scale.setScalar(1); o.quaternion.setFromUnitVectors(up, n).multiply(q.setFromAxisAngle(up, s.heading)); o.updateMatrix(); soles.setMatrixAt(i, o.matrix) }); soles.instanceMatrix.needsUpdate = true }
    for (const s of w.kicks) for (let i = 0; i < 9; i++) { const b = s.heading + (Math.random() - 0.5) * (s.spray ? 0.7 : 1.6), sp = (0.2 + Math.random() * 0.5) * (0.5 + (s.spray ? s.spray * 0.4 : w.pace * 0.25)); fly[next++ % N] = { t: 0, x: s.x, y: s.y, z: s.z, vx: Math.sin(b) * sp + Math.sin(s.heading) * w.pace * 0.2, vz: Math.cos(b) * sp + Math.cos(s.heading) * w.pace * 0.2, vy: (0.25 + Math.random() * 0.55) * (s.spray ? 1 + s.spray * 0.17 : 1), s: 0.4 + Math.random() } }
    fly.forEach((d, i) => { d.t += dt; const y = d.t < 9 ? d.vy * d.t - (grav * d.t * d.t) / 2 : -1; o.scale.setScalar(y > -0.005 ? d.s : 0); o.position.set(d.x + d.vx * d.t || 0, (d.y || 0) + y, d.z + d.vz * d.t || 0); o.rotation.set(d.t * 5, i, 0); o.updateMatrix(); grain.setMatrixAt(i, o.matrix) }); grain.instanceMatrix.needsUpdate = true
  }
  return g
}
