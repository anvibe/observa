// The Moon's ground for a headset. The full ground shader is far too slow to run for two eyes, so its result
// is painted once into three pictures, from the whole survey down to the few steps around the ship.
import * as THREE from 'three'
import { soilFragment } from './space.js'

const swap = (text, a, b) => { if (!text.includes(a)) throw new Error('The ground shader has changed: ' + a); return text.replace(a, b) }
// Painted once for every direction, so the eye is taken to be low and at a fixed distance
export const paintFragment = 'uniform float uFar;\n' + swap(soilFragment, 'vec3 V = uEye - vP; float far = length(V) * uM; V = normalize(V);', 'vec3 V = vec3(0., .4, 0.); float far = uFar;')
const paintVertex = 'varying vec2 vUv; varying vec3 vP, vW; uniform vec3 uArea, uShip; uniform vec2 uSpot; uniform float uM; void main() { vec2 p = (uArea.xy + position.xy * uArea.z * .5) / uM + uSpot; vP = vec3(p.x, uShip.y, p.y); vUv = vec2(p.x, -p.y) * .5 + .5; vW = vP; gl_Position = vec4(position.xy, 0., 1.); }'

const groundVertex = /* glsl */ `
#include <common>
#include <shadowmap_pars_vertex>
varying vec3 vM; void main() { vec4 worldPosition = modelMatrix * vec4(position, 1.), mvPosition = viewMatrix * worldPosition; vM = vec3(position.xz, -mvPosition.z);
  #include <shadowmap_vertex>
  gl_Position = projectionMatrix * mvPosition; }`
const groundFragment = /* glsl */ `
#include <common>
#include <packing>
#include <lights_pars_begin>
#include <shadowmap_pars_fragment>
varying vec3 vM; uniform sampler2D uA, uB, uC, uGrain; uniform vec3 uAreaA; uniform float uSizeB, uSizeC;
void main() {
  vec2 b = vM.xy / uSizeB, c = vM.xy / uSizeC;
  vec3 col = texture2D(uA, (vM.xy - uAreaA.xy) / uAreaA.z + .5).rgb;
  col = mix(texture2D(uB, b + .5).rgb, col, smoothstep(.36, .49, length(b)));
  col = mix(texture2D(uC, c + .5).rgb, col, smoothstep(.36, .49, length(c)));
  col *= 1. + (texture2D(uGrain, vM.xy * 1.7).r - .5) * .7 * exp(-vM.z / 5.);
  float shade = 1.;
#if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
  shade = getShadow(directionalShadowMap[0], directionalLightShadows[0].shadowMapSize, directionalLightShadows[0].shadowIntensity, directionalLightShadows[0].shadowBias, directionalLightShadows[0].shadowRadius, vDirectionalShadowCoord[0]);
#endif
  gl_FragColor = vec4(col * (.04 + .96 * shade), 1.);
  #include <colorspace_fragment>
}`

const WIDE = 1100, NEAR = 130 // metres covered by the two closer pictures
const smooth = (x) => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x) }

// land: from loadGround, exact. site: from the flight plan. sun: direction in metres axes (x east, y up, z south)
export async function makeVrGround(gl, land, site, sun, onStep) {
  const half = (site.km / 2) * 1000, sx = site.x / (site.km / 2), sz = site.z / (site.km / 2), y0 = land.at(sx, sz)
  // Level around the ship, as in the flight, and the true land further out
  const ground = (x, z) => { const k = smooth((Math.hypot(x, z) - 420) / 500); return k ? (land.at(x / half + sx, z / half + sz) - y0) * half * k : 0 }
  const big = gl.capabilities.maxTextureSize >= 4096 ? 4096 : 2048, pics = []
  const u = { uMap: { value: land.map }, uNormal: { value: land.normal }, uHeight: { value: land.height }, uSunL: { value: sun }, uShip: { value: new THREE.Vector3(0, y0, 0) }, uGlow: { value: new THREE.Vector3() }, uAir: { value: new THREE.Vector3() }, uTop: { value: land.top }, uM: { value: half }, uFade: { value: 1 }, uGain: { value: 1.9 }, uSpot: { value: new THREE.Vector2(sx, sz) }, uFar: { value: 1 }, uArea: { value: new THREE.Vector3() } }
  const paint = new THREE.ShaderMaterial({ uniforms: u, vertexShader: paintVertex, fragmentShader: paintFragment, depthTest: false, depthWrite: false, blending: THREE.NoBlending })
  const tri = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)), paint), scene = new THREE.Scene(), cam = new THREE.Camera(); tri.frustumCulled = false; scene.add(tri)
  const wholeX = -sx * half, wholeZ = -sz * half, jobs = [[wholeX, wholeZ, half * 2, 2048, 1200], [0, 0, WIDE, 2048, 200], [0, 0, NEAR, big, 8]], total = jobs.reduce((n, j) => n + (j[3] / 512) ** 2, 0); let done = 0
  for (const [x, z, size, px, far] of jobs) {
    const t = new THREE.WebGLRenderTarget(px, px, { colorSpace: THREE.SRGBColorSpace, depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: 8 }); pics.push(t)
    u.uArea.value.set(x, z, size); u.uFar.value = far; t.scissorTest = true
    // Small squares, one per moment, so that a slow graphics chip is never held for long
    for (let j = 0; j < px; j += 512) for (let i = 0; i < px; i += 512) {
      t.scissor.set(i, j, 512, 512); t.texture.generateMipmaps = (!i && !j) || (i + 512 >= px && j + 512 >= px)
      gl.setRenderTarget(t); gl.render(scene, cam); gl.setRenderTarget(null); onStep?.(++done / total); if (done % 4 === 0) await new Promise((r) => setTimeout(r, 0))
    }
  }
  paint.dispose(); tri.geometry.dispose()

  const grainData = new Uint8Array(256 * 256 * 4); for (let i = 0; i < grainData.length; i += 4) { grainData[i] = 70 + Math.random() * 115; grainData[i + 3] = 255 }
  const grain = new THREE.DataTexture(grainData, 256, 256); grain.wrapS = grain.wrapT = THREE.RepeatWrapping; grain.generateMipmaps = true; grain.minFilter = THREE.LinearMipmapLinearFilter; grain.magFilter = THREE.LinearFilter; grain.needsUpdate = true
  const mat = new THREE.ShaderMaterial({ lights: true, vertexShader: groundVertex, fragmentShader: groundFragment, uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.lights), uA: { value: pics[0].texture }, uB: { value: pics[1].texture }, uC: { value: pics[2].texture }, uGrain: { value: grain }, uAreaA: { value: new THREE.Vector3(wholeX, wholeZ, half * 2) }, uSizeB: { value: WIDE }, uSizeC: { value: NEAR } } })

  // Rings that grow with distance, cut into slices so that what is behind you is not drawn
  const group = new THREE.Group(), SLICES = 12, AROUND = 40, RINGS = 130, edge = 0.992
  for (let s = 0; s < SLICES; s++) {
    const pos = [], idx = []
    for (let i = 0; i <= AROUND; i++) {
      const a = ((s + i / AROUND) / SLICES) * Math.PI * 2, dx = Math.cos(a), dz = Math.sin(a), way = (d, s) => (Math.abs(d) < 1e-9 ? Infinity : (Math.sign(d) * edge - s) / d), out = Math.min(way(dx, sx), way(dz, sz)) * half
      for (let k = 0; k <= RINGS; k++) { const r = k ? 3 * (out / 3) ** ((k - 1) / (RINGS - 1)) : 0, x = dx * r, z = dz * r; pos.push(x, ground(x, z), z) }
      if (i) for (let k = 0; k < RINGS; k++) { const n = RINGS + 1, p = (i - 1) * n + k, q = i * n + k; idx.push(p, q, q + 1); if (k) idx.push(p, q + 1, p + 1); else idx.splice(-3, 3, p, q + 1, p + 1) }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); const m = new THREE.Mesh(g, mat); m.receiveShadow = true; group.add(m)
  }
  return { group, ground }
}
