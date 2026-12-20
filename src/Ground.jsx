// Real terrain around one place: elevation as a mesh, satellite imagery on top, sunlight with true cast shadows.
// Units: the patch is 2 wide, +X east, +Z south, +Y up.
import { useEffect, useMemo, useState } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { reduced } from './sim.js'
import heightsInfo from './terrain.json'

const RADIUS_KM = { earth: 6371, moon: 1737.4, mars: 3389.5, venus: 6051.8 }
// Sky at the horizon, light in the shadows, strength of the haze
const AIR = {
  moon: { sky: [0, 0, 0], fill: [0.022, 0.024, 0.03], haze: 0, sun: [1.5, 1.47, 1.4] },
  earth: { sky: [0.085, 0.17, 0.33], fill: [0.09, 0.125, 0.19], haze: 0.2, sun: [1.28, 1.17, 1.02] },
  mars: { sky: [0.24, 0.135, 0.075], fill: [0.10, 0.065, 0.05], haze: 0.2, sat: 0.25, tint: [1.38, 0.93, 0.66], sun: [1.65, 1.45, 1.25] },
  venus: { sky: [0.28, 0.13, 0.03], fill: [0.17, 0.095, 0.045], haze: 0.28, sun: [2.0, 1.65, 1.2] },
}
const clamp = (n, a, b) => Math.min(b, Math.max(a, n))
const HOME = { x: 0, z: 0, dist: 0.95, yaw: 0.5, pitch: 0.36 }

const NEAREST = 0.45 // closer than this the photo runs out of detail and the ground turns to blur

export const ground = {
  cur: { ...HOME }, aim: { ...HOME }, light: -0.62, playing: false, drift: false, touched: false, since: 0, keys: new Set(), y: 0,
}
window.__ground = ground
export const groundZoom = (f) => { ground.touched = true; ground.aim.dist = clamp(ground.aim.dist * f, NEAREST, 3) }
export const groundReset = () => {
  ground.touched = false
  const turns = Math.round((ground.cur.yaw - HOME.yaw) / (Math.PI * 2)) * Math.PI * 2
  ground.aim = { ...HOME, yaw: HOME.yaw + turns }
}

// Small relief on a wide patch would look flat, so it is raised, and the panel says by how much
export function exaggeration(place) {
  const [lo, hi] = heightsInfo[place.id] || [0, 1]
  const relief = ((hi - lo) / 1000 / place.km) * 2
  return Math.round(clamp(0.15 / relief, 1, place.body === 'venus' ? 8 : 2.5) * 2) / 2
}

const bitmap = async (url, options) => {
  const r = await fetch(url)
  if (!r.ok || !r.headers.get('content-type')?.startsWith('image')) throw new Error(`Missing ${url}`)
  return createImageBitmap(await r.blob(), options)
}

export async function loadGround(place, exact = false) {
  const [hb, ib] = await Promise.all([
    bitmap(`${import.meta.env.BASE_URL}terrain/${place.id}.png`, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }),
    bitmap(`${import.meta.env.BASE_URL}terrain/${place.id}.webp`, { imageOrientation: 'flipY' }),
  ])
  const n = hb.width
  const ctx = Object.assign(document.createElement('canvas'), { width: n, height: n }).getContext('2d', { willReadFrequently: true })
  ctx.drawImage(hb, 0, 0); hb.close()
  const px = ctx.getImageData(0, 0, n, n).data
  const [lo, hi] = heightsInfo[place.id]
  const k = ((hi - lo) / 1000 / place.km) * 2 * (exact ? 1 : exaggeration(place))
  const h = new Float32Array(n * n)
  for (let i = 0; i < h.length; i++) h[i] = ((px[i * 4] * 256 + px[i * 4 + 1]) / 65535) * k

  // Normals at full data resolution, finer than the mesh
  const normal = new Uint8Array(n * n * 4), half = new Uint16Array(n * n), cell = 2 / n
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = y * n + x
    const dx = (h[y * n + Math.min(n - 1, x + 1)] - h[y * n + Math.max(0, x - 1)]) / (2 * cell)
    const dz = (h[Math.min(n - 1, y + 1) * n + x] - h[Math.max(0, y - 1) * n + x]) / (2 * cell)
    const l = 1 / Math.hypot(dx, 1, dz)
    normal[i * 4] = (-dx * l * 0.5 + 0.5) * 255; normal[i * 4 + 1] = l * 255; normal[i * 4 + 2] = (-dz * l * 0.5 + 0.5) * 255; normal[i * 4 + 3] = 255
    half[i] = THREE.DataUtils.toHalfFloat(h[i])
  }
  const dataTexture = (data, format, type) => {
    const t = new THREE.DataTexture(data, n, n, format, type)
    t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true
    return t
  }
  const map = new THREE.Texture(ib)
  map.flipY = false; map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 16; map.needsUpdate = true

  const bend = 1 / (2 * RADIUS_KM[place.body] * (2 / place.km)) // the body's own curvature
  const at = (x, z) => { // height of the ground, bilinear
    const u = clamp((x + 1) / 2 * n - 0.5, 0, n - 1.001), v = clamp((z + 1) / 2 * n - 0.5, 0, n - 1.001)
    const i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, o = j * n + i
    return (h[o] * (1 - a) + h[o + 1] * a) * (1 - b) + (h[o + n] * (1 - a) + h[o + n + 1] * a) * b - (x * x + z * z) * bend
  }
  const seg = Math.min(innerWidth, innerHeight) < 600 ? 320 : 560
  const geometry = new THREE.PlaneGeometry(2, 2, seg, seg).rotateX(-Math.PI / 2)
  const p = geometry.attributes.position
  for (let i = 0; i < p.count; i++) p.setY(i, at(p.getX(i), p.getZ(i)))
  geometry.deleteAttribute('normal'); geometry.computeBoundingSphere()
  return {
    place, geometry, map, at, bend, top: k,
    normal: dataTexture(normal, THREE.RGBAFormat, THREE.UnsignedByteType),
    height: dataTexture(half, THREE.RedFormat, THREE.HalfFloatType),
    dispose() { geometry.dispose(); map.dispose(); ib.close(); this.normal.dispose(); this.height.dispose() },
  }
}

const sky = /* glsl */ `
uniform vec3 uSky, uSun;
vec3 sky(vec3 d) {
  float up = d.y > 0. ? exp(-d.y * 7.5) : exp(d.y * 2.2);
  float glow = pow(max(dot(d, uSun), 0.), 6.) * .6;
  return uSky * up * (.55 + glow) * (.45 + .55 * smoothstep(0., .35, uSun.y));
}`
const landVertex = /* glsl */ `
varying vec2 vUv; varying vec3 vP;
void main() { vUv = uv; vP = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }`
const landFragment = /* glsl */ `
varying vec2 vUv; varying vec3 vP;
uniform sampler2D uMap, uNormal, uHeight; uniform vec3 uFill, uLight, uTint; uniform float uTop, uBend, uHaze, uMoon, uSat;
${sky}
void main() {
  vec2 q = vec2(vUv.x, 1. - vUv.y);
  vec3 n = texture2D(uNormal, q).xyz; n = normalize(vec3(n.x * 2. - 1., n.y, n.z * 2. - 1.));
  vec3 V = cameraPosition - vP; float far = length(V); V /= far;
  // March towards the sun over the height map: anything in the way casts a shadow
  float h0 = texture2D(uHeight, q).r + .0012, lit = 1., s = .004;
  for (int i = 0; i < 56; i++) {
    vec3 r = vec3(q.x * 2. - 1., h0, q.y * 2. - 1.) + uSun * s;
    if (r.y > uTop || abs(r.x) > 1. || abs(r.z) > 1.) break;
    lit = min(lit, .5 + (r.y - texture2D(uHeight, r.xz * .5 + .5).r) / s * 22.);
    if (lit <= 0.) break;
    s += .0035 + s * .055;
  }
  lit = smoothstep(0., 1., clamp(lit, 0., 1.));
  vec3 a = texture2D(uMap, vUv).rgb;
  a = mix(dot(a, vec3(.3, .55, .15)) * uTint, a, uSat); // evens out patchy colour in the mosaics
  float nl = max(dot(n, uSun), 0.);
  float dusty = nl / (nl + max(dot(n, V), .15)) * 1.5; // lunar soil
  nl = mix(nl, dusty, uMoon * .45);
  vec3 col = a * (uLight * nl * lit + uFill * (.5 + .5 * n.y) * 1.6);
  col = mix(col, 1. - exp(-col * 1.15), smoothstep(.2, .7, max(col.r, max(col.g, col.b)))); // keep detail in snow and bright rock
  col = mix(col, sky(-V), 1. - exp(-far * uHaze));
  float edge = max(length(vP.xz), max(abs(vP.x), abs(vP.z)) * 1.0);
  col = mix(col, sky(-V), smoothstep(.74, .985, edge));
  gl_FragColor = vec4(col, 1.);
  #include <colorspace_fragment>
}`

const sunAt = (t, out) => { const a = t * 1.38; return out.set(-Math.sin(a), Math.cos(a) * 0.92, 0.38).normalize() }

function Land({ data }) {
  const { camera, gl, size } = useThree()
  const air = AIR[data.place.body]
  const { land, dome } = useMemo(() => {
    const shared = { uSky: { value: new THREE.Vector3(...air.sky) }, uSun: { value: sunAt(ground.light, new THREE.Vector3()) } }
    return {
      land: new THREE.ShaderMaterial({
        vertexShader: landVertex, fragmentShader: landFragment,
        uniforms: {
          ...shared, uMap: { value: data.map }, uNormal: { value: data.normal }, uHeight: { value: data.height },
          uFill: { value: new THREE.Vector3(...air.fill) }, uLight: { value: new THREE.Vector3(...air.sun) },
          uTop: { value: data.top }, uBend: { value: data.bend }, uHaze: { value: air.haze }, uMoon: { value: data.place.body === 'moon' ? 1 : 0 }, uSat: { value: air.sat || 1 }, uTint: { value: new THREE.Vector3(...(air.tint || [1, 1, 1])) },
        },
      }),
      dome: new THREE.ShaderMaterial({
        side: THREE.BackSide, depthWrite: false, depthTest: false, uniforms: shared,
        vertexShader: 'varying vec3 vD; void main() { vD = position; gl_Position = projectionMatrix * viewMatrix * vec4(position + cameraPosition, 1.); }',
        fragmentShader: `varying vec3 vD; ${sky}
          float hash(vec3 p) { p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
          void main() { vec3 d = normalize(vD), c = sky(d), g = d * 130.; vec3 id = floor(g);
            float s = step(.9965, hash(id)) * smoothstep(.34, .0, length(fract(g) - .5)) * (.25 + .75 * hash(id + 7.));
            c += s * smoothstep(.12, .0, c.b + c.r * .5) * smoothstep(-.05, .1, d.y);
            gl_FragColor = vec4(c, 1.);
            #include <colorspace_fragment>
          }`,
      }),
    }
  }, [data])

  // Arrive from above, then tilt down to the landscape
  useEffect(() => {
    ground.cur = { ...HOME, dist: 2.9, pitch: 1.45, yaw: 0 }
    ground.aim = { ...HOME }
    if (reduced()) ground.cur = { ...HOME }
    ground.since = 0; ground.touched = false; ground.y = data.at(0, 0)
    return () => { land.dispose(); dome.dispose() }
  }, [data])

  useEffect(() => {
    const el = gl.domElement, pts = new Map()
    let moved = 0, pinch = 0, pan = false
    const go = (dx, dz) => {
      const a = ground.aim, c = Math.cos(a.yaw), s = Math.sin(a.yaw)
      a.x += dx * c + dz * s; a.z += -dx * s + dz * c
      const r = Math.hypot(a.x, a.z); if (r > 0.72) { a.x *= 0.72 / r; a.z *= 0.72 / r }
    }
    ground.go = go
    const down = (e) => {
      pts.set(e.pointerId, [e.clientX, e.clientY]); el.setPointerCapture(e.pointerId)
      if (pts.size === 1) moved = 0; else moved = 99
      pan = e.button === 2 || e.shiftKey; pinch = 0; el.classList.add('dragging')
    }
    const move = (e) => {
      const p = pts.get(e.pointerId)
      if (!p) return
      const dx = e.clientX - p[0], dy = e.clientY - p[1], a = ground.aim, k = a.dist / el.clientHeight
      pts.set(e.pointerId, [e.clientX, e.clientY])
      moved += Math.abs(dx) + Math.abs(dy)
      if (moved < 5) return
      ground.touched = true
      if (pts.size === 2) {
        const [m, n] = [...pts.values()], d = Math.hypot(m[0] - n[0], m[1] - n[1])
        if (pinch) groundZoom(pinch / d)
        pinch = d; go(-dx * k * 0.5, -dy * k * 0.5)
      } else if (pan) go(-dx * k, -dy * k)
      else { a.yaw -= dx * 0.005; a.pitch = clamp(a.pitch + dy * 0.004, 0.06, 1.5) }
    }
    const up = (e) => {
      if (!pts.delete(e.pointerId)) return
      pinch = 0
      if (!pts.size) el.classList.remove('dragging')
      if (e.type === 'pointerup' && moved < 5 && e.button === 0 && !e.leaving) flyTo(e)
    }
    const flyTo = (e) => {
      const b = el.getBoundingClientRect()
      const d = new THREE.Vector3(((e.clientX - b.left) / b.width) * 2 - 1, 1 - ((e.clientY - b.top) / b.height) * 2, 0.5).unproject(camera).sub(camera.position).normalize()
      const p = camera.position.clone()
      for (let t = 0; t < 6;) {
        const s = 0.002 + t * 0.008; t += s; p.addScaledVector(d, s)
        if (Math.hypot(p.x, p.z) > 0.85 && p.y < data.top) { if (d.y < 0 && p.y < 0) return; continue }
        if (p.y < data.at(p.x, p.z)) {
          ground.touched = true
          const r = Math.hypot(p.x, p.z), m = r > 0.72 ? 0.72 / r : 1
          Object.assign(ground.aim, { x: p.x * m, z: p.z * m, dist: Math.max(NEAREST, ground.aim.dist * 0.6) })
          return
        }
      }
    }
    const wheel = (e) => { e.preventDefault(); groundZoom(Math.exp(clamp(e.deltaY * (e.deltaMode === 1 ? 16 : 1), -120, 120) * (e.ctrlKey ? 0.01 : 0.0016))) }
    const MOVES = { ArrowUp: 'f', w: 'f', ArrowDown: 'b', s: 'b', ArrowLeft: 'l', a: 'l', ArrowRight: 'r', d: 'r' }
    const key = (e) => {
      const m = MOVES[e.key.length === 1 ? e.key.toLowerCase() : e.key]
      if (!m || e.metaKey || e.ctrlKey || e.altKey) return
      if (e.type === 'keyup') { ground.keys.delete(m); return }
      if (e.target.closest?.('input')) return
      e.preventDefault(); ground.touched = true; ground.keys.add(m)
    }
    const release = () => ground.keys.clear()
    const menu = (e) => e.preventDefault()
    const on = [['pointerdown', down], ['pointermove', move], ['pointerup', up], ['pointercancel', up], ['contextmenu', menu]]
    on.forEach(([n, f]) => el.addEventListener(n, f))
    el.addEventListener('wheel', wheel, { passive: false })
    addEventListener('keydown', key); addEventListener('keyup', key); addEventListener('blur', release)
    return () => {
      on.forEach(([n, f]) => el.removeEventListener(n, f)); el.removeEventListener('wheel', wheel); release()
      removeEventListener('keydown', key); removeEventListener('keyup', key); removeEventListener('blur', release)
    }
  }, [data, gl, camera])

  useEffect(() => {
    camera.setViewOffset(size.width, size.height, 0, size.height * (size.width < 820 ? 0.16 : 0.02), size.width, size.height)
  }, [size.width, size.height, camera])

  const look = useMemo(() => new THREE.Vector3(), [])
  useFrame((_, raw) => {
    const dt = Math.min(raw, 0.1), { cur, aim, keys } = ground
    ground.since += dt
    if (ground.playing) { ground.light += dt / 11; if (ground.light >= 1) { ground.light = 1; ground.playing = false } }
    const f = (keys.has('f') ? 1 : 0) - (keys.has('b') ? 1 : 0), s = (keys.has('r') ? 1 : 0) - (keys.has('l') ? 1 : 0)
    if (f || s) ground.go(s * aim.dist * dt * 0.7, -f * aim.dist * dt * 0.7)
    if ((!ground.touched || ground.drift) && !reduced()) aim.yaw += dt * 0.045
    const ease = 1 - Math.exp(-dt * (ground.since < 3 && !ground.touched ? 1.7 : 7))
    for (const k in aim) cur[k] += (aim[k] - cur[k]) * ease
    ground.y += (data.at(cur.x, cur.z) - ground.y) * ease
    const c = Math.cos(cur.pitch)
    camera.position.set(cur.x + cur.dist * Math.sin(cur.yaw) * c, ground.y + cur.dist * Math.sin(cur.pitch), cur.z + cur.dist * Math.cos(cur.yaw) * c)
    camera.position.y = Math.max(camera.position.y, data.at(camera.position.x, camera.position.z) + 0.014)
    camera.lookAt(look.set(cur.x, ground.y, cur.z))
    sunAt(ground.light, land.uniforms.uSun.value)
  })

  return (
    <>
      <mesh material={dome} renderOrder={-1} frustumCulled={false}><sphereGeometry args={[10, 32, 24]} /></mesh>
      <mesh geometry={data.geometry} material={land} />
    </>
  )
}

export default function GroundStage({ place, onReady, onFail }) {
  const [data, setData] = useState(null)
  useEffect(() => {
    let dead = false, mine
    setData(null); onReady(false)
    loadGround(place).then((d) => {
      mine = d
      if (dead) { d.dispose(); return }
      setData(d); onReady(true)
    }).catch(() => { if (!dead) onFail(place.id) })
    return () => { dead = true; onReady(false); mine?.dispose() }
  }, [place.id])
  return (
    <div className="stage ground" data-on={!!data} role="img" aria-label={`Terrain of ${place.name}`}>
      <Canvas flat dpr={[1, 2]} camera={{ fov: 40, near: 0.004, far: 40 }} gl={{ antialias: true, powerPreference: 'high-performance' }}>
        {data && <Land key={data.place.id} data={data} />}
      </Canvas>
    </div>
  )
}
