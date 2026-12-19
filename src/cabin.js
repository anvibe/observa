// The crew cabin, seen from the middle seat. Metres; -Z is ahead, the eye sits half a metre behind the origin. An imagined interior, not a real one.
import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'

const rounded = (p, w, h, r, x = 0, y = 0) => {
  const a = x - w / 2, b = y - h / 2
  p.moveTo(a + r, b); p.lineTo(a + w - r, b); p.quadraticCurveTo(a + w, b, a + w, b + r); p.lineTo(a + w, b + h - r); p.quadraticCurveTo(a + w, b + h, a + w - r, b + h)
  p.lineTo(a + r, b + h); p.quadraticCurveTo(a, b + h, a, b + h - r); p.lineTo(a, b + r); p.quadraticCurveTo(a, b, a + r, b); return p
}

export function makeCabin() {
  const scene = new THREE.Scene(), room = new THREE.Group(); scene.add(room)
  const mat = (color, roughness = 0.8, metalness = 0, more) => new THREE.MeshStandardMaterial({ color, roughness, metalness, ...more })
  const wall = mat('#c9c8c3', 0.85), trim = mat('#3a3d42', 0.6, 0.3), dark = mat('#17191c', 0.55, 0.2), suit = mat('#e9e8e4', 0.9), seam = mat('#8f9297', 0.8), visor = mat('#0b0d11', 0.12, 0.7), amber = mat('#e5a84b', 0.6)
  const put = (geo, m, x = 0, y = 0, z = 0, to = room) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; to.add(o); return o }
  const block = (w, h, d, r = 0.03) => new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2.1, h / 2.1, d / 2.1))

  // A wall with a window: thick, so the frame has depth
  const pane = (w, h, ww, wh, wy) => {
    const g = new THREE.Group(), s = rounded(new THREE.Shape(), w, h, 0.01); s.holes.push(rounded(new THREE.Path(), ww, wh, 0.2, 0, wy))
    put(new THREE.ExtrudeGeometry(s, { depth: 0.16, bevelEnabled: false, curveSegments: 10 }), wall, 0, 0, -0.16, g)
    const f = rounded(new THREE.Shape(), ww + 0.1, wh + 0.1, 0.24, 0, wy); f.holes.push(rounded(new THREE.Path(), ww - 0.02, wh - 0.02, 0.19, 0, wy))
    put(new THREE.ExtrudeGeometry(f, { depth: 0.035, bevelEnabled: true, bevelSize: 0.01, bevelThickness: 0.01, bevelSegments: 2, curveSegments: 10 }), trim, 0, 0, 0, g)
    for (let i = 0; i < 18; i++) { const a = (i / 18) * 6.283, c = Math.cos(a), k = Math.sin(a), e = 0.5; put(new THREE.CylinderGeometry(0.009, 0.009, 0.012, 8).rotateX(Math.PI / 2), seam, Math.sign(c) * Math.abs(c) ** e * (ww / 2 + 0.085), wy + Math.sign(k) * Math.abs(k) ** e * (wh / 2 + 0.085), 0.03, g) }
    room.add(g); return g
  }
  const front = pane(2.5, 2.6, 2.05, 1.22, 0.2); front.position.set(0, 0, -1.75)
  for (const s of [-1, 1]) {
    const side = pane(1.9, 2.6, 1.3, 1.12, 0.22); side.rotation.y = -s * 0.98; side.position.set(s * (1.25 + 0.95 * Math.cos(0.98)), 0, -1.75 + 0.95 * Math.sin(0.98))
    put(block(0.2, 2.6, 0.16, 0.05), trim, s * 1.25, 0, -1.72) // pillar between the windows
    put(new THREE.BoxGeometry(0.1, 2.6, 3), wall, s * 2.34, 0, 1.3); put(block(0.5, 1.1, 0.5, 0.06), seam, s * 2.1, -0.4, 1.1); put(block(0.4, 0.5, 0.9, 0.05), suit, s * 2.1, 0.75, 1.2)
  }
  put(new THREE.BoxGeometry(5, 0.1, 5), wall, 0, 1.33, 0.6); put(new THREE.BoxGeometry(5, 0.1, 5), trim, 0, -1.3, 0.6); put(new THREE.BoxGeometry(5, 2.7, 0.1), wall, 0, 0, 2.7)
  put(new THREE.TorusGeometry(0.55, 0.06, 12, 40), trim, 0, -0.1, 2.62); put(new THREE.CircleGeometry(0.52, 40).rotateY(Math.PI), seam, 0, -0.1, 2.6)
  const strip = new THREE.MeshBasicMaterial({ color: '#ffd9a0' }); for (const s of [-1, 1]) put(block(0.035, 0.02, 2.4, 0.008), strip, s * 0.85, 1.27, 0).castShadow = false
  for (let i = 0; i < 5; i++) put(block(0.16, 0.045, 0.08, 0.015), i === 2 ? amber : dark, -0.5 + i * 0.25, 1.1, -1.66) // switches over the window

  // Screens with live figures
  const desk = new THREE.Group(); desk.position.set(0, -0.57, -1.34); desk.rotation.x = -0.5; room.add(desk)
  put(block(2.3, 0.52, 0.09, 0.04), dark, 0, 0, -0.06, desk); put(block(0.12, 0.7, 0.12), trim, -0.7, -0.45, -0.18, desk); put(block(0.12, 0.7, 0.12), trim, 0.7, -0.45, -0.18, desk)
  const screens = [-1, 0, 1].map((i) => {
    const c = Object.assign(document.createElement('canvas'), { width: 512, height: 320 }), t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8
    const o = put(new THREE.PlaneGeometry(0.68, 0.425), new THREE.MeshBasicMaterial({ map: t }), i * 0.74, 0, -0.008, desk); o.castShadow = false; return { x: c.getContext('2d'), t, o }
  })

  // Crew. Each limb is a capsule between two points
  const limb = (a, b, r, m, to) => { const p = new THREE.Vector3(...a), q = new THREE.Vector3(...b), d = q.clone().sub(p), o = put(new THREE.CapsuleGeometry(r, d.length(), 6, 16), m, 0, 0, 0, to); o.position.copy(p).addScaledVector(d, 0.5); o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()); return o }
  const legs = (to, s = 1) => { for (const x of [-0.13, 0.13]) { limb([x * s, -0.66, -0.12], [x * 1.2, -0.6, -0.56], 0.085, suit, to); limb([x * 1.2, -0.6, -0.58], [x * 1.2, -1.05, -0.74], 0.07, suit, to); put(block(0.11, 0.03, 0.12, 0.012), seam, x * 1.2, -0.525, -0.5, to) } }
  const me = new THREE.Group(); me.position.z = 0.5; room.add(me); legs(me)
  for (const s of [-1, 1]) { limb([s * 0.27, -0.34, 0], [s * 0.31, -0.58, -0.22], 0.06, suit, me); limb([s * 0.31, -0.58, -0.22], [s * 0.2, -0.55, -0.46], 0.05, suit, me); put(new THREE.TorusGeometry(0.052, 0.012, 8, 20), seam, s * 0.205, -0.55, -0.45, me); limb([s * 0.2, -0.545, -0.48], [s * 0.18, -0.52, -0.56], 0.045, dark, me) }
  const heads = [-1, 1].map((s) => {
    const g = new THREE.Group(); g.position.set(s * 0.82, -0.04, -0.42); g.rotation.y = s * 0.1; room.add(g); legs(g)
    put(block(0.44, 0.56, 0.28, 0.12), suit, 0, -0.45, 0, g); put(block(0.56, 1.0, 0.14, 0.06), dark, 0, -0.32, 0.2, g); put(block(0.5, 0.12, 0.6, 0.05), dark, 0, -0.78, -0.1, g)
    for (const k of [-1, 1]) { limb([k * 0.26, -0.27, 0], [k * 0.3, -0.55, -0.1], 0.065, suit, g); limb([k * 0.3, -0.55, -0.1], [k * 0.16, -0.52, -0.42], 0.052, suit, g); put(new THREE.SphereGeometry(0.06, 16, 12), dark, k * 0.15, -0.51, -0.47, g); put(block(0.035, 0.5, 0.02, 0.008), seam, k * 0.11, -0.42, -0.145, g) }
    const h = new THREE.Group(); g.add(h); put(new THREE.SphereGeometry(0.17, 32, 24), suit, 0, 0, 0, h); put(new THREE.SphereGeometry(0.175, 48, 28, 0, Math.PI, 0.8, 1.2).rotateY(Math.PI), visor, 0, 0, 0, h); put(new THREE.TorusGeometry(0.125, 0.02, 10, 28).rotateX(Math.PI / 2), seam, 0, -0.14, 0, h)
    return h
  })

  // A toy on a string: it hangs while the engines push, and floats when they stop
  const knot = new THREE.Vector3(0.52, 1.08, -1.5), toy = new THREE.Group(), string = new THREE.Line(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(36), 3)), new THREE.LineBasicMaterial({ color: '#b9b6ae' })); string.frustumCulled = false
  put(new THREE.SphereGeometry(0.058, 24, 18), mat('#d8d5cd', 1), 0, 0, 0, toy); const ring = put(new THREE.TorusGeometry(0.086, 0.011, 8, 32).scale(1, 1, 0.5), amber, 0, 0, 0, toy); ring.rotation.x = 1.2; room.add(toy, string)
  const at = knot.clone().add(new THREE.Vector3(0, -0.3, 0))

  const sun = new THREE.DirectionalLight('#fff', 3); sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); Object.assign(sun.shadow.camera, { left: -3.4, right: 3.4, top: 3.4, bottom: -3.4, near: 0.5, far: 16 }); sun.shadow.bias = -0.0008; sun.shadow.normalBias = 0.01
  const lamp = new THREE.PointLight('#ffe6c8', 3.2, 8, 1.4); lamp.position.set(0, 1.05, 0.3); const glow = new THREE.PointLight('#9db8e0', 0.5, 2.6, 1.5); glow.position.set(0, -0.4, -0.95)
  const sky = new THREE.HemisphereLight('#b8cfee', '#4a4640', 0.3); room.add(lamp, glow); scene.add(sun, sun.target, sky)
  const eye = new THREE.PerspectiveCamera(62, 1, 0.04, 30), seat = new THREE.Vector3(0, 0, 0.5)

  const hot = new THREE.Color('#ff8a45'), want = new THREE.Vector3(), wave = new THREE.Vector3(); let drawn = -1
  return {
    scene, eye, room,
    // pull: what the crew feels, in cabin axes, in Earth gravities
    update({ dt, time, pull, sunDir, sunlight, daylight, still, heat = 0 }) {
      eye.position.copy(seat).applyQuaternion(room.quaternion)
      for (const q of screens) q.o.visible = eye.aspect >= 0.8 // on a phone the page text sits here
      const force = pull.length()
      wave.set(Math.sin(time * 0.31) * 0.16, -0.16 + Math.sin(time * 0.43 + 1) * 0.12, Math.sin(time * 0.37 + 2) * 0.1 + 0.08)
      want.copy(knot); if (force > 0.04) want.addScaledVector(pull, 0.3 / force); else want.add(wave)
      if (still) want.x += 0; else if (force > 0.04) { want.x += Math.sin(time * 2.1) * 0.008; want.z += Math.sin(time * 1.7) * 0.006 }
      at.lerp(want, 1 - Math.exp(-dt * (force > 0.04 ? 4 : 0.7))); toy.position.copy(at); toy.rotation.set(force > 0.04 ? 0 : time * 0.13, time * 0.2, force > 0.04 ? 0 : time * 0.09)
      const p = string.geometry.attributes.position, slack = Math.max(0, 0.3 - at.distanceTo(knot)); for (let i = 0; i < 12; i++) { const f = i / 11, b = Math.sin(f * Math.PI) * slack * 0.7; p.setXYZ(i, knot.x + (at.x - knot.x) * f + b, knot.y + (at.y - knot.y) * f + b * 0.4, knot.z + (at.z - knot.z) * f) } p.needsUpdate = true
      heads.forEach((h, i) => { h.rotation.y = still ? 0 : Math.sin(time * 0.23 + i * 2.4) * 0.3; h.rotation.x = still ? 0 : Math.sin(time * 0.31 + i) * 0.1 })
      sun.position.copy(sunDir).multiplyScalar(8); sun.intensity = 3.6 * sunlight; sky.intensity = 0.5 + daylight * 1.1 + heat * (1.6 + 0.25 * Math.sin(time * 23)); sky.color.set('#b8cfee').lerp(hot, Math.min(1, heat * 1.4))
    },
    draw(stamp, info) {
      if (stamp === drawn) return; drawn = stamp
      screens.forEach(({ x, t }, i) => {
        x.fillStyle = '#070b12'; x.fillRect(0, 0, 512, 320); x.strokeStyle = '#27313f'; x.lineWidth = 2; x.strokeRect(8, 8, 496, 304)
        const text = (s, a, b, size, color = '#f1f0ed', align = 'left') => { x.font = `400 ${size}px 'Figtree Variable', sans-serif`; x.fillStyle = color; x.textAlign = align; x.fillText(s, a, b) }
        if (i === 1) { text(info.clock, 256, 68, 40, '#e5a84b', 'center'); text('Speed', 36, 128, 22, '#8d9bb0'); text(info.speed, 36, 172, 38); text(info.heightName, 36, 226, 22, '#8d9bb0'); text(info.height, 36, 270, 38) }
        else if (i === 0) {
          text('Engines', 36, 52, 22, '#8d9bb0'); text(info.engines, 476, 52, 22, '#f1f0ed', 'right'); const n = info.count
          for (let k = 0; k < n; k++) { const r = n > 6 ? (k < 3 ? 14 : k < 13 ? 48 : 84) : k < 3 ? 24 : 70, m = n > 6 ? (k < 3 ? 3 : k < 13 ? 10 : 20) : 3, a = (k / m) * 6.283 + (n > 6 ? 0 : k < 3 ? 0.5 : 0), on = k < info.on; x.beginPath(); x.arc(256 + Math.cos(a) * r, 168 + Math.sin(a) * r, n > 6 ? 10 : 19, 0, 7); x.fillStyle = on ? '#e5a84b' : '#1b2430'; x.fill() }
          x.fillStyle = '#1b2430'; x.fillRect(36, 286, 440, 8); x.fillStyle = '#9db8e0'; x.fillRect(36, 286, 440 * info.fuel, 8); text('Propellant', 36, 276, 18, '#8d9bb0')
        } else {
          text('Earth', 36, 296, 20, '#8d9bb0'); text(info.goal, 476, 296, 20, '#8d9bb0', 'right'); text(info.part, 36, 52, 24)
          x.strokeStyle = '#3a4656'; x.lineWidth = 3; x.beginPath(); x.moveTo(70, 220); x.bezierCurveTo(160, 290, 320, 90, 440, 150); x.stroke()
          const f = info.way, g = 1 - f, px = g * g * g * 70 + 3 * g * g * f * 160 + 3 * g * f * f * 320 + f * f * f * 440, py = g * g * g * 220 + 3 * g * g * f * 290 + 3 * g * f * f * 90 + f * f * f * 150
          for (const [cx, cy, r, c] of [[70, 220, 24, '#4c79b8'], [440, 150, 13, info.goal === 'Mars' ? '#c8693a' : '#a9a7a2'], [px, py, 8, '#e5a84b']]) { x.beginPath(); x.arc(cx, cy, r, 0, 7); x.fillStyle = c; x.fill() }
        }
        t.needsUpdate = true
      })
    },
    free() { scene.traverse((o) => { o.geometry?.dispose(); if (o.material) { o.material.map?.dispose(); o.material.dispose() } }); sun.shadow.dispose?.() },
  }
}
