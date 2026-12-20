import * as THREE from 'three'

const loader = new THREE.ImageBitmapLoader()
loader.setOptions({ imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' })
const cache = new Map()

export function loadTexture(name, { data = false } = {}) {
  if (!cache.has(name)) {
    const p = loader.loadAsync(`${import.meta.env.BASE_URL}textures/${name}.webp`).then((bitmap) => {
      const t = new THREE.Texture(bitmap)
      t.flipY = false
      t.colorSpace = data ? THREE.NoColorSpace : THREE.SRGBColorSpace
      t.wrapS = THREE.RepeatWrapping
      t.anisotropy = 8
      t.needsUpdate = true
      return t
    })
    p.catch(() => cache.delete(name))
    cache.set(name, p)
  }
  return cache.get(name)
}
