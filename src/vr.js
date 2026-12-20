// A first test for VR headsets: stand on the Moon beside the ship, look around and jump from place to place.
// Its own page (vr.html). Metres: x east, y up, z south, with the ship in the middle.
import '@fontsource-variable/figtree'
import './vr.css'
import * as THREE from 'three'
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'
import { enu, unit, sub, dot, cross, add } from './flight.js'
import { mission, prepare } from './mission.js'
import { FEET, DECK, stones, blocks } from './walk.js'
import { cleared, placeRover, roverSolid, rover } from './rover.js'
import { makeShip, makeMaterials } from './rocket.js'
import { makeLift } from './astronaut.js'
import { makeBox } from './buggy.js'
import { loadGround } from './Ground.jsx'
import { loadStars, bvTint } from './Tonight.jsx'
import { loadTexture } from './textures.js'
import { starVertex, starFragment } from './space.js'
import { makeVrGround } from './vrground.js'
import places from './places.json'

const $ = (id) => document.getElementById(id), AMBER = '#e5a84b', CREDIT = 'Ground: NASA/GSFC/Intuitive Machines and NASA LOLA. A simulation, not a SpaceX product.', LIMIT = 60, G = 1.62, V = (a) => new THREE.Vector3(...a)
const gl = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' })
gl.setPixelRatio(Math.min(devicePixelRatio, 1.75)); gl.setSize(innerWidth, innerHeight); document.body.prepend(gl.domElement)
gl.shadowMap.enabled = true; gl.shadowMap.type = THREE.PCFShadowMap; gl.shadowMap.autoUpdate = false; gl.toneMapping = THREE.ACESFilmicToneMapping; gl.toneMappingExposure = 1.25
gl.xr.enabled = true; gl.xr.setReferenceSpaceType('local-floor')
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, 0.1, 90000), rig = new THREE.Group(); camera.position.y = 1.65; rig.add(camera); scene.add(rig)
addEventListener('resize', () => { if (gl.xr.isPresenting) return; camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); gl.setSize(innerWidth, innerHeight) })

const head = new THREE.Vector3(), world = { solid: [], ground: () => 0, sun: null, light: null }
const headAt = () => camera.getWorldPosition(head)

async function build() {
  await new Promise((r) => setTimeout(r, 30)); prepare()
  const { plan } = mission, T = plan.marks.land + 60, place = places.find((p) => p.id === plan.site.id)
  const [land, stars, day, clouds] = await Promise.all([loadGround(place, true), loadStars().catch(() => ({ stars: [] })), loadTexture('earth_day'), loadTexture('earth_clouds'), document.fonts.load("500 40px 'Figtree Variable'").catch(() => {})])
  const site = plan.siteAt(T), moon = plan.moon(T), f = enu(unit(sub(site, moon)), plan.moonAxes(T)[1]), local = (d) => [dot(d, f.e), dot(d, f.u), -dot(d, f.n)]
  const sun = V(local(plan.sun(T))).normalize(), up = f.u, flat = unit(add(plan.normal, up, -dot(plan.normal, up))), door = local(cross(up, flat)), out = Math.atan2(-door[0], -door[2])
  const { group, ground } = await makeVrGround(gl, land, plan.site, sun, (k) => { $('say').textContent = `Preparing the Moon, ${Math.round(k * 100)}%` })
  land.geometry.dispose(); scene.add(group); world.ground = ground; world.sun = sun

  // Ship, lift, box
  const mats = makeMaterials(), ship = makeShip(mats, 'moon'), lift = makeLift(mats), zz = V(local(flat)), yy = new THREE.Vector3(0, 1, 0)
  ship.position.y = FEET; ship.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(yy.clone().cross(zz), yy, zz)); ship.setLegs(1); ship.setDoor(1, 1); ship.plume.set(0, 0, 500, 0); lift.set(DECK); ship.add(lift)
  placeRover(out); const b = rover.home, box = makeBox(); box.position.set(b.x, ground(b.x, b.z), b.z); box.rotation.y = b.heading; box.update(); scene.add(ship, box)

  // Stones, with far fewer faces than in the flight
  const raw = new THREE.IcosahedronGeometry(1, 2); raw.deleteAttribute('normal'); raw.deleteAttribute('uv'); const shape = mergeVertices(raw), p = shape.attributes.position, v = new THREE.Vector3(), o = new THREE.Object3D(), c = new THREE.Color(), tint = new THREE.Color('#77746d')
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const n = 0.86 + 0.2 * Math.sin(v.x * 3.1 + v.y * 2.3) * Math.cos(v.z * 2.7 + v.x) + 0.09 * Math.sin(v.y * 7 + v.z * 6); p.setXYZ(i, v.x * n, v.y * n, v.z * n) } shape.computeVertexNormals()
  const all = stones(false), rocks = all.filter((r) => !cleared(out, r.x, r.z, r.size) && r.size / Math.hypot(r.x, r.z) > 0.0012), heap = new THREE.InstancedMesh(shape, new THREE.MeshStandardMaterial({ color: '#fff', roughness: 1 }), rocks.length); heap.castShadow = heap.receiveShadow = true
  rocks.forEach((r, i) => { o.position.set(r.x, ground(r.x, r.z) + r.size * 0.12, r.z); o.rotation.set(0, r.turn, 0); o.scale.set(r.size, r.size * r.flat, r.size * (0.75 + r.flat * 0.4)); o.updateMatrix(); heap.setMatrixAt(i, o.matrix); heap.setColorAt(i, c.copy(tint).multiplyScalar(r.tone)) }); scene.add(heap)
  world.solid = [...blocks(out, all), ...roverSolid()]

  // Light
  const light = new THREE.DirectionalLight(new THREE.Color(1, 0.97, 0.93), 3.3); light.castShadow = true; light.shadow.mapSize.set(2048, 2048); light.shadow.bias = -0.00004; light.shadow.normalBias = 0.03; Object.assign(light.shadow.camera, { left: -38, right: 38, top: 38, bottom: -38, near: 100, far: 1100 }); light.shadow.camera.updateProjectionMatrix(); world.light = light
  scene.add(light, light.target, new THREE.HemisphereLight('#000', '#8c8981', 0.6))
  const dome = new THREE.Scene(), pm = new THREE.PMREMGenerator(gl); dome.add(new THREE.Mesh(new THREE.SphereGeometry(10, 32, 24), new THREE.ShaderMaterial({ side: THREE.BackSide, vertexShader: 'varying vec3 p; void main() { p = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'varying vec3 p; void main() { float y = normalize(p).y; gl_FragColor = vec4(mix(mix(vec3(.018, .017, .015), vec3(.147, .141, .119), 1. - exp(min(y, 0.) * 14.)), mix(vec3(.023, .022, .020), vec3(.0003), 1. - exp(-max(y, 0.) * 4.)), smoothstep(-.02, .02, y)), 1.); }' })))
  const keep = gl.toneMapping; gl.toneMapping = THREE.NoToneMapping; scene.environment = pm.fromScene(dome, 0.01).texture; scene.environmentIntensity = 0.75; gl.toneMapping = keep; pm.dispose()

  // Sky: stars, the Sun, and the Earth at its true size and phase
  const sky = new THREE.BufferGeometry(), at = stars.stars.flatMap(([ra, dec]) => { const a = (ra * Math.PI) / 180, d = (dec * Math.PI) / 180; return local([Math.cos(d) * Math.cos(a), Math.cos(d) * Math.sin(a), Math.sin(d)]).map((n) => n * 80000) })
  sky.setAttribute('position', new THREE.Float32BufferAttribute(at, 3)); sky.setAttribute('mag', new THREE.Float32BufferAttribute(stars.stars.map((s) => s[2]), 1)); sky.setAttribute('tint', new THREE.Float32BufferAttribute(stars.stars.flatMap((s) => bvTint(s[3])), 3))
  const dots = new THREE.Points(sky, new THREE.ShaderMaterial({ uniforms: { uDpr: { value: 1.2 } }, vertexShader: starVertex, fragmentShader: starFragment, depthWrite: false, transparent: true, blending: THREE.AdditiveBlending })); dots.frustumCulled = false; scene.add(dots)
  const face = (m, dir, far) => { m.position.copy(dir).multiplyScalar(far); m.lookAt(0, 0, 0); scene.add(m); return m }
  face(new THREE.Mesh(new THREE.PlaneGeometry(9000, 9000), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: 'varying vec2 p; void main() { p = position.xy / 4500.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'varying vec2 p; void main() { float d = length(p); gl_FragColor = vec4(vec3(1., .97, .92) * (smoothstep(.074, .066, d) + .16 * exp(-d * 9.) * smoothstep(1., .3, d)), 1.); }' })), sun, 70000)
  const small = (t) => { const k = Object.assign(document.createElement('canvas'), { width: 1024, height: 512 }), x = k.getContext('2d'); x.translate(0, 512); x.scale(1, -1); x.drawImage(t.image, 0, 0, 1024, 512); t.dispose(); const n = new THREE.CanvasTexture(k); n.colorSpace = THREE.SRGBColorSpace; return n } // the loaders keep pictures upside down
  const far = sub([0, 0, 0], site), km = Math.hypot(...far), ax = plan.earthAxes(T).map(local), earth = new THREE.Mesh(new THREE.SphereGeometry(60000 * 6371 / km, 48, 32), new THREE.ShaderMaterial({ uniforms: { uDay: { value: small(day) }, uClouds: { value: small(clouds) }, uSun: { value: sun } }, vertexShader: 'varying vec2 vU; varying vec3 vN, vW; void main() { vU = uv; vN = mat3(modelMatrix) * normal; vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: 'varying vec2 vU; varying vec3 vN, vW; uniform sampler2D uDay, uClouds; uniform vec3 uSun; void main() { vec3 n = normalize(vN); float l = smoothstep(-.06, 1., dot(n, uSun)), rim = pow(1. - max(dot(n, normalize(cameraPosition - vW)), 0.), 3.); vec3 c = mix(texture2D(uDay, vU).rgb, vec3(.9), texture2D(uClouds, vU).r * .8); gl_FragColor = vec4((c * 1.5 + vec3(.2, .4, .9) * rim * .9) * l, 1.);\n#include <colorspace_fragment>\n}' }))
  earth.position.copy(V(local(unit(far)))).multiplyScalar(60000); earth.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(V(ax[0]), V(ax[1]), V(ax[2]))); scene.add(earth)

  // Start a few steps from the lift, with the box ahead
  let start = [0, 15]; for (let i = 0; i < 60; i++) { const a = out - (i % 12) * 0.06, d = 14 + Math.floor(i / 12), x = Math.sin(a) * d, z = Math.cos(a) * d; if (all.every((r) => r.size < 0.12 || Math.hypot(r.x - x, r.z - z) > 2.5 + r.size) && free(x, z)) { start = [x, z]; break } }
  rig.position.set(start[0], 0, start[1]); turnTo(Math.atan2(b.x - rig.position.x, b.z - rig.position.z) + 0.35); moveLight()
}
// heading h looks along (sin h, cos h)
const turnTo = (h) => { rig.rotation.y = h + Math.PI }
// What stands here does not move, so the shadows are drawn only after a jump
function moveLight() { headAt(); const { light, sun } = world; light.target.position.set(head.x, 0, head.z); light.position.copy(light.target.position).addScaledVector(sun, 600); gl.shadowMap.needsUpdate = true }

// Getting about: point, let go, and you are there. No gliding, which is what makes people feel sick
const arc = new THREE.InstancedMesh(new THREE.SphereGeometry(0.014, 8, 6), new THREE.MeshBasicMaterial({ color: '#fff', toneMapped: false }), 40), ring = new THREE.Mesh(new THREE.RingGeometry(0.3, 0.36, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: AMBER, toneMapped: false, transparent: true, depthWrite: false }))
arc.frustumCulled = false; arc.visible = ring.visible = false; scene.add(arc, ring)
const veil = new THREE.Mesh(new THREE.SphereGeometry(0.5, 16, 12), new THREE.MeshBasicMaterial({ color: '#000', side: THREE.BackSide, transparent: true, opacity: 0, depthTest: false, depthWrite: false })); veil.renderOrder = 99; veil.frustumCulled = false; veil.visible = false; camera.add(veil)
const from = new THREE.Vector3(), dir = new THREE.Vector3(), spot = new THREE.Vector3(), dummy = new THREE.Object3D(); let hop = null, jumps = 0
export const free = (x, z, solid = world.solid) => Math.hypot(x, z) < LIMIT && solid.every(([a, b, r]) => Math.hypot(x - a, z - b) > r + 0.35)
function aim(origin, way) { // a throw in the Moon's gravity; true when it ends somewhere you can stand
  let t = 0, n = 0, hit = false; const speed = 5.5
  for (; t < 6; t += 0.05) { const x = origin.x + way.x * speed * t, y = origin.y + way.y * speed * t - (G * t * t) / 2, z = origin.z + way.z * speed * t, floor = world.ground(x, z); if (y <= floor) { spot.set(x, floor, z); hit = true; break } if (Math.round(t / 0.05) % 2 === 0 && n < 40) { dummy.position.set(x, y, z); dummy.updateMatrix(); arc.setMatrixAt(n++, dummy.matrix) } }
  const ok = hit && free(spot.x, spot.z); arc.count = n; arc.instanceMatrix.needsUpdate = true; arc.visible = true; arc.material.color.set(ok ? AMBER : '#7a7a7a'); ring.visible = ok; ring.position.set(spot.x, spot.y + 0.02, spot.z); return ok
}
const jump = (act) => { if (!hop) { hop = { t: 0, act }; veil.visible = true } }
const go = (x, z) => jump(() => { headAt(); rig.position.x += x - head.x; rig.position.z += z - head.z; rig.position.y = world.ground(x, z); rig.updateMatrixWorld(true); moveLight(); jumps++; if (jumps === 2) sign.visible = false })
const spin = (a) => jump(() => { headAt(); const x = head.x, z = head.z; rig.rotation.y += a; rig.updateMatrixWorld(true); headAt(); rig.position.x += x - head.x; rig.position.z += z - head.z })

// A short instruction in front of you, gone after two jumps
const sign = (() => {
  const c = Object.assign(document.createElement('canvas'), { width: 1024, height: 320 }), t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace
  const m = new THREE.Mesh(new THREE.PlaneGeometry(1.28, 0.4), new THREE.MeshBasicMaterial({ map: t, transparent: true, toneMapped: false })); m.visible = false; m.position.set(0, 1.25, -2); rig.add(m)
  m.write = () => { const x = c.getContext('2d'); x.clearRect(0, 0, 1024, 320); x.fillStyle = 'rgba(0,0,0,.72)'; x.fillRect(0, 0, 1024, 320); x.fillStyle = '#f1f0ed'; x.textBaseline = 'middle'; x.font = "500 52px 'Figtree Variable', sans-serif"; x.fillText('You are on the Moon', 56, 78); x.fillStyle = '#c9c7c2'; x.font = "400 38px 'Figtree Variable', sans-serif"; x.fillText('Hold the trigger or push the stick, then let go to jump', 56, 168); x.fillText('Stick left or right to turn', 56, 232); t.needsUpdate = true }
  return m
})()

const hands = [0, 1].map((i) => {
  const h = gl.xr.getController(i), grip = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.035, 0.12).translate(0, 0, 0.03), new THREE.MeshStandardMaterial({ color: '#d6d3cb', roughness: 0.6 })); h.add(grip); rig.add(h); const s = { h, held: false, push: false, turned: false, pad: null, ok: false }
  h.addEventListener('connected', (e) => { s.pad = e.data.gamepad; grip.visible = !e.data.hand }); h.addEventListener('disconnected', () => { s.pad = null; s.held = s.push = false })
  h.addEventListener('selectstart', () => { s.held = true }); h.addEventListener('selectend', () => { if (s.held) land(s); s.held = false }); return s
})
function land(s) { if (s.ok && !hop) go(spot.x, spot.z); s.ok = false }
function steer() {
  let aiming = false
  for (const s of hands) {
    const a = s.pad?.axes || [], x = a[2] || 0, y = a[3] || 0
    if (!s.held && y < -0.7 && Math.abs(x) < 0.6) s.push = true
    else if (s.push && Math.hypot(x, y) < 0.3) { s.push = false; land(s) }
    if (!s.push && Math.abs(x) > 0.7 && Math.abs(y) < 0.6) { if (!s.turned) { s.turned = true; spin(x > 0 ? -Math.PI / 6 : Math.PI / 6) } } else if (Math.abs(x) < 0.3) s.turned = false
    if ((s.held || s.push) && !aiming) { aiming = true; s.h.updateWorldMatrix(true, false); s.ok = aim(from.setFromMatrixPosition(s.h.matrixWorld), dir.set(0, 0, -1).transformDirection(s.h.matrixWorld)) }
  }
  if (!aiming) arc.visible = ring.visible = false
}

// Without a headset: drag to look, click the ground to jump there
{
  let was = null; const el = gl.domElement, look = new THREE.Euler(0, 0, 0, 'YXZ'), ray = new THREE.Raycaster()
  el.addEventListener('pointerdown', (e) => { was = { x: e.clientX, y: e.clientY, moved: 0 }; el.setPointerCapture(e.pointerId) })
  el.addEventListener('pointermove', (e) => { if (!was || gl.xr.isPresenting) return; const dx = e.clientX - was.x, dy = e.clientY - was.y; was.x = e.clientX; was.y = e.clientY; was.moved += Math.abs(dx) + Math.abs(dy); look.setFromQuaternion(camera.quaternion); look.y += dx * 0.004; look.x = Math.min(1.45, Math.max(-1.45, look.x + dy * 0.004)); camera.quaternion.setFromEuler(look) })
  el.addEventListener('pointerup', (e) => { if (was && was.moved < 6 && world.light && !gl.xr.isPresenting) { ray.setFromCamera(new THREE.Vector2((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2), camera); const { origin: o, direction: d } = ray.ray; if (d.y < -0.02) { const k = -o.y / d.y, x = o.x + d.x * k, z = o.z + d.z * k; if (free(x, z)) go(x, z) } } was = null })
}

// How smoothly it ran, so the result can be read after taking the headset off
const times = []; let last = 0
export const summary = (ms, target) => { const s = [...ms].sort((a, b) => a - b), avg = s.reduce((a, b) => a + b, 0) / s.length, slow = s[Math.floor(s.length * 0.99)]; return `Last visit: ${Math.round(1000 / avg)} frames a second on average, ${Math.round(1000 / slow)} in the slowest moments${target ? ` (the headset asks for ${Math.round(target)})` : ''}` }
function frame(now) {
  const ms = now - last, dt = Math.min(ms, 100) / 1000; last = now
  if (gl.xr.isPresenting) { if (ms < 1000) times.push(ms); steer() }
  if (hop) { hop.t += dt; if (hop.act && hop.t > 0.12) { hop.act(); hop.act = null } veil.material.opacity = hop.t < 0.12 ? hop.t / 0.12 : Math.max(0, 1 - (hop.t - 0.14) / 0.18); if (hop.t > 0.34) { hop = null; veil.visible = false } }
  gl.render(scene, camera)
}

async function enter() {
  try {
    const session = await navigator.xr.requestSession('immersive-vr', { requiredFeatures: ['local-floor'], optionalFeatures: ['hand-tracking'] }); times.length = 0; let rate = 0
    try { const list = session.supportedFrameRates; if (list?.length) { rate = list.includes(72) ? 72 : list[0]; await session.updateTargetFrameRate(rate) } } catch { rate = 0 }
    session.addEventListener('end', () => { sign.visible = arc.visible = ring.visible = false; camera.position.set(0, 1.65, 0); camera.quaternion.identity(); camera.fov = 62; camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); gl.setSize(innerWidth, innerHeight); if (times.length > 200) { $('result').textContent = summary(times.slice(90), rate); $('result').hidden = false } })
    sign.write(); sign.visible = jumps < 2; await gl.xr.setSession(session); gl.xr.setFoveation(0.7)
  } catch (e) { console.error(e); sign.visible = false; $('say').textContent = 'VR could not start. Allow it when the headset asks, then try again.' }
}

build().then(async () => {
  $('credit').textContent = CREDIT; gl.setAnimationLoop(frame); $('enter').addEventListener('click', enter)
  const ok = await navigator.xr?.isSessionSupported('immersive-vr').catch(() => false); $('enter').hidden = !ok
  $('say').textContent = ok ? 'Make some free space around you, then press Enter VR.' : 'Open this page in the browser of your VR headset. Here you can drag to look and click the ground to jump.'
  document.body.dataset.ready = ''
}).catch((e) => { console.error(e); $('say').textContent = 'The Moon could not be prepared. Reload to try again.' })
window.__vr = { gl, scene, camera, rig, world, hands, go, spin, times, free, summary, get jumps() { return jumps } }
