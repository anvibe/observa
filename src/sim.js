// Mutable state shared by the interface and the render loop, outside React so frames stay cheap.
import gsap from 'gsap'
import { BODIES, indexOf } from './bodies.js'

export const SPACING = 16
// Any closer and the maps run out of detail, so the ground turns to blur
export const MIN_DIST = 1.9, MAX_DIST = 10

export const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches

export const sim = {
  body: 'moon', x: indexOf('moon') * SPACING, travelling: false,
  yaw: 0, pitch: 0, dist: 14, vYaw: 0, vPitch: 0, fit: 5.5,
  offset: 0, playing: false,
  surface: 0, surfaceMode: false,
  drift: false,
  states: {}, // latest astronomy for each visible body
  labels: [], // DOM nodes for the landmarks
}
window.__observa = sim

export const simDate = () => new Date(Date.now() + sim.offset)

let camTween
export function moveCamera(to, duration = 1.4, ease = 'power3.inOut') {
  camTween?.kill()
  sim.vYaw = sim.vPitch = 0
  camTween = gsap.to(sim, { ...to, duration: reduced() ? 0 : duration, ease, overwrite: false })
  return camTween
}
export const stopCamera = () => camTween?.kill()

const nearestYaw = (yaw) => sim.yaw + Math.atan2(Math.sin(yaw - sim.yaw), Math.cos(yaw - sim.yaw))

export const resetView = () => moveCamera({ yaw: nearestYaw(0), pitch: 0, dist: sim.fit })
export const zoom = (factor) => moveCamera({ dist: Math.min(MAX_DIST, Math.max(MIN_DIST, sim.dist * factor)) }, 0.6, 'power2.out')

export function lookAt([x, y, z], dist = MIN_DIST) {
  moveCamera({ yaw: nearestYaw(Math.atan2(x, z)), pitch: Math.asin(Math.max(-1, Math.min(1, y))), dist }, 1.8)
}

export function setSurface(on) {
  sim.surfaceMode = on
  gsap.to(sim, { surface: on ? 1 : 0, duration: reduced() ? 0 : 1.6, ease: 'power2.inOut' })
}

let trip
export function travel(id) {
  trip?.kill(); stopCamera()
  sim.vYaw = sim.vPitch = 0
  const x = indexOf(id) * SPACING
  sim.body = id
  sim.offset = 0; sim.playing = false
  setSurface(false)
  if (reduced()) { Object.assign(sim, { x, yaw: 0, pitch: 0, dist: sim.fit, travelling: false }); return }
  sim.travelling = true
  const hops = Math.abs(x - sim.x) / SPACING
  const T = 1.9 + Math.min(hops, 4) * 0.25
  trip = gsap.timeline({ onComplete: () => { sim.travelling = false } })
    .to(sim, { x, duration: T, ease: 'power3.inOut' }, 0)
    .to(sim, { yaw: nearestYaw(0), pitch: 0, duration: T * 0.6, ease: 'power2.inOut' }, 0)
    .to(sim, { dist: 9.5, duration: T * 0.5, ease: 'power2.inOut' }, 0)
    .to(sim, { dist: () => sim.fit, duration: T * 0.62, ease: 'power3.out' }, T * 0.5)
}

export const rangeOf = () => BODIES[indexOf(sim.body)].range

// Where a body rests on screen: its share of the half-height, how far it is lifted, then the middle and radius in pixels
export function resting(w, h) {
  const portrait = w < 820, share = portrait ? Math.min(0.4, 0.8 * (w / h)) : Math.min(0.685, (w - 484) / h), // beside the panel, never under it
    lift = portrait ? 0.17 - notch() / 2 / h : 0.035
  return { share, lift, y: h / 2 - h * lift, r: (share * h) / 2 }
}
// Height hidden by an iPhone's notch. On phones the sky is drawn this much lower, so it stays clear of the tabs
export const notch = () => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--notch')) || 0
