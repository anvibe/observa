import * as THREE from 'three'

const loader = new THREE.ImageBitmapLoader()
loader.setOptions({ imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' })
const cache = new Map()

export const smallScreen = () => Math.min(innerWidth, innerHeight) < 600
// When the graphics process of a phone restarts, every loaded picture comes back black: forget them, so they are loaded again
export const forgetTextures = () => cache.clear()

const load = async (name, data) => {
  const t = new THREE.Texture(await loader.loadAsync(`${import.meta.env.BASE_URL}textures/${name}.webp`))
  t.flipY = false
  t.colorSpace = data ? THREE.NoColorSpace : THREE.SRGBColorSpace
  t.anisotropy = 8
  t.needsUpdate = true
  return t
}

// One of the windows cut from the 8K Moon by scripts/moon.sh. Not kept: whoever asks for it frees it
export async function loadWindow({ col, row }) {
  const t = await load(`moon/${col}-${row}`)
  t.generateMipmaps = false; t.minFilter = THREE.LinearFilter
  return t
}
export const freeWindow = (t) => { if (t) { t.dispose(); t.image.close?.() } }

// The window around a place on the map, u and v from 0 to 1. The one in use stays until the view is well past it
export function windowAt(u, v, now) {
  const x = u * 8 - 1, y = (1 - v) * 4 - 1
  const away = (a, b) => Math.abs(((a - b + 12) % 8) - 4)
  if (now && away(x, now.col) < 0.65 && Math.abs(Math.min(2, Math.max(0, y)) - now.row) < 0.65) return now
  return { col: ((Math.round(x) % 8) + 8) % 8, row: Math.min(2, Math.max(0, Math.round(y))) }
}

// For a flight. Phones take smaller maps of their own and drop each picture once the graphics card has it
const HALF = new Set(['earth_night', 'earth_clouds', 'moon_normal', 'cape_near'])
export const halfOf = (name) => (HALF.has(name) ? `small/${name}` : name)
export async function flightTexture(name, { data = false } = {}) {
  if (!smallScreen()) { const t = (await loadTexture(name, { data })).clone(); t.needsUpdate = true; return t }
  const t = await load(halfOf(name), data)
  t.wrapS = THREE.RepeatWrapping; t.onUpdate = () => { t.onUpdate = null; t.image.close?.() }
  return t
}

export function loadTexture(name, { data = false } = {}) {
  if (!cache.has(name)) {
    const p = load(name, data).then((t) => { t.wrapS = THREE.RepeatWrapping; return t })
    p.catch(() => cache.delete(name))
    cache.set(name, p)
  }
  return cache.get(name)
}
