import { useEffect, useMemo, useRef, useState } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import * as A from 'astronomy-engine'
import { ROCKET, PAD, RE, add, sub, mul, dot, cross, unit, len, enu } from './flight.js'
import { loopOf, marsAir } from './mars.js'
import { ask } from './store.js'
import { mission, PLACES, VIEWS, flyTo, prepare, jump, advance, partAt, rate, clock, showAt } from './mission.js'
import * as S from './space.js'
import { makeShip, makeBooster, makePad, makeMaterials, makeHeat } from './rocket.js'
import { makeSite } from './site.js'
import { makeCabin } from './cabin.js'
import { makeCrowd, makeGlare, SCREEN, frameCrowd, shoreAt, heard, EYE } from './crowd.js'
import { makeSurface, makeLift } from './astronaut.js'
import { walk, startWalk, stepWalk, skipRide, leaveWalk, jumpUp, plantFlag, takeFlag, still, groundUnder, blocks, now, onEarth } from './walk.js'
import { rover, roverCan, roverDo, closeLock, toBox, toRover, BOLTS } from './rover.js'
import { loadTexture, flightTexture, smallScreen } from './textures.js'
import { loadGround } from './Ground.jsx'
import { loadStars, bvTint } from './Tonight.jsx'
import places from './places.json'
import { rumble, motor, effect, flightSound } from './sound.js'
import { narrate, hush, wakeVoice, caption } from './narrator.js'
import { reduced } from './sim.js'
import { ICONS } from './icons.jsx'

const clamp = (n, a, b) => Math.min(b, Math.max(a, n)), smooth = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x) }
const M = 0.001, MOUNT = 20, STACK = 72.4 // km per metre; height of the launch mount; where the ship sits on the booster
const flat = (v, up) => add(v, up, -dot(v, up))
const set3 = (o, a, s = 1) => o.set(a[0] * s, a[1] * s, a[2] * s)

// Where everything is at one moment, in km from the Earth's centre
function worldAt(plan, T) {
  const m = plan.marks, ship = plan.shipAt(T), booster = plan.boosterAt(T), moon = plan.moon(T), joined = T < m.sep
  const lift = T < m.sep ? 1 : 0, gap = joined ? STACK : STACK * (1 - smooth((T - m.sep) / 240))
  const bottom = add(ship.r, ship.axis, MOUNT * M * (lift || 1 - smooth((T - m.sep) / 240)))
  const onMoon = T > m.brake - 4e4, legs = smooth((T - m.final + 20) / 9)
  let base = T > m.depart ? ship.r : add(bottom, ship.axis, gap * M)
  if (legs > 0) base = add(base, unit(sub(ship.r, moon)), 4.2 * legs * M)
  const bBase = joined ? bottom : add(booster.r, booster.axis, T < m.catch ? MOUNT * M * (1 - smooth((T - m.sep) / 60)) : 0)
  const home = onMoon ? moon : [0, 0, 0], up = unit(sub(base, home)), vel = onMoon ? sub(ship.v, plan.moonV(T)) : ship.v
  const ground = cross(plan.spin, ship.r), wind = T < m.sep ? sub(ship.v, ground) : vel
  let fwd = flat(vel, up); fwd = len(fwd) > 0.02 && T < m.final ? unit(fwd) : unit(cross(mul(plan.normal, onMoon ? -1 : 1), up))
  if (plan.to === 'mars' && onMoon) fwd = unit(cross(plan.pole, up))
  // Entering the air of Mars: the wind on the hull and how hot it gets
  let air = null, heat = 0
  if (plan.to === 'mars' && T > m.brake - 60 && T < m.land) {
    const r = sub(ship.r, moon), h = len(r) - plan.dest.R; air = sub(vel, mul(sub(sub(plan.siteAt(T + 1), plan.siteAt(T - 1)), sub(plan.moon(T + 1), plan.moon(T - 1))), 0.5))
    heat = smooth((Math.sqrt(marsAir(h)) * len(air) ** 3 - 0.35) / 6)
  }
  return { T, ship, booster, joined, base, bBase, moon, onMoon, up, fwd, vel: wind, legs, air, heat }
}

const SHOTS = { // frame, yaw, pitch, distance in metres, field of view, slow drift
  low: ['local', 2.35, 0.2, 430, 38, 0.012], chase: ['local', 2.2, 0.16, 210, 40, 0.015], split: ['local', 1.45, 0.08, 330, 40, 0.01],
  boost: ['local', 1.1, 0.22, 190, 40, 0.02], boostfall: ['local', 0.7, 0.5, 170, 42, 0.03], orbit: ['local', 2.5, 0.2, 130, 42, 0.03], refuel: ['local', 2.05, 0.26, 135, 42, 0.02],
  burn: ['local', 2.65, 0.13, 150, 42, 0.012], between: ['sunside', 0.55, 0.1, 125, 42, 0.02], entry: ['local', 0.85, 0.1, 165, 42, 0.014], glide: ['local', 2.35, 0.24, 190, 42, 0.02], flip: ['local', 1.75, 0.14, 230, 40, 0.012], leaving: ['away', 0.2, 0.12, 120, 42, 0.014], arrive: ['moonward', 2.78, 0.08, 120, 42, 0.012], landed: ['sunward', 0.75, 0.07, 150, 42, 0.02],
}

// The site's own axes and, once down, which way the crew door faces
const siteFrame = (plan, w) => { const site = plan.siteAt(w.T); return { site, ...enu(unit(sub(site, w.moon)), plan.moonAxes(w.T)[1]) } }
const across = (plan, w, axis) => unit(flat(plan.to === 'mars' && w.onMoon ? mul(plan.pole, w.T > plan.marks.brake - 500 ? -1 : 1) : plan.normal, axis))
const doorWay = (plan, w) => { const f = siteFrame(plan, w), d = mul(cross(w.ship.axis, across(plan, w, w.ship.axis)), -1); return Math.atan2(dot(d, f.e), -dot(d, f.n)) }

// Behind the astronaut, or through the visor
function walkLens(plan, w, aspect, ground) {
  const { site, e, u, n } = siteFrame(plan, w), a = walk.yaw, inside = walk.view === 'inside', p = clamp(walk.pitch, inside ? -1.2 : -0.45, inside ? 1.2 : 1.35)
  const d = [Math.sin(a) * Math.cos(p), -Math.sin(p), Math.cos(a) * Math.cos(p)], world = (v) => add(add(mul(e, v[0]), u, v[1]), n, -v[2])
  const eye = [walk.x, walk.y + (inside ? 1.74 : 1.25), walk.z]; let at = eye
  if (inside) at = [eye[0] + Math.sin(walk.heading) * 0.12, eye[1], eye[2] + Math.cos(walk.heading) * 0.12]
  else {
    let far = walk.dist * walk.zoom * (aspect < 0.8 ? 1.25 : 1), hull = (v) => Math.hypot(v[0], v[2]) < 5.2 && v[1] > 3.6
    do { at = eye.map((c, i) => c - d[i] * far); far *= 0.9 } while (hull(at) && far > 1)
    at[1] = Math.max(at[1], ground(at[0], at[2]) + 0.35)
  }
  const aim = inside ? at.map((c, i) => c + d[i] * 10) : eye, pos = add(site, world(at), M)
  return { shot: 'walk', pos, look: add(site, world(aim), M), up: u, fov: clamp((inside ? (aspect < 0.8 ? 74 : 62) : aspect < 0.8 ? 50 : 44) * (inside ? walk.zoom : 1), 25, 88) }
}

// Among the people on the shore, in front of the big screen
function earthLens(plan, w, aspect, time) {
  const { site, u, f, r } = shoreAt(plan, w.T), at = (x, y, z) => add(add(add(site, r, x * M), u, y * M), f, -z * M), sway = reduced() ? 0 : 1
  return { shot: 'crowd', party: true, pos: at(2.2 + Math.sin(time * 0.17) * 0.7 * sway, 3.25 + Math.sin(time * 0.9) * 0.02 * sway, aspect < 0.8 ? 10 : 8), look: at(0, SCREEN.y - 1.6, SCREEN.z), up: u, fov: aspect < 0.8 ? 62 : 44, near: 0.5, crowd: { site, u, f, r } }
}

function crowdLens(plan, w, base, axis, aspect) {
  const { site, u, f, r } = shoreAt(plan, w.T), { yaw, pitch, zoom } = mission, target = add(base, axis, (w.joined ? -10 : 24) * M), see = (p) => { const d = sub(target, p), a = dot(d, u), b = dot(d, f), c = dot(d, r); return { el: Math.atan2(a, Math.hypot(b, c)), az: Math.atan2(c, b), far: len(d) } }
  const first = see(add(site, u, EYE * M)), shot = frameCrowd((first.el * 180) / Math.PI, first.far), pos = add(add(site, u, EYE * M), f, -shot.back * M), now = see(pos)
  const fov = clamp(shot.fov * (aspect < 0.8 ? 1.35 : 1) * zoom, 0.6, 75), slow = clamp(fov / 45, 0.1, 1), az = now.az + yaw * slow, el = clamp(now.el + ((shot.aim * Math.PI) / 180 - first.el) * Math.min(zoom, 1) + pitch * slow, -0.5, 1.5)
  const dir = add(mul(add(mul(f, Math.cos(az)), r, Math.sin(az)), Math.cos(el)), u, Math.sin(el))
  return { shot: 'crowd', pos, look: add(pos, dir), up: u, fov, near: shot.back * 0.3, crowd: { site, u, f, r } }
}

function lens(plan, w, aspect, ground) {
  if (walk.on) return walkLens(plan, w, aspect, ground)
  const { T } = w, m = plan.marks, part = partAt(mission.s), { yaw, pitch, zoom, view } = mission
  const back = part.phase === 'return' && !w.joined, along = (mission.s - part.s)
  let shot = part.shot
  if (view === 'map') shot = 'map'
  else if (view === 'inside') shot = 'inside'
  else if (view === 'onboard') shot = 'onboard'
  else if (view === 'crowd' && T < m.catch + 60) shot = 'crowd'
  else if (view === 'ground' && T < m.catch + 60) shot = back ? 'tower' : 'pad'
  else if (view === 'ground' && T > m.final - 60) shot = 'touchdown'
  else if (view === 'follow') shot = back ? 'boost' : T < 13 ? 'low' : SHOTS[part.shot] ? part.shot : 'chase'
  else if (view === 'ground' || view === 'crowd') shot = SHOTS[part.shot] ? part.shot : 'chase'
  const tall = aspect < 0.8 ? 1.5 : 1
  const axis = back ? w.booster.axis : w.ship.axis, base = back ? w.bBase : w.base

  if (shot === 'crowd') return crowdLens(plan, w, base, axis, aspect)
  if (shot === 'map' && plan.sunAt) { // seen from above the Sun
    const mid = plan.sunAt(T), z = [0, -0.39777, 0.91748], end = unit(flat(sub(plan.moon(m.brake), plan.sunAt(m.brake)), z)), side = cross(z, end), p = clamp(0.95 + pitch, 0.1, 1.5), a = yaw + 2.2
    const dir = add(mul(add(mul(end, Math.cos(a)), side, Math.sin(a)), Math.cos(p)), z, Math.sin(p))
    return { shot, pos: add(mid, dir, 1.496e8 * Math.max(4.5, 4.9 / aspect) * zoom), look: mid, up: z, fov: 42 }
  }
  if (shot === 'map') {
    const mid = mul(w.moon, 0.5), x = unit(w.moon), z = plan.normal, y = cross(z, x), p = clamp(1.05 + pitch, 0.1, 1.5), a = yaw - Math.PI / 2
    const dir = add(mul(add(mul(x, Math.cos(a)), y, Math.sin(a)), Math.cos(p)), z, Math.sin(p))
    return { shot, pos: add(mid, dir, len(w.moon) * Math.max(1.28, 1.62 / aspect) * zoom), look: mid, up: z, fov: 42 }
  }
  if (shot === 'inside') { // the seat faces the best view: ahead over the horizon, back at Earth, or towards the Moon
    let up = w.up, ahead
    if (part.shot === 'leaving') { ahead = unit(mul(w.base, -1)); up = plan.normal }
    else if (part.shot === 'map' || part.shot === 'arrive' || part.shot === 'between') { ahead = unit(sub(w.moon, w.base)); up = plan.normal }
    else {
      const fwd = w.onMoon ? unit(cross(plan.pole, up)) : w.fwd, R = w.onMoon ? plan.dest.R : RE, high = Math.max(0, len(sub(w.base, w.onMoon ? w.moon : [0, 0, 0])) - R), dip = Math.acos(R / (R + high)) * 0.95 + 0.07
      ahead = add(mul(fwd, Math.cos(dip)), up, -Math.sin(dip))
    }
    const right = unit(cross(ahead, up)), top = cross(right, ahead), a = -yaw, p = clamp(pitch * -1, -1.2, 1.2)
    const look = add(mul(add(mul(ahead, Math.cos(a)), right, Math.sin(a)), Math.cos(p)), top, Math.sin(p)), pos = add(w.base, w.ship.axis, 41 * M)
    return { shot, pos, look: add(pos, look), up: top, fov: clamp((aspect < 0.8 ? 74 : 60) * zoom, 25, 88), shake: 0.5, cabin: { ahead, right, top } }
  }
  if (shot === 'onboard') {
    const side = unit(flat(cross(axis, plan.normal), axis)), h = back ? 62 : 33, out = back ? 7.6 : 7.2
    const s = add(mul(side, Math.cos(yaw + 0.5)), cross(axis, side), Math.sin(yaw + 0.5))
    const pos = add(add(base, axis, h * M), s, out * M)
    return { shot, pos, look: add(add(base, axis, (h - 60) * M), s, (13 + pitch * 40) * M), up: s, fov: clamp(62 * zoom, 25, 85), shake: 0.3 }
  }
  if (shot === 'pad' || shot === 'tower' || shot === 'touchdown') {
    const moonSide = shot === 'touchdown', site = moonSide ? plan.siteAt(T) : plan.padAt(T), g = enu(unit(sub(site, moonSide ? w.moon : [0, 0, 0])), (moonSide ? plan.moonAxes(T) : plan.earthAxes(T))[1])
    const sun = plan.sun(T), sunAz = Math.atan2(dot(sun, g.e), dot(sun, g.n)), az = (moonSide ? sunAz + 1.0 : shot === 'tower' ? 2.0 : 2.35) + yaw
    const d = (moonSide ? 150 : shot === 'tower' ? 260 : 250) * tall * clamp(zoom, 0.35, 4), high = moonSide ? 14 : shot === 'tower' ? 30 : 4
    const pos = add(add(site, add(mul(g.e, Math.sin(az)), g.n, Math.cos(az)), d * M), g.u, (high + Math.max(0, pitch) * d) * M)
    const mid = add(base, axis, (moonSide ? 22 : back ? 34 : w.joined ? -8 : 20) * M), far = len(sub(mid, pos)) / M
    const size = moonSide ? 95 : back ? 150 : 190
    return { shot, pos, look: mid, up: g.u, fov: clamp((2 * Math.atan(size * tall / 2 / far) * 180) / Math.PI, 1.2, 46), shake: shot === 'pad' ? 0.6 : 0.2 }
  }
  let [frame, y0, p0, dist, fov, drift] = SHOTS[shot] || SHOTS.chase
  const apart = shot === 'split' && !w.joined ? len(sub(w.base, w.bBase)) / M : 0
  if (shot === 'split') dist = 250 + Math.max(0, apart - 60) * 1.15
  let up = w.up, fwd = w.fwd
  if (frame === 'away') { fwd = unit(w.base); up = plan.normal } else if (frame === 'moonward') { fwd = unit(sub(w.moon, w.base)); up = plan.normal }
  else if (frame === 'sunside') { fwd = plan.sun(T); up = [0, -0.39777, 0.91748] }
  else if (frame === 'sunward') fwd = unit(flat(plan.sun(T), up))
  if (back) { up = unit(w.bBase); fwd = unit(cross(plan.normal, up)) }
  const a = y0 + yaw + (reduced() ? 0 : along * drift), p = clamp(p0 + pitch, -1.4, 1.5), side = cross(fwd, up)
  const dir = add(mul(add(mul(fwd, Math.cos(a)), side, Math.sin(a)), Math.cos(p)), up, Math.sin(p))
  const target = apart ? add(mul(add(w.base, w.bBase), 0.5), axis, 32 * M) : add(base, axis, (back ? 34 : w.joined ? (shot === 'split' ? -4 : -10) : 24) * M)
  let pos = add(target, dir, dist * tall * zoom * M)
  const floor = w.onMoon ? plan.siteAt(T) : plan.padAt(T), n = unit(sub(floor, w.onMoon ? w.moon : [0, 0, 0])), h = dot(sub(pos, floor), n)
  if (h < 5 * M && len(sub(pos, floor)) < 3) pos = add(pos, n, 5 * M - h)
  return { shot, pos, look: target, up, fov }
}

// kind 0 is smoke along the ground: how many puffs, from when, for how long, how fast and how big
function puffs(kind, plan, [count, from, span, speed, scale] = []) {
  const born = [], way = []; let s = 11; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647)
  if (kind === 0) for (let i = 0; i < count; i++) {
    const a = rnd() * 6.283, v = (0.14 + rnd() ** 1.3) * speed; born.push(Math.cos(a) * 6, 3 + rnd() * 5, Math.sin(a) * 6, from + rnd() * span); way.push(Math.cos(a) * v, 0.5 + rnd() * 3, Math.sin(a) * v, scale)
  } else if (kind === 1) {
    let T = 3, last = null
    while (T < 78) {
      const p = plan.shipAt(T), o = plan.padAt(T), g = enu(unit(o), plan.earthAxes(0)[1]), d = sub(p.r, o), q = [dot(d, g.e) / M, dot(d, g.u) / M, -dot(d, g.n) / M], size = 9 + T * 0.75
      if (!last || Math.hypot(q[0] - last[0], q[1] - last[1], q[2] - last[2]) > size * 0.8) { last = q; born.push(q[0], q[1] - 45 + MOUNT, q[2], T + 0.12); way.push((rnd() - 0.5) * size, (rnd() - 0.5) * size, (rnd() - 0.5) * size, size) }
      T += 0.04
    }
  } else for (let i = 0; i < 260; i++) { const a = rnd() * 6.283; born.push(1, rnd(), 0, 0); way.push(Math.cos(a), 0, Math.sin(a), 0.8 + rnd() * 1.4) }
  const g = new THREE.InstancedBufferGeometry(); g.index = new THREE.PlaneGeometry(1, 1).index; g.setAttribute('position', new THREE.PlaneGeometry(1, 1).attributes.position)
  g.setAttribute('born', new THREE.InstancedBufferAttribute(new Float32Array(born), 4)); g.setAttribute('way', new THREE.InstancedBufferAttribute(new Float32Array(way), 4)); g.instanceCount = born.length / 4
  const m = new THREE.ShaderMaterial({ vertexShader: S.puffVertex, fragmentShader: S.puffFragment, transparent: true, depthWrite: false,
    uniforms: { uT: { value: 0 }, uKind: { value: kind }, uGlow: { value: 0 }, uDpr: { value: 1 }, uWind: { value: new THREE.Vector3(2.5, 0, 1.5) }, uLight: { value: new THREE.Vector3(1, 1, 1) }, uSunV: { value: new THREE.Vector3() } } })
  const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.renderOrder = 6; return o
}

// Some graphics chips cannot compare depths while reading them, and would leave everything in the dark. One pixel tells.
let soft = null
function softShadows() {
  if (soft !== null) return soft
  soft = true
  try {
    const g = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('webgl2'), p = g.createProgram()
    for (const [type, code] of [[g.VERTEX_SHADER, 'void main() { gl_Position = vec4(0., 0., 0., 1.); gl_PointSize = 1.; }'], [g.FRAGMENT_SHADER, 'precision highp float; precision highp sampler2DShadow; uniform sampler2DShadow t; out vec4 c; void main() { c = vec4(texture(t, vec3(.5, .5, .25)), texture(t, vec3(.5, .5, .75)), 0., 1.); }']]) { const s = g.createShader(type); g.shaderSource(s, '#version 300 es\n' + code); g.compileShader(s); g.attachShader(p, s) }
    g.linkProgram(p); g.useProgram(p); g.bindTexture(g.TEXTURE_2D, g.createTexture())
    g.texImage2D(g.TEXTURE_2D, 0, g.DEPTH_COMPONENT16, 1, 1, 0, g.DEPTH_COMPONENT, g.UNSIGNED_SHORT, new Uint16Array([32768]))
    for (const [k, v] of [[g.TEXTURE_MIN_FILTER, g.LINEAR], [g.TEXTURE_MAG_FILTER, g.LINEAR], [g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE], [g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE], [g.TEXTURE_COMPARE_MODE, g.COMPARE_REF_TO_TEXTURE], [g.TEXTURE_COMPARE_FUNC, g.LEQUAL]]) g.texParameteri(g.TEXTURE_2D, k, v)
    g.drawArrays(g.POINTS, 0, 1); const px = new Uint8Array(4); g.readPixels(0, 0, 1, 1, g.RGBA, g.UNSIGNED_BYTE, px)
    soft = px[0] > 200 && px[1] < 50; g.getExtension('WEBGL_lose_context')?.loseContext()
  } catch { /* keep the usual kind */ }
  if (import.meta.env.DEV) window.__soft = soft
  return soft
}

function Flight({ plan, maps, padPhoto, land, stars, labels, onDrawn }) {
  const { gl, camera, size } = useThree()
  const k = useMemo(() => {
    gl.shadowMap.enabled = true; gl.shadowMap.type = softShadows() ? THREE.PCFShadowMap : THREE.BasicShadowMap; gl.toneMapping = THREE.ACESFilmicToneMapping; gl.toneMappingExposure = 1.05
    const far = new THREE.Scene(), near = new THREE.Scene(), lensFar = new THREE.PerspectiveCamera(42, 1, 0.0001, 1e4)
    const mars = plan.to === 'mars', defines = mars ? { MARS: 1 } : {}, sink = mars ? 6 : 3.2 // the drawn globe sits just under the detailed ground
    const u = { uInv: { value: new THREE.Matrix4() }, uCam: { value: new THREE.Matrix3() }, uSun: { value: new THREE.Vector3() }, uEarthUp: { value: new THREE.Vector3() }, uMoonUp: { value: new THREE.Vector3() }, uPadE: { value: new THREE.Vector3() }, uPadN: { value: new THREE.Vector3() }, uPadKm: { value: new THREE.Vector3() },
      uEarthH: { value: 0 }, uMoonH: { value: 0 }, uClear: { value: 1 }, uSunSize: { value: 0.0075 }, uRM: { value: plan.dest.R - sink }, uBeacon: { value: new THREE.Vector3() }, uHeat: { value: 0 }, uTime: { value: 0 }, uEarthM: { value: new THREE.Matrix3() }, uMoonM: { value: new THREE.Matrix3() }, uPad: { value: new THREE.Vector2(PAD.lon, PAD.lat).multiplyScalar(Math.PI / 180) },
      uSite: { value: new THREE.Vector4((plan.site.lon * Math.PI) / 180, (plan.site.lat * Math.PI) / 180, plan.site.km, 0) }, uSiteOn: { value: land ? 1 : 0 }, uSiteMap: { value: land?.map || null },
      uDay: { value: maps[0] }, uNight: { value: maps[1] }, uClouds: { value: maps[2] }, uNear: { value: maps[3] }, uWide: { value: maps[4] }, uMoon: { value: maps[5] }, uMoonN: { value: maps[6] || null } }
    const full = new THREE.BufferGeometry(); full.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3))
    const sky = new THREE.Mesh(full, new THREE.ShaderMaterial({ defines, uniforms: u, vertexShader: S.skyVertex, fragmentShader: S.skyFragment, depthTest: false, depthWrite: false, transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor }))
    sky.frustumCulled = false; sky.renderOrder = 1
    const sg = new THREE.BufferGeometry(), ball = stars.stars.flatMap(([ra, dec]) => { const a = (ra * Math.PI) / 180, b = (dec * Math.PI) / 180; return [Math.cos(b) * Math.cos(a) * 50, Math.cos(b) * Math.sin(a) * 50, Math.sin(b) * 50] })
    sg.setAttribute('position', new THREE.Float32BufferAttribute(ball, 3)); sg.setAttribute('mag', new THREE.Float32BufferAttribute(stars.stars.map((s) => s[2]), 1)); sg.setAttribute('tint', new THREE.Float32BufferAttribute(stars.stars.flatMap((s) => bvTint(s[3])), 3))
    const dots = new THREE.Points(sg, new THREE.ShaderMaterial({ uniforms: { uDpr: { value: gl.getPixelRatio() } }, vertexShader: S.starVertex, fragmentShader: S.starFragment, depthTest: false, depthWrite: false, transparent: true, blending: THREE.AdditiveBlending })); dots.frustumCulled = false
    const line = (pts, color, opacity) => { const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts.map((p) => new THREE.Vector3(p[0] * M, p[1] * M, p[2] * M))), new THREE.LineBasicMaterial({ color, transparent: true, opacity, depthTest: false })); l.frustumCulled = false; l.renderOrder = 2; return l }
    const way = [], times = []; for (let i = 0; i <= 700; i++) { const T = plan.marks.depart + (plan.marks.brake - plan.marks.depart) * (i / 700) ** (mars ? 1 : 3); times.push(T); way.push(mars ? sub(plan.shipAt(T).r, plan.sunAt(T)) : plan.shipAt(T).r) }
    const paths = new THREE.Group(), ahead = line(way, '#8d8b87', 0.45), done = line(way, '#e5a84b', 1), orbit = mars ? line(loopOf(A.Body.Mars, plan.t0, 687), '#a8694a', 0.45) : line(Array.from({ length: 200 }, (_, i) => plan.moon(-3600 + (i / 199) * (plan.marks.land + 7200))), '#6d7a92', 0.4)
    paths.add(ahead, done, orbit); if (mars) paths.add(line(loopOf(A.Body.Earth, plan.t0, 365.25), '#6d7a92', 0.5)); far.add(dots, sky, paths)

    const mats = makeMaterials(), ship = makeShip(mats, plan.to), tanker = makeShip(mats, 'tanker'), heat = makeHeat(), booster = makeBooster(mats), pad = makePad(mats), base39 = makeSite(padPhoto, smallScreen()); pad.add(base39)
    const sun = new THREE.DirectionalLight('#fff', 3); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.25
    const fill = new THREE.HemisphereLight('#9db8e0', '#5a4f42', 0.5), glow = new THREE.PointLight('#ffab60', 0, 0, 1.6), glow2 = glow.clone()
    const n = smallScreen() ? 0.7 : 1, cloud = puffs(0, plan, [560 * n, -3.1, 11.5, 165, 1]), steam = puffs(0, plan, [200 * n, plan.marks.catch - 11, 11, 80, 0.6]), trail = puffs(1, plan), dust = puffs(2, plan); pad.add(cloud, steam, trail)
    const soilSide = new THREE.Group(); soilSide.add(dust)
    const lift = makeLift(mats); lift.visible = false; ship.add(lift)
    near.add(ship, heat, heat.wake, tanker, booster, pad, sun, sun.target, fill, glow, glow2, soilSide)
    let soil = null, ground = () => 0
    if (land) {
      const { site } = plan, half = (site.km / 2) * 1000, sx = site.x / (site.km / 2), sz = site.z / (site.km / 2), y = land.at(sx, sz), p = land.geometry.attributes.position, near2 = (420 / half) ** 2
      for (let i = 0; i < p.count; i++) if ((p.getX(i) - sx) ** 2 + (p.getZ(i) - sz) ** 2 < near2) p.setY(i, y)
      ground = groundUnder(p.array, Math.round(Math.sqrt(p.count)) - 1, half, sx, sz)
      soil = new THREE.Mesh(land.geometry, new THREE.ShaderMaterial({ defines, lights: true, vertexShader: S.soilVertex, fragmentShader: S.soilFragment, transparent: true,
        uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.lights), uMap: { value: land.map }, uNormal: { value: land.normal }, uHeight: { value: land.height }, uSunL: { value: new THREE.Vector3() }, uEye: { value: new THREE.Vector3() }, uShip: { value: new THREE.Vector3(0, y, 0) }, uGlow: { value: new THREE.Vector3() }, uAir: { value: new THREE.Vector3() }, uTop: { value: land.top }, uM: { value: half }, uFade: { value: 1 }, uGain: { value: 1 }, uSpot: { value: new THREE.Vector2(sx, sz) } } }))
      soil.scale.setScalar(half); soil.receiveShadow = true; soil.frustumCulled = false; soil.renderOrder = -1; soil.offset = new THREE.Vector3(sx * half, y * half, sz * half); near.add(soil)
    }
    const crowd = makeCrowd(); crowd.visible = false; near.add(crowd); const glare = [makeGlare(), makeGlare()]; near.add(...glare); near.fog = new THREE.FogExp2('#b4c9da', 0) // haze over the water, only for the shore view
    const surface = makeSurface(mars, ground); soilSide.add(surface)
    // Simple surroundings for the polished steel to reflect
    const pm = new THREE.PMREMGenerator(gl), envs = {}
    const env = (id) => envs[id] ??= (() => {
      const [top, rim, low, sharp] = { day: ['#3f6fae', '#cfe0ee', '#6f6a5e', 18], high: ['#05080f', '#86b4e6', '#3f5f86', 10], space: ['#0b0e14', '#2c3340', '#1b1f27', 6], moon: ['#010101', '#2a2927', '#6b6861', 14], mars: ['#6f5a48', '#c4a283', '#7c5f4b', 14] }[id]
      const s = new THREE.Scene(); s.add(new THREE.Mesh(new THREE.SphereGeometry(10, 48, 32), new THREE.ShaderMaterial({ side: THREE.BackSide, uniforms: { a: { value: new THREE.Color(top) }, b: { value: new THREE.Color(rim) }, c: { value: new THREE.Color(low) }, k: { value: sharp } },
        vertexShader: 'varying vec3 p; void main() { p = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
        fragmentShader: 'varying vec3 p; uniform vec3 a, b, c; uniform float k; void main() { float y = normalize(p).y; vec3 u = mix(b, a, 1. - exp(-max(y, 0.) * 4.)); vec3 d = mix(b * .8, c, 1. - exp(min(y, 0.) * k)); gl_FragColor = vec4(mix(d, u, smoothstep(-.02, .02, y)), 1.); }' })))
      const keep = gl.toneMapping; gl.toneMapping = THREE.NoToneMapping; const t = pm.fromScene(s, 0.01).texture; gl.toneMapping = keep; return t
    })()
    const cabin = makeCabin()
    return { base39, crowd, glare, surface, ground, lift, mars, sink, heat, cabin, far, near, lensFar, u, dots, paths, ahead, done, times, ship, tanker, booster, pad, sun, fill, glow, glow2, cloud, steam, trail, dust, soilSide, soil, env, mats,
      free() { for (const s of [far, near]) s.traverse((o) => { o.geometry?.dispose(); for (const m of [o.material].flat()) { m?.map?.dispose?.(); m?.dispose?.() } }); cabin.free(); base39.free(); this.tv?.dispose(); pm.dispose(); Object.values(envs).forEach((t) => t.dispose()); sun.shadow.dispose?.() } }
  }, [plan, maps, land, stars])
  useEffect(() => () => { k.free(); rumble(0); motor(0) }, [k])

  useEffect(() => {
    const el = gl.domElement, pts = new Map(); let pinch = 0, tap = null
    const down = (e) => { tap = pts.size ? null : [e.clientX, e.clientY, performance.now()]; pts.set(e.pointerId, [e.clientX, e.clientY]); el.setPointerCapture(e.pointerId); pinch = 0; el.classList.add('dragging') }
    const move = (e) => {
      const p = pts.get(e.pointerId); if (!p) return
      if (walk.on) walk.held = 1.5
      const dx = e.clientX - p[0], dy = e.clientY - p[1]; pts.set(e.pointerId, [e.clientX, e.clientY])
      if (pts.size === 2) { const [a, b] = [...pts.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pinch) launchZoom(pinch / d); pinch = d; return }
      if (walk.on) { walk.yaw += dx * 0.005; walk.pitch = clamp(walk.pitch + dy * 0.004, -1.2, 1.35); return }
      mission.yaw -= dx * 0.005; mission.pitch = clamp(mission.pitch + dy * 0.004, -1.4, 1.4)
    }
    const up = (e) => {
      pts.delete(e.pointerId); pinch = 0; if (!pts.size) el.classList.remove('dragging')
      // A plain tap on the box or on the rover does what the button does
      const on = e.type === 'pointerup' && tap && Math.hypot(e.clientX - tap[0], e.clientY - tap[1]) < 10 && performance.now() - tap[2] < 500 && v.spot, b = el.getBoundingClientRect(); tap = null
      if (on && Math.hypot(e.clientX - b.left - on.x, e.clientY - b.top - on.y) < on.r && ['open', 'drive'].includes(roverCan())) useRover()
    }
    const wheel = (e) => { e.preventDefault(); launchZoom(Math.exp(clamp(e.deltaY * (e.deltaMode === 1 ? 16 : 1), -120, 120) * (e.ctrlKey ? 0.01 : 0.0016))) }
    const on = [['pointerdown', down], ['pointermove', move], ['pointerup', up], ['pointercancel', up]]
    on.forEach(([n, f]) => el.addEventListener(n, f)); el.addEventListener('wheel', wheel, { passive: false })
    const lift2 = (e) => walk.keys.delete(e.code); addEventListener('keyup', lift2); addEventListener('blur', still)
    return () => { on.forEach(([n, f]) => el.removeEventListener(n, f)); el.removeEventListener('wheel', wheel); removeEventListener('keyup', lift2); removeEventListener('blur', still) }
  }, [gl])

  const v = useMemo(() => ({ q: new THREE.Quaternion(), m: new THREE.Matrix4(), a: new THREE.Vector3(), b: new THREE.Vector3(), c: new THREE.Vector3(), clock: 0 }), [])
  useFrame((_, raw) => {
    const going = mission.playing; advance(Math.min(raw, 0.1)); v.clock += raw
    if (going && !mission.playing && mission.s >= mission.total - 0.01 && mission.view !== 'map') stepOut() // the show ends with the door opening
    const T = mission.T, w = worldAt(plan, T), { u } = k, time = v.clock, g0 = (plan.dest.mu / plan.dest.R ** 2) * 1000
    if (walk.on) {
      if (!v.solid) v.solid = blocks(walk.out, k.surface.rocks)
      if (walk.held && !gl.domElement.classList.contains('dragging')) walk.held = Math.max(0, walk.held - raw)
      for (let left = Math.min(raw, 0.1); left > 1e-5; left -= 1 / 60) stepWalk(Math.min(left, 1 / 60), { g: g0, ground: k.ground, solid: v.solid })
    }
    const draw = (L, size, tv) => { // tv: the picture for the big screen on Earth
    const rel = (p) => mul(sub(p, L.pos), 1000)
    const basis = (o, x, y, z) => o.quaternion.setFromRotationMatrix(v.m.makeBasis(set3(v.a, x), set3(v.b, y), set3(v.c, z)))
    // Eye
    let look = unit(sub(L.look, L.pos))
    const fire = w.ship.fire, thick = Math.exp(-Math.max(len(w.base) - RE, 0) / 9)
    if (L.shake && !reduced() && mission.playing) { const a = L.shake * fire * thick * 0.004; look = unit(add(look, [Math.sin(time * 61) * a, Math.sin(time * 53 + 1) * a, Math.sin(time * 71 + 2) * a])) }
    const z = mul(look, -1), x = unit(cross(L.up, z)), y = cross(z, x), small = !tv && size.width < 820
    basis(camera, x, y, z); camera.position.set(0, 0, 0); camera.fov = L.fov
    const reach = len(rel(w.base)); camera.near = L.crowd ? L.near : walk.on ? 0.12 : clamp(reach * 0.02, 0.3, 40); camera.far = Math.max(150000, reach * 2)
    camera.setViewOffset(size.width, size.height, 0, size.height * (tv ? 0 : small ? (walk.on ? 0.08 : 0.11) : 0.03), size.width, size.height); camera.aspect = size.width / size.height; camera.updateProjectionMatrix(); camera.updateMatrixWorld()
    k.lensFar.quaternion.copy(camera.quaternion); k.lensFar.fov = L.fov; k.lensFar.aspect = camera.aspect; k.lensFar.view = camera.view; k.lensFar.updateProjectionMatrix(); k.lensFar.updateMatrixWorld()

    // Bodies
    const sun = plan.sunAt && L.shot === 'map' ? unit(sub(plan.sunAt(T), L.pos)) : plan.sun(T), eAx = plan.earthAxes(T), mAx = plan.moonAxes(T), fromMoon = sub(L.pos, w.moon), pad = plan.padAt(T), g = enu(unit(pad), eAx[1])
    u.uInv.value.copy(camera.projectionMatrixInverse); u.uCam.value.setFromMatrix4(camera.matrixWorld); set3(u.uSun.value, sun)
    set3(u.uEarthUp.value, unit(L.pos)); u.uEarthH.value = Math.max(len(L.pos) - RE, 0.001); set3(u.uMoonUp.value, unit(fromMoon)); u.uMoonH.value = Math.max(len(fromMoon) - (plan.dest.R - k.sink), 0.001)
    { // planets smaller than a pixel become points of light
      const px = (L.fov * Math.PI) / 180 / size.height, far2 = (R, h) => (k.mars ? clamp(2 - R / (R + h) / (px * 0.6), 0, 1) : 0)
      u.uBeacon.value.set(far2(RE, u.uEarthH.value), far2(plan.dest.R, u.uMoonH.value), px * 1.3); u.uTime.value = time % 100; u.uHeat.value = L.cabin ? w.heat : 0
      if (k.mars) { u.uSunSize.value = 0.0075 * 1.496e8 / len(sub(plan.sunAt(T), L.pos)); k.lensFar.far = L.shot === 'map' ? 3e6 : 1e4 }
    }
    u.uEarthM.value.set(eAx[0][0], eAx[1][0], eAx[2][0], eAx[0][1], eAx[1][1], eAx[2][1], eAx[0][2], eAx[1][2], eAx[2][2])
    u.uMoonM.value.set(mAx[0][0], mAx[1][0], mAx[2][0], mAx[0][1], mAx[1][1], mAx[2][1], mAx[0][2], mAx[1][2], mAx[2][2])
    set3(u.uPadE.value, g.e); set3(u.uPadN.value, g.n); set3(u.uPadKm.value, sub(L.pos, pad)); u.uClear.value = 1 - 0.85 * smooth((u.uEarthH.value - 60) / 300)
    k.dots.material.uniforms.uDpr.value = gl.getPixelRatio()
    const map = L.shot === 'map'; k.paths.visible = map
    if (map) {
      set3(k.paths.position, plan.sunAt ? sub(plan.sunAt(T), L.pos) : L.pos, plan.sunAt ? M : -M); let n = 0; while (n < k.times.length && k.times[n] <= T) n++
      k.done.geometry.setDrawRange(0, n); k.done.visible = n > 1
    }

    // Vehicles
    const mark = plan.marks, stand = (o, base, axis) => { set3(o.position, rel(base)); const zz = across(plan, w, axis); basis(o, cross(axis, zz), axis, zz) }
    stand(k.ship, w.base, w.ship.axis); k.ship.setLegs(w.legs); k.ship.setDoor(walk.door, walk.inner); k.lift.visible = walk.been; if (walk.been) k.lift.set(walk.lift)
    const thin = k.mars && w.onMoon, high = thin ? Math.max(0, len(sub(w.base, w.moon)) - plan.dest.R) : 0
    const alt = thin ? 34 + high * 0.8 : w.onMoon ? 500 : len(w.base) - RE
    // Metres from a nozzle down its axis to the ground, when there is ground close by
    const below = (base, axis, at, centre) => { const d = sub(base, at), up = unit(sub(at, centre)), c = dot(axis, up); return len(d) < 4 && c > 0.3 ? (dot(d, up) / M + 0.2) / c : 1e6 }
    k.ship.plume.set(w.joined ? 0 : w.ship.fire ? Math.max(w.ship.fire, 0.25) : 0, clamp(w.ship.n / 6, 0.15, 1), alt, time, w.onMoon ? below(w.base, w.ship.axis, plan.siteAt(T), w.moon) : 1e6)
    k.booster.visible = !map && (w.joined || T < mark.catch + 300)
    if (k.booster.visible) {
      stand(k.booster, w.bBase, w.joined ? w.ship.axis : w.booster.axis); const s = w.joined ? w.ship : w.booster
      const smoky = w.joined ? smooth((T + 1.5) / 2) : smooth((T - mark.catch + 5) / 2.5), under = dot(L.pos, unit(pad)) < dot(w.bBase, unit(pad)) + 6 * M // from above, the hull is in the way
      k.booster.plume.set(s.fire && Math.max(s.fire, 0.3), s.n / 33, len(w.bBase) - RE, time, below(w.bBase, w.joined ? w.ship.axis : w.booster.axis, pad, [0, 0, 0]), under ? smoky : 0)
    }
    const near = smooth((950 - Math.abs(T - mark.refuel)) / 520); k.tanker.visible = near > 0 && !map
    if (k.tanker.visible) { const s = unit(flat(w.up, w.ship.axis)); stand(k.tanker, add(add(w.base, s, -(9.3 + (1 - near) * 420) * M), w.ship.axis, (1 - near) * -260 * M), w.ship.axis) }
    k.ship.visible = !map && L.shot !== 'inside' && !L.party
    k.heat.visible = w.heat > 0.01 && k.ship.visible; k.heat.wake.visible = k.heat.visible
    if (k.heat.visible) {
      const q = k.heat.hull.material.uniforms, wind = unit(w.air), zz = unit(cross(wind, plan.pole)); k.heat.position.copy(k.ship.position); k.heat.quaternion.copy(k.ship.quaternion)
      set3(q.uWind.value, wind).applyQuaternion(v.q.copy(k.ship.quaternion).invert()); q.uHeat.value = w.heat; q.uTime.value = time % 100; k.heat.updateMatrixWorld(); q.uTurn.value.setFromMatrix4(v.m.multiplyMatrices(camera.matrixWorldInverse, k.heat.matrixWorld))
      set3(k.heat.wake.position, rel(add(w.base, w.ship.axis, 24 * M))); basis(k.heat.wake, cross(wind, zz), wind, zz); k.heat.wake.set(1, 1, 3, time); for (const o of k.heat.wake.parts) { const q2 = o.material.uniforms, outer = o === k.heat.wake.parts[0]; q2.uFire.value = w.heat * (outer ? 0.1 : 0.035); q2.uSpread.value = outer ? 0.16 : 0.07; q2.uStart.value = outer ? 8 : 5 }; k.heat.wake.visible = true
    }

    // Pad and smoke
    const padFar = len(rel(pad)); k.pad.visible = padFar < 90000
    if (k.pad.visible) {
      set3(k.pad.position, rel(pad)); basis(k.pad, g.e, g.u, mul(g.n, -1))
      const caught = T > mark.sep, close = caught ? smooth((T - mark.catch + 5) / 4.5) : 1 - smooth((T + 1) / 4)
      k.pad.setArms(caught ? 104 : 112, 0.10 + (1 - close) * 0.75)
      const light = clamp(dot(sun, g.u) * 1.6, 0.05, 1)
      for (const o of [k.cloud, k.steam, k.trail]) { const q = o.material.uniforms; q.uT.value = T; q.uLight.value.set(1, 0.97, 0.93).multiplyScalar(light * (o === k.trail ? 1 : 1.18)); set3(q.uSunV.value, sun).transformDirection(camera.matrixWorldInverse) }
      { const inv = (d) => [dot(d, g.e), dot(d, g.u), -dot(d, g.n)], s = set3(v.a, inv(sun)); k.base39.bake(gl, s, k.pad.still)
        const burning = w.joined ? w.ship.fire : w.booster?.fire || 0, high2 = Math.max(0, (len(w.joined ? w.base : w.bBase) - RE) * 1000)
        k.cloud.material.uniforms.uGlow.value = k.steam.material.uniforms.uGlow.value = Math.min(1, burning * 1.4) * Math.exp(-high2 / 90) * (0.92 + 0.08 * Math.sin(time * 31))
        k.base39.light(s, set3(v.b, inv(mul(rel(pad), -1))), burning * Math.exp(-high2 / 400), high2) }
      k.cloud.visible = T > -4 && T < 75; k.steam.visible = T > plan.marks.catch - 11 && T < plan.marks.catch + 50; k.trail.visible = T > 2 && T < 190
    }

    k.crowd.visible = !!L.crowd
    if (L.crowd) { const { site, u, f, r } = L.crowd; set3(k.crowd.position, rel(site)); basis(k.crowd, r, u, mul(f, -1)); k.crowd.update(time, T + 3, L.party ? (walk.wild ? now() - walk.wild : -1) : null); if (L.party) { k.crowd.party.show(k.tv, size.height * gl.getPixelRatio()); } }
    k.near.fog.density = L.crowd ? 3.6e-5 * Math.exp(-Math.max(alt, 0) / 6) : 0

    // Landing site
    const site = plan.siteAt(T), sFar = len(rel(site)), s = enu(unit(sub(site, w.moon)), mAx[1]), low = w.onMoon && sFar < 160000 && !map
    k.soilSide.visible = low; if (k.soil) k.soil.visible = low
    k.surface.visible = low && sFar < 6000
    if (k.surface.visible) k.surface.update(Math.min(raw, 0.1), time, g0, reduced())
    if (low) {
      const inv = (d) => [dot(d, s.e), dot(d, s.u), -dot(d, s.n)], here = rel(site)
      set3(k.soilSide.position, here); basis(k.soilSide, s.e, s.u, mul(s.n, -1))
      const hot = w.ship.fire > 0 ? clamp(1 - len(sub(w.base, site)) / M / 130, 0, 1) : 0, d = k.dust.material.uniforms
      d.uLight.value.set(...(k.mars ? [0.78, 0.5, 0.32] : [0.5, 0.48, 0.45])); k.dust.visible = hot > 0; d.uT.value = T - mark.final + 40; k.dust.geometry.attributes.born.array.forEach((_, i, a) => { if (i % 4 === 0) a[i] = hot }); k.dust.geometry.attributes.born.needsUpdate = true; set3(d.uSunV.value, sun).transformDirection(camera.matrixWorldInverse)
      if (k.soil) {
        const q = k.soil.material.uniforms, half = q.uM.value, e = inv(mul(here, -1)), b = inv(mul(sub(w.base, site), 1000))
        k.soil.quaternion.copy(k.soilSide.quaternion); k.soil.position.copy(k.soil.offset).applyQuaternion(k.soil.quaternion).negate().add(k.soilSide.position)
        set3(q.uSunL.value, inv(sun)); { const e2 = smooth((dot(sun, s.u) + 0.1) / 0.5); q.uAir.value.set(0.78, 0.53, 0.33).multiplyScalar(0.25 + 0.75 * e2) } q.uEye.value.set(e[0] + k.soil.offset.x, e[1] + k.soil.offset.y, e[2] + k.soil.offset.z).divideScalar(half)
        q.uShip.value.x = b[0]; q.uShip.value.z = b[2]; q.uShip.value.y = k.soil.offset.y / half + (b[1] - 4.2 * w.legs) / half
        q.uGlow.value.set(0.9, 0.8, 0.7).multiplyScalar(w.ship.fire > 0 ? 0.35 : 0); q.uFade.value = 1 - smooth((sFar - 70000) / 70000)
      }
    }

    // On the dark Moon, eyes adapt once you are outside
    if (!L.party) v.open = clamp((v.open || 0) + (walk.on && !k.mars ? 1 : -1) * raw * 0.5, 0, 1); gl.toneMappingExposure = 1.05 + (L.party ? 0 : 0.2 * v.open); if (k.soil) k.soil.material.uniforms.uGain.value = 1 + 0.9 * v.open

    // Light
    const shadowed = (c, R) => { const d = sub(w.base, c), b = dot(d, sun); return b > 0 ? 1 : smooth((len(add(d, sun, -b)) - R + 25) / 50) }
    const seen = shadowed([0, 0, 0], RE) * shadowed(w.moon, plan.dest.R - 4), focus = w.joined || L.cabin || partAt(mission.s).phase !== 'return' ? w.base : w.bBase, foot = walk.on
    const shore = !!L.crowd, low2 = shore ? 1 : thin ? smooth(1 - high / 60) : smooth(1 - alt / 60), range = shore ? 34 : foot ? (walk.phase === 'free' ? 24 : 42) : k.pad.visible && alt < 1.5 ? 190 : 95, c = k.sun.shadow.camera
    const middle = shore ? add(rel(L.crowd.site), L.crowd.f, 5) : foot ? (() => { const f = siteFrame(plan, w); return rel(add(f.site, add(add(mul(f.e, walk.x), f.u, walk.y), f.n, -walk.z), M)) })() : rel(focus)
    k.sun.shadow.bias = foot || shore ? -0.00004 : -0.0006; k.sun.shadow.normalBias = foot || shore ? 0.03 : 0.25
    set3(k.sun.target.position, middle); set3(k.sun.position, add(middle, sun, 600)); k.sun.intensity = (thin ? 2.7 : 3.3) * (shore ? smooth((dot(sun, L.crowd.u) + 0.04) / 0.1) : seen); k.sun.color.setRGB(1, 0.97 - (thin ? 0.12 : 0.05) * low2, 0.93 - (thin ? 0.3 : 0.13) * low2)
    if (c.right !== range) { Object.assign(c, { left: -range, right: range, top: range, bottom: -range, near: 100, far: 1100 }); c.updateProjectionMatrix() }
    const over = shore ? L.crowd.u : w.up; set3(k.fill.position, over); const lit = clamp(dot(over, sun) * 1.5 + 0.2, 0, 1)
    const nearMoon = w.onMoon ? Math.exp(-(len(sub(w.base, w.moon)) - plan.dest.R) / 600) : 0, nearEarth = shore ? 1 : w.onMoon ? 0 : Math.exp(-(len(w.base) - RE) / 3000)
    k.fill.color.set(thin ? '#dcbd9f' : '#9db8e0').multiplyScalar(low2); k.fill.groundColor.set(thin ? '#b59072' : w.onMoon ? '#8c8981' : '#7f9cc4'); k.fill.intensity = 0.22 + lit * (0.9 * nearEarth + 0.5 * nearMoon); const night = shore && lit < 0.1
    const kind = shore ? (night ? 'space' : 'day') : w.onMoon ? (nearMoon > 0.4 ? (thin ? (high < 60 ? 'mars' : 'moon') : 'moon') : 'space') : alt < 22 ? 'day' : alt < 3000 ? 'high' : 'space'
    mission.bright = lit > 0.35 && L.shot !== 'map' && L.shot !== 'inside' && (shore || (kind === 'day' ? alt < 14 : kind === 'mars' && high < 14)) // a daytime sky behind the text
    k.near.environment = k.env(kind); k.near.environmentIntensity = night ? 0.6 : kind === 'space' ? 2.5 : 0.25 + 0.75 * lit; k.near.environmentRotation.setFromQuaternion(v.q.setFromUnitVectors(v.a.set(0, 1, 0), set3(v.b, over)))
    const flame = (o, base, axis, f, joined) => { set3(o.position, rel(add(base, axis, -14 * M))); o.intensity = f * (joined ? 26000 : thin ? 2600 : 5000) * (0.9 + 0.1 * Math.sin(time * 47)) }
    flame(k.glow, w.joined ? w.bBase : w.base, w.ship.axis, w.ship.fire * (alt > 60 ? 0.06 : 1), w.joined); if (w.booster) flame(k.glow2, w.bBase, w.booster.axis, w.booster.fire, false); else k.glow2.intensity = 0
    for (const o of [k.glow, k.glow2]) o.color.set('#ffab60')
    if (L.party) { // the engines are cold now, so their two lamps light the party: the screen in front, floodlights behind
      const { site, u, f, r } = L.crowd, at = (x, y, z) => rel(add(add(add(site, r, x * M), u, y * M), f, -z * M)), pop = walk.wild ? k.crowd.party.flash(now() - walk.wild) : 0
      set3(k.glow.position, at(0, SCREEN.y, SCREEN.z + 3)); k.glow.color.set(k.mars ? '#ffc79a' : '#cfdcf0'); k.glow.intensity = 170 + pop * 190
      set3(k.glow2.position, at(-7, 7.5, 12)); k.glow2.color.set('#ffd2a0'); k.glow2.intensity = night ? 46 : 0
    }
    k.glare.forEach((s, i) => {
      const f = i ? w.booster?.fire || 0 : w.ship.fire; s.visible = shore && f > 0.01; if (!s.visible) return
      const p = rel(add(i || w.joined ? w.bBase : w.base, (i ? w.booster : w.ship).axis, -22 * M)), size = Math.max(i || !w.joined ? 70 : 150, len(p) * Math.tan((camera.fov * Math.PI) / 360) * 0.1) * (0.96 + 0.04 * Math.sin(time * 43 + i))
      set3(s.position, p); s.scale.setScalar(size); s.material.opacity = Math.min(1, f * 1.2)
    })
    if (!tv) rumble(walk.on ? (walk.phase === 'lift' ? 0.12 : 0) : shore && mission.playing ? heard(plan, T) : mission.playing ? Math.min(1, (w.joined ? fire : fire * 0.45) * (L.shot === 'onboard' || L.shot === 'inside' ? 0.7 : 0.15 + 0.85 * thick) + w.heat * 0.6 + (w.booster?.fire || 0) * 0.5 * Math.exp(-(len(w.bBase) - RE) / 9)) : 0)

    if (!tv) { const r = rover; motor(walk.on && (r.ride === 'on' || (r.state === 'opening' && r.speed > 0.05)) ? Math.abs(r.speed) + 0.01 : 0); narrate() }

    // Names on the map
    if (!tv) for (const [id, p] of [['earth', [0, 0, 0]], ['moon', w.moon], ['ship', w.base], ['sun', plan.sunAt?.(T)]]) {
      const n = labels.current[id]; if (!n) continue; if (!p || walk.on) { n.style.visibility = 'hidden'; continue }
      set3(v.a, rel(p)).project(camera); const ok = map && v.a.z < 1 && Math.abs(v.a.x) < 1.1
      n.style.visibility = ok ? 'visible' : 'hidden'; if (ok) n.style.transform = `translate(${((v.a.x + 1) / 2) * size.width}px, ${((1 - v.a.y) / 2) * size.height}px)`
    }

    // Where the box or the rover is, while you are on foot
    const tag = !tv && labels.current.rover
    if (tag) {
      const boxed = rover.state === 'box', far2 = boxed ? toBox() : toRover(), home = boxed ? rover.home : rover; const can = roverCan(), near = can === 'open' || can === 'drive'; let ok = walk.on && !!home && walk.phase === 'free' && !rover.ride && !L.party && Number.isFinite(far2)
      v.spot = null; tag.classList.toggle('near', ok && near)
      if (ok) {
        const f = siteFrame(plan, w), at = (up) => rel(add(f.site, add(add(mul(f.e, home.x), f.u, k.ground(home.x, home.z) + up), f.n, -home.z), M)), mid = at(1), d = len(mid)
        set3(v.a, mid).project(camera); if (v.a.z < 1) v.spot = { x: ((v.a.x + 1) / 2) * size.width, y: ((1 - v.a.y) / 2) * size.height, r: Math.max(44, ((2 / d) * size.height) / 2 / Math.tan((camera.fov * Math.PI) / 360)) }
        set3(v.a, at(boxed ? 2.5 : 2.3)).project(camera); if (near) v.a.y = Math.min(v.a.y, 0.72) // in reach, its name stays on screen
        ok = v.a.z < 1 && Math.abs(v.a.x) < 1 && Math.abs(v.a.y) < 0.9 }
      tag.style.visibility = ok ? 'visible' : 'hidden'; if (ok) { tag.style.transform = `translate(${((v.a.x + 1) / 2) * size.width}px, ${((1 - v.a.y) / 2) * size.height}px)`; const text = near ? (boxed ? 'Open the box' : 'Drive the rover') : `Rover, ${Math.round(far2)} m`; if (tag.firstChild.textContent !== text) tag.firstChild.textContent = text }
    }

    if (L.cabin) {
      const { ahead, right, top } = L.cabin, c2 = k.cabin, inv = (d) => v.c.set(dot(d, right), dot(d, top), -dot(d, ahead))
      basis(c2.room, right, top, mul(ahead, -1)); c2.eye.quaternion.copy(camera.quaternion); c2.eye.fov = L.fov; c2.eye.aspect = camera.aspect; c2.eye.view = camera.view; c2.eye.updateProjectionMatrix()
      // Felt weight: thrust over mass, or the ground holding the ship up
      const push = (w.joined ? ROCKET.booster.thrust : ROCKET.ship.thrust) * w.ship.fire / w.ship.m * 1000 / 9.81, rest = T <= 0 ? 1 : T >= mark.land ? (k.mars ? 0.378 : 0.165) : 0
      const felt = k.mars && w.ship.push ? mul(w.ship.push, -1000 / 9.81) : mul(w.ship.axis, -Math.max(push, rest)), pull = inv(felt).clone()
      c2.scene.environment = k.env('space'); c2.scene.environmentIntensity = 0.35
      c2.update({ dt: Math.min(raw, 0.1), time, pull, sunDir: set3(v.a, sun), sunlight: seen * (1 - 0.25 * low2), daylight: lit * Math.max(low2, 0.6 * nearEarth, 0.35 * nearMoon), still: reduced(), heat: w.heat })
      const f = figures(plan, T, w, false); c2.draw(Math.floor(time * 8), { clock: clock(T), goal: k.mars ? 'Mars' : 'Moon', speed: `${num.format(f.speed)} km/h`, heightName: f.name, height: distance(f.alt), engines: w.ship.fire ? `${w.ship.n} of ${w.joined ? 33 : 6}` : 'Off', count: w.joined ? 33 : 6, on: w.ship.fire ? w.ship.n : 0, fuel: w.ship.p / f.tank, part: partAt(mission.s).title, way: clamp(k.mars ? (T - mark.departed) / (mark.brake - mark.departed) : len(w.base) / len(w.moon), 0, 1) })
    }
    gl.autoClear = false; gl.clear(); gl.shadowMap.autoUpdate = !map
    gl.render(k.far, k.lensFar)
    if (!map) { gl.clearDepth(); gl.render(k.near, camera) }
    if (L.cabin) { gl.clearDepth(); gl.render(k.cabin.scene, k.cabin.eye) }
    }

    if (onEarth()) {
      // First the Moon or Mars, drawn small in a corner and copied to the screen on the shore; then the shore itself
      const dpr = gl.getPixelRatio(), W = Math.floor(Math.min(960, size.width * dpr, (size.height * dpr * 16) / 9)), H = Math.floor((W * 9) / 16)
      if (k.tv?.image.width !== W || k.tv.image.height !== H) { k.tv?.dispose(); k.tv = new THREE.FramebufferTexture(W, H); k.tv.minFilter = k.tv.magFilter = THREE.LinearFilter }
      gl.setViewport(0, 0, W / dpr, H / dpr); draw(walkLens(plan, w, 16 / 9, k.ground), { width: W / dpr, height: H / dpr }, true); gl.copyFramebufferToTexture(k.tv); gl.setViewport(0, 0, size.width, size.height)
      draw(earthLens(plan, w, size.width / size.height, time), size)
    } else draw(lens(plan, w, size.width / size.height, k.ground), size)
    if (!v.drawn) { v.drawn = true; onDrawn(true) }
  }, 1)
  return null
}

const footZoom = (f) => { walk.zoom = clamp(walk.zoom * f, walk.view === 'inside' ? 0.5 : 0.45, walk.view === 'inside' ? 1.4 : 6) }
export function stepOut() {
  const plan = mission.plan; if (!plan || walk.on) return
  if (mission.s < mission.total) jump(mission.total); mission.playing = false; startSound()
  startWalk(doorWay(plan, worldAt(plan, mission.T)), mission.view === 'inside' ? 'inside' : 'follow'); document.activeElement?.blur?.()
}
const useRover = () => { const was = rover.bolts, got = roverDo(); if (got === 'free' || got === 'opened') effect('free', was); else if (got === 'miss') effect('miss') }
// Keys while on foot; true when the key was used
export function walkKey(e) {
  if (!walk.on) return false
  const onControl = e.target.closest?.('button, a'), g = (mission.plan.dest.mu / mission.plan.dest.R ** 2) * 1000
  if (/^(Key[WASD]|Arrow(Up|Down|Left|Right)|Shift(Left|Right))$/.test(e.code)) { walk.keys.add(e.code); if (walk.phase === 'off' && Math.hypot(walk.x, walk.z) > 9) skipRide(); e.preventDefault(); return true }
  if (e.key === 'Escape' && rover.state === 'lock') { closeLock(); return true }
  if (e.code === 'KeyR' || (rover.state === 'lock' && (e.code === 'Space' || e.key === 'Enter') && !onControl)) { e.preventDefault(); if (!e.repeat) useRover(); return true }
  if (e.code === 'Space' && rover.ride && !onControl) { e.preventDefault(); walk.keys.add('Space'); return true }
  if (e.code === 'Space' && !onControl) { e.preventDefault(); if (e.repeat) return true; if (walk.phase === 'free') jumpUp(g); else skipRide(); return true }
  if (e.code === 'KeyE') { if (!e.repeat) walk.flag === 'ground' ? takeFlag() : plantFlag(); return true }
  if (e.key === '+' || e.key === '=') { footZoom(0.8); return true }
  if (e.key === '-') { footZoom(1.25); return true }
  return false
}

export const launchZoom = (f) => { if (walk.on) return footZoom(f); mission.zoom = clamp(mission.zoom * f, 0.3, 4) }
export const launchReset = () => walk.on ? Object.assign(walk, { yaw: walk.heading, pitch: 0.16, zoom: 1 }) : Object.assign(mission, { yaw: 0, pitch: 0, zoom: 1 })
export const launchToggle = () => { if (!mission.plan || !ask()) return; if (walk.on) leaveWalk(); if (!mission.playing && mission.s >= mission.total - 0.01) jump(0); mission.playing = !mission.playing; if (mission.playing) startSound() }
const startSound = () => { if (flightSound()) wakeVoice() }
export const launchGo = (s) => { if (!ask()) return false; jump(s); launchReset(); return true }

export function LaunchStage({ onReady, onFail }) {
  const [data, setData] = useState(null), [drawn, setDrawn] = useState(false), labels = useRef({})
  useEffect(() => {
    let dead = false, land = null, maps = []
    const start = async () => {
      await new Promise((r) => setTimeout(r, 30)) // let the page draw first
      prepare()
      const [textures, ground, stars, photo] = await Promise.all([
        Promise.all([['earth_day'], ['earth_night'], ['earth_clouds'], ['cape_near'], ['cape_wide'], ...(mission.to === 'mars' ? [['mars']] : [['moon_4k'], ['moon_normal', { data: true }]])].map((a) => flightTexture(...a))),
        loadGround(places.find((p) => p.id === mission.plan.site.id), true).catch(() => null), loadStars().catch(() => ({ stars: [] })), loadTexture('cape_pad'),
      ])
      land = ground; maps = textures
      if (dead) { land?.dispose(); maps.forEach((t) => { t.dispose(); t.onUpdate?.() }); return }
      setData({ plan: mission.plan, maps, padPhoto: photo.image, land, stars }); onReady(true)
    }
    start().catch((e) => { console.error(e); if (!dead) onFail() })
    return () => { dead = true; mission.playing = false; hush(); onReady(false); rumble(0); maps.forEach((t) => t.dispose()); land?.dispose() }
  }, [])
  return (
    <>
      <div className="stage" role="img" aria-label={`Flight to ${goalName()}`}>
        {data && <Canvas dpr={[1, 1.75]} camera={{ fov: 42 }} gl={{ antialias: true, powerPreference: 'high-performance' }}><Flight {...data} labels={labels} onDrawn={setDrawn} /></Canvas>}
      </div>
      {!drawn && <p className="note" role="status">Preparing the flight</p>}
      <div className="marks skymarks" aria-hidden="true">{[['earth', 'Earth'], ['moon', mission.to === 'mars' ? 'Mars' : 'Moon'], ['sun', 'Sun'], ['ship', 'Ship'], ['rover', 'Rover']].map(([id, name]) => <div key={id} ref={(n) => { labels.current[id] = n }} className={id === 'ship' || id === 'rover' ? 'way on' : 'way'}><span>{name}</span></div>)}</div>
    </>
  )
}

const num = new Intl.NumberFormat(undefined, { maximumFractionDigits: 0 })
const distance = (km) => (km < 1 ? `${num.format(Math.max(0, km * 1000))} m` : km < 100 ? `${km.toFixed(1)} km` : km > 1e6 ? `${(km / 1e6).toFixed(1)} million km` : `${num.format(km)} km`)
const when = new Intl.DateTimeFormat(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
const whenYear = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
const goalName = () => PLACES.find(([id]) => id === mission.to)[2]

// What the instruments read
function figures(plan, T, w, back) {
  const m = plan.marks, v = back ? w.booster : w.ship, moon = w.onMoon, tank0 = back || w.joined ? ROCKET.booster.prop : ROCKET.ship.prop
  // Between the planets, speed is measured around the Sun
  if (plan.sunAt && !moon && len(v.r) > 1.5e6) return { v, speed: len(sub(v.v, mul(sub(plan.sunAt(T + 60), plan.sunAt(T - 60)), 1 / 120))) * 3600, alt: len(sub(v.r, w.moon)) - plan.dest.R, name: 'To Mars', pace: 'Solar speed', tank: tank0 }
  const speed = len(moon ? (T > (plan.to === 'mars' ? m.brake - 600 : m.descent) ? sub(v.v, mul(sub(plan.siteAt(T + 1), plan.siteAt(T - 1)), 0.5)) : sub(v.v, plan.moonV(T))) : T < m.orbit ? sub(v.v, cross(plan.spin, v.r)) : v.v) * 3600
  const alt = moon ? len(sub(v.r, w.moon)) - len(sub(plan.siteAt(T), w.moon)) : len(v.r) - RE
  return { v, speed, alt: Math.max(0, alt), name: moon ? 'Above site' : 'Altitude', pace: 'Speed', tank: tank0 }
}

// A thumb pad for touch screens
function Pad({ g, riding }) {
  const knob = useRef(), base = useRef()
  const move = (e) => {
    const b = base.current.getBoundingClientRect(), R = b.width / 2; let x = (e.clientX - b.left - R) / (R * 0.8), y = (e.clientY - b.top - R) / (R * 0.8); const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l }
    walk.stick = [x, y]; knob.current.style.translate = `${x * R * 0.6}px ${y * R * 0.6}px`
  }
  const end = () => { walk.stick = [0, 0]; if (knob.current) knob.current.style.translate = '0 0' }
  useEffect(() => end, [])
  return <div className="foot">
    <div className="stick" ref={base} aria-hidden="true" onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); move(e) }} onPointerMove={(e) => e.currentTarget.hasPointerCapture(e.pointerId) && move(e)} onPointerUp={end} onPointerCancel={end}><i ref={knob} /></div>
    {riding ? <button className="hop" onPointerDown={() => { rover.brake = true }} onPointerUp={() => { rover.brake = false }} onPointerCancel={() => { rover.brake = false }} onPointerLeave={() => { rover.brake = false }}>Brake</button>
      : <button className="hop" onPointerDown={() => jumpUp(g)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') jumpUp(g) }}>Jump</button>}
  </div>
}

// The lock on the rover's box: stop the dot inside the arc
function Lock() {
  const dot = useRef(), arc = useRef(), ring = useRef(), R = 70, at = (a, r = R) => `${(Math.cos(a) * r).toFixed(2)} ${(Math.sin(a) * r).toFixed(2)}`
  useEffect(() => {
    let id; const draw = () => {
      id = requestAnimationFrame(draw); const r = rover; if (r.state !== 'lock') return
      dot.current.setAttribute('transform', `translate(${at(r.dot)})`); arc.current.setAttribute('d', `M ${at(r.arc - r.wide / 2)} A ${R} ${R} 0 0 1 ${at(r.arc + r.wide / 2)}`)
      const f = r.flash, age = f ? r.t - f.t : 9; ring.current.dataset.flash = age < 0.35 ? (f.good ? 'good' : 'miss') : ''
    }
    draw(); return () => cancelAnimationFrame(id)
  }, [])
  return <button className="lock" aria-label="Stop the dot" onPointerDown={(e) => { e.preventDefault(); useRover() }} onKeyDown={(e) => { if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) { e.preventDefault(); e.stopPropagation(); useRover() } }}>
    <svg ref={ring} viewBox="-90 -90 180 180" aria-hidden="true"><circle r={R} /><path ref={arc} /><circle ref={dot} className="dot" r="9.500" />
      {Array.from({ length: BOLTS }, (_, i) => <circle key={i} className="bolt" data-free={i < rover.bolts || undefined} cx={(i - (BOLTS - 1) / 2) * 20} r="5" />)}</svg>
  </button>
}

// On phones everything that is not needed at a glance lives here, behind the three dots
function Sheet({ groups, numbers, onClose }) {
  const first = useRef(null)
  useEffect(() => { first.current?.focus({ preventScroll: true }) }, [])
  return (
    <div className="scrim" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label="Flight options" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); onClose() } }}>
        <button ref={first} className="shut" aria-label="Close" onClick={onClose}>{ICONS.close}</button>
        {groups.map(([name, items]) => <section key={name} aria-label={name}><h3>{name}</h3><div>{items.map(([label, run, on, off]) => <button key={label} aria-pressed={on} disabled={off} onClick={() => { run(); onClose() }}>{label}</button>)}</div></section>)}
        <p>{numbers}</p>
        {CREDIT}
      </div>
    </div>
  )
}
const CREDIT = <p className="credit">A simulation, not a SpaceX product. Launch area: <a href="https://s2maps.eu" target="_blank" rel="noreferrer">Sentinel-2 cloudless</a> by EOX, with modified Copernicus Sentinel data 2016</p>

export function LaunchUI({ ready, failed, refresh }) {
  const { plan, T } = mission, [menu, setMenu] = useState(false)
  const goal = <div className="goal" role="group" aria-label="Destination">{PLACES.map(([id, name]) => <button key={id} aria-pressed={mission.to === id} onClick={() => { flyTo(id); refresh() }}>{name}</button>)}</div>
  if (failed || !ready || !plan) return <section className="title idle" aria-live="polite">{goal}<h2>Flight to {goalName()}</h2><p>{failed ? 'The flight could not be prepared. Reload to try again.' : 'Working out the route'}</p></section>
  const part = partAt(mission.s), w = worldAt(plan, T), m = plan.marks, back = part.phase === 'return' && !w.joined && mission.view !== 'inside', idle = !mission.playing && mission.s < 0.01, over = mission.s >= mission.total - 0.01
  const date = plan.to === 'mars' ? whenYear : when, { v, speed, alt, tank, name: height, pace } = figures(plan, T, w, back), r = rate(), atS = (mission.s / mission.total) * 100
  const act = (f) => () => { f(); refresh() }
  const walking = walk.on, earth = onEarth(), call = Math.round(len(plan.moon(m.land)) / 299792.458 / 60), free = walk.phase === 'free', can = walking && !earth ? roverCan() : null, locked = walking && rover.state === 'lock', riding = !!rover.ride, inHand = walk.flag === 'hand', done = T >= m.land + 7, world = plan.to === 'mars' ? 'Mars' : 'the Moon', pull = plan.dest.mu / plan.dest.R ** 2 * 1000
  const tale = !walking ? null : earth ? ['On Earth', plan.to === 'mars' ? `Florida, ${call} minutes later` : 'Florida is watching you live'] : walk.phase === 'out' ? ['Opening the door', `${Math.round(walk.lift)} metres above the ground`] : walk.phase === 'lift' ? ['Going down', 'The crew lift lowers you to the ground'] : !free ? ['First steps', `Your weight here is ${Math.round(pull / 0.0981)}% of normal`]
    : locked ? ['Open the box', rover.misses ? 'Missed. The arc is a little wider now' : `Stop the dot inside the amber arc. Bolt ${rover.bolts + 1} of ${BOLTS}`] : rover.state === 'opening' ? ['The box is open', 'Stand back, the rover comes out by itself']
    : walk.planting ? ['Planting the flag', plan.to === 'mars' ? 'The air is thin, so it barely moves' : 'A rod holds it open, as there is no wind'] : walk.far ? ['As far as it is safe', 'Your air is enough for the way back'] : [`${riding ? 'Driving' : 'Walking'} on ${world}`, null]
  const shore = mission.view === 'crowd' && T < m.catch + 60 ? (T < -1 ? 'NASA Causeway, 10 km from the pad' : T < 30 ? 'The sound takes 30 seconds to get here' : null) : null
  const noGround = T > m.catch + 60 && T < m.final - 60, landed = walking || (done && !mission.playing) || (done && walk.been)
  const views = walking ? [['follow', 'Follow'], ['inside', 'Astronaut'], ['earth', 'Crowd on Earth']].map(([id, name]) => [name, () => { walk.show = null; walk.view = id; walk.zoom = 1; walk.pitch = id === 'inside' ? 0.05 : 0.16 }, earth ? id === 'earth' : walk.view === id])
    : VIEWS.map(([id, name]) => [name, () => { mission.view = id; launchReset() }, mission.view === id, (id === 'ground' || id === 'crowd') && noGround])
  const phases = mission.phases.map((p) => [p.name, () => { if (launchGo(mission.parts.find((x) => x.phase === p.id).s)) { mission.playing = true; startSound() } }, p.id === part.phase])
  const second = locked ? ['Leave it', closeLock] : walking ? ['See the ship', leaveWalk] : landed ? [over ? 'Fly again' : 'Continue', launchToggle] : [mission.real ? 'Back to short version' : 'Watch in real time', () => { mission.real = !mission.real }, mission.real]
  const dots = <button className="dots" aria-label="More options" aria-haspopup="dialog" aria-expanded={menu} onClick={() => setMenu(true)}>{ICONS.dots}</button>
  const groups = [['Camera', views], ...(walking ? [] : [['Jump to', phases], ['Fly to', PLACES.map(([id, name]) => [name, () => flyTo(id), mission.to === id])]]), ['More', [second, ['Reset view', launchReset]]]].map(([name, items]) => [name, items.map(([label, run, ...rest]) => [label, act(run), ...rest])])
  return (
    <>
      <nav className="bodies phases" aria-label="Parts of the flight">
        {phases.map(([name, run, on]) => <button key={name} aria-current={on || undefined} onClick={act(run)}>{name}</button>)}
      </nav>
      <section className={`title${idle ? ' idle' : ''}`} aria-live="polite">{goal}<h2>{tale ? tale[0] : idle ? `Flight to ${goalName()}` : part.title}</h2><p>{tale ? tale[1] || (riding ? <><span className="keys">Arrows or WASD to drive<br />Space to brake, R to get out</span>{rover.driven < 30 && <span className="touch">Push the pad forward to drive, sideways to turn</span>}</>
        : <><span className="keys">Arrows or WASD to walk, Shift to run<br />Space to jump, E for the flag{can === 'open' ? <><br />R to open the box</> : can === 'drive' ? <><br />R to drive</> : null}</span><span className="touch">{walk.steps < 8 ? 'Use the pad to walk, drag to look around' : rover.state === 'box' && !can ? 'A rover is waiting in the box' : ''}</span></>) : idle ? 'Cape Canaveral, ready to launch' : shore || part.text}</p></section>
      {caption.until > performance.now() / 1000 && <p className="says"><b>{caption.who}</b>{caption.text}</p>}
      {walking && free && !earth && rover.state !== 'opening' && (locked ? <Lock /> : <Pad key={riding} g={pull} riding={riding} />)}
      <aside className={`panel${idle ? ' idle' : ''}`} aria-label="Flight">
        <div className="heading"><h3>{clock(T)}</h3><p>{walking ? (riding ? 'On the rover' : 'On foot') : mission.playing && r > 1.5 ? `Time ×${num.format(r > 100 ? Math.round(r / 10) * 10 : r)}` : idle ? `Window: ${date.format(plan.t0)}` : mission.playing ? 'Real time' : 'Paused'}</p></div>
        {walking ? <dl>
          <div><dt>Speed</dt><dd>{((riding ? Math.abs(rover.speed) : walk.pace) * 3.6).toFixed(1)} km/h</dd></div>
          <div><dt>{free ? 'From the ship' : 'Height'}</dt><dd>{num.format(free ? Math.hypot(walk.x, walk.z) : Math.max(0, walk.y))} m</dd></div>
          <div><dt>Gravity</dt><dd>{Math.round(pull / 0.0981)}% of Earth</dd></div>
          {riding ? <div><dt>Driven</dt><dd>{distance(rover.driven / 1000)}</dd></div> : <div><dt>Steps</dt><dd>{num.format(walk.steps)}</dd></div>}
        </dl> : <dl>
          <div><dt>{back ? 'Booster speed' : pace}</dt><dd>{num.format(speed)} km/h</dd></div>
          <div><dt>{height}</dt><dd>{distance(alt)}</dd></div>
          <div><dt>Engines</dt><dd>{v.fire ? `${v.n} of ${back || w.joined ? 33 : 6}` : 'Off'}</dd></div>
          <div><dt>Propellant</dt><dd>{Math.round((v.p / tank) * 100)}%</dd></div>
        </dl>}
        <ul className="spots views">{views.map(([name, run, on, off]) => <li key={name}><button disabled={off} aria-pressed={on} onClick={act(run)}><span>{name}</span></button></li>)}</ul>
        <div className="actions">
          {!landed ? <button className="cta" onClick={act(launchToggle)}>{idle ? 'Launch' : over ? 'Fly again' : mission.playing ? 'Pause' : 'Continue'}</button>
            : !walking ? <button className="cta" onClick={act(stepOut)}>{walk.been ? 'Walk again' : 'Step outside'}</button>
            : !free ? <button className="cta" onClick={act(skipRide)}>Skip the ride</button>
            : can ? <button className="cta" disabled={can === 'wait'} onPointerDown={can === 'stop' ? (e) => { e.preventDefault(); useRover(); refresh() } : undefined} onClick={can === 'stop' ? (e) => { if (!e.detail) act(useRover)() } : act(useRover)}>{{ open: 'Open the box', stop: 'Stop the dot', drive: 'Drive the rover', leave: 'Get out', wait: rover.state === 'opening' ? 'Opening' : 'One moment' }[can]}</button>
            : <button className="cta" disabled={!!walk.planting} onClick={act(inHand ? plantFlag : takeFlag)}>{inHand ? 'Plant the flag' : 'Take the flag'}</button>}
          <button className="quiet" aria-pressed={second[2]} onClick={act(second[1])}>{second[0]}</button>
          {dots}
        </div>
        {CREDIT}
      </aside>
      <div className="controls">
        <div className="set">
          <button className="box" aria-label="Reset view" title="Reset view" onClick={act(launchReset)}>{ICONS.planet}</button><span className="gap" />
          <button className="box" aria-label="Zoom out" title="Zoom out" onClick={() => launchZoom(1.25)}>{ICONS.minus}</button>
          <button className="box" aria-label="Zoom in" title="Zoom in" onClick={() => launchZoom(0.8)}>{ICONS.plus}</button><span className="rule" />
          <button className="box" aria-label={mission.playing ? 'Pause' : 'Play'} title={mission.playing ? 'Pause' : 'Play'} onClick={act(launchToggle)}>{mission.playing ? ICONS.pause : ICONS.play}</button>
        </div>
        <div className="time">
          <button aria-label="Previous part" onClick={act(() => { const i = mission.parts.indexOf(part); launchGo(mission.parts[mission.s - part.s > 2 ? i : Math.max(0, i - 1)].s) })}>{ICONS.prev}</button>
          <div className="track">
            <span className="when" style={{ left: `${atS}%` }}>{idle ? 'Ready' : part.title}</span>
            <div className="ticks" />{mission.phases.map((p) => <i key={p.id} className="tick" style={{ left: `${(mission.parts.find((x) => x.phase === p.id).s / mission.total) * 100}%` }} />)}
            <b style={{ left: `${atS}%` }} />
            <input type="range" aria-label="Flight" aria-valuetext={`${part.title}, ${clock(T)}`} min={0} max={1000} value={Math.round(atS * 10)} onChange={(e) => { if (ask()) jump((e.target.value / 1000) * mission.total); refresh() }} />
            <time>{date.format(plan.t0 + T * 1000)}</time>
          </div>
          <button aria-label="Next part" onClick={act(() => { const i = mission.parts.indexOf(part); launchGo(mission.parts[Math.min(mission.parts.length - 1, i + 1)].s) })}>{ICONS.next}</button>
        </div>
      </div>
      {menu && <Sheet groups={groups} numbers={walking ? `Gravity ${Math.round(pull / 0.0981)}% of Earth. ${num.format(walk.steps)} steps.` : `${v.fire ? `${v.n} of ${back || w.joined ? 33 : 6} engines on` : 'Engines off'}. Propellant ${Math.round((v.p / tank) * 100)}%. ${date.format(plan.t0 + T * 1000)}.`} onClose={() => setMenu(false)} />}
    </>
  )
}
