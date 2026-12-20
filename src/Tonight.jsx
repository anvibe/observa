import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import * as A from 'astronomy-engine'
import { Capacitor, registerPlugin } from '@capacitor/core'
import { TARGETS, observerAt, nightWindow, sightings, altAz, skyMatrix, direction, compass, height, moonName, loadCities, findCities, nearestCity } from './night.js'
import { bodyState } from './astro.js'
import { loadTexture } from './textures.js'
import { vertex, moon as moonFragment } from './shaders.js'
import { reduced } from './sim.js'
import { ICONS } from './icons.jsx'

const clamp = (n, a, b) => Math.min(b, Math.max(a, n))
const HOME_FOV = 62
const KEY = 'observa.place'

// Time and view, shared with the render loop
export const night = { t: 0, live: false, playing: false, win: null, cur: { az: 180, alt: 24, fov: HOME_FOV }, aim: { az: 180, alt: 24, fov: HOME_FOV } }
window.__night = night
const near = (az) => night.cur.az + ((((az - night.cur.az) % 360) + 540) % 360) - 180
// Keep the horizon in view for low objects, so it is clear where to look
const aimAt = ({ alt, az }) => Object.assign(night.aim, { az: near(az), alt: clamp(alt - (innerWidth < 820 ? 6 : 14), 18, 62), fov: HOME_FOV })
const inWindow = (win, t) => win && t >= win.start && t <= win.end

const stored = () => { try { const p = JSON.parse(localStorage.getItem(KEY)); return Number.isFinite(p?.lat) && Number.isFinite(p?.lon) ? p : null } catch { return null } }

export function useTonight(active) {
  const [place, setPlaceState] = useState(stored)
  const [picking, setPicking] = useState(false)
  const [sel, setSel] = useState('moon')
  const [epoch, setEpoch] = useState(() => Date.now())
  const obs = useMemo(() => place && observerAt(place), [place])
  const win = useMemo(() => obs && nightWindow(epoch, obs), [obs, epoch])
  const sights = useMemo(() => (obs ? sightings(win, obs) : []), [obs, win])
  const sight = sights.find((s) => s.id === sel)

  // Move on to the next night when this one is over
  useEffect(() => {
    if (!active || !win) return
    const t = setInterval(() => { if (Date.now() > win.end) setEpoch(Date.now()) }, 30e3)
    if (Date.now() > win.end) setEpoch(Date.now())
    return () => clearInterval(t)
  }, [active, win])
  useEffect(() => { if (!active) night.playing = false }, [active])

  const find = useCallback((s) => {
    night.playing = false
    if (s.best) { night.live = false; night.t = s.best.t; aimAt(s.best) } else aimAt(altAz(s.body, night.t, obs))
  }, [obs])
  const select = useCallback((id) => { setSel(id); const s = sights.find((x) => x.id === id); if (s) find(s) }, [sights, find])

  // A new place or night: open on something that is up right now, or on the first good sight
  useEffect(() => {
    if (!win) return
    night.win = win; night.playing = false
    const now = Date.now()
    const up = inWindow(win, now) && sights.find((s) => s.visible && now >= s.from && now <= s.to)
    if (up) { setSel(up.id); night.live = true; night.t = now; aimAt(altAz(up.body, now, obs)) }
    else {
      night.live = false; night.t = inWindow(win, now) ? now : win.start + (win.end - win.start) * 0.15
      const first = sights.filter((s) => s.visible).sort((a, b) => a.best.t - b.best.t)[0]
      if (first) { setSel(first.id); find(first) }
    }
    if (reduced()) night.cur = { ...night.aim }
  }, [win, sights])

  const setPlace = useCallback((p) => {
    try { localStorage.setItem(KEY, JSON.stringify(p)) } catch { /* private mode: keep it for this visit */ }
    setEpoch(Date.now()); setPlaceState(p); setPicking(false)
  }, [])
  const setTime = useCallback((t) => { night.playing = false; night.live = false; night.t = clamp(t, night.win.start, night.win.end) }, [])
  const toNow = useCallback(() => { night.playing = false; night.live = true }, [])
  const toggle = useCallback(() => {
    if (!night.win) return
    if (!night.playing && night.t >= night.win.end - 1000) night.t = night.win.start
    night.live = false; night.playing = !night.playing
  }, [])
  const zoom = useCallback((f) => { night.aim.fov = clamp(night.aim.fov * f, 18, 80) }, [])
  const look = useCallback(() => { if (sight) aimAt(altAz(sight.body, night.t, obs)) }, [sight, obs])
  return { place, obs, win, sights, sight, sel, select, find, setPlace, setTime, toNow, toggle, zoom, look, picking: picking || !place, setPicking }
}

const skyFragment = /* glsl */ `
varying vec3 vD; uniform vec3 uSun;
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main() {
  vec3 d = normalize(vD); float s = degrees(asin(uSun.y)), up = max(d.y, 0.);
  float dusk = smoothstep(-17., -1., s), day = smoothstep(-5., 12., s);
  float side = dot(normalize(d.xz + 1e-5), normalize(uSun.xz + 1e-5)) * .5 + .5;
  vec3 c = mix(vec3(.0045, .0065, .013), vec3(.0012, .0018, .0045), smoothstep(0., .7, up));
  c += dusk * mix(vec3(.012, .035, .095), vec3(.006, .016, .05), smoothstep(0., .8, up)) * (.45 + .55 * side);
  c += dusk * vec3(.42, .16, .05) * exp(-up * 9.) * pow(side, 3.) * smoothstep(-17., -5., s);
  c = mix(c, mix(vec3(.16, .27, .42), vec3(.03, .09, .24), smoothstep(0., .8, up)), day);
  gl_FragColor = vec4(c, 1.);
  #include <colorspace_fragment>
  gl_FragColor.rgb += (hash(gl_FragCoord.xy) - .5) / 255.;
}`
const domeVertex = 'varying vec3 vD; void main() { vD = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }'
const groundFragment = /* glsl */ `
varying vec3 vD; uniform vec3 uSun;
void main() {
  vec3 d = normalize(vD); float az = atan(d.x, -d.z), alt = degrees(asin(d.y));
  float hill = .9 + .55 * sin(az * 3. + 1.) + .4 * sin(az * 7. + 2.3) + .22 * sin(az * 17.) + .1 * sin(az * 41. + 1.7) + .06 * sin(az * 93.);
  float e = fwidth(alt) * 1.2, a = 1. - smoothstep(hill - e, hill + e, alt);
  float light = smoothstep(-14., 4., degrees(asin(uSun.y)));
  vec3 c = mix(vec3(.0018, .002, .003), vec3(.012, .014, .018), light) * smoothstep(-40., 2., alt);
  gl_FragColor = vec4(c, a);
  #include <colorspace_fragment>
}`
const starVertex = /* glsl */ `
attribute float mag; attribute vec3 tint; varying vec3 vC; uniform float uDpr, uDusk;
void main() {
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.);
  float b = pow(10., -.15 * (mag - 1.)); vC = tint * clamp(b * 1.25, .3, 1.) * (1. - uDusk);
  gl_PointSize = clamp(1.5 + 3.2 * b, 2.2, 7.5) * uDpr;
}`
const glowVertex = /* glsl */ `
attribute float size; attribute vec3 tint; varying vec3 vC; uniform float uDpr;
void main() { vC = tint; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); gl_PointSize = size * uDpr; }`
const starFragment = 'varying vec3 vC; void main() { float d = length(gl_PointCoord - .5) * 2.; gl_FragColor = vec4(vC * smoothstep(1., .3, d), 1.); }'
const glowFragment = `varying vec3 vC; void main() { float d = length(gl_PointCoord - .5) * 2.;
  gl_FragColor = vec4(mix(vC, vec3(1.), smoothstep(.2, .05, d)) * (smoothstep(.22, .12, d) + exp(-d * 5.) * .55 * smoothstep(1., .6, d)), 1.); }`
const TINT = { venus: [1, 0.96, 0.86], jupiter: [1, 0.9, 0.74], mars: [1, 0.52, 0.28], saturn: [1, 0.85, 0.58], mercury: [0.85, 0.82, 0.78] }
const POINTS8 = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW']
const ADD = { blending: THREE.AdditiveBlending, transparent: true, depthWrite: false }

export const bvTint = (bv) => { const k = clamp((bv + 0.3) / 1.9, 0, 1); return [0.72 + 0.28 * Math.min(1, k * 2.4), 0.82 + 0.1 * Math.sin(k * 3), 1 - 0.42 * k] }

function Sky({ tonight, stars, labels }) {
  const { camera, gl, size } = useThree()
  const { obs, sight, sights } = tonight
  const parts = useMemo(() => {
    const sun = { value: new THREE.Vector3(0, -1, 0) }, dpr = { value: 1 }, dusk = { value: 0 }
    const eq = (ra, dec) => { const a = (ra * Math.PI) / 180, b = (dec * Math.PI) / 180; return [Math.cos(b) * Math.cos(a) * 50, Math.cos(b) * Math.sin(a) * 50, Math.sin(b) * 50] }
    const starGeo = new THREE.BufferGeometry()
    starGeo.setAttribute('position', new THREE.Float32BufferAttribute(stars.stars.flatMap((s) => eq(s[0], s[1])), 3))
    starGeo.setAttribute('mag', new THREE.Float32BufferAttribute(stars.stars.map((s) => s[2]), 1))
    starGeo.setAttribute('tint', new THREE.Float32BufferAttribute(stars.stars.flatMap((s) => bvTint(s[3])), 3))
    const lineGeo = new THREE.BufferGeometry()
    lineGeo.setAttribute('position', new THREE.Float32BufferAttribute(stars.lines.flatMap((l) => l.slice(1).flatMap((p, i) => [...eq(...l[i]), ...eq(...p)])), 3))
    const planets = TARGETS.filter((t) => t.id !== 'moon')
    const glowGeo = new THREE.BufferGeometry()
    glowGeo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(planets.length * 3), 3))
    glowGeo.setAttribute('size', new THREE.Float32BufferAttribute(new Float32Array(planets.length), 1))
    glowGeo.setAttribute('tint', new THREE.Float32BufferAttribute(planets.flatMap((p) => TINT[p.id]), 3))
    const pathGeo = new THREE.BufferGeometry()
    const moonUniforms = { uSun: { value: new THREE.Vector3() }, uTime: { value: 0 }, uReady: { value: 0 }, uSurface: { value: 0 }, uBody: { value: new THREE.Matrix3() }, uMap: { value: null }, uNormal: { value: null } }
    const moon = new THREE.Mesh(new THREE.SphereGeometry(1, 64, 32), new THREE.ShaderMaterial({ uniforms: moonUniforms, vertexShader: vertex, fragmentShader: moonFragment, blending: THREE.AdditiveBlending, transparent: true }))
    moon.matrixAutoUpdate = false; moon.renderOrder = 1; moon.frustumCulled = false
    const add = (o, order) => { o.renderOrder = order; o.frustumCulled = false; return o }
    const ball = new THREE.SphereGeometry(1, 48, 32).scale(60, 60, 60)
    const sphere = add(new THREE.Mesh(ball, new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, depthTest: false, uniforms: { uSun: sun }, vertexShader: domeVertex, fragmentShader: skyFragment })), 0)
    const field = add(new THREE.Points(starGeo, new THREE.ShaderMaterial({ ...ADD, uniforms: { uDpr: dpr, uDusk: dusk }, vertexShader: starVertex, fragmentShader: starFragment })), 2)
    const figures = add(new THREE.LineSegments(lineGeo, new THREE.LineBasicMaterial({ ...ADD, color: '#7f93b5', opacity: 0.12 })), 2)
    field.matrixAutoUpdate = figures.matrixAutoUpdate = false
    const path = add(new THREE.Line(pathGeo, new THREE.LineBasicMaterial({ color: '#e5a84b', transparent: true, opacity: 0.5, depthWrite: false })), 3)
    const glow = add(new THREE.Points(glowGeo, new THREE.ShaderMaterial({ ...ADD, depthTest: false, uniforms: { uDpr: dpr }, vertexShader: glowVertex, fragmentShader: glowFragment })), 4)
    const land = add(new THREE.Mesh(ball, new THREE.ShaderMaterial({ side: THREE.BackSide, transparent: true, depthWrite: false, depthTest: false, uniforms: { uSun: sun }, vertexShader: domeVertex, fragmentShader: groundFragment })), 5)
    return { sun, dpr, dusk, planets, moon, moonUniforms, field, figures, path, glow, all: [sphere, moon, field, figures, path, glow, land] }
  }, [stars])

  useEffect(() => {
    let dead = false
    Promise.all([loadTexture('moon_4k'), loadTexture('moon_normal', { data: true })]).then(([a, b]) => {
      if (dead) return
      // The globe view has its own graphics context, so this one needs its own copies
      const u = parts.moonUniforms; u.uMap.value = a.clone(); u.uNormal.value = b.clone()
      u.uMap.value.needsUpdate = u.uNormal.value.needsUpdate = true; u.uReady.value = 1
    }).catch(() => {})
    return () => { dead = true; parts.all.forEach((o) => { o.geometry.dispose(); o.material.dispose() }); parts.moonUniforms.uMap.value?.dispose(); parts.moonUniforms.uNormal.value?.dispose() }
  }, [parts])

  // The chosen body's way across tonight's sky
  useEffect(() => {
    const pts = (sight?.path || []).filter((p) => p.alt > -2).map((p) => new THREE.Vector3(...direction(p.alt, p.az)).multiplyScalar(45))
    parts.path.geometry.dispose(); parts.path.geometry = new THREE.BufferGeometry().setFromPoints(pts.length > 1 ? pts : [new THREE.Vector3(), new THREE.Vector3()])
  }, [sight, parts])

  useEffect(() => {
    const small = size.width < 820
    camera.setViewOffset(size.width, size.height, 0, size.height * (small ? 0.17 : 0), size.width, size.height)
  }, [size.width, size.height, camera])

  useEffect(() => {
    const el = gl.domElement, pts = new Map()
    let pinch = 0
    const down = (e) => { pts.set(e.pointerId, [e.clientX, e.clientY]); el.setPointerCapture(e.pointerId); pinch = 0; el.classList.add('dragging') }
    const move = (e) => {
      const p = pts.get(e.pointerId)
      if (!p) return
      const k = night.cur.fov / el.clientHeight, dx = e.clientX - p[0], dy = e.clientY - p[1]
      pts.set(e.pointerId, [e.clientX, e.clientY])
      if (pts.size === 2) {
        const [a, b] = [...pts.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1])
        if (pinch) tonight.zoom(pinch / d)
        pinch = d; return
      }
      night.aim.az -= (dx * k) / Math.max(0.3, Math.cos((night.cur.alt * Math.PI) / 180)); night.aim.alt = clamp(night.aim.alt + dy * k, 2, 88)
    }
    const up = (e) => { pts.delete(e.pointerId); pinch = 0; if (!pts.size) el.classList.remove('dragging') }
    const wheel = (e) => { e.preventDefault(); tonight.zoom(Math.exp(clamp(e.deltaY * (e.deltaMode === 1 ? 16 : 1), -120, 120) * (e.ctrlKey ? 0.01 : 0.0016))) }
    const on = [['pointerdown', down], ['pointermove', move], ['pointerup', up], ['pointercancel', up]]
    on.forEach(([n, f]) => el.addEventListener(n, f)); el.addEventListener('wheel', wheel, { passive: false })
    return () => { on.forEach(([n, f]) => el.removeEventListener(n, f)); el.removeEventListener('wheel', wheel) }
  }, [gl, tonight.zoom])

  const tmp = useMemo(() => ({ v: new THREE.Vector3(), x: new THREE.Vector3(), y: new THREE.Vector3(), z: new THREE.Vector3(), g: new THREE.Matrix4(), b: new THREE.Matrix4() }), [])
  const was = useRef(0)
  useFrame((_, raw) => {
    const dt = Math.min(raw, 0.1), { cur, aim, win } = night
    if (night.live) { night.t = Date.now(); if (!inWindow(win, night.t)) night.live = false }
    if (night.playing) { night.t += ((win.end - win.start) / 20) * dt; if (night.t >= win.end) { night.t = win.end; night.playing = false } }
    const ease = 1 - Math.exp(-dt * 6)
    for (const k in aim) cur[k] += (aim[k] - cur[k]) * ease
    if (camera.fov !== cur.fov) { camera.fov = cur.fov; camera.updateProjectionMatrix() }
    camera.position.set(0, 0, 0); camera.lookAt(...direction(cur.alt, cur.az)); camera.updateMatrixWorld()
    parts.dpr.value = gl.getPixelRatio()

    if (Math.abs(night.t - was.current) > 900 || was.obs !== obs || was.parts !== parts) {
      was.current = night.t; was.obs = obs; was.parts = parts
      const t = night.t, s = altAz(A.Body.Sun, t, obs)
      parts.sun.value.set(...direction(s.alt, s.az))
      parts.dusk.value = THREE.MathUtils.smoothstep(s.alt, -12, -1)
      const [a, b, c] = skyMatrix(t, obs)
      parts.field.matrix.set(a[0], b[0], c[0], 0, a[1], b[1], c[1], 0, a[2], b[2], c[2], 0, 0, 0, 0, 1); parts.figures.matrix.copy(parts.field.matrix)
      parts.figures.material.opacity = 0.12 * (1 - parts.dusk.value)
      was.spots = Object.fromEntries(TARGETS.map((p) => { const h = altAz(p.body, t, obs); return [p.id, { ...h, d: direction(h.alt, h.az) }] }))
      const pos = parts.glow.geometry.attributes.position, siz = parts.glow.geometry.attributes.size
      parts.planets.forEach((p, i) => {
        const mag = sights.find((x) => x.id === p.id).mag
        pos.setXYZ(i, ...was.spots[p.id].d.map((n) => n * 40)); siz.setX(i, clamp(30 - mag * 5, 18, 54))
      })
      pos.needsUpdate = siz.needsUpdate = true
      // The Moon, turned and lit as it really is, with its own north
      const m = bodyState('moon', new Date(t)), n = A.RotationAxis(A.Body.Moon, new Date(t)).north
      const { x, y, z, g } = tmp
      z.set(...was.spots.moon.d).negate()
      y.set(n.x, n.y, n.z).applyMatrix4(parts.field.matrix); y.addScaledVector(z, -y.dot(z)).normalize(); x.crossVectors(y, z)
      g.makeBasis(x, y, z)
      const [p, q, r] = m.basis
      tmp.b.set(p[0], q[0], r[0], 0, p[1], q[1], r[1], 0, p[2], q[2], r[2], 0, 0, 0, 0, 1).premultiply(g)
      parts.moonUniforms.uBody.value.setFromMatrix4(tmp.b)
      parts.moonUniforms.uSun.value.set(...m.sunDir).transformDirection(g)
      parts.moon.matrix.copy(tmp.b).scale(tmp.v.setScalar(0.62)).setPosition(z.clone().multiplyScalar(-30)); parts.moon.matrixWorldNeedsUpdate = true
    }

    const taken = []
    const put = (node, d, alpha, dx = 0) => {
      if (!node) return
      tmp.v.set(...d).project(camera)
      const ok = tmp.v.z < 1 && Math.abs(tmp.v.x) < 1.1 && Math.abs(tmp.v.y) < 1.1 && alpha > 0.02
      const X = ((tmp.v.x + 1) / 2) * size.width, Y = ((1 - tmp.v.y) / 2) * size.height, w = node.textContent.length * 6.5 + 18
      const clash = ok && taken.some((b) => X < b[0] + b[2] && X + w > b[0] && Math.abs(Y - b[1]) < 17)
      node.style.visibility = ok && !clash ? 'visible' : 'hidden'; node.style.opacity = alpha
      node.style.transform = `translate(${X + dx}px, ${Y}px)`
      if (ok && !clash) taken.push([X, Y, w])
    }
    const order = [...TARGETS].sort((a, b) => (b.id === sight?.id) - (a.id === sight?.id))
    for (const p of order) put(labels.current[p.id], was.spots[p.id].d, was.spots[p.id].alt > 1 ? 1 : 0, p.id === 'moon' ? (1.18 / cur.fov) * size.height - 5 : 0)
    POINTS8.forEach((n, i) => put(labels.current[n], direction(-1.5, i * 45), 0.75))
    stars.named.forEach((s) => {
      tmp.v.set(...s.eq).applyMatrix4(parts.field.matrix)
      const up = tmp.v.y
      put(labels.current[s.name], [tmp.v.x, tmp.v.y, tmp.v.z], up > 0.05 ? 0.5 * (1 - parts.dusk.value) : 0)
    })
  })
  return parts.all.map((o, i) => <primitive key={i} object={o} />)
}

let starData
export const loadStars = () => (starData ??= fetch(`${import.meta.env.BASE_URL}sky/stars.json`).then((r) => { if (!r.ok) throw new Error('stars'); return r.json() }).then((d) => ({
  ...d, named: d.stars.filter((s) => s[4]).map(([ra, dec, , , name]) => { const a = (ra * Math.PI) / 180, b = (dec * Math.PI) / 180; return { name, eq: [Math.cos(b) * Math.cos(a), Math.cos(b) * Math.sin(a), Math.sin(b)] } }),
})).catch((e) => { starData = null; throw e }))

export function TonightStage({ tonight }) {
  const [stars, setStars] = useState(null)
  const labels = useRef({})
  useEffect(() => { let dead = false; loadStars().catch(() => ({ stars: [], lines: [], named: [] })).then((s) => { if (!dead) setStars(s) }); return () => { dead = true } }, [])
  if (!tonight.place || !stars) return null
  const at = (id) => (n) => { labels.current[id] = n }
  return (
    <>
      <div className="stage sky" data-dim={tonight.picking} role="img" aria-label={`The night sky over ${tonight.place.name}`}>
        <Canvas flat dpr={[1, 2]} camera={{ fov: HOME_FOV, near: 0.1, far: 100 }} gl={{ antialias: true, powerPreference: 'high-performance' }}>
          <Sky tonight={tonight} stars={stars} labels={labels} />
        </Canvas>
      </div>
      <div className="marks skymarks" hidden={tonight.picking} aria-hidden="true">
        {TARGETS.map((p) => <div key={p.id} ref={at(p.id)} className={p.id === tonight.sel ? 'body on' : 'body'} onClick={() => tonight.select(p.id)}><span>{p.name}</span></div>)}
        {POINTS8.map((n) => <div key={n} ref={at(n)} className="point"><span>{n}</span></div>)}
        {stars.named.map((s) => <div key={s.name} ref={at(s.name)} className="star"><span>{s.name}</span></div>)}
      </div>
    </>
  )
}

const Place = Capacitor.isNativePlatform() && registerPlugin('Place')
const position = () => Place ? Place.now() : new Promise((done, fail) => navigator.geolocation.getCurrentPosition(({ coords }) => done(coords), fail, { timeout: 12000, maximumAge: 6e5 }))
// Your place, rounded to about a kilometre and named after the nearest city. It stays on this device
export async function whereAmI() {
  if (!Place && !navigator.geolocation) throw new Error('This browser cannot share a location. Type a city instead.')
  const { latitude, longitude } = await position().catch(() => { throw new Error('Your location was not shared. Type a city instead.') })
  const lat = Math.round(latitude * 100) / 100, lon = Math.round(longitude * 100) / 100
  const city = nearestCity(await loadCities().catch(() => ({ cities: [], zones: [] })), lat, lon)
  return { name: city ? city.name : 'your location', lat, lon, tz: Intl.DateTimeFormat().resolvedOptions().timeZone }
}

export function PlacePicker({ onPlace, onCancel, note: first = '' }) {
  const [text, setText] = useState(''), [data, setData] = useState(null), [at, setAt] = useState(0), [note, setNote] = useState(first), [busy, setBusy] = useState(false)
  const input = useRef(), alive = useRef(true)
  useEffect(() => {
    alive.current = true; if (!matchMedia('(pointer: coarse)').matches) input.current?.focus({ preventScroll: true }) // on a phone the keyboard would cover the choices
    loadCities().then((d) => alive.current && setData(d), () => alive.current && setNote('The city list did not load. Use your location instead.'))
    return () => { alive.current = false }
  }, [])
  const found = useMemo(() => (data ? findCities(data, text) : []), [data, text])
  const country = useMemo(() => new Intl.DisplayNames(undefined, { type: 'region' }), [])
  const locate = () => {
    setBusy(true); setNote('')
    whereAmI().then((p) => alive.current && onPlace(p), (e) => { if (alive.current) { setBusy(false); setNote(e.message) } })
  }
  const key = (e) => {
    if (e.key === 'ArrowDown' && found.length) { e.preventDefault(); setAt((at + 1) % found.length) }
    else if (e.key === 'ArrowUp' && found.length) { e.preventDefault(); setAt((at + found.length - 1) % found.length) }
    else if (e.key === 'Enter' && found[at]) { e.preventDefault(); onPlace(found[at]) }
    else if (e.key === 'Escape' && onCancel) { e.stopPropagation(); onCancel() }
  }
  return (
    <section className="picker" aria-labelledby="picker-title">
      <h2 id="picker-title">Where are you watching from?</h2>
      <p>Your place stays on this device.</p>
      <button className="cta" onClick={locate} disabled={busy}>{busy ? 'Finding you' : 'Use my location'}</button>
      <div className="search">
        <input ref={input} type="text" placeholder="Or type a city" aria-label="City" autoComplete="off" spellCheck="false" role="combobox" aria-expanded={found.length > 0} aria-controls="cities" aria-autocomplete="list"
          aria-activedescendant={found[at] ? `city-${at}` : undefined} value={text} onChange={(e) => { setText(e.target.value); setAt(0); setNote('') }} onKeyDown={key} />
        <ul id="cities" role="listbox" aria-label="Cities">
          {found.map((c, i) => <li key={`${c.name}${c.lat}${c.lon}`} id={`city-${i}`} role="option" aria-selected={i === at} onMouseEnter={() => setAt(i)} onClick={() => onPlace(c)}><span>{c.name}</span><em>{country.of(c.country)}</em></li>)}
        </ul>
      </div>
      <p className="hint" role="status">{note || (data && text.trim().length > 1 && !found.length ? 'No city found. Try a larger one nearby.' : '')}</p>
      {onCancel && <button className="quiet" onClick={onCancel}>Cancel</button>}
    </section>
  )
}

export function TonightUI({ tonight, onObserve }) {
  const { place, win, sights, sight, sel, picking } = tonight
  const tz = place?.tz
  const clock = useMemo(() => new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit', timeZone: tz }), [tz])
  const day = useMemo(() => new Intl.DateTimeFormat(undefined, { weekday: 'short', day: 'numeric', month: 'short', timeZone: tz }), [tz])
  if (picking || !sight) return <PlacePicker onPlace={tonight.setPlace} onCancel={place && (() => tonight.setPicking(false))} />

  const { best } = sight, t = night.t, at = clamp(((t - win.start) / (win.end - win.start)) * 100, 0, 100)
  const nowIn = inWindow(win, Date.now())
  const step = (win.end - win.start) / 8
  const pos = altAz(sight.body, t, tonight.obs)
  return (
    <>
      <nav className="bodies" aria-label="Choose what to look for">
        {sights.map((s) => (
          <button key={s.id} className={s.visible ? undefined : 'faint'} aria-current={s.id === sel || undefined} onClick={() => tonight.select(s.id)}>
            <img src={`${import.meta.env.BASE_URL}thumbs/${s.id}.webp`} width="30" height="30" alt="" />{s.name}{!s.visible && <i className="sr">, not visible tonight</i>}
          </button>
        ))}
      </nav>

      <section className="title" aria-live="polite">
        <h2>{sight.name}</h2>
        <p>{best ? `Best at ${clock.format(best.t)}, ${height(best.alt)} in the ${compass(best.az)}` : `Not visible tonight. ${sight.why}`}</p>
      </section>

      <aside className="panel" aria-label="Tonight">
        <div className="heading"><h3>Tonight</h3><p>{place.name} <button className="link" onClick={() => tonight.setPicking(true)}>Change</button></p></div>
        <dl>
          <div><dt>Rises</dt><dd>{sight.rise ? clock.format(sight.rise) : '–'}</dd></div>
          <div><dt>Highest</dt><dd>{clock.format(sight.top.t)}, {Math.round(sight.top.alt)}°</dd></div>
          <div><dt>Sets</dt><dd>{sight.set ? clock.format(sight.set) : '–'}</dd></div>
          {sight.id === 'moon' ? <div><dt>{moonName(t, sight.lit)}</dt><dd>{Math.round(sight.lit * 100)}%</dd></div>
            : <div><dt>Now shown</dt><dd>{pos.alt > 0 ? `${Math.round(pos.alt)}° ${compass(pos.az)}` : 'Below horizon'}</dd></div>}
        </dl>
        <div className="actions">
          <button className="cta" onClick={() => tonight.find(sight)}>{best ? 'Show best time' : 'Show position'}</button>
          {sight.globe && <button className="quiet" onClick={() => onObserve(sight.id)}>Observe in 3D</button>}
        </div>
        <p className="credit">Weather is not included. The Moon is drawn larger than it looks.</p>
      </aside>

      <div className="controls">
        <div className="set">
          <button className="box" aria-label={`Look at ${sight.name}`} title={`Look at ${sight.name}`} onClick={tonight.look}>{ICONS.planet}</button>
          <span className="gap" />
          <button className="box" aria-label="Zoom out" title="Zoom out" onClick={() => tonight.zoom(1.25)}>{ICONS.minus}</button>
          <button className="box" aria-label="Zoom in" title="Zoom in" onClick={() => tonight.zoom(0.8)}>{ICONS.plus}</button>
          <span className="rule" />
          <button className="box" aria-label={night.playing ? 'Pause the night' : 'Play the night'} title={night.playing ? 'Pause' : 'Play the night'} onClick={tonight.toggle}>{night.playing ? ICONS.pause : ICONS.play}</button>
        </div>
        <div className="time">
          <button aria-label="Earlier" onClick={() => tonight.setTime(t - step)}>{ICONS.prev}</button>
          <div className="track">
            <button className="when" style={{ left: `${at}%` }} disabled={night.live || !nowIn} title={nowIn && !night.live ? 'Back to now' : undefined} onClick={tonight.toNow}>{night.live ? 'Now' : clock.format(t)}</button>
            <div className="ticks">{Array.from({ length: 9 }, (_, i) => <i key={i} />)}</div>
            <b style={{ left: `${at}%` }} />
            <input type="range" aria-label="Time of night" aria-valuetext={clock.format(t)} min={0} max={1000} value={Math.round(at * 10)} onChange={(e) => tonight.setTime(win.start + (e.target.value / 1000) * (win.end - win.start))} />
            <time>{day.format(t)}, {win.kind === 'night' ? 'sunset to sunrise' : 'next 24 hours'}</time>
          </div>
          <button aria-label="Later" onClick={() => tonight.setTime(t + step)}>{ICONS.next}</button>
        </div>
      </div>
    </>
  )
}
