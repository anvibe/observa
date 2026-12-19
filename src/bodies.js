import places from './places.json'

const at = (body) => places.filter((p) => p.body === body)
const H = 3600e3, D = 24 * H

export const fmtKm = (km) => km < 1e6
  ? `${Math.round(km).toLocaleString('en-US')} km`
  : `${(km / 1e6).toFixed(1)}M km`
const pct = (f) => `${Math.round(f * 100)}%`
const coord = (v, pos, neg) => `${Math.abs(v).toFixed(0)}° ${v >= 0 ? pos : neg}`
const light = (s) => `${Math.floor(s / 60)} min ${Math.round(s % 60)} s`

// range: how far the timeline reaches either side of now. landmarks: src/places.json
export const BODIES = [
  {
    id: 'sun', name: 'Sun', title: 'The Sun', subtitle: 'The star at the centre', range: 14 * D, note: 432,
    rows: (s) => [['Distance', fmtKm(s.km)], ['Light travel', light(s.lightSeconds % 3600)]],
    credit: 'Surface: artistic simulation',
    landmarks: at('sun'),
  },
  {
    id: 'earth', name: 'Earth', title: 'Earth', subtitle: 'The only world we know with life', range: 12 * H, note: 130.8,
    rows: (s) => [['From the Sun', fmtKm(s.km)], ['Sun overhead', `${coord(s.subSolar.lat, 'N', 'S')}, ${coord(s.subSolar.lon, 'E', 'W')}`]],
    credit: 'Surface data: NASA GIBS',
    landmarks: at('earth'),
  },
  {
    id: 'moon', name: 'Moon', title: 'The Moon', subtitle: 'Earth’s natural satellite', range: 15 * D, note: 110,
    rows: (s) => [['Distance', fmtKm(s.km)], ['Illumination', pct(s.illumination)]],
    credit: 'Surface data: NASA / LRO',
    imagery: 'https://science.nasa.gov/mission/lro/',
    landmarks: at('moon'),
  },
  {
    id: 'mars', name: 'Mars', title: 'Mars', subtitle: 'The red planet', range: 12 * H, note: 98,
    rows: (s) => [['Distance', fmtKm(s.km)], ['Illumination', pct(s.illumination)]],
    credit: 'Surface data: NASA / Viking',
    imagery: 'https://mars.nasa.gov/mars2020/multimedia/raw-images/',
    landmarks: at('mars'),
  },
  {
    id: 'venus', name: 'Venus', title: 'Venus', subtitle: 'Hidden beneath its clouds', range: 290 * D, note: 146.8,
    rows: (s) => [['Distance', fmtKm(s.km)], ['Illumination', pct(s.illumination)]],
    credit: 'Clouds: artistic simulation',
    surfaceCredit: 'Radar data: NASA / Magellan',
    imagery: 'https://science.nasa.gov/mission/magellan/',
    landmarks: at('venus'),
  },
]
export const indexOf = (id) => BODIES.findIndex((b) => b.id === id)

export function offsetLabel(ms) {
  if (Math.abs(ms) < 60e3) return 'Now'
  const sign = ms > 0 ? '+' : '−', a = Math.abs(ms)
  if (a < D) return `${sign}${Math.floor(a / H)}h ${String(Math.floor((a % H) / 60e3)).padStart(2, '0')}m`
  return `${sign}${(a / D).toFixed(a < 10 * D ? 1 : 0)} days`
}
