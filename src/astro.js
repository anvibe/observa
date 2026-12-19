// Where each body is, how it is turned and how it is lit, for any date.
// Output is in a "view frame": +Z points from the body to the viewer, +Y is the body's north.
import * as A from 'astronomy-engine'

const KM_PER_AU = 149597870.7
const AU_PER_DAY = 173.1446326846693
const DEG = Math.PI / 180

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s]
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
const len = (a) => Math.sqrt(dot(a, a))
const norm = (a) => mul(a, 1 / len(a))
const arr = (v) => [v.x, v.y, v.z]

const NAMES = { sun: A.Body.Sun, earth: A.Body.Earth, moon: A.Body.Moon, mars: A.Body.Mars, venus: A.Body.Venus }

// Earth is not seen from Earth: it gets a virtual viewpoint, this far round from the Sun.
export const EARTH_PHASE = 48

export function bodyState(id, date) {
  const time = A.MakeTime(date)
  const body = NAMES[id]
  const sun = arr(A.GeoVector(A.Body.Sun, time, true))

  let toViewer, toSun, km
  let axisTime = time
  if (id === 'earth') {
    toSun = norm(sun)
    km = len(sun) * KM_PER_AU
    const pole = [0, -Math.sin(23.4393 * DEG), Math.cos(23.4393 * DEG)] // ecliptic north
    const c = Math.cos(EARTH_PHASE * DEG), s = Math.sin(EARTH_PHASE * DEG)
    toViewer = norm(add(mul(toSun, c), mul(cross(pole, toSun), s)))
  } else {
    const geo = arr(A.GeoVector(body, time, true))
    const au = len(geo)
    km = au * KM_PER_AU
    toViewer = norm(mul(geo, -1))
    toSun = id === 'sun' ? toViewer : norm(add(sun, mul(geo, -1)))
    axisTime = time.AddDays(-au / AU_PER_DAY) // we see it as it was when the light left
  }

  // Body axes: prime meridian, 90° east, north
  const axis = A.RotationAxis(body, axisTime)
  const north = norm(arr(axis.north))
  const node = norm(cross([0, 0, 1], north))
  const w = axis.spin * DEG
  const prime = add(mul(node, Math.cos(w)), mul(cross(north, node), Math.sin(w)))
  const east = cross(north, prime)

  // View axes
  const vz = toViewer
  const vy = norm(add(north, mul(vz, -dot(north, vz))))
  const vx = cross(vy, vz)
  const view = (v) => [dot(v, vx), dot(v, vy), dot(v, vz)]
  const latLon = (v) => ({ lat: Math.asin(dot(v, north)) / DEG, lon: Math.atan2(dot(v, east), dot(v, prime)) / DEG })

  return {
    km,
    lightSeconds: (km / KM_PER_AU / AU_PER_DAY) * 86400,
    illumination: (1 + dot(toSun, toViewer)) / 2,
    sunDir: view(toSun),
    // three.js sphere axes: +X is longitude 0, +Y north, +Z is 90° west
    basis: [view(prime), view(north), view(mul(east, -1))],
    subSolar: latLon(toSun),
    subViewer: latLon(toViewer),
  }
}

export function latLonToLocal(lat, lon) {
  const a = lat * DEG, o = lon * DEG
  return [Math.cos(a) * Math.cos(o), Math.sin(a), -Math.cos(a) * Math.sin(o)]
}
