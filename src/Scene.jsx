import { useEffect, useMemo, useRef } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import gsap from 'gsap'
import { BODIES, indexOf } from './bodies.js'
import { bodyState, latLonToLocal } from './astro.js'
import { sim, simDate, SPACING, MIN_DIST, MAX_DIST, stopCamera, rangeOf, reduced, resting } from './sim.js'
import { loadTexture, loadWindow, freeWindow, windowAt } from './textures.js'
import * as S from './shaders.js'

const FOV = 30
const MAPS = {
  sun: {},
  moon: { uMap: ['moon_4k'], uNormal: ['moon_normal', { data: true }] },
  mars: { uMap: ['mars'] },
  venus: { uMap: ['venus'] },
  earth: { uMap: ['earth_day'], uNight: ['earth_night'], uClouds: ['earth_clouds', { data: true }] },
}
const AIR = {
  earth: { color: [0.25, 0.52, 1.0], scale: 1.022, edge: 0.21, power: 2.2 },
  mars: { color: [0.55, 0.3, 0.2], scale: 1.012, edge: 0.155, power: 2.4 },
  venus: { color: [0.9, 0.7, 0.42], scale: 1.018, edge: 0.19, power: 2.2 },
}
const smallScreen = () => Math.min(innerWidth, innerHeight) < 600

// R3F copies the uniforms it is given, so materials that change every frame are built by hand
const useShader = (params) => useMemo(() => new THREE.ShaderMaterial(params), [])
const GLOW = { blending: THREE.AdditiveBlending, transparent: true, depthWrite: false }

function Body({ id, onError }) {
  const group = useRef(), mesh = useRef()
  const { gl } = useThree()
  const started = useRef(false)

  const uniforms = useMemo(() => {
    const u = {
      uSun: { value: new THREE.Vector3(0, 0, 1) }, uTime: { value: 0 }, uReady: { value: 0 },
      uSurface: { value: 0 }, uBody: { value: new THREE.Matrix3() },
    }
    for (const k of Object.keys(MAPS[id])) u[k] = { value: null }
    if (id === 'moon') { u.uClose = { value: null }; u.uWindow = { value: new THREE.Vector3() } }
    return u
  }, [id])
  const air = useMemo(() => AIR[id] && {
    uSun: uniforms.uSun, uReady: uniforms.uReady, uColor: { value: new THREE.Vector3(...AIR[id].color) },
    uEdge: { value: AIR[id].edge }, uPower: { value: AIR[id].power },
  }, [id, uniforms])

  const material = useShader({ uniforms, vertexShader: S.vertex, fragmentShader: S[id] })
  const airMaterial = useShader({ ...GLOW, uniforms: air || {}, vertexShader: S.vertex, fragmentShader: S.airFragment, side: THREE.BackSide })

  // Start loading when first needed, or in quiet time after the first body is up. Phones have little graphics memory, so they only load what is opened
  const start = () => {
    if (started.current) return
    started.current = true
    const entries = Object.entries(MAPS[id])
    Promise.all(entries.map(([k, args]) => loadTexture(...args).then((t) => { uniforms[k].value = t })))
      .then(() => {
        gsap.to(uniforms.uReady, { value: 1, duration: 1.4, ease: 'power2.out' })
        if (id === sim.body) sim.shown = true
        if (id === 'moon' && gl.capabilities.maxTextureSize >= 8192 && !smallScreen())
          loadTexture('moon_8k').then((t) => { uniforms.uMap.value = t }).catch(() => {})
      })
      .catch(() => { started.current = false; onError(id) })
  }
  useEffect(() => {
    if (id === sim.body) { start(); return }
    if (smallScreen()) return
    const t = setTimeout(start, 5000 + indexOf(id) * 900)
    return () => clearTimeout(t)
  }, [])

  // Close to the Moon, phones add the sharp window they are looking at
  const near = useRef({ at: null, busy: false, retry: 0 }), eye = useMemo(() => new THREE.Vector3(), [])
  const sharpen = (camera) => {
    const n = near.current, { uClose, uWindow } = uniforms
    if (n.busy || performance.now() < n.retry) return
    if (sim.dist > 4) {
      if (uClose.value) { freeWindow(uClose.value); uClose.value = null; uWindow.value.z = 0; n.at = null }
      return
    }
    if (sim.dist > 3.4 || !uniforms.uMap.value) return
    mesh.current.worldToLocal(eye.copy(camera.position)).normalize()
    const want = windowAt((Math.atan2(eye.z, -eye.x) / (2 * Math.PI) + 1) % 1, 1 - Math.acos(eye.y) / Math.PI, n.at)
    if (want === n.at) return
    n.busy = true
    loadWindow(want).then((t) => {
      const first = !uClose.value
      freeWindow(uClose.value); uClose.value = t; n.at = want
      uWindow.value.set(want.col / 8, 1 - (want.row + 2) / 4, first ? 0 : 1)
      if (first) gsap.to(uWindow.value, { z: 1, duration: 0.6 })
    }).catch(() => { n.retry = performance.now() + 5000 }).finally(() => { n.busy = false })
  }

  const m4 = useMemo(() => new THREE.Matrix4(), [])
  const last = useRef(0)
  useFrame(({ camera }, dt) => {
    const active = id === sim.body
    if (active && !started.current) start()
    group.current.visible = active || sim.travelling
    if (!group.current.visible) return
    const t = active ? +simDate() : Date.now()
    if (Math.abs(t - last.current) > 200 || !sim.states[id]) {
      last.current = t
      const s = (sim.states[id] = bodyState(id, new Date(t)))
      const [x, y, z] = s.basis
      m4.set(x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, 0, 0, 0, 1)
      mesh.current.quaternion.setFromRotationMatrix(m4)
      uniforms.uBody.value.setFromMatrix4(m4)
      uniforms.uSun.value.set(...s.sunDir)
    }
    uniforms.uTime.value += Math.min(dt, 0.1)
    uniforms.uSurface.value = active ? sim.surface : 0
    if (id === 'moon' && active && smallScreen()) sharpen(camera)
  })

  return (
    <group ref={group} position={[indexOf(id) * SPACING, 0, 0]}>
      <mesh ref={mesh} material={material}>
        <sphereGeometry args={[1, 192, 96]} />
      </mesh>
      {air && (
        <mesh scale={AIR[id].scale} material={airMaterial}>
          <sphereGeometry args={[1, 128, 64]} />
        </mesh>
      )}
      {id === 'sun' && <Corona uniforms={uniforms} />}
    </group>
  )
}

function Corona({ uniforms }) {
  const ref = useRef()
  const material = useShader({ ...GLOW, uniforms, vertexShader: S.vertex, fragmentShader: S.coronaFragment })
  useFrame(({ camera }) => ref.current.quaternion.copy(camera.quaternion))
  return (
    <mesh ref={ref} renderOrder={-1} material={material}>
      <planeGeometry args={[7, 7]} />
    </mesh>
  )
}

function Stars() {
  const ref = useRef()
  const geometry = useMemo(() => {
    let seed = 7
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
    const n = 1500, pos = new Float32Array(n * 3), mag = new Float32Array(n)
    for (let i = 0; i < n; i++) {
      const z = rnd() * 2 - 1, a = rnd() * Math.PI * 2, r = Math.sqrt(1 - z * z) * 150
      pos.set([Math.cos(a) * r, z * 150, Math.sin(a) * r], i * 3)
      mag[i] = 0.12 + 0.88 * rnd() ** 5
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    g.setAttribute('mag', new THREE.BufferAttribute(mag, 1))
    return g
  }, [])
  const uniforms = useMemo(() => ({ uDpr: { value: 1 } }), [])
  const material = useShader({ uniforms, transparent: true, depthWrite: false, vertexShader: `attribute float mag; varying float vM; uniform float uDpr;
          void main() { vM = mag; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); gl_PointSize = (1.2 + mag * 1.5) * uDpr; }`, fragmentShader: `varying float vM;
          void main() { float d = length(gl_PointCoord - .5); gl_FragColor = vec4(vec3(1.), smoothstep(.5, .15, d) * vM * .9); }` })
  useFrame(({ camera, gl }) => { ref.current.position.copy(camera.position); uniforms.uDpr.value = gl.getPixelRatio() })
  return (
    <points ref={ref} geometry={geometry} material={material} frustumCulled={false} renderOrder={-2} />
  )
}

function Rig() {
  const { camera, gl, size } = useThree()
  const intro = useRef(false)
  const v = useMemo(() => new THREE.Vector3(), [])
  const q = useMemo(() => new THREE.Quaternion(), [])

  useEffect(() => {
    const { share, lift } = resting(size.width, size.height)
    const old = sim.fit
    sim.fit = 1 / Math.sin(Math.atan(share * Math.tan((FOV / 2) * Math.PI / 180)))
    camera.setViewOffset(size.width, size.height, 0, size.height * lift, size.width, size.height)
    if (!intro.current) {
      intro.current = true
      sim.dist = reduced() ? sim.fit : sim.fit * 1.5
      gsap.to(sim, { dist: sim.fit, duration: reduced() ? 0 : 2.8, ease: 'power3.out' })
    } else if (Math.abs(sim.dist - old) < 0.05) sim.dist = sim.fit
  }, [size.width, size.height])

  // Drag to orbit, wheel or pinch to zoom
  useEffect(() => {
    const el = gl.domElement, pts = new Map()
    let pinch = 0
    const clampDist = (d) => Math.min(MAX_DIST, Math.max(MIN_DIST, d))
    const down = (e) => {
      if (sim.travelling) return
      stopCamera(); sim.vYaw = sim.vPitch = 0
      pts.set(e.pointerId, [e.clientX, e.clientY]); el.setPointerCapture(e.pointerId); pinch = 0
      el.classList.add('dragging')
    }
    const move = (e) => {
      const p = pts.get(e.pointerId)
      if (!p) return
      const dx = e.clientX - p[0], dy = e.clientY - p[1]
      pts.set(e.pointerId, [e.clientX, e.clientY])
      if (pts.size === 2) {
        const [a, b] = [...pts.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1])
        if (pinch) sim.dist = clampDist(sim.dist * pinch / d)
        pinch = d
        return
      }
      // One pixel of drag moves the surface by about one pixel
      const k = (2 * Math.tan((FOV / 2) * Math.PI / 180) * Math.max(sim.dist - 1, 0.2)) / el.clientHeight
      sim.yaw -= dx * k; sim.pitch += dy * k
      const cap = (n) => Math.max(-0.03, Math.min(0.03, n)) // a hard flick should coast, not spin
      sim.vYaw = cap(-dx * k); sim.vPitch = cap(dy * k)
      sim.lastMove = performance.now()
    }
    const up = (e) => {
      pts.delete(e.pointerId); pinch = 0
      if (!pts.size) {
        el.classList.remove('dragging')
        if (performance.now() - (sim.lastMove || 0) > 80) sim.vYaw = sim.vPitch = 0
      }
      sim.dragging = pts.size > 0
    }
    const wheel = (e) => {
      e.preventDefault()
      if (sim.travelling) return
      stopCamera()
      const px = e.deltaY * (e.deltaMode === 1 ? 16 : 1)
      sim.dist = clampDist(1 + (sim.dist - 1) * Math.exp(Math.max(-120, Math.min(120, px)) * (e.ctrlKey ? 0.01 : 0.0016)))
    }
    const grab = (e) => { down(e); sim.dragging = pts.size > 0 }
    el.addEventListener('pointerdown', grab); el.addEventListener('pointermove', move)
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up)
    el.addEventListener('wheel', wheel, { passive: false })
    return () => {
      el.removeEventListener('pointerdown', grab); el.removeEventListener('pointermove', move)
      el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up)
      el.removeEventListener('wheel', wheel)
    }
  }, [gl])

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.1)
    if (sim.playing) {
      const r = rangeOf()
      sim.offset += (r / 18) * dt
      if (sim.offset >= r) { sim.offset = r; sim.playing = false }
    }
    if (!sim.dragging) {
      sim.yaw += sim.vYaw * dt * 60; sim.pitch += sim.vPitch * dt * 60
      const f = Math.exp(-dt * 4.5); sim.vYaw *= f; sim.vPitch *= f
      if (sim.drift && !sim.travelling && !reduced()) sim.yaw += dt * 0.018
    }
    sim.pitch = Math.max(-1.5, Math.min(1.5, sim.pitch))
    const c = Math.cos(sim.pitch)
    camera.position.set(sim.x + sim.dist * Math.sin(sim.yaw) * c, sim.dist * Math.sin(sim.pitch), sim.dist * Math.cos(sim.yaw) * c)
    camera.lookAt(sim.x, 0, 0)
    camera.updateMatrixWorld()

    // Landmark labels follow the ground and fade at the limb
    const basis = sim.states[sim.body]?.basis
    const marks = BODIES[indexOf(sim.body)].landmarks
    const x0 = indexOf(sim.body) * SPACING
    const taken = []
    for (let i = 0; i < marks.length; i++) {
      const node = sim.labels[i]
      if (!node || !basis) continue
      const world = toView(basis, marks[i].lat, marks[i].lon)
      v.set(...world)
      const facing = v.dot(q.set(camera.position.x - x0, camera.position.y, camera.position.z, 0))
      const a = sim.surface * Math.min(1, Math.max(0, (facing - 1) / 0.35))
      v.x += x0
      v.project(camera)
      node.style.opacity = a
      node.style.visibility = a > 0.02 ? 'visible' : 'hidden'
      const px = ((v.x + 1) / 2) * size.width, py = ((1 - v.y) / 2) * size.height
      node.style.transform = `translate(${px}px, ${py}px)`
      // Where names would collide, keep the dot and show the name on hover
      const w = marks[i].name.length * 6.5 + 16
      const clash = a > 0.02 && taken.some((t) => px < t[0] + t[2] && px + w > t[0] && Math.abs(py - t[1]) < 16)
      node.classList.toggle('crowded', clash)
      if (a > 0.02 && !clash) taken.push([px, py, w])
    }
  })
  return null
}

export function toView(basis, lat, lon) {
  const p = latLonToLocal(lat, lon), [x, y, z] = basis
  return [0, 1, 2].map((i) => x[i] * p[0] + y[i] * p[1] + z[i] * p[2])
}

// On phones, hand the graphics memory to the tab in front; the pictures go back up by themselves on the next frame drawn here
function Rest({ paused }) {
  const scene = useThree((s) => s.scene)
  useEffect(() => {
    if (!paused || !smallScreen()) return
    scene.traverse((o) => { for (const u of Object.values(o.material?.uniforms ?? {})) if (u.value?.isTexture) u.value.dispose() })
  }, [paused, scene])
  return null
}

export default function Scene({ onError, paused }) {
  return (
    <Canvas flat frameloop={paused ? 'never' : 'always'} dpr={[1, 2]} camera={{ fov: FOV, near: 0.05, far: 400 }}
      gl={{ antialias: true, powerPreference: 'high-performance' }}
      fallback={<p className="nogl">OBSERVA needs WebGL to draw the sky. Try another browser, or turn on hardware acceleration.</p>}>
      <color attach="background" args={['#000']} />
      <Rig />
      <Rest paused={paused} />
      <Stars />
      {BODIES.map((b) => <Body key={b.id} id={b.id} onError={onError} />)}
    </Canvas>
  )
}
