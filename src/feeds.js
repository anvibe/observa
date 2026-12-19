// Public satellite image feeds. All answer the browser directly: no key and no server of our own.
// disc: centre x, centre y and radius of the Sun or Earth, as a share of image width.
// crop: how far out to show, in disc radii. floor: hide the caption strip below this height.
const SWPC = 'https://services.swpc.noaa.gov'
const GOES = 'https://cdn.star.nesdis.noaa.gov'
const EPIC = 'https://epic.gsfc.nasa.gov'
const MIN = 60e3, HOUR = 60 * MIN

const SUVI = { body: 'sun', satellite: 'GOES-19', every: '4 min', credit: 'Image: NOAA / GOES-19 SUVI', disc: [0.499, 0.495, 0.309], crop: 1.5 }

export const FEEDS = [
  { id: 'corona', name: 'Corona', title: 'Solar corona', subtitle: 'Loops of gas at about 600,000 °C', ...SUVI, load: () => swpc('suvi-primary-171') },
  { id: 'holes', name: 'Hot corona', title: 'Hot corona', subtitle: 'Dark holes are where the solar wind escapes', ...SUVI, load: () => swpc('suvi-primary-195') },
  { id: 'chromosphere', name: 'Flares', title: 'Chromosphere', subtitle: 'Flares and eruptions at the Sun’s edge', ...SUVI, load: () => swpc('suvi-primary-304') },
  {
    id: 'sunspots', name: 'Sunspots', title: 'Sunspots', subtitle: 'The Sun’s visible surface', body: 'sun', satellite: 'SDO', every: '15 min',
    credit: 'Image: NASA / SDO HMI', disc: [0.4995, 0.5, 0.4287], crop: 1.01, load: sunspots,
  },
  {
    id: 'americas', name: 'Americas', title: 'The Americas', subtitle: 'Seen from 35,800 km up', body: 'earth', satellite: 'GOES-19', every: '10 min',
    credit: 'Image: NOAA / GOES-19', disc: [0.5, 0.5, 0.499], crop: 1, floor: 0.98, load: () => goes('GOES19'),
  },
  {
    id: 'pacific', name: 'Pacific', title: 'The Pacific', subtitle: 'Seen from 35,800 km up', body: 'earth', satellite: 'GOES-18', every: '10 min',
    credit: 'Image: NOAA / GOES-18', disc: [0.5, 0.5, 0.499], crop: 1, floor: 0.98, load: () => goes('GOES18'),
  },
  {
    id: 'whole', name: 'Full Earth', title: 'Full Earth', subtitle: 'Seen from 1.5 million km away', body: 'earth', satellite: 'DSCOVR', every: '2 hours, in batches',
    credit: 'Image: NASA / EPIC', disc: [0.4985, 0.499, 0.4245], crop: 1.03, load: epic,
  },
]
export const feedOf = (id) => FEEDS.find((f) => f.id === id)

async function get(url, options) {
  const r = await fetch(url, { ...options, signal: AbortSignal.timeout(20000) })
  if (!r.ok) throw new Error(`${r.status} ${url}`)
  return r
}

// Keep the newest frame and walk back, one frame per step
export function thin(frames, step) {
  const out = []
  for (let i = frames.length - 1; i >= 0; i--)
    if (!out.length || out[0].t - frames[i].t >= step * 0.95) out.unshift(frames[i])
  return out
}

export function swpcTime(url) {
  const m = url.match(/_s(\d{8})T(\d{6})Z/) || url.match(/(\d{8})_(\d{6})_/)
  if (!m) return NaN
  const [, d, h] = m
  return Date.UTC(+d.slice(0, 4), d.slice(4, 6) - 1, +d.slice(6), +h.slice(0, 2), +h.slice(2, 4), +h.slice(4))
}
async function swpc(name) {
  const list = await (await get(`${SWPC}/products/animations/${name}.json`)).json()
  const frames = list.map(({ url }) => ({ t: swpcTime(url), url: SWPC + url })).filter((f) => f.t).sort((a, b) => a.t - b.t)
  const last = frames.at(-1)?.t
  return thin(frames.filter((f) => last - f.t <= 24.2 * HOUR), HOUR)
}

// NOAA carries small copies; NASA keeps the same frame, same file time, at 2048 px
export function sdoUrl(url) {
  const [, name] = url.match(/(\d{8}_\d{6})_512_HMII/)
  return `https://sdo.gsfc.nasa.gov/assets/img/browse/${name.slice(0, 4)}/${name.slice(4, 6)}/${name.slice(6, 8)}/${name}_2048_HMII.jpg`
}
async function sunspots() {
  const frames = (await swpc('sdo-hmii')).map((f) => ({ ...f, full: sdoUrl(f.url) }))
  const last = frames.at(-1)
  if (last && await loadImage(last.full).catch(() => null)) last.url = last.full
  return frames
}

export function goesUrl(sat, t, size) {
  const d = new Date(t), p = (n, w = 2) => String(n).padStart(w, '0')
  const day = Math.floor((t - Date.UTC(d.getUTCFullYear(), 0, 1)) / (24 * HOUR)) + 1
  return `${GOES}/${sat}/ABI/FD/GEOCOLOR/${d.getUTCFullYear()}${p(day, 3)}${p(d.getUTCHours())}${p(d.getUTCMinutes())}_${sat}-ABI-FD-GEOCOLOR-${size}x${size}.jpg`
}
async function goes(sat) {
  // The "latest" file says when it was published; the scan it holds started 10 to 30 minutes before
  const head = await get(`${GOES}/${sat}/ABI/FD/GEOCOLOR/678x678.jpg`, { method: 'HEAD', cache: 'no-store' })
  const published = Date.parse(head.headers.get('last-modified')) || Date.now()
  const slot = Math.floor(published / (10 * MIN)) * 10 * MIN
  for (let back = 1; back <= 6; back++) {
    const t = slot - back * 10 * MIN
    const ok = await get(goesUrl(sat, t, 1808), { method: 'HEAD' }).catch(() => null)
    if (ok) return Array.from({ length: 25 }, (_, i) => {
      const at = t - (24 - i) * HOUR
      return { t: at, url: goesUrl(sat, at, i === 24 ? 1808 : 678), full: goesUrl(sat, at, 1808) }
    })
  }
  throw new Error(`No recent ${sat} image`)
}

export function epicFrames(list) {
  return list.map(({ image, date }) => {
    const [y, m, d] = date.slice(0, 10).split('-')
    const at = (kind, ext) => `${EPIC}/archive/natural/${y}/${m}/${d}/${kind}/${image}.${ext}`
    return { t: Date.parse(date.replace(' ', 'T') + 'Z'), url: at('jpg', 'jpg'), full: at('png', 'png') }
  }).sort((a, b) => a.t - b.t)
}
async function epic() { return epicFrames(await (await get(`${EPIC}/api/natural`)).json()) }

export function ago(ms) {
  const m = Math.max(0, Math.round(ms / MIN))
  if (m < 60) return `${m} min ago`
  const h = Math.round(m / 60)
  if (h < 48) return h === 1 ? '1 hour ago' : `${h} hours ago`
  return `${Math.round(h / 24)} days ago`
}

// Decoded pictures, oldest dropped first
const cache = new Map()
export function loadImage(url) {
  if (!cache.has(url)) {
    const entry = { img: null }
    const img = new Image()
    img.decoding = 'async'
    img.src = url
    entry.promise = img.decode().then(() => { entry.img = img; return img })
    entry.promise.catch(() => cache.delete(url))
    cache.set(url, entry)
    if (cache.size > 60) cache.delete(cache.keys().next().value)
  }
  return cache.get(url).promise
}
export const ready = (url) => cache.get(url)?.img || null
