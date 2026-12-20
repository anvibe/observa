// What can be seen from one place tonight, by eye.
import * as A from 'astronomy-engine'

const MIN = 60e3, HOUR = 60 * MIN, DAY = 24 * HOUR
// dark: how far below the horizon the Sun must be before this is easy to see. low: lowest useful height.
export const TARGETS = [
  { id: 'moon', name: 'Moon', body: A.Body.Moon, dark: -1, low: 5, globe: true },
  { id: 'venus', name: 'Venus', body: A.Body.Venus, dark: -4, low: 5, globe: true },
  { id: 'jupiter', name: 'Jupiter', body: A.Body.Jupiter, dark: -5, low: 6 },
  { id: 'mars', name: 'Mars', body: A.Body.Mars, dark: -8, low: 8, globe: true },
  { id: 'saturn', name: 'Saturn', body: A.Body.Saturn, dark: -8, low: 8 },
  { id: 'mercury', name: 'Mercury', body: A.Body.Mercury, dark: -6, low: 5 },
]
export const targetOf = (id) => TARGETS.find((t) => t.id === id)
export const observerAt = (p) => new A.Observer(p.lat, p.lon, 0)

export function altAz(body, t, obs) {
  const date = new Date(t), e = A.Equator(body, date, obs, true, true), h = A.Horizon(date, obs, e.ra, e.dec, 'normal')
  return { alt: h.altitude, az: h.azimuth }
}
const event = (body, obs, dir, t, days) => A.SearchRiseSet(body, obs, dir, new Date(t), days)?.date.getTime() ?? null

// This night if it has begun, otherwise the next one
export function nightWindow(now, obs) {
  const sun = A.Body.Sun
  const up = altAz(sun, now, obs).alt > -0.833
  const start = up ? event(sun, obs, -1, now, 1) : event(sun, obs, -1, now, -1)
  const end = event(sun, obs, +1, up ? start ?? now : now, 1)
  if (start && end && end > start) return { start, end, kind: 'night' }
  // Near the poles the Sun may not cross the horizon at all today
  return { start: now - (now % (10 * MIN)), end: now - (now % (10 * MIN)) + DAY, kind: up ? 'midnight-sun' : 'polar-night' }
}

export function sightings(win, obs) {
  const mid = (win.start + win.end) / 2, step = 5 * MIN
  const times = []
  for (let t = win.start; t <= win.end; t += step) times.push(t)
  const sunAlt = times.map((t) => altAz(A.Body.Sun, t, obs).alt)

  return TARGETS.map((target) => {
    const { body, dark, low } = target
    const path = times.map((t) => ({ t, ...altAz(body, t, obs) }))
    const good = path.filter((p, i) => p.alt >= low && sunAlt[i] <= dark)
    const light = A.Illumination(body, new Date(mid))
    const lit = light.phase_fraction
    const visible = good.length >= 2 && !(target.id === 'moon' && lit < 0.015) && light.mag < 5
    const best = visible ? good.reduce((a, b) => (b.alt > a.alt ? b : a)) : null

    let why = null
    if (!visible) {
      const apart = A.AngleFromSun(body, new Date(mid))
      why = win.kind === 'midnight-sun' ? 'The Sun does not set' : target.id === 'moon' && lit < 0.015 ? 'New Moon'
        : apart < 20 ? 'Too close to the Sun' : path.some((p) => p.alt > 0) ? 'Too low in the sky' : 'Below the horizon'
    }
    // The pass across the sky nearest to the middle of the night
    const high = A.SearchHourAngle(body, obs, 0, new Date(mid - 12 * HOUR), +1)
    const top = high.time.date.getTime()
    return {
      ...target, path, visible, best, why, lit, mag: light.mag, top: { t: top, alt: high.hor.altitude },
      from: good[0]?.t, to: good.at(-1)?.t,
      rise: event(body, obs, +1, top, -1), set: event(body, obs, -1, top, 1),
    }
  })
}

const POINTS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west']
export const compass = (az) => POINTS[Math.round((((az % 360) + 360) % 360) / 45) % 8]
export const height = (alt) => (alt < 15 ? 'low' : alt < 40 ? 'part-way up' : alt < 65 ? 'high' : 'nearly overhead')
export function moonName(t, lit) {
  const p = A.MoonPhase(new Date(t))
  if (lit > 0.985) return 'Full Moon'
  if (lit < 0.015) return 'New Moon'
  const half = Math.abs(lit - 0.5) < 0.06
  if (p < 180) return half ? 'First quarter' : lit < 0.5 ? 'Waxing crescent' : 'Waxing gibbous'
  return half ? 'Last quarter' : lit < 0.5 ? 'Waning crescent' : 'Waning gibbous'
}

// Sky turn for a moment: rows map J2000 equatorial axes to the scene (X east, Y up, Z south)
export function skyMatrix(t, obs) {
  const r = A.Rotation_EQJ_HOR(new Date(t), obs).rot // rot[from][to], to = north, west, up
  return [0, 1, 2].map((i) => [-r[i][1], r[i][2], -r[i][0]]) // columns: where each J2000 axis points
}
export function direction(alt, az) {
  const a = (alt * Math.PI) / 180, z = (az * Math.PI) / 180
  return [Math.cos(a) * Math.sin(z), Math.sin(a), -Math.cos(a) * Math.cos(z)]
}

// City search works on a list that ships with the app
let list
export const loadCities = () => (list ??= fetch(`${import.meta.env.BASE_URL}sky/cities.json`).then((r) => { if (!r.ok) throw new Error('cities'); return r.json() }).catch((e) => { list = null; throw e }))
const PLAIN = { ø: 'o', ł: 'l', đ: 'd', ð: 'd', ı: 'i', æ: 'ae', œ: 'oe', ß: 'ss', þ: 'th', '’': "'", '‘': "'" }
export const fold = (s) => s.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/[øłđðıæœßþ’‘]/g, (c) => PLAIN[c]).trim()
const asPlace = (data, c) => ({ name: c[0], country: c[1], lat: c[2], lon: c[3], tz: data.zones[c[4]] })
export function findCities(data, text, max = 6) {
  const q = fold(text)
  if (q.length < 2) return []
  const exact = [], starts = []
  for (const c of data.cities) {
    const all = [fold(c[0]), ...(c[5] ? c[5].split('|') : [])]
    if (all.includes(q)) exact.push(c); else if (all.some((n) => n.startsWith(q))) starts.push(c)
  }
  return [...exact, ...starts].slice(0, max).map((c) => asPlace(data, c))
}
export function nearestCity(data, lat, lon) {
  const k = Math.cos((lat * Math.PI) / 180)
  let best, d0 = Infinity
  for (const c of data.cities) {
    const x = ((((c[3] - lon) % 360) + 540) % 360 - 180) * k, d = x * x + (c[2] - lat) ** 2
    if (d < d0) { d0 = d; best = c }
  }
  return d0 < 1 ? asPlace(data, best) : null
}
