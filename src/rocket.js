// Models, built from simple shapes. Units are metres, +Y is the nose.
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { plumeVertex, plumeFragment, heatVertex, heatFragment } from './space.js'

const V = (x, y, z) => new THREE.Vector3(x, y, z)
const cyl = (r1, r2, h, y = 0, seg = 64, open = false) => new THREE.CylinderGeometry(r1, r2, h, seg, 1, open).translate(0, y + h / 2, 0)
const box = (w, h, d, x = 0, y = 0, z = 0) => new THREE.BoxGeometry(w, h, d).translate(x, y, z)
const beam = (a, b, w) => { const d = b.clone().sub(a), g = new THREE.BoxGeometry(w, d.length(), w); return g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d.normalize())).translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2) }
const around = (g, n, r, y = 0, turn = 0) => Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2 + turn; return g.clone().rotateY(-a).translate(Math.cos(a) * r, y, Math.sin(a) * r) })
const join = (list, mat) => { const m = new THREE.Mesh(mergeGeometries(list.map((g) => g.index ? g.toNonIndexed() : g)), mat); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; return m }

// Welded steel rings: faint seams and uneven polish
function skin(rows, base, spread) {
  const c = Object.assign(document.createElement('canvas'), { width: 512, height: 1024 }), x = c.getContext('2d'); let seed = 7
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
  for (let i = 0; i < rows; i++) {
    const y = (i / rows) * 1024, h = 1024 / rows; x.fillStyle = `hsl(0 0% ${base + (rnd() - 0.5) * spread}%)`; x.fillRect(0, y, 512, h + 1)
    for (let k = 0; k < 26; k++) { x.fillStyle = `hsla(0 0% ${rnd() > 0.5 ? 100 : 0}% / ${rnd() * 0.05})`; x.fillRect(rnd() * 512, y, 4 + rnd() * 50, h) }
    x.fillStyle = 'rgba(0,0,0,.28)'; x.fillRect(0, y, 512, 1.2); x.fillStyle = 'rgba(0,0,0,.14)'; x.fillRect(rnd() * 512, y, 1, h)
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.wrapS = THREE.RepeatWrapping
  return t
}
const MAT = () => ({
  steel: new THREE.MeshStandardMaterial({ color: '#d4d7da', metalness: 0.94, roughness: 0.34, map: skin(39, 78, 14) }),
  white: new THREE.MeshStandardMaterial({ color: '#f2f2ef', metalness: 0.15, roughness: 0.55, map: skin(27, 90, 5) }),
  dark: new THREE.MeshStandardMaterial({ color: '#23252a', metalness: 0.6, roughness: 0.5 }),
  tile: new THREE.MeshStandardMaterial({ color: '#17181b', metalness: 0.1, roughness: 0.82, side: THREE.DoubleSide }),
  solar: new THREE.MeshStandardMaterial({ color: '#0d1426', metalness: 0.7, roughness: 0.25 }),
  grey: new THREE.MeshStandardMaterial({ color: '#8b9096', metalness: 0.5, roughness: 0.55 }),
  bell: new THREE.MeshStandardMaterial({ color: '#5b5653', metalness: 0.9, roughness: 0.4, side: THREE.DoubleSide }),
})

function bells(rings, size, mat) {
  const pts = [[0.28, 1], [0.24, 0.82], [0.42, 0.55], [0.6, 0.25], [0.66, 0]].map(([r, y]) => new THREE.Vector2(r * size, (y - 1) * size * 1.6))
  const g = new THREE.LatheGeometry(pts, 18), list = []
  for (const [n, r, k = 1, t = 0] of rings) list.push(...(n === 1 ? [g.clone()] : around(g.clone().scale(k, k, k), n, r, 0, t)))
  return join(list, mat)
}

export class Plume extends THREE.Group {
  constructor(radius) {
    super(); this.radius = radius
    const g = new THREE.CylinderGeometry(1, 1, 1, 40, 48, true); g.attributes.uv.array.forEach((v, i, a) => { if (i % 2) a[i] = 1 - v })
    this.parts = [0, 1].map((core) => {
      const m = new THREE.ShaderMaterial({ vertexShader: plumeVertex, fragmentShader: plumeFragment, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
        uniforms: { uLen: { value: 1 }, uStart: { value: 1 }, uSpread: { value: 0 }, uTime: { value: 0 }, uFire: { value: 0 }, uAir: { value: 1 }, uCore: { value: core } } })
      const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.renderOrder = 5; this.add(o); return o
    })
  }
  set(fire, share, altKm, time) { // share: how many of the engines burn
    this.visible = fire > 0.01; if (!this.visible) return
    const air = Math.exp(-Math.max(altKm, 0) / 11), r = this.radius * Math.sqrt(0.25 + 0.75 * share), open = 1 - air
    this.parts.forEach((o, core) => { const u = o.material.uniforms
      u.uAir.value = air; u.uFire.value = Math.min(1, 0.35 + fire * 0.65) * (core ? 1 : 0.75); u.uTime.value = time % 100
      u.uStart.value = r * (core ? 0.86 : 1); u.uLen.value = (core ? 0.5 : 1) * r * (24 + 14 * open) * (0.55 + 0.45 * fire); u.uSpread.value = core ? 0.015 + 0.09 * open : 0.02 + 0.36 * open * open })
  }
}

// The crew door: a real hole in the hull on the -X side, four of the 64 hull facets wide, with an airlock behind it
const SILL = 22.8, HEAD = 25.8, GAP = Math.PI / 8, HALF = 4.5 * Math.sin(GAP / 2)
// The white part of the hull, from 14 to 34 m, with or without the hole
function hull(open) {
  if (!open) return [cyl(4.5, 4.5, 20, 14, 64, true)]
  const ring = (a, b, seg, from, arc) => {
    const g = new THREE.CylinderGeometry(4.5, 4.5, b - a, seg, 1, true, from, arc).translate(0, (a + b) / 2, 0), uv = g.attributes.uv, y = g.attributes.position
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (from + uv.getX(i) * arc) / (Math.PI * 2), (y.getY(i) - 14) / 20); return g // the seams run on past the hole
  }
  return [ring(14, SILL, 64, 0, Math.PI * 2), ring(HEAD, 34, 64, 0, Math.PI * 2), ring(SILL, HEAD, 60, -Math.PI / 2 + GAP / 2, Math.PI * 2 - GAP)]
}
// A plate bent round the hull: inner radius, thickness, angles from the middle of the door, heights
function plate(r, t, a0, a1, y0, y1) {
  const g = new THREE.BoxGeometry(t, y1 - y0, 1, 1, 1, 12), p = g.attributes.position
  for (let i = 0; i < p.count; i++) { const R = r + t / 2 - p.getX(i), a = a0 + (p.getZ(i) + 0.5) * (a1 - a0); p.setXYZ(i, -Math.cos(a) * R, p.getY(i) + (y0 + y1) / 2, Math.sin(a) * R) }
  g.computeVertexNormals(); return g
}
function airlock(m) {
  const g = new THREE.Group(), back = -1.5, front = -4.46, tall = HEAD - SILL, mid = (SILL + HEAD) / 2, glow = new THREE.MeshBasicMaterial({ color: '#ffe9c4' })
  // Walls with the light of the lamps painted in: brightest near the ceiling, darker in the corners
  const room = new THREE.BoxGeometry(back - front, tall, HALF * 2, 12, 12, 8).translate((front + back) / 2, mid, 0), p = room.attributes.position, n = room.attributes.normal, c = new Float32Array(p.count * 3), wall = new THREE.Color('#cfc6b6'), deck = new THREE.Color('#6f6a62'), k = new THREE.Color()
  for (let i = 0; i < p.count; i++) {
    const h = (p.getY(i) - SILL) / tall, side = Math.abs(p.getZ(i)) / HALF, deep = (p.getX(i) - front) / (back - front), floor = Math.abs(n.getY(i)) > 0.5 && h < 0.5, end = Math.abs(n.getX(i)) > 0.5
    k.copy(floor ? deck : wall).multiplyScalar((0.26 + 0.6 * h) * (floor ? 1.9 - 0.7 * side : 1) * (end ? 1 - 0.35 * side ** 4 : 0.82) * (0.8 + 0.2 * Math.sin(Math.PI * Math.min(1, Math.max(0, deep))))).toArray(c, i * 3)
  }
  room.setAttribute('color', new THREE.BufferAttribute(c, 3))
  const faces = [...room.index.array]; room.setIndex(faces.filter((_, i) => { const t = i - (i % 3); return ![0, 1, 2].every((j) => p.getX(faces[t + j]) < front + 1e-3) })); room.clearGroups() // no wall on the side of the door
  g.add(new THREE.Mesh(room, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })))
  const bar = (r, h, x, y, z, flat) => { const q = new THREE.CylinderGeometry(r, r, h, 10); if (flat) q.rotateZ(Math.PI / 2); return q.translate(x, y, z) }
  g.add(join([-1, 1].map((z) => box(2.2, 0.04, 0.09, -3, HEAD - 0.03, z * 0.55)), glow))
  g.add(join([...[-1, 1].flatMap((z) => [bar(0.022, 1.9, -2.9, SILL + 1.15, z * (HALF - 0.08), true), bar(0.016, 0.08, -3.75, SILL + 1.15, z * (HALF - 0.04)), box(0.5, 0.75, 0.1, -2.1, SILL + 1.95, z * (HALF - 0.05))]), box(0.05, 1.95, 1.0, back - 0.02, SILL + 1.1, 0)], m.grey))
  g.add(join([box(0.07, 0.34, 0.34, back - 0.02, SILL + 1.55, 0), box(0.09, 0.05, 0.3, back - 0.02, SILL + 1.05, 0.2)], m.dark))
  g.add(join([box(0.5, 0.06, HALF * 2, -4.62, SILL - 0.03, 0)], m.grey)) // a step across to the lift
  // The golden inner door: two halves that slide into the walls
  const gold = new THREE.MeshStandardMaterial({ color: '#c2934f', metalness: 0.35, roughness: 0.5, emissive: '#6b4a22', emissiveIntensity: 0.75 }), trim = new THREE.MeshStandardMaterial({ color: '#5c4122', metalness: 0.3, roughness: 0.6, emissive: '#2c1d0d' }), X = -4.06
  g.leaves = [-1, 1].map((s) => {
    const leaf = new THREE.Group(), z = (s * HALF) / 2; leaf.side = s
    leaf.add(join([box(0.07, tall, HALF - 0.004, X, mid, z)], gold), join([...[0.14, 1, 2, 2.86].map((y) => box(0.1, 0.035, HALF - 0.06, X, SILL + y, z)), box(0.1, tall, 0.03, X, mid, s * 0.02), box(0.11, 0.5, 0.05, X, SILL + 1.25, s * 0.14)], trim), join([box(0.1, 0.42, 0.2, X, SILL + 1.85, s * 0.45)], m.dark), join([box(0.104, 0.36, 0.14, X, SILL + 1.85, s * 0.45)], glow))
    g.add(leaf); return leaf
  })
  g.traverse((o) => { if (o.isMesh && o.material === glow) o.castShadow = o.receiveShadow = false })
  g.set = (k) => { for (const l of g.leaves) l.position.z = l.side * k * (HALF + 0.02) }
  return g
}

export function makeShip(m, kind = 'moon') { // moon, mars or tanker
  const g = new THREE.Group(), nose = [], lands = kind !== 'tanker'
  for (let i = 0; i <= 30; i++) { const t = i / 30; nose.push(new THREE.Vector2(4.5 * Math.sqrt(Math.max(0, 1 - t ** 1.9)), 34 + t * 18)) }
  g.add(join([cyl(4.5, 4.5, 12, 2)], m.steel), join([...hull(lands), new THREE.LatheGeometry(nose, 64)], m.white))
  g.add(join([cyl(4.53, 4.53, 0.5, 2, 64, true), cyl(4.54, 4.54, 0.35, 14, 64, true), cyl(4.53, 4.53, 0.25, 34, 64, true)], m.dark))
  // Solar band, windows and the door the crew lift comes out of
  const panel = new THREE.CylinderGeometry(4.57, 4.57, 4.6, 5, 1, true, 0, 0.42).translate(0, 30.2, 0)
  g.add(join(Array.from({ length: 12 }, (_, i) => panel.clone().rotateY((i / 12) * Math.PI * 2)), m.solar))
  if (kind === 'mars') { // black tiles on the side that meets the air (+X), and four flaps to steer with
    const shell = nose.map((p) => new THREE.Vector2(p.x + 0.09, p.y + 0.05)), flap = (pts, t) => { const s = new THREE.Shape(pts.map(([z, y]) => new THREE.Vector2(z, y))); return new THREE.ExtrudeGeometry(s, { depth: t, bevelEnabled: false }).translate(0, 0, -t / 2).rotateY(-Math.PI / 2) }
    const aft = [[4.1, 3], [8.6, 3.4], [8.6, 8.5], [4.1, 15]], fore = [[3.2, 38.5], [6.6, 38.8], [6.4, 42], [2.6, 46.5]], both = (p, t) => [flap(p, t), flap(p.map(([z, y]) => [-z, y]).reverse(), t)]
    g.add(join([new THREE.CylinderGeometry(4.6, 4.6, 32, 48, 1, true, 0, Math.PI).translate(0, 18, 0), new THREE.LatheGeometry(shell, 48, 0, Math.PI), ...both(aft, 0.5).map((q) => q.translate(0.12, 0, 0)), ...both(fore, 0.4).map((q) => q.translate(0.12, 0, 0))], m.tile), join([...both(aft, 0.44), ...both(fore, 0.34)].map((q) => q.translate(-0.16, 0, 0)), m.steel))
  }
  if (lands) g.add(join([...[-0.5, -0.25, 0, 0.25, 0.5].map((a) => box(0.16, 0.9, 0.62, 3.83, 0, 0).rotateZ(0.16).rotateY(a + (kind === 'mars' ? Math.PI : 0)).translate(0, 41.2, 0))], m.dark))
  if (lands) { // the crew door, on the side between two legs
    const a = GAP / 2, b = a + 0.035, room = airlock(m), y0 = SILL - 0.14, y1 = HEAD + 0.14
    g.add(join([plate(4.49, 0.06, -b, -a, y0, y1), plate(4.49, 0.06, a, b, y0, y1), plate(4.49, 0.06, -b, b, y0, SILL), plate(4.49, 0.06, -b, b, HEAD, y1)], m.dark))
    g.door = new THREE.Group(); g.door.add(join([plate(4.56, 0.09, -a - 0.015, a + 0.015, SILL - 0.06, HEAD + 0.06)], m.grey), join([plate(4.56, 0.1, -0.1, 0.1, SILL + 0.45, SILL + 0.49), plate(4.56, 0.1, -0.1, 0.1, HEAD - 0.49, HEAD - 0.45), plate(4.56, 0.12, 0.12, 0.135, SILL + 1, SILL + 1.6), plate(4.56, 0.105, -0.045, 0.045, SILL + 1.7, SILL + 2.1)], m.dark)); g.add(room, g.door)
    g.setDoor = (k, inner = 0) => { g.door.rotation.y = k * 0.5; room.visible = k > 0; room.set(inner) }; g.setDoor(0)
  }
  const eng = bells([[3, 1.15, 0.8], [3, 2.9, 1.25, 0.5]], 1.5, m.bell); eng.position.y = 2.6; g.add(join([cyl(4.1, 4.1, 0.2, 2.3)], m.dark), eng)
  // Legs fold against the skirt and swing out
  g.legs = []
  for (let i = 0; i < 4; i++) {
    const hold = new THREE.Group(), leg = new THREE.Group(); hold.rotation.y = -(i / 4) * Math.PI * 2 - Math.PI / 4
    leg.position.set(4.4, 9, 0); leg.add(join([beam(V(0, 0, 0), V(0, -9.3, 0), 0.55)], m.grey)); const foot = join([cyl(1.0, 1.25, 0.3, -0.33, 28), new THREE.SphereGeometry(0.42, 20, 12)], m.grey)
    const strut = join([beam(V(0, 0, 0), V(0, -1, 0), 0.3)], m.dark); hold.add(leg, strut, foot); hold.foot = foot; hold.leg = leg; hold.strut = strut; g.legs.push(hold); if (lands) g.add(hold)
  }
  g.setLegs = (k) => g.legs.forEach(({ leg, strut, foot }) => {
    leg.rotation.z = k * 0.42; leg.scale.y = 0.72 + k * 0.7956 // long enough to reach 4.2 m below the base
    foot.position.set(4.4 + Math.sin(k * 0.42) * 9.3 * leg.scale.y, 9 - Math.cos(k * 0.42) * 9.3 * leg.scale.y, 0)
    const b = V(4.4 + Math.sin(k * 0.42) * 6.2 * leg.scale.y * 0.8, 9 - Math.cos(k * 0.42) * 6.2 * leg.scale.y * 0.8, 0), a = V(4.4, 4, 0), d = b.sub(a)
    strut.position.copy(a); strut.scale.y = d.length(); strut.quaternion.setFromUnitVectors(V(0, -1, 0), d.normalize()); strut.visible = k > 0.02
  })
  g.setLegs(0); g.plume = new Plume(3.4); g.plume.position.y = 0.6; g.add(g.plume)
  return g
}

export function makeBooster(m) {
  const g = new THREE.Group()
  g.add(join([cyl(4.5, 4.5, 67, 2)], m.steel), join([cyl(4.53, 4.53, 0.5, 2, 64, true), cyl(4.1, 4.1, 0.2, 1.9), cyl(4.52, 4.52, 0.3, 24, 64, true)], m.dark))
  g.add(join([...around(box(0.9, 1.9, 0.5), 22, 4.2, 70), cyl(4.5, 4.5, 0.6, 71.1)], m.steel), join([cyl(3.9, 3.9, 2.4, 68.8)], m.dark)) // vented ring for hot staging
  g.add(join(around(box(1.1, 13, 1.5), 4, 4.75, 9, Math.PI / 4), m.steel)) // chines
  const eng = bells([[3, 0.95, 0.8], [10, 2.35, 0.8], [20, 3.75, 0.8]], 1.35, m.bell); eng.position.y = 2.3; g.add(eng)
  g.fins = []
  const bars = [box(4.6, 2.6, 0.14, 2.6, 0, -2.1), box(4.6, 2.6, 0.14, 2.6, 0, 2.1), box(0.14, 2.6, 4.2, 0.3, 0, 0), box(0.14, 2.6, 4.2, 4.9, 0, 0)]
  for (let i = -2; i <= 2; i++) bars.push(box(0.1, 2.3, 4.2, 2.6 + i * 0.82, 0, 0), box(4.6, 2.3, 0.1, 2.6, 0, i * 0.72))
  for (const a of [0.62, Math.PI - 0.62, Math.PI + 0.62, -0.62]) { const f = join(bars.map((b) => b.clone()), m.grey); f.position.set(Math.cos(a) * 4.5, 64.5, Math.sin(a) * 4.5); f.rotation.y = -a; g.fins.push(f); g.add(f) }
  g.plume = new Plume(4.2); g.plume.position.y = 0.4; g.add(g.plume)
  return g
}

export function makePad(m) {
  const g = new THREE.Group(), steel = new THREE.MeshStandardMaterial({ color: '#4a4f55', metalness: 0.4, roughness: 0.7 }), light = new THREE.MeshStandardMaterial({ color: '#b9b6ae', roughness: 0.95 })
  const tower = [], T = V(-22, 0, 0), W = 6, H = 146
  for (const x of [-W, W]) for (const z of [-W, W]) tower.push(beam(V(T.x + x, 0, z), V(T.x + x, H, z), 1.1))
  for (let y = 0; y < H; y += 12) for (const s of [-W, W]) {
    const t = Math.min(y + 12, H)
    tower.push(beam(V(T.x - W, t, s), V(T.x + W, t, s), 0.6), beam(V(T.x + s, t, -W), V(T.x + s, t, W), 0.6), beam(V(T.x - W, y, s), V(T.x, t, s), 0.4), beam(V(T.x + W, y, s), V(T.x, t, s), 0.4), beam(V(T.x + s, y, -W), V(T.x + s, t, 0), 0.4), beam(V(T.x + s, y, W), V(T.x + s, t, 0), 0.4))
  }
  tower.push(box(6, H - 4, 6, T.x, H / 2, 0), beam(V(T.x, H, 0), V(T.x, H + 14, 0), 0.5))
  g.add(join(tower, steel))
  const ring = new THREE.Shape().absarc(0, 0, 10, 0, 7); ring.holes.push(new THREE.Path().absarc(0, 0, 5.2, 0, 7))
  const table = new THREE.ExtrudeGeometry(ring, { depth: 4, bevelEnabled: false, curveSegments: 40 }).rotateX(-Math.PI / 2).translate(0, 15, 0)
  g.add(join([table, ...around(cyl(1.3, 1.3, 16, 0, 16), 6, 8)], steel)) // launch mount
  const tanks = []
  for (let i = 0; i < 7; i++) tanks.push(cyl(6, 6, 26, 0, 32).translate(-150 - (i % 4) * 16, 0, 60 + Math.floor(i / 4) * 17), new THREE.SphereGeometry(6, 32, 12, 0, 7, 0, 1.57).scale(1, 0.4, 1).translate(-150 - (i % 4) * 16, 26, 60 + Math.floor(i / 4) * 17))
  g.add(join(tanks, m.white), join([box(46, 9, 20, -120, 4.5, -60), box(20, 6, 16, -80, 3, 74)], light))
  const apron = new THREE.Mesh(new THREE.CircleGeometry(170, 96).rotateX(-Math.PI / 2).translate(-30, 0.25, 0), new THREE.MeshStandardMaterial({ color: '#8d8a82', roughness: 1, map: concrete(), transparent: true, polygonOffset: true, polygonOffsetFactor: -2 }))
  apron.receiveShadow = true; g.add(apron)
  // Arms that hold, and later catch, the booster
  g.arms = [-1, 1].map((s) => { const a = new THREE.Group(); a.position.set(T.x + W, 0, s * 4.2); a.add(join([box(30, 2.6, 1.4, 15, 0, s * 1.4), box(30, 0.5, 3, 15, 1.5, s * 1.1), beam(V(0, 7, s), V(20, 1, s * 1.4), 0.5)], m.dark)); g.add(a); return a })
  g.setArms = (height, open) => g.arms.forEach((a, i) => { a.position.y = height; a.rotation.y = (i ? -1 : 1) * open })
  return g
}
function concrete() {
  const c = Object.assign(document.createElement('canvas'), { width: 1024, height: 1024 }), x = c.getContext('2d'), id = x.createImageData(1024, 1024); let s = 3
  for (let i = 0; i < 1048576; i++) { s = (s * 16807) % 2147483647; const px = i % 1024, py = i >> 10, r = Math.hypot(px - 512, py - 512) / 512, j = px % 64 < 1 || py % 64 < 1 ? -18 : 0, burn = Math.exp(-(((px - 602) / 100) ** 2) - ((py - 512) / 100) ** 2) * 70, v = 205 + (s / 2147483647 - 0.5) * 26 + j - burn; id.data.set([v, v * 0.985, v * 0.95, 255 * Math.min(1, Math.max(0, (1 - r) * 9))], i * 4) }
  x.putImageData(id, 0, 0); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t
}
export { MAT as makeMaterials }

// The glow of entry, and the trail it leaves
export function makeHeat() {
  const g = new THREE.Group(), line = [[0.01, -1.5], [4.6, -1], [5.5, 2], [5.6, 34]]; for (let i = 1; i <= 24; i++) { const t = i / 24; line.push([5.6 * Math.sqrt(Math.max(0, 1 - t ** 1.9)), 34 + t * 19.5]) }
  const hull = new THREE.Mesh(new THREE.LatheGeometry(line.map(([x, y]) => new THREE.Vector2(x, y)), 48), new THREE.ShaderMaterial({ vertexShader: heatVertex, fragmentShader: heatFragment, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uWind: { value: V(1, 0, 0) }, uTurn: { value: new THREE.Matrix3() }, uHeat: { value: 0 }, uTime: { value: 0 } } }))
  hull.frustumCulled = false; hull.renderOrder = 4; g.add(hull); g.hull = hull; g.wake = new Plume(9); return g
}
