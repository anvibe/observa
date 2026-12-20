// A pretend VR headset for a normal browser: two eyes side by side on the page, and two controllers.
// In the console: (await import('/scripts/fake-headset.js')).wear(), then press Enter VR.
const mat = (x, y, z, yaw, pitch) => { const a = Math.cos(yaw), b = Math.sin(yaw), c = Math.cos(pitch), d = Math.sin(pitch); return new Float32Array([a, 0, -b, 0, b * d, c, a * d, 0, b * c, -d, a * c, 0, x, y, z, 1]) }
const pose = (m) => ({ transform: { matrix: m, position: { x: m[12], y: m[13], z: m[14], w: 1 }, orientation: { x: 0, y: 0, z: 0, w: 1 } }, emulatedPosition: false })
const eye = (near, far) => { const t = Math.tan(0.83); return new Float32Array([1 / t, 0, 0, 0, 0, 1 / t, 0, 0, 0, 0, -(far + near) / (far - near), -1, 0, 0, (-2 * far * near) / (far - near), 0]) }
export const set = { x: 0, y: 1.7, z: 0, yaw: 0, pitch: 0, hands: [0, 1].map((i) => ({ x: i ? 0.22 : -0.22, y: 1.2, z: -0.3, yaw: 0, pitch: 0 })) }
export function wear() {
  class Layer { constructor(session, gl) { this.gl = gl; this.framebuffer = null; this.framebufferWidth = gl.drawingBufferWidth; this.framebufferHeight = gl.drawingBufferHeight; this.fixedFoveation = 0; this.antialias = true; this.ignoreDepthValues = false } getViewport(v) { const w = this.framebufferWidth / 2; return { x: v.eye === 'left' ? 0 : w, y: 0, width: w, height: this.framebufferHeight } } }
  window.XRWebGLLayer = Layer; window.XRWebGLBinding = class {} // the simple way of drawing, without layers
  class Session extends EventTarget {
    constructor() {
      super(); this.renderState = { depthNear: 0.1, depthFar: 1000, baseLayer: null, layers: undefined }; this.environmentBlendMode = 'opaque'; this.enabledFeatures = ['local-floor']; this.supportedFrameRates = new Float32Array([72, 90]); this.visibilityState = 'visible'
      this.inputSources = ['left', 'right'].map((handedness, i) => ({ handedness, targetRayMode: 'tracked-pointer', profiles: [], targetRaySpace: { hand: i }, gripSpace: { hand: i }, gamepad: { axes: [0, 0, 0, 0], buttons: [] } }))
      setTimeout(() => this.dispatchEvent(Object.assign(new Event('inputsourceschange'), { added: this.inputSources, removed: [] })), 60)
    }
    updateRenderState(s) { Object.assign(this.renderState, s) }
    async updateTargetFrameRate() {}
    async requestReferenceSpace(type) { return Object.assign(new EventTarget(), { type }) }
    requestAnimationFrame(f) {
      return requestAnimationFrame((t) => {
        if (this.over) return; const { depthNear, depthFar } = this.renderState, m = mat(set.x, set.y, set.z, set.yaw, set.pitch)
        const views = ['left', 'right'].map((e, i) => { const s = (i ? 1 : -1) * 0.032, at = m.slice(); at[12] += m[0] * s; at[13] += m[1] * s; at[14] += m[2] * s; return { eye: e, projectionMatrix: eye(depthNear, depthFar), ...pose(at) } })
        f(t, { session: this, getViewerPose: () => ({ ...pose(m), views }), getPose: (s) => { const h = set.hands[s.hand]; return h ? pose(mat(h.x, h.y, h.z, h.yaw, h.pitch)) : null } })
      })
    }
    cancelAnimationFrame(i) { cancelAnimationFrame(i) }
    async end() { this.over = true; this.dispatchEvent(new Event('end')) }
    press(i, type) { this.dispatchEvent(Object.assign(new Event(type), { inputSource: this.inputSources[i], frame: { session: this, getPose: () => null } })) }
  }
  Object.defineProperty(navigator, 'xr', { configurable: true, value: Object.assign(new EventTarget(), { isSessionSupported: async () => true, requestSession: async () => (window.__session = new Session()) }) })
  WebGL2RenderingContext.prototype.makeXRCompatible = async () => {}
  document.getElementById('enter').hidden = false; return set
}
