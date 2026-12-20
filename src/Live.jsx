import { useCallback, useEffect, useRef, useState } from 'react'
import { FEEDS, feedOf, ago, loadImage, ready } from './feeds.js'
import { reduced, notch } from './sim.js'
import { ICONS } from './icons.jsx'

const clamp = (n, a, b) => Math.min(b, Math.max(a, n))
const MAX_ZOOM = 5
const fmtTime = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
const fmtFull = new Intl.DateTimeFormat(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

// One feed at a time: its frames, the frame on show, and the view of it
export function useLive(active) {
  const [feedId, setFeedId] = useState('corona')
  const [frames, setFrames] = useState([])
  const [index, setIndexState] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [status, setStatus] = useState('loading') // loading | ok | error
  const [attempt, setAttempt] = useState(0)
  const view = useRef({ zoom: 1, x: 0, y: 0, tZoom: 1, pos: 0, shown: null, from: null, fade: 1 }).current
  const at = useRef({ frames, index }); at.current = { frames, index }

  const select = useCallback((id) => {
    if (id === feedId) return
    setFeedId(id); setFrames([]); setIndexState(0); setPlaying(false); setStatus('loading')
    Object.assign(view, { zoom: 1, tZoom: 1, x: 0, y: 0 })
  }, [feedId])

  // Load now, then look for newer frames while the tab is in use
  useEffect(() => {
    if (!active) { setPlaying(false); return }
    let dead = false
    const load = async () => {
      try {
        const next = await feedOf(feedId).load()
        if (!next.length) throw new Error('Empty feed')
        await loadImage(next.at(-1).url)
        if (dead) return
        const { frames: old, index: i } = at.current
        const following = !old.length || i === old.length - 1
        // Stay on the moment being looked at, unless it is the newest
        const keep = following ? next.length - 1 : next.reduce((b, f, k) => Math.abs(f.t - old[i].t) < Math.abs(next[b].t - old[i].t) ? k : b, 0)
        setFrames(next); setIndexState(keep); setStatus('ok')
      } catch (e) {
        if (!dead && !at.current.frames.length) setStatus('error')
      }
    }
    load()
    const tick = () => { if (!document.hidden) load() }
    const t = setInterval(tick, 4 * 60e3)
    document.addEventListener('visibilitychange', tick)
    return () => { dead = true; clearInterval(t); document.removeEventListener('visibilitychange', tick) }
  }, [active, feedId, attempt])

  // Play: wait for each picture, so a slow connection slows the film instead of breaking it
  useEffect(() => {
    if (!playing || !frames.length) return
    let dead = false, timer
    const step = async (i) => {
      if (dead) return
      if (i >= frames.length) { setPlaying(false); return }
      for (let k = i + 1; k < Math.min(i + 6, frames.length); k++) loadImage(frames[k].url).catch(() => {})
      const ok = await loadImage(frames[i].url).catch(() => null)
      if (dead) return
      if (ok) setIndexState(i)
      timer = setTimeout(() => step(i + 1), ok ? 260 : 0)
    }
    step(at.current.index >= frames.length - 1 ? 0 : at.current.index + 1)
    return () => { dead = true; clearTimeout(timer) }
  }, [playing, frames])

  const setIndex = useCallback((i) => { setPlaying(false); setIndexState(clamp(i, 0, at.current.frames.length - 1)) }, [])
  const toggle = useCallback(() => { if (at.current.frames.length > 1) setPlaying((p) => !p) }, [])
  const retry = useCallback(() => { setStatus('loading'); setAttempt((n) => n + 1) }, [])
  const zoom = useCallback((f) => { view.tZoom = clamp(view.tZoom * f, 1, MAX_ZOOM) }, [])
  const reset = useCallback(() => { view.tZoom = 1 }, [])

  return { feed: feedOf(feedId), frames, index, playing, status, view, select, setIndex, toggle, retry, zoom, reset }
}

export function LiveStage({ live }) {
  const canvas = useRef()
  const { feed, frames, index, playing, status, view } = live
  const frame = frames[index]

  // Bring the chosen frame in with a short dissolve once it has arrived
  useEffect(() => {
    let dead = false
    if (!frame) { view.from = view.shown; view.shown = null; view.fade = 0; return }
    const show = (img) => {
      if (dead || view.shown?.img === img) return
      view.from = view.shown; view.shown = { img, feed }; view.fade = reduced() ? 1 : 0
      view.speed = playing ? 1 / 0.26 : 1 / 0.45
    }
    const img = ready(frame.url)
    if (img) show(img); else loadImage(frame.url).then(show, () => {})
    return () => { dead = true }
  }, [frame?.url, feed])

  useEffect(() => {
    const el = canvas.current, ctx = el.getContext('2d')
    let raf, last = performance.now(), w, h, cx, cy, R

    const size = () => {
      const dpr = Math.min(devicePixelRatio, 2)
      w = el.clientWidth; h = el.clientHeight
      el.width = w * dpr; el.height = h * dpr
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.imageSmoothingQuality = 'high'
      // Same place and size as the globe in Observe
      const small = w < 820
      R = Math.min(small ? 0.4 : 0.685, 0.8 * (w / h)) * h / 2
      cx = w / 2; cy = h * (0.5 - (small ? 0.17 - notch() / 2 / h : 0.035))
    }
    const paint = ({ img, feed: f }, alpha) => {
      if (alpha <= 0) return
      const [dx, dy, dr] = f.disc, s = (R * view.zoom) / dr // on-screen width of the whole picture
      const ox = cx + view.x, oy = cy + view.y
      ctx.save()
      ctx.globalAlpha = alpha
      ctx.beginPath(); ctx.arc(ox, oy, R * view.zoom * f.crop, 0, Math.PI * 2); ctx.clip()
      const floor = f.floor && oy + (f.floor - dy) * s
      if (f.floor) { ctx.beginPath(); ctx.rect(0, 0, w, floor); ctx.clip() }
      ctx.drawImage(img, ox - dx * s, oy - dy * s, s, s * (img.naturalHeight / img.naturalWidth))
      if (f.floor) { // ease into the caption strip instead of ending on a hard edge
        const g = ctx.createLinearGradient(0, floor - s * 0.05, 0, floor)
        g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, '#000')
        ctx.fillStyle = g; ctx.fillRect(0, floor - s * 0.05, w, s * 0.05 + 1)
      }
      ctx.restore()
    }
    const limit = () => {
      const m = R * Math.max(0, view.zoom - 0.6) * (view.zoom > 1.001 ? 1 : 0)
      view.x = clamp(view.x, -m, m); view.y = clamp(view.y, -m, m)
    }
    const loop = (now) => {
      raf = requestAnimationFrame(loop)
      const dt = Math.min((now - last) / 1000, 0.1); last = now
      const z = view.zoom + (view.tZoom - view.zoom) * (reduced() ? 1 : 1 - Math.exp(-dt * 12))
      if (Math.abs(z - view.zoom) > 1e-5) { const k = z / view.zoom; view.x *= k; view.y *= k; view.zoom = z }
      if (view.tZoom === 1 && !drag.size) { const k = Math.exp(-dt * 9); view.x *= k; view.y *= k }
      limit()
      view.fade = Math.min(1, view.fade + dt * (view.speed || 2))
      ctx.clearRect(0, 0, w, h)
      const same = view.from && view.shown && view.from.feed === view.shown.feed
      if (view.from && view.fade < 1) paint(view.from, same ? 1 : 1 - view.fade)
      if (view.shown) paint(view.shown, view.fade)
    }

    const drag = new Map()
    let pinch = 0
    const zoomAt = (x, y, f) => {
      const z = clamp(view.zoom * f, 1, MAX_ZOOM), k = z / view.zoom
      view.x = (x - cx) - (x - cx - view.x) * k; view.y = (y - cy) - (y - cy - view.y) * k
      view.zoom = view.tZoom = z
    }
    const down = (e) => { drag.set(e.pointerId, [e.clientX, e.clientY]); el.setPointerCapture(e.pointerId); pinch = 0; el.classList.add('dragging') }
    const move = (e) => {
      const p = drag.get(e.pointerId)
      if (!p) return
      drag.set(e.pointerId, [e.clientX, e.clientY])
      if (drag.size === 2) {
        const [a, b] = [...drag.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1])
        if (pinch) zoomAt((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, d / pinch)
        pinch = d
      } else { view.x += e.clientX - p[0]; view.y += e.clientY - p[1] }
    }
    const up = (e) => { drag.delete(e.pointerId); pinch = 0; if (!drag.size) el.classList.remove('dragging') }
    const wheel = (e) => {
      e.preventDefault()
      const px = clamp(e.deltaY * (e.deltaMode === 1 ? 16 : 1), -120, 120)
      zoomAt(e.clientX, e.clientY, Math.exp(-px * (e.ctrlKey ? 0.01 : 0.0016)))
    }
    const on = [['pointerdown', down], ['pointermove', move], ['pointerup', up], ['pointercancel', up]]
    on.forEach(([n, f]) => el.addEventListener(n, f))
    el.addEventListener('wheel', wheel, { passive: false })
    const watch = new ResizeObserver(size); watch.observe(el)
    size(); raf = requestAnimationFrame(loop)
    return () => { cancelAnimationFrame(raf); watch.disconnect(); el.removeEventListener('wheel', wheel); on.forEach(([n, f]) => el.removeEventListener(n, f)) }
  }, [])

  return (
    <div className="stage live">
      <canvas ref={canvas} role="img" aria-label={frame ? `${feed.title}, photographed ${fmtFull.format(frame.t)}` : feed.title} />
      {status === 'loading' && <p className="note" role="status">Loading the latest image</p>}
      {status === 'error' && (
        <div className="note" role="alert"><p>{feed.satellite} images are not responding.</p><button className="quiet" onClick={live.retry}>Try again</button></div>
      )}
    </div>
  )
}

export function LiveUI({ live, onObserve }) {
  const { feed, frames, index, playing } = live
  const frame = frames[index], n = frames.length, newest = index === n - 1
  const at = n > 1 ? (index / (n - 1)) * 100 : 100
  const back = frame ? Math.round((frames[n - 1].t - frame.t) / 36e5) : 0
  const label = !frame ? '' : newest ? 'Latest' : `−${back}h`

  return (
    <>
      <nav className="bodies feeds" aria-label="Choose a live view">
        {FEEDS.map((f) => (
          <button key={f.id} aria-current={f.id === feed.id || undefined} onClick={() => live.select(f.id)}>
            <img src={`${import.meta.env.BASE_URL}thumbs/live-${f.id}.webp`} width="30" height="30" alt="" />{f.name}
          </button>
        ))}
      </nav>

      <section className="title" aria-live="polite"><h2>{feed.title}</h2><p>{feed.subtitle}</p></section>

      <aside className="panel" aria-label="Photograph">
        <div className="heading">
          <h3>Photograph</h3>
          <p>{frame ? `Taken ${ago(Date.now() - frame.t)}` : 'Real satellite image'}</p>
        </div>
        <dl>
          <div><dt>Taken</dt><dd>{frame ? fmtTime.format(frame.t) : '–'}</dd></div>
          <div><dt>Satellite</dt><dd>{feed.satellite}</dd></div>
        </dl>
        <div className="actions">
          <button className="cta" onClick={() => onObserve(feed.body)}>Observe in 3D</button>
          {frame && <a className="quiet" href={frame.full || frame.url} target="_blank" rel="noreferrer">Open original<i className="sr">, opens a new tab</i></a>}
        </div>
        <p className="credit">{feed.credit}<br />New image every {feed.every}</p>
      </aside>

      <div className="controls">
        <div className="set">
          <button className="box" aria-label="Reset view" title="Reset view" onClick={live.reset}>{ICONS.planet}</button>
          <span className="gap" />
          <button className="box" aria-label="Zoom out" title="Zoom out" onClick={() => live.zoom(1 / 1.4)}>{ICONS.minus}</button>
          <button className="box" aria-label="Zoom in" title="Zoom in" onClick={() => live.zoom(1.4)}>{ICONS.plus}</button>
          <span className="rule" />
          <button className="box" aria-label={playing ? 'Pause time-lapse' : 'Play time-lapse'} title={playing ? 'Pause' : 'Play time-lapse'} disabled={n < 2} onClick={live.toggle}>{playing ? ICONS.pause : ICONS.play}</button>
        </div>
        <div className="time">
          <button aria-label="Earlier image" disabled={!index} onClick={() => live.setIndex(index - 1)}>{ICONS.prev}</button>
          <div className="track">
            <button className="when" style={{ left: `${at}%` }} disabled={newest || !frame} onClick={() => live.setIndex(n - 1)} title={newest ? undefined : 'Back to latest'}>{label}</button>
            <div className="ticks">{Array.from({ length: 9 }, (_, i) => <i key={i} />)}</div>
            <b style={{ left: `${at}%` }} />
            <input type="range" aria-label="Image time" aria-valuetext={frame ? fmtFull.format(frame.t) : undefined} disabled={n < 2}
              min={0} max={Math.max(1, n - 1)} value={index} onChange={(e) => live.setIndex(+e.target.value)} />
            {frame && <time dateTime={new Date(frame.t).toISOString()}>{fmtFull.format(frame.t)}</time>}
          </div>
          <button aria-label="Later image" disabled={newest || !frame} onClick={() => live.setIndex(index + 1)}>{ICONS.next}</button>
        </div>
      </div>
    </>
  )
}
