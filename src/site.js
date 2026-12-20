// The land around the rocket: Launch Complex 39A on its real plan, traced from the satellite photo. Metres: +X east, +Z south, the pad at 0, 0.
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { siteVertex, siteFragment } from './space.js'

export const SPAN = 2250 // width of the detailed ground
const PHOTO = 36000 // width of the satellite photo
// Traced on a 1024 px crop of the photo
const at = (list) => list.map(([x, y]) => [(x - 512) / 0.455, (y - 512) / 0.455])
export const RING = at([[390, 350], [455, 328], [590, 328], [640, 350], [700, 385], [718, 425], [718, 520], [690, 590], [640, 660], [590, 695], [440, 690], [395, 665], [350, 580], [310, 510], [308, 400], [325, 380]])
const SPOKES = [[[380, 360], [425, 430], [480, 480]], [[325, 410], [450, 470], [490, 490]], [[350, 580], [470, 520]], [[690, 400], [560, 475]], [[670, 585], [550, 520]], [[500, 330], [500, 400]], [[548, 330], [548, 390], [525, 415]], [[460, 690], [475, 590], [492, 560]]].map(at)
const ROADS = [[[0, 325], [305, 462]], [[450, 0], [490, 45], [690, 300], [735, 345], [930, 575], [1024, 690]], [[690, 600], [790, 600], [830, 620], [930, 575]], [[718, 360], [735, 345]], [[455, 692], [438, 770], [436, 835]]].map(at)
const CRAWLER = at([[508, 740], [500, 790], [462, 833], [350, 880], [170, 950], [-20, 1030]])
const LOTS = [[at([[338, 392]])[0], 46], [at([[694, 402]])[0], 46], [at([[348, 510]])[0], 34], [at([[660, 515]])[0], 28], [at([[632, 602]])[0], 28], [at([[420, 645]])[0], 24]]
const CARS = at([[498, 845], [528, 795]]) // the long car park

const inside = (x, z, poly) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [a, b] = poly[i], [d, e] = poly[j]; if (b > z !== e > z && x < ((d - a) * (z - b)) / (e - b) + a) c = !c } return c }
const gap = (x, z, way) => { let best = 1e9; for (let i = 1; i < way.length; i++) { const [a, b] = way[i - 1], [c, d] = way[i], u = c - a, v = d - b, t = Math.min(1, Math.max(0, ((x - a) * u + (z - b) * v) / (u * u + v * v))); best = Math.min(best, Math.hypot(x - a - u * t, z - b - v * t)) } return best }
const walkAlong = (way, step, shut) => { const out = [], pts = shut ? [...way, way[0]] : way; for (let i = 1; i < pts.length; i++) { const [a, b] = pts[i - 1], [c, d] = pts[i], l = Math.hypot(c - a, d - b), n = Math.max(1, Math.round(l / step)); for (let k = 0; k < n; k++) out.push([a + ((c - a) * k) / n, b + ((d - b) * k) / n, Math.atan2(c - a, d - b), l / n]) } return out }
const random = (s) => () => ((s = (s * 16807) % 2147483647) / 2147483647)

// Wild ground where a tree can stand: green in the photo, clear of roads, the pad and the water
export function canGrow(x, z, [r, g, b]) {
  if (Math.max(Math.abs(x), Math.abs(z)) > SPAN / 2 - 40 || inside(x, z, RING) || gap(x, z, [...RING, RING[0]]) < 24) return false
  if (g < r * 1.04 || g < b * 1.1 || r + g + b > 300) return false
  return ROADS.every((w) => gap(x, z, w) > 14) && gap(x, z, CRAWLER) > 38 && gap(x, z, CARS) > 60 && Math.hypot(x - 8, z - 500) > 90
}

function paintGround(photo, size) {
  const c = Object.assign(document.createElement('canvas'), { width: size, height: size }), x = c.getContext('2d'), k = size / SPAN, rnd = random(5)
  const s = (photo.width * SPAN) / PHOTO, o = (photo.width - s) / 2
  x.imageSmoothingQuality = 'high'
  x.save(); x.translate(0, size); x.scale(1, -1); x.drawImage(photo, o, o, s, s, 0, 0, size, size); x.restore() // the photo is kept upside down for the graphics card
  const small = Object.assign(document.createElement('canvas'), { width: 256, height: 256 }).getContext('2d', { willReadFrequently: true }); small.drawImage(c, 0, 0, 256, 256)
  const px = small.getImageData(0, 0, 256, 256).data, colour = (X, Z) => { const i = (Math.min(255, Math.max(0, Math.floor((Z / SPAN + 0.5) * 256))) * 256 + Math.min(255, Math.max(0, Math.floor((X / SPAN + 0.5) * 256)))) * 4; return [px[i], px[i + 1], px[i + 2]] }

  x.translate(size / 2, size / 2); x.scale(k, k); x.lineJoin = x.lineCap = 'round'
  const trace = (way, shut) => { x.beginPath(); way.forEach(([a, b], i) => (i ? x.lineTo(a, b) : x.moveTo(a, b))); if (shut) x.closePath() }
  const soft = (blur, draw) => { x.save(); x.filter = `blur(${blur * k}px)`; draw(); x.restore() } // without blur the edges are only harder
  // Mown grass inside the ring
  soft(9, () => { trace(RING, true); x.fillStyle = '#6c7649'; x.fill() })
  x.save(); trace(RING, true); x.clip()
  for (let i = 0; i < 900; i++) { x.fillStyle = `hsla(${62 + rnd() * 40} ${18 + rnd() * 16}% ${26 + rnd() * 24}% / .2)`; x.beginPath(); x.ellipse((rnd() - 0.5) * 960, (rnd() - 0.45) * 900, 8 + rnd() * 46, 5 + rnd() * 22, rnd() * 3, 0, 7); x.fill() }
  x.restore()
  const road = (way, w, shut) => { trace(way, shut); x.strokeStyle = 'rgba(150, 140, 112, .55)'; x.lineWidth = w + 5; x.stroke(); x.strokeStyle = '#77756f'; x.lineWidth = w; x.stroke() }
  for (const w of ROADS) road(w, 8)
  for (const w of SPOKES) road(w, 9)
  road(RING, 10, true); trace(RING, true); x.setLineDash([6, 10]); x.strokeStyle = 'rgba(226, 222, 206, .7)'; x.lineWidth = 0.5; x.stroke(); x.setLineDash([])
  // The crawler track: two lanes of pale river stone with grass between
  trace(CRAWLER); x.strokeStyle = '#8a8268'; x.lineWidth = 46; x.stroke()
  for (const [w, col] of [[40, '#b3a88a'], [17, '#66704c']]) { x.strokeStyle = col; x.lineWidth = w; x.stroke() }
  // Concrete
  const slab = (way, col = '#a8a498') => { soft(3, () => { trace(way, true); x.strokeStyle = 'rgba(128, 119, 94, .8)'; x.lineWidth = 8; x.stroke() }); trace(way, true); x.fillStyle = col; x.fill() }
  const oct = (X, Z, a, b = a, cut = 0.3) => [[X - a, Z - b * (1 - cut)], [X - a * (1 - cut), Z - b], [X + a * (1 - cut), Z - b], [X + a, Z - b * (1 - cut)], [X + a, Z + b * (1 - cut)], [X + a * (1 - cut), Z + b], [X - a * (1 - cut), Z + b], [X - a, Z + b * (1 - cut)]]
  for (const [[X, Z], r] of LOTS) slab(oct(X, Z, r), '#9d998c')
  slab([[-34, 96], [46, 96], [34, 400], [72, 410], [72, 560], [-62, 560], [-62, 410], [-20, 400]]) // the ramp up from the hangar
  slab(oct(-190, 78, 62, 46), '#9d998c'); slab(oct(95, -130, 34), '#9d998c'); slab(CARS.flatMap(([X, Z], i) => (i ? [[X + 34, Z + 22], [X - 34, Z - 22]] : [[X - 34, Z - 22], [X + 34, Z + 22]])), '#6b6a67')
  slab(oct(-16, 0, 150, 128, 0.36))
  // Joints, stains, and the burn around the mount
  x.save(); trace(oct(-16, 0, 150, 128, 0.36), true); x.clip()
  for (let i = -168; i < 140; i += 12) { x.fillStyle = 'rgba(60, 56, 48, .30)'; x.fillRect(i, -130, 0.6, 260); x.fillRect(-170, i, 310, 0.6) }
  for (let i = 0; i < 150; i++) { x.fillStyle = `rgba(${rnd() < 0.6 ? '62, 56, 48' : '214, 208, 192'}, ${0.03 + rnd() * 0.07})`; x.fillRect(-168 + Math.floor(rnd() * 26) * 12, -132 + Math.floor(rnd() * 22) * 12, 12, 12) }
  const burn = x.createRadialGradient(0, 0, 8, 0, 0, 92); burn.addColorStop(0, 'rgba(34, 30, 27, .86)'); burn.addColorStop(0.35, 'rgba(44, 39, 35, .5)'); burn.addColorStop(1, 'rgba(60, 54, 46, 0)'); x.fillStyle = burn; x.fillRect(-170, -130, 310, 260)
  for (const s of [-1, 1]) { const g = x.createLinearGradient(0, s * 20, 0, s * 126); g.addColorStop(0, 'rgba(26, 23, 21, .8)'); g.addColorStop(1, 'rgba(40, 35, 31, 0)'); x.fillStyle = g; x.fillRect(-13, s > 0 ? 20 : -126, 26, 106) }
  x.restore()
  x.fillStyle = '#191716'; x.fillRect(-9, -62, 18, 124) // the flame trench
  x.strokeStyle = '#c59a3c'; x.lineWidth = 1; for (const s of [-1, 1]) { x.setLineDash([5, 3]); x.strokeRect(s > 0 ? 12 : -14, -66, 2, 132) } x.setLineDash([])
  x.strokeStyle = 'rgba(232, 228, 214, .75)'; x.lineWidth = 0.7; x.beginPath(); x.arc(0, 0, 70, 0, 7); x.stroke()
  for (let i = 0; i < 46; i++) { const t = i / 45, X = CARS[0][0] + (CARS[1][0] - CARS[0][0]) * t, Z = CARS[0][1] + (CARS[1][1] - CARS[0][1]) * t; x.beginPath(); x.moveTo(X - 26, Z - 17); x.lineTo(X - 20, Z - 13); x.moveTo(X + 20, Z + 13); x.lineTo(X + 26, Z + 17); x.stroke() }
  return { canvas: c, colour, shade: (X, Z, r) => { const g = x.createRadialGradient(X, Z, 0, X, Z, r); g.addColorStop(0, 'rgba(12, 16, 8, .5)'); g.addColorStop(1, 'rgba(12, 16, 8, 0)'); x.fillStyle = g; x.fillRect(X - r, Z - r, r * 2, r * 2) },
    contact: (X, Z, w, d, turn = 0) => soft(1.6, () => { x.translate(X, Z); x.rotate(-turn); x.fillStyle = 'rgba(20, 18, 15, .55)'; x.fillRect(-w / 2 - 1, -d / 2 - 1, w + 2, d + 2) }) }
}

// Shapes that carry their own colour, so the whole site is drawn in one go
const tinted = (g, colour) => { const p = g.index ? g.toNonIndexed() : g, n = p.attributes.position.count, a = new Float32Array(n * 3), c = new THREE.Color(colour); for (let i = 0; i < n; i++) c.toArray(a, i * 3); p.setAttribute('color', new THREE.BufferAttribute(a, 3)); p.deleteAttribute('uv'); return p }
const CONCRETE = '#aaa69b', WHITE = '#e9e8e3', STEEL = '#7d838a', DARK = '#33363b', GLASS = '#1b2733', ROOF = '#8f8d87', RUST = '#8a4a34'

function structures(paint) {
  const parts = [], lamps = [], V = (a, b, c) => new THREE.Vector3(a, b, c)
  const put = (g, colour) => parts.push(tinted(g, colour))
  const box = (w, h, d, x, y, z, colour, turn = 0) => put(new THREE.BoxGeometry(w, h, d).rotateY(turn).translate(x, y + h / 2, z), colour)
  const pipe = (r, h, x, y, z, colour, seg = 20, top = r) => put(new THREE.CylinderGeometry(top, r, h, seg).translate(x, y + h / 2, z), colour)
  const bar = (a, b, w, colour) => { const d = b.clone().sub(a), l = d.length(); put(new THREE.BoxGeometry(w, l, w).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d.normalize())).translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2), colour) }
  const ball = (r, x, y, z, colour) => put(new THREE.SphereGeometry(r, 32, 20).translate(x, y, z), colour)
  const house = (w, h, d, x, z, turn = 0, wall = CONCRETE) => { // walls, a parapet, a band of windows, a door and machines on the roof
    paint.contact(x, z, w, d, turn); const c = Math.cos(turn), s = Math.sin(turn), on = (a, b) => [x + a * c + b * s, z - a * s + b * c]
    const add = (bw, bh, bd, a, y, b, colour) => { const [X, Z] = on(a, b); box(bw, bh, bd, X, y, Z, colour, turn) }
    add(w, h, d, 0, 0, 0, wall); add(w + 0.8, 0.9, d + 0.8, 0, h - 0.2, 0, ROOF); add(w + 0.5, 0.8, d + 0.5, 0, 0, 0, '#77746c')
    if (h < 14) for (let y = 2; y < h - 2; y += 4) add(w * 0.86, 1.3, d + 0.25, 0, y, 0, GLASS), add(w + 0.25, 1.3, d * 0.8, 0, y, 0, GLASS)
    add(3, 2.8, d + 0.4, -w * 0.46 + 2, 0, 0, DARK)
    for (let i = 0; i < Math.max(1, w / 14); i++) { add(4, 2, 3.4, -w * 0.32 + i * 10, h + 0.6, (i % 2 - 0.5) * d * 0.4, STEEL); add(2.4, 0.5, 2.4, -w * 0.32 + i * 10, h + 2.6, (i % 2 - 0.5) * d * 0.4, DARK) }
  }
  // Beneath the tower, and the walls and deflector of the trench
  house(22, 9, 26, -38, 0); box(16, 3, 16, -22, 0, 0, CONCRETE)
  for (const s of [-1, 1]) { box(1.6, 1.5, 124, s * 10, 0, 0, CONCRETE); put(new THREE.BoxGeometry(18, 0.8, 13).rotateX(s * 0.62).translate(0, 3.4, s * 5), '#59554f'); for (let i = -5; i <= 5; i++) if (Math.abs(i) > 1) box(0.25, 1.1, 0.25, s * 10, 1.5, i * 11, '#c59a3c') }
  // Propellant tanks behind a low wall, with pipes running to the tower
  for (let i = 0; i < 7; i++) {
    const x = -150 - (i % 4) * 20, z = 64 + Math.floor(i / 4) * 24; paint.contact(x, z, 13, 13); pipe(7, 1.2, x, 0, z, CONCRETE, 32); pipe(6, 25, x, 1.2, z, WHITE, 40)
    put(new THREE.SphereGeometry(6, 40, 12, 0, 7, 0, 1.571).scale(1, 0.4, 1).translate(x, 26.2, z), WHITE)
    for (const y of [9, 18]) pipe(6.12, 0.35, x, y, z, '#b9b8b2', 40); bar(V(x + 6.3, 1, z), V(x + 6.3, 28, z), 0.35, STEEL); bar(V(x + 6.3, 1, z + 1), V(x + 6.3, 28, z + 1), 0.35, STEEL)
    pipe(0.5, 2.5, x, 28.4, z, STEEL, 10); bar(V(x, 2, z - 6), V(x, 2, 52), 0.8, STEEL)
  }
  for (const [w, d, x, z] of [[92, 1, -184, 46], [92, 1, -184, 106], [1, 60, -230, 76], [1, 60, -138, 76]]) box(w, 2.2, d, x, 0, z, CONCRETE)
  const rack = (a, b, n) => { for (const o of [-1.6, -0.5, 0.6, 1.7]) bar(a.clone().add(V(0, 0, o)), b.clone().add(V(0, 0, o)), o > 0 && o < 1 ? 0.9 : 0.55, o > 0 && o < 1 ? WHITE : STEEL); for (let i = 0; i <= n; i++) { const p = a.clone().lerp(b, i / n); box(0.5, p.y, 0.5, p.x, 0, p.z - 2.2, STEEL); box(0.5, p.y, 0.5, p.x, 0, p.z + 2.2, STEEL); box(0.5, 0.5, 5, p.x, p.y - 0.8, p.z, STEEL) } }
  rack(V(-138, 5, 52), V(-60, 5, 14), 9); rack(V(-60, 5, 14), V(-28, 5, 10), 4)
  // Horizontal tanks for gas
  for (let i = 0; i < 5; i++) { const z = -66 - i * 7; put(new THREE.CapsuleGeometry(2.2, 22, 8, 20).rotateZ(Math.PI / 2).translate(-128, 4, z), WHITE); for (const s of [-8, 8]) box(1.2, 2.4, 3, -128 + s, 0, z, CONCRETE) } paint.contact(-128, -80, 28, 34)
  house(30, 8, 16, -76, -84); house(18, 6, 12, -86, 92, 0.3); house(24, 7, 14, 104, -44, -0.2, '#bdb9ad')
  // The water tower that floods the pad at ignition
  { const x = 95, z = -130; paint.contact(x, z, 20, 20); for (let i = 0; i < 6; i++) { const a = (i / 6) * 6.283; bar(V(x + Math.cos(a) * 9, 0, z + Math.sin(a) * 9), V(x + Math.cos(a) * 6.6, 62, z + Math.sin(a) * 6.6), 1, WHITE); for (const y of [0, 20, 40]) { const b = a + 1.047, r = (q) => 9 - (2.4 * q) / 62; bar(V(x + Math.cos(a) * r(y), y, z + Math.sin(a) * r(y)), V(x + Math.cos(b) * r(y + 20), y + 20, z + Math.sin(b) * r(y + 20)), 0.35, STEEL); bar(V(x + Math.cos(a) * r(y + 20), y + 20, z + Math.sin(a) * r(y + 20)), V(x + Math.cos(b) * r(y + 20), y + 20, z + Math.sin(b) * r(y + 20)), 0.4, STEEL) } }
    pipe(1.5, 62, x, 0, z, WHITE); put(new THREE.SphereGeometry(8.6, 36, 12, 0, 7, 1.571, 1.571).scale(1, 0.6, 1).translate(x, 66, z), WHITE); pipe(8.6, 15, x, 66, z, WHITE, 36); put(new THREE.SphereGeometry(8.6, 36, 10, 0, 7, 0, 1.571).scale(1, 0.35, 1).translate(x, 81, z), WHITE); pipe(9.6, 0.4, x, 66, z, STEEL, 36); rack(V(88, 3, -122), V(10, 3, -30), 10) }
  // Round tanks for the oldest fuels of the pad, far apart on purpose
  for (const [[x, z]] of LOTS.slice(0, 2)) { paint.contact(x, z, 22, 22); ball(10.5, x, 14, z, WHITE); pipe(10.62, 0.5, x, 13.75, z, STEEL, 40); for (let i = 0; i < 10; i++) { const a = (i / 10) * 6.283; bar(V(x + Math.cos(a) * 10, 0, z + Math.sin(a) * 10), V(x + Math.cos(a) * 10, 14, z + Math.sin(a) * 10), 0.8, WHITE) } house(16, 5, 10, x + 24, z + 18) }
  for (const [[x, z]] of LOTS.slice(2)) house(22, 6, 14, x, z, 0.4)
  // The hangar where the rocket is put together
  { const x = 5, z = 482, w = 84, d = 108; paint.contact(x, z, w, d); box(w, 17, d, x, 0, z, WHITE); const roof = new THREE.Shape([[-w / 2 - 1, 0], [w / 2 + 1, 0], [0, 7]].map((p) => new THREE.Vector2(...p))); put(new THREE.ExtrudeGeometry(roof, { depth: d + 2, bevelEnabled: false }).translate(x, 17, z - d / 2 - 1), '#b9bab7')
    box(44, 15, 0.8, x, 0, z - d / 2 - 0.3, DARK); for (let i = -2; i <= 2; i++) box(0.5, 15, 0.6, x + i * 11, 0, z - d / 2 - 0.8, STEEL); box(w + 0.4, 1.2, d + 0.4, x, 12.5, z, '#2d5f8f'); for (let i = 0; i < 9; i++) box(0.7, 17, 0.7, x - w / 2 - 0.2, 0, z - d / 2 + 6 + i * 12, '#c9c8c2'); house(26, 9, 60, x + 62, z + 8, 0, '#c4c1b6') }
  // Floodlights, the fence and the cars of the crew
  for (let i = 0; i < 10; i++) { const a = (i / 10) * 6.283 + 0.3, x = -16 + Math.cos(a) * 142, z = Math.sin(a) * 120, f = Math.atan2(-x, -z); pipe(0.5, 34, x, 0, z, STEEL, 8, 0.28); box(6, 2.6, 0.6, x, 33, z, DARK, f); lamps.push(new THREE.BoxGeometry(5.4, 2, 0.3).rotateY(f).translate(x + Math.sin(f) * 0.4, 34.3, z + Math.cos(f) * 0.4)) }
  for (const [x, z, a, l] of walkAlong(RING.map(([a, b]) => [a * 1.035, b * 1.035]), 12, true)) { box(0.16, 2.8, 0.16, x, 0, z, STEEL); for (const y of [0.9, 2.5]) put(new THREE.BoxGeometry(0.07, 0.07, l).rotateY(a).translate(x + Math.sin(a) * l / 2, y, z + Math.cos(a) * l / 2), STEEL) }
  const rnd = random(21), car = (x, z, turn, truck) => { const col = ['#d8d7d2', '#39424c', '#8d2f28', '#2d4a6b', '#b8b8b4', '#1f2124'][Math.floor(rnd() * 6)], c = Math.cos(turn), s = Math.sin(turn), p = (b) => [x + b * s, z + b * c]; if (truck) { const [a, b] = p(-1.5), [e, f] = p(5); box(2.6, 2.8, 9, a, 0.9, b, WHITE, turn); box(2.5, 2.2, 2.6, e, 0.6, f, col, turn) } else { box(1.9, 0.9, 4.6, x, 0.35, z, col, turn); const [a, b] = p(-0.3); box(1.7, 0.65, 2.4, a, 1.2, b, GLASS, turn) } }
  for (let i = 0; i < 45; i++) { const t = (i + 0.5) / 45; for (const s of [-1, 1]) if (rnd() < 0.72) car(CARS[0][0] + (CARS[1][0] - CARS[0][0]) * t + s * 23, CARS[0][1] + (CARS[1][1] - CARS[0][1]) * t + s * 15, 0.99, false) }
  for (const [x, z, a, t] of [[-112, 40, 1.1, 1], [-100, 46, 1.1, 1], [-60, -62, 0.2, 0], [-54, -62, 0.1, 0], [104, -26, 1.4, 0], [112, -27, 1.4, 0], [-20, 380, 0.05, 1], [44, 398, 0.1, 0], [-250, 150, 1.0, 1]]) car(x, z, a, !!t)
  return { solid: mergeGeometries(parts), lamps: mergeGeometries(lamps.map((g) => g.toNonIndexed())) }
}

function greenery(paint, count) {
  const rnd = random(77), v = new THREE.Vector3(), clump = []
  for (const [x, y, z, r] of [[0, 0.5, 0, 0.56], [0.34, 0.36, 0.12, 0.38], [-0.3, 0.4, -0.16, 0.4]]) { const g = new THREE.IcosahedronGeometry(r, 1), p = g.attributes.position; for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const n = 0.86 + 0.24 * Math.sin(v.x * 23 + v.y * 31 + x * 9) * Math.sin(v.z * 27 + v.y * 13); p.setXYZ(i, v.x * n, v.y * n * 0.86, v.z * n) } g.computeVertexNormals(); clump.push(tinted(g.translate(x, y, z), '#ffffff')) }
  const palm = [tinted(new THREE.CylinderGeometry(0.025, 0.04, 0.8, 6).translate(0, 0.4, 0), '#9a8e7a')]
  for (let i = 0; i < 11; i++) { const a = (i / 11) * 6.283, g = new THREE.PlaneGeometry(0.15, 0.46, 1, 3).translate(0, 0.23, 0), p = g.attributes.position; for (let j = 0; j < p.count; j++) { const t = p.getY(j) / 0.46; p.setXYZ(j, p.getX(j) * (1.2 - t), t * 0.2 - t * t * (i % 2 ? 0.34 : 0.14), t * 0.42) } g.rotateY(a).translate(0, 0.8, 0); g.computeVertexNormals(); palm.push(tinted(g, '#b7c48e')) }
  const spots = []; for (let i = 0; i < count * 14 && spots.length < count; i++) { const x = (rnd() - 0.5) * SPAN, z = (rnd() - 0.5) * SPAN, thick = Math.sin(x * 0.013 + 1) + Math.sin(z * 0.017 + x * 0.006) + Math.sin(x * 0.041 - z * 0.037) * 0.7; if (rnd() * 3 - 1.2 > thick || !canGrow(x, z, paint.colour(x, z))) continue; spots.push([x, z]) }
  const material = (side) => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, side }), m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), c = new THREE.Color()
  const plant = (g, list, mat, size) => { const o = new THREE.InstancedMesh(g, mat, list.length); list.forEach(([x, z], i) => { const h = size(); paint.shade(x, z, h * 0.75); o.setMatrixAt(i, m.compose(v.set(x, 0, z), q.setFromAxisAngle(up, rnd() * 6.283), new THREE.Vector3(h * (0.9 + rnd() * 0.4), h * (0.7 + rnd() * 0.3), h * (0.9 + rnd() * 0.4)))); o.setColorAt(i, c.setHSL(0.2 + rnd() * 0.1, 0.2 + rnd() * 0.16, 0.17 + rnd() * 0.12, THREE.SRGBColorSpace)) }); o.frustumCulled = false; return o }
  const palms = spots.filter((_, i) => i % 9 === 0), bushes = spots.filter((_, i) => i % 9)
  return [plant(mergeGeometries(clump), bushes, material(THREE.FrontSide), () => 4 + rnd() ** 2 * 8), plant(mergeGeometries(palm), palms, material(THREE.DoubleSide), () => 10 + rnd() * 6)]
}

export function makeSite(photo, small) {
  const g = new THREE.Group(), things = new THREE.Group(), paint = paintGround(photo, small ? 2048 : 4096)
  const { solid, lamps } = structures(paint)
  const walls = new THREE.Mesh(solid, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0.05 })); walls.castShadow = walls.receiveShadow = true; walls.frustumCulled = false
  things.add(walls, ...greenery(paint, small ? 1400 : 3200))
  const heads = new THREE.Mesh(lamps, new THREE.MeshBasicMaterial({ color: '#8f9296' })); heads.frustumCulled = false
  const map = new THREE.CanvasTexture(paint.canvas); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 16
  map.onUpdate = () => { map.onUpdate = null; paint.canvas.width = paint.canvas.height = 1 } // the graphics card has its copy now
  const mask = new THREE.WebGLRenderTarget(small ? 1536 : 2048, small ? 1536 : 2048, { format: THREE.RedFormat, depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter })
  const uniforms = { ...THREE.UniformsUtils.clone(THREE.UniformsLib.lights), uMap: { value: map }, uMask: { value: mask.texture }, uSunL: { value: new THREE.Vector3(0, 1, 0) }, uEye: { value: new THREE.Vector3() }, uFire: { value: new THREE.Vector2() } }
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(SPAN, SPAN).rotateX(-Math.PI / 2).deleteAttribute('normal'), new THREE.ShaderMaterial({ lights: true, transparent: true, depthWrite: false, uniforms, vertexShader: siteVertex, fragmentShader: siteFragment }))
  ground.position.y = 0.05; ground.receiveShadow = true; ground.frustumCulled = false; ground.renderOrder = -1
  g.add(ground, things, heads)

  // One picture from above of everything flattened along the sunlight. The Sun hardly moves during a launch, so it is drawn once
  let drawn = null
  g.bake = (gl, sun, extra) => {
    const y = Math.max(sun.y, 0.06); if (drawn && drawn.distanceTo(sun) < 0.02) return
    drawn = sun.clone()
    const scene = new THREE.Scene(), press = new THREE.Group(), from = [things, ...extra].map((o) => [o, o.parent, o.visible]), eye = new THREE.OrthographicCamera(-SPAN / 2, SPAN / 2, SPAN / 2, -SPAN / 2, 0, 10)
    press.matrixAutoUpdate = false; press.matrix.set(1, -sun.x / y, 0, 0, 0, 0, 0, 0, 0, -sun.z / y, 1, 0, 0, 0, 0, 1)
    eye.position.y = 5; eye.up.set(0, 0, -1); eye.lookAt(0, 0, 0); scene.background = new THREE.Color('#fff'); scene.overrideMaterial = new THREE.MeshBasicMaterial({ color: '#000', side: THREE.DoubleSide, depthTest: false }); scene.add(press)
    for (const [o] of from) { press.add(o); o.visible = true }
    const keep = [gl.getRenderTarget(), gl.autoClear, gl.shadowMap.autoUpdate, gl.toneMapping]; gl.autoClear = true; gl.shadowMap.autoUpdate = false; gl.toneMapping = THREE.NoToneMapping; gl.setRenderTarget(mask); gl.render(scene, eye)
    gl.setRenderTarget(keep[0]); gl.autoClear = keep[1]; gl.shadowMap.autoUpdate = keep[2]; gl.toneMapping = keep[3]
    for (const [o, parent, seen] of from) { parent.add(o); o.visible = seen } scene.overrideMaterial.dispose()
  }
  g.light = (sun, eye, fire, height) => { uniforms.uSunL.value.copy(sun); uniforms.uEye.value.copy(eye); uniforms.uFire.value.set(fire, height); heads.material.color.set(sun.y < 0.12 ? '#fff2d8' : '#8f9296') }
  g.free = () => { map.dispose(); mask.dispose() }
  return g
}
