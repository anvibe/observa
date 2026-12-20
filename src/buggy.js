// The rover and the box it travels in. Metres; both face +Z. The rules are in rover.js.
import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { rover, BOX, BOLTS, WHEEL, AXLE, TRACK, TRACKS } from './rover.js'

const std = (color, roughness = 0.8, metalness = 0, more) => new THREE.MeshStandardMaterial({ color, roughness, metalness, ...more })
const block = (w, h, d, x = 0, y = 0, z = 0, r = 0.02) => new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2.1, h / 2.1, d / 2.1)).translate(x, y, z)
const rod = (a, b, r = 0.025, n = 10) => { const p = new THREE.Vector3(...a), q = new THREE.Vector3(...b), d = q.clone().sub(p); return new THREE.CylinderGeometry(r, r, d.length(), n).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize())).translate(...p.add(q).multiplyScalar(0.5).toArray()) }
// One mesh for all pieces of the same material, so that a phone has little to draw
function solid(to, list) {
  const by = new Map(); for (const [m, ...geos] of list) by.set(m, [...(by.get(m) || []), ...geos])
  for (const [m, geos] of by) { const o = new THREE.Mesh(mergeGeometries(geos.map((g) => { const n = g.index ? g.toNonIndexed() : g; n.deleteAttribute('uv'); return n })), m); o.castShadow = o.receiveShadow = true; o.frustumCulled = false; to.add(o) }
  return to
}
const part = (to, x = 0, y = 0, z = 0) => { const g = new THREE.Group(); g.position.set(x, y, z); to.add(g); return g }

function sign(text, w, h, draw) {
  const c = Object.assign(document.createElement('canvas'), { width: 1024, height: Math.round((1024 * h) / w) }), x = c.getContext('2d'), H = c.height
  x.fillStyle = x.strokeStyle = '#1a1b1e'; draw(x, H, text); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8
  const o = new THREE.Mesh(new THREE.PlaneGeometry(w, h), std('#fff', 0.85, 0, { map: t, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 })); o.receiveShadow = true; o.frustumCulled = false; return o
}
const logo = (x, H, text) => { const r = H * 0.23; x.lineWidth = H * 0.035; x.beginPath(); x.arc(H * 0.5, H * 0.53, r, 0, 7); x.stroke(); x.beginPath(); x.arc(H * 0.5 + r * 0.76, H * 0.53 - r * 0.72, H * 0.07, 0, 7); x.fill(); x.font = `500 ${H * 0.26}px 'Figtree Variable', sans-serif`; x.letterSpacing = `${H * 0.09}px`; x.textBaseline = 'middle'; x.fillText(text, H * 0.95, H * 0.55) }

export function makeBox() {
  const g = new THREE.Group(), [X, Z] = BOX.half, H = BOX.high, F = BOX.floor, shell = std('#d6d3cb', 0.75, 0.1), frame = std('#5d6167', 0.6, 0.5), inside = std('#8b8577', 0.9), amber = std('#e09a35', 0.65), foil = std('#b88a3e', 0.42, 0.85)
  solid(g, [[frame, block(2 * X + 0.1, 0.1, 2 * Z + 0.1, 0, F - 0.05, 0), ...[-1, 1].flatMap((a) => [-1, 1].map((b) => block(0.34, 0.1, 0.34, a * (X - 0.15), 0.05, b * (Z - 0.15))))], [foil, block(2 * X - 0.1, 0.06, 2 * Z - 0.1, 0, F - 0.11, 0)]])
  const lamps = Array.from({ length: BOLTS }, () => std('#3a3c40', 0.5, 0, { emissive: '#ffae45', emissiveIntensity: 0 }))
  // Each wall turns about its lower edge. Built standing, with +Z outwards
  const wall = (w, turn, dist, plain) => {
    const hinge = part(g); hinge.rotation.y = turn; const p = part(hinge, 0, F, dist), n = Math.max(2, Math.round(w / 0.8)), ribs = Array.from({ length: n + 1 }, (_, i) => block(0.07, H, 0.05, -w / 2 + 0.035 + (i * (w - 0.07)) / n, H / 2, 0.035)).filter((_, i) => i !== plain) // a missing rib leaves a smooth panel for the name
    solid(p, [[shell, block(w, H, 0.06, 0, H / 2, 0)], [frame, ...ribs, block(w, 0.08, 0.06, 0, 0.04, 0.035), block(w, 0.08, 0.06, 0, H - 0.04, 0.035), block(0.62, 0.2, 0.05, 0, H - 0.2, 0.045)], [inside, block(w - 0.12, H - 0.12, 0.02, 0, H / 2, -0.035)], [amber, block(w - 0.14, 0.05, 0.02, 0, 0.14, 0.06), ...[-1, 1].map((s) => block(0.12, 0.12, 0.08, s * (w / 2 - 0.12), H - 0.14, 0.05))]])
    lamps.forEach((m, i) => { const o = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.03, 20).rotateX(Math.PI / 2), m); o.position.set((i - (BOLTS - 1) / 2) * 0.135, H - 0.2, 0.08); p.add(o) }); return p
  }
  const front = wall(2 * X, 0, Z), back = wall(2 * X, Math.PI, Z), left = wall(2 * Z, Math.PI / 2, X, 1), right = wall(2 * Z, -Math.PI / 2, X, 1)
  for (const p of [left, right]) { const s = sign('OBSERVA', 1.98, 0.49, logo); s.position.set(-0.55, 0.85, 0.036); p.add(s) }
  const lid = part(back, 0, H, 0); solid(lid, [[shell, block(2 * X + 0.06, 0.06, 2 * Z + 0.06, 0, 0.03, -Z)], [frame, ...[-1, 0, 1].map((i) => block(2 * X, 0.05, 0.07, 0, 0.075, -Z + i * (Z - 0.1)))], [inside, block(2 * X - 0.1, 0.02, 2 * Z - 0.1, 0, -0.005, -Z)]])
  const flat = Math.PI / 2 + Math.asin((F - 0.05) / H)
  g.update = () => { const w = rover.walls * flat; for (const p of [front, back, left, right]) p.rotation.x = w; lid.rotation.x = rover.lid * Math.PI / 2; lamps.forEach((m, i) => { m.emissiveIntensity = i < rover.bolts ? 2.2 : 0.04 }) }
  return g
}

export function makeBuggy() {
  const g = new THREE.Group(), body = part(g), metal = std('#b9bcc0', 0.42, 0.75), dark = std('#2b2d31', 0.7, 0.2), shell = std('#d9d6ce', 0.75, 0.05), foil = std('#c2913f', 0.38, 0.9), amber = std('#e09a35', 0.62), cloth = std('#8d7a5c', 0.95), mesh = std('#8f9297', 0.5, 0.7), lamp = std('#fff', 0.3, 0, { emissive: '#fff3dc', emissiveIntensity: 1.6 })
  const side = (f) => [-1, 1].flatMap(f)
  solid(body, [
    [metal, ...side((s) => [rod([s * 0.5, 0.5, -1.35], [s * 0.5, 0.5, 1.35], 0.035), ...[-1, 1].flatMap((e) => [rod([s * 0.5, 0.5, e * AXLE - 0.16], [s * 0.76, WHEEL, e * AXLE], 0.024), rod([s * 0.5, 0.5, e * AXLE + 0.16], [s * 0.76, WHEEL, e * AXLE], 0.024), rod([s * 0.48, 0.66, e * AXLE], [s * 0.74, WHEEL + 0.03, e * AXLE], 0.034)])]), ...[-1.35, -0.75, 0, 0.75, 1.35].map((z) => rod([-0.5, 0.5, z], [0.5, 0.5, z], 0.03)), rod([0, 0.5, 0.5], [0, 0.98, 0.46], 0.028), ...side((s) => [rod([s * 0.2, 0.56, -0.12], [s * 0.2, 0.74, -0.12], 0.02), rod([s * 0.64, 0.56, -0.12], [s * 0.64, 0.74, -0.12], 0.02)])],
    [shell, block(0.96, 0.035, 1.3, 0, 0.53, 0.02), block(0.94, 0.26, 0.44, 0, 0.67, 1.14, 0.04), block(0.9, 0.3, 0.46, 0, 0.7, -1.1, 0.04), block(0.5, 0.2, 0.09, 0, 1.04, 0.47, 0.03)],
    [foil, block(0.9, 0.04, 2.5, 0, 0.45, 0), block(0.4, 0.2, 0.3, -0.22, 0.95, -1.1, 0.03), block(0.8, 0.02, 0.36, 0, 0.81, 1.14)],
    [cloth, ...side((s) => [block(0.52, 0.06, 0.46, s * 0.42, 0.77, -0.14, 0.03)])],
    [dark, ...side((s) => [block(0.34, 0.03, 0.36, s * 0.42, 0.565, 0.42), block(0.13, 0.13, 0.04, s * 0.36, 0.68, 1.37, 0.03)]), block(0.42, 0.13, 0.015, 0, 1.05, 0.42, 0.005), block(0.06, 0.05, 0.16, 0, 0.92, 0.1), rod([0, 0.94, 0.12], [0, 1.06, 0.13], 0.018), block(0.3, 0.16, 0.24, 0.24, 0.93, -1.1, 0.03)],
    [amber, ...side((s) => [-1, 1].flatMap((e) => { const a = new THREE.CylinderGeometry(WHEEL + 0.09, WHEEL + 0.09, 0.3, 24, 1, true, Math.PI / 2 - 0.95, 1.9).rotateZ(Math.PI / 2); return [a.translate(s * TRACK, WHEEL, e * AXLE)] })), block(0.94, 0.035, 0.03, 0, 0.6, 1.37), block(0.9, 0.035, 0.03, 0, 0.62, -1.34)],
    [lamp, ...side((s) => [new THREE.CylinderGeometry(0.05, 0.05, 0.02, 20).rotateX(Math.PI / 2).translate(s * 0.36, 0.68, 1.395)])]])
  amber.side = THREE.DoubleSide
  const backs = [-1, 1].map((s) => solid(part(body, s * 0.42, 0.79, -0.36), [[cloth, block(0.5, 0.52, 0.05, 0, 0.28, 0, 0.02)], [metal, rod([-0.25, 0, -0.02], [-0.25, 0.56, -0.02], 0.018), rod([0.25, 0, -0.02], [0.25, 0.56, -0.02], 0.018), rod([-0.25, 0.56, -0.02], [0.25, 0.56, -0.02], 0.018)]]))
  const mast = part(body, 0, 0.8, 1.14), dish = new THREE.LatheGeometry(Array.from({ length: 9 }, (_, i) => new THREE.Vector2((i / 8) * 0.32, (i / 8) ** 2 * 0.1)), 28); dish.rotateX(0.75).translate(0, 1.0, 0)
  const bowl = std('#caa251', 0.45, 0.8, { side: THREE.DoubleSide }); solid(mast, [[metal, rod([0, 0, 0], [0, 1.0, 0], 0.022), rod([0, 1.0, 0], [0, 1.2, 0.18], 0.01)], [bowl, dish]])
  const eye = part(body, 0.34, 0.8, 1.2); solid(eye, [[metal, rod([0, 0, 0], [0, 0.42, 0], 0.02)], [dark, block(0.13, 0.11, 0.19, 0, 0.46, 0.02)], [foil, block(0.135, 0.04, 0.15, 0, 0.53, 0.01)]])
  // Wheels: woven metal with ridges, like the first ones on the Moon
  const ridges = Array.from({ length: 20 }, (_, i) => [-1, 1].map((s) => block(0.13, 0.016, 0.045, 0, 0, 0, 0.004).rotateY(s * 0.5).translate(s * 0.055, WHEEL, 0).rotateX((i / 20) * Math.PI * 2))).flat()
  const wheels = [[1, 1], [-1, 1], [1, -1], [-1, -1]].map(([s, e]) => {
    const turn = part(g, s * TRACK, WHEEL, e * AXLE), w = part(turn)
    solid(w, [[mesh, new THREE.CylinderGeometry(WHEEL - 0.015, WHEEL - 0.015, 0.22, 40, 1, true).rotateZ(Math.PI / 2), ...[-1, 1].map((k) => new THREE.TorusGeometry(WHEEL - 0.035, 0.028, 8, 40).rotateY(Math.PI / 2).translate(k * 0.11, 0, 0))], [metal, ...ridges.map((r) => r.clone()), new THREE.CylinderGeometry(0.1, 0.1, 0.2, 20).rotateZ(Math.PI / 2)], [dark, ...Array.from({ length: 6 }, (_, i) => block(0.03, WHEEL - 0.08, 0.07, 0, (WHEEL - 0.08) / 2, 0).translate(0.04, 0, 0).rotateX((i / 6) * Math.PI * 2))], [amber, new THREE.CylinderGeometry(0.045, 0.045, 0.23, 16).rotateZ(Math.PI / 2)]]); return { turn, w, s, e, y: 0 }
  })
  mesh.side = THREE.DoubleSide
  const bump = (x, z) => Math.sin(x * 2.7 + Math.sin(z * 1.9) * 1.3) * 0.6 + Math.sin(z * 4.1 + x * 1.3) * 0.4, at = { lean: 0, dive: 0, speed: 0 }, tilt = new THREE.Euler(0, 0, 0, 'YXZ')
  g.q = new THREE.Quaternion()
  g.update = (dt, calm) => {
    const r = rover, k = 1 - Math.exp(-dt * 6), shake = calm || r.air ? 0 : Math.min(1, Math.abs(r.speed) / 6), s = Math.sin(r.heading), c = Math.cos(r.heading)
    at.lean += ((r.speed * Math.abs(r.speed) * Math.tan(r.steer)) * 0.012 - at.lean) * k; at.dive += (Math.max(-0.07, Math.min(0.07, ((r.speed - at.speed) / Math.max(dt, 1e-3)) * 0.011)) - at.dive) * k; at.speed = r.speed
    let pitch = 0, roll = 0; for (const o of wheels) { const x = r.x + s * AXLE * o.e + c * TRACK * o.s, z = r.z + c * AXLE * o.e - s * TRACK * o.s; o.y += (bump(x, z) * 0.035 * shake + (r.air ? -0.07 : 0) - o.y) * Math.min(1, k * 4); o.turn.position.y = WHEEL + o.y; o.turn.rotation.y = r.steer * o.e; o.w.rotation.x = r.spin; pitch -= o.y * o.e / 4; roll += o.y * o.s / 4 }
    body.rotation.set(pitch * 0.6 - at.dive, 0, roll * 0.6 - at.lean); body.position.y = -Math.abs(at.dive) * 0.2
    g.position.set(r.x, r.y, r.z); g.quaternion.setFromEuler(tilt.set(r.pitch, r.heading, r.roll)); g.q.copy(g.quaternion).multiply(body.quaternion)
    backs.forEach((b) => { b.rotation.x = (1 - r.unfold) * 1.45 }); mast.rotation.x = -(1 - r.unfold) * 1.5; eye.rotation.x = -(1 - r.unfold) * 1.5
  }
  return g
}

const trackVertex = /* glsl */ `varying vec2 vP; void main() { vP = uv; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.); }`
const trackFragment = /* glsl */ `varying vec2 vP; uniform vec3 uTint;
void main() { // pressed ground with the V of the wheel's ridges, and a raised edge
  float x = abs(vP.x - .5) * 2., in1 = smoothstep(.8, .7, x), rim = smoothstep(1., .86, x) * (1. - in1), v = smoothstep(-.1, .5, sin((vP.y * 4. + x * .55) * 6.2832)), ends = smoothstep(0., .07, vP.y) * smoothstep(1., .93, vP.y);
  gl_FragColor = vec4(mix(uTint, vec3(0.), step(.01, in1)), max(in1 * (.26 + .26 * v), rim * .16) * (.55 + .45 * ends));
  #include <colorspace_fragment>
}`
export function makeTracks(mars, ground) {
  const t = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.27, 0.42).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ vertexShader: trackVertex, fragmentShader: trackFragment, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8, uniforms: { uTint: { value: new THREE.Color(mars ? '#c98d62' : '#a5a29a') } } }), TRACKS)
  t.count = 0; t.frustumCulled = false; t.renderOrder = 1; const o = new THREE.Object3D(), up = new THREE.Vector3(0, 1, 0), n = new THREE.Vector3(), q = new THREE.Quaternion(); let done = 0
  t.update = () => {
    if (rover.laid < done) done = 0; if (done === rover.laid) { t.count = Math.min(done, TRACKS); return }
    for (done = Math.max(done, rover.laid - TRACKS); done < rover.laid; done++) { const i = done % TRACKS, p = rover.tracks[i], e = 0.4; n.set(ground(p.x - e, p.z) - ground(p.x + e, p.z), 2 * e, ground(p.x, p.z - e) - ground(p.x, p.z + e)).normalize(); o.position.set(p.x, p.y + 0.008, p.z); o.quaternion.setFromUnitVectors(up, n).multiply(q.setFromAxisAngle(up, p.heading)); o.updateMatrix(); t.setMatrixAt(i, o.matrix) }
    t.count = Math.min(done, TRACKS); t.instanceMatrix.needsUpdate = true
  }
  return t
}
