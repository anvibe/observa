import { useCallback, useEffect, useRef, useState } from 'react'
import Scene, { toView } from './Scene.jsx'
import { BODIES, indexOf, offsetLabel } from './bodies.js'
import { bodyState } from './astro.js'
import { sim, simDate, travel, zoom, resetView, setSurface, lookAt, rangeOf, moveCamera } from './sim.js'
import { chooseSound, soundOn, tune } from './sound.js'
import { wakeVoice } from './narrator.js'
import { ICONS } from './icons.jsx'
import { FEEDS } from './feeds.js'
import GroundStage, { ground, groundZoom, groundReset, exaggeration } from './Ground.jsx'
import { useTonight, TonightStage, TonightUI } from './Tonight.jsx'
import { TARGETS } from './night.js'
import { LaunchStage, LaunchUI, launchZoom, launchToggle, launchGo, walkKey } from './Launch.jsx'
import { walk, leaveWalk } from './walk.js'
import { rover } from './rover.js'
import { mission } from './mission.js'
import { Splash, Intro, Paywall, Settings, seen, setSeen } from './Welcome.jsx'
import { store } from './store.js'
import { forgetTextures } from './textures.js'
import { useLive, LiveStage, LiveUI } from './Live.jsx'

const fmtDate = new Intl.DateTimeFormat(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

const GROUND_CREDIT = {
  earth: <>Imagery: <a href="https://s2maps.eu" target="_blank" rel="noreferrer">Sentinel-2 cloudless</a> by EOX, with modified Copernicus Sentinel data 2016<br />Height: Mapzen terrain tiles</>,
  moon: 'Imagery: NASA/GSFC/Intuitive Machines. Height: NASA LOLA',
  mars: 'Imagery: NASA THEMIS and NASA/JPL/MSSS/The Murray Lab. Height: MOLA and HRSC',
  venus: 'Radar imagery and height: NASA Magellan',
}
const sunLabel = (v) => (v < -0.8 ? 'Sunrise' : v < -0.25 ? 'Morning' : v <= 0.25 ? 'Midday' : v <= 0.8 ? 'Evening' : 'Sunset')

const tabOf = () => ({ '#live': 'live', '#tonight': 'tonight', '#launch': 'launch' })[location.hash] || 'observe'

export default function App() {
  const [tab, setTab] = useState(tabOf)
  const live = useLive(tab === 'live')
  const tonight = useTonight(tab === 'tonight')
  const [bodyId, setBodyId] = useState('moon')
  const [surface, setSurfaceState] = useState(false)
  const [spot, setSpot] = useState(null)
  const [landed, setLanded] = useState(false) // terrain is on screen
  const sound = soundOn()
  const [cinema, setCinema] = useState(false)
  const [hidden, setHidden] = useState(false)
  const [error, setError] = useState(null)
  const [, tick] = useState(0)
  const [flight, setFlight] = useState('wait') // wait, ready or failed
  const ui = useRef()
  // A phone short of graphics memory restarts its graphics: the shapes return, the pictures do not. Draw the view afresh, but never in a loop
  const [life, setLife] = useState(0), resume = useRef(false)
  useEffect(() => {
    let wait, times = []
    const back = () => {
      clearTimeout(wait); wait = setTimeout(() => {
        times = [...times.filter((t) => performance.now() - t < 60000), performance.now()]; if (times.length > 3) return
        resume.current = mission.playing; forgetTextures(); setLife((n) => n + 1)
      }, 200)
    }
    addEventListener('webglcontextrestored', back, true)
    return () => { clearTimeout(wait); removeEventListener('webglcontextrestored', back, true) }
  }, [])
  const [welcome, setWelcome] = useState(() => (store.app ? 'splash' : null)) // splash, intro, offer, then nothing
  const body = BODIES[indexOf(bodyId)]

  // The render loop owns time; the interface samples it
  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 100)
    return () => clearInterval(t)
  }, [])
  const date = simDate()
  const state = bodyState(bodyId, date)

  const go = useCallback((id) => {
    if (id === sim.body) { resetView(); return }
    ground.playing = false
    travel(id); setBodyId(id); setSurfaceState(false); setSpot(null); setError(null)
    tune(BODIES[indexOf(id)].note)
  }, [])

  // The address keeps the tab, so it can be linked and the back button works
  useEffect(() => {
    const change = () => setTab(tabOf())
    addEventListener('hashchange', change)
    return () => removeEventListener('hashchange', change)
  }, [])
  const enter = (to) => { setSeen(); setWelcome(null); if (to) location.hash = to }
  const [panel, setPanel] = useState(null) // settings, or the offer opened from there
  const { owned, offer } = store, covered = !!welcome || offer || !!panel
  const fly = () => { setPanel(null); enter('launch') }, had = useRef(owned)
  useEffect(() => { if (owned && !had.current && panel === 'offer') fly(); had.current = owned }, [owned])
  useEffect(() => { if (owned && welcome === 'offer') enter('launch') }, [owned, welcome])
  const openLive = (id) => { if (live.feed.body !== id) live.select(id === 'sun' ? 'corona' : 'americas'); location.hash = 'live' }
  const openObserve = (id) => { location.hash = 'observe'; if (id !== sim.body) go(id) }

  const toggleSurface = (on) => {
    setSurfaceState(on); setSpot(null); setSurface(on)
    if (on) moveCamera({ dist: Math.min(sim.dist, sim.fit * 0.72) }, 1.8)
    else resetView()
  }
  const visit = (i) => {
    const { lat, lon } = body.landmarks[i]
    ground.playing = false; ground.light = -0.62
    setError(null); setSpot(i)
    lookAt(toView(bodyState(bodyId, simDate()).basis, lat, lon))
  }

  useEffect(() => { document.querySelector('.spots [aria-pressed=true]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }) }, [spot])
  const place = surface && spot !== null ? body.landmarks[spot] : null
  const onGround = tab === 'observe' && !!place
  const leaveGround = () => { setSpot(null); ground.playing = false }
  const toggleLight = () => { if (!ground.playing && ground.light >= 1) ground.light = -1; ground.playing = !ground.playing; tick((n) => n + 1) }
  const setLight = (v) => { ground.playing = false; ground.light = Math.max(-1, Math.min(1, v)); tick((n) => n + 1) }

  const togglePlay = useCallback(() => {
    if (!sim.playing && sim.offset >= rangeOf()) sim.offset = -rangeOf()
    sim.playing = !sim.playing
    tick((n) => n + 1)
  }, [])
  const setOffset = (ms) => {
    sim.playing = false
    const r = rangeOf()
    sim.offset = Math.abs(ms) < r * 0.012 ? 0 : Math.max(-r, Math.min(r, ms))
    tick((n) => n + 1)
  }

  // Cinematic mode: fullscreen where the browser allows it, with nothing over the picture until the next tap
  const enterCinema = () => {
    setCinema(true)
    // The iOS app already fills the screen, and asking for web fullscreen there closes the app
    if (!window.Capacitor?.isNativePlatform?.()) document.documentElement.requestFullscreen?.().catch(() => {})
  }
  const leaveCinema = useCallback(() => {
    setCinema(false)
    if (document.fullscreenElement) document.exitFullscreen()
  }, [])
  useEffect(() => {
    const change = () => { if (!document.fullscreenElement) setCinema(false) }
    document.addEventListener('fullscreenchange', change)
    return () => document.removeEventListener('fullscreenchange', change)
  }, [])
  useEffect(() => {
    sim.drift = ground.drift = cinema
    if (!cinema) { setHidden(false); return }
    setHidden(true); if (ui.current?.contains(document.activeElement)) document.activeElement.blur()
    // Moving and zooming keep the view clean. One plain tap ends it
    const fingers = new Map(); let tap = false
    const down = (e) => { tap = fingers.size === 0; fingers.set(e.pointerId, [e.clientX, e.clientY, performance.now()]) }
    const up = (e) => {
      const from = fingers.get(e.pointerId); fingers.delete(e.pointerId)
      if (e.type === 'pointercancel' || !from || Math.hypot(e.clientX - from[0], e.clientY - from[1]) > 10 || performance.now() - from[2] > 500) tap = false
      if (!tap || fingers.size) return
      e.leaving = true // the terrain must not take it as "fly there"
      // The click that follows must not press a button that has just come back
      const swallow = (c) => { c.stopPropagation(); c.preventDefault() }
      addEventListener('click', swallow, true); setTimeout(() => removeEventListener('click', swallow, true), 400)
      leaveCinema()
    }
    const events = [['pointerdown', down], ['pointerup', up], ['pointercancel', up]]
    events.forEach(([n, f]) => addEventListener(n, f, true))
    return () => events.forEach(([n, f]) => removeEventListener(n, f, true))
  }, [cinema])

  useEffect(() => {
    const key = (e) => {
      if (covered || e.metaKey || e.ctrlKey || e.altKey) return
      if (e.target.matches?.('input[type=text]')) return
      if (tab === 'launch' && walkKey(e)) { if (cinema && rover.state === 'lock') leaveCinema(); return }
      const onControl = e.target.closest?.('button, a, input')
      if (e.key === 'Escape') { if (cinema) leaveCinema(); else if (tab === 'launch') { if (walk.on) leaveWalk() } else if (tab === 'tonight') tonight.setPicking(false); else if (onGround) leaveGround(); else if (tab === 'observe' && sim.surfaceMode) toggleSurface(false) }
      else if (tab === 'tonight') {
        if (tonight.picking) return
        if (e.key === ' ' && !onControl) { e.preventDefault(); tonight.toggle() }
        else if (e.key === '+' || e.key === '=') tonight.zoom(0.8)
        else if (e.key === '-') tonight.zoom(1.25)
        else if (e.key === 'f') cinema ? leaveCinema() : enterCinema()
        else if (TARGETS[e.key - 1]) tonight.select(TARGETS[e.key - 1].id)
      }
      else if (tab === 'launch') {
        if (e.key === ' ' && !onControl) { e.preventDefault(); launchToggle() }
        else if (e.key === '+' || e.key === '=') launchZoom(0.8)
        else if (e.key === '-') launchZoom(1.25)
        else if (e.key === 'f') cinema ? leaveCinema() : enterCinema()
        else if (mission.plan && mission.phases[e.key - 1]) launchGo(mission.parts.find((x) => x.phase === mission.phases[e.key - 1].id).s)
      }
      else if (tab === 'live') {
        if (e.key === ' ' && !onControl) { e.preventDefault(); live.toggle() }
        else if (e.key === '+' || e.key === '=') live.zoom(1.4)
        else if (e.key === '-') live.zoom(1 / 1.4)
        else if (e.key === 'f') cinema ? leaveCinema() : enterCinema()
        else if (FEEDS[e.key - 1]) live.select(FEEDS[e.key - 1].id)
      }
      else if (onGround && e.key === ' ' && !onControl) { e.preventDefault(); toggleLight() }
      else if (onGround && (e.key === '+' || e.key === '=')) groundZoom(0.75)
      else if (onGround && e.key === '-') groundZoom(1.33)
      else if (e.key === ' ' && !onControl) { e.preventDefault(); togglePlay() }
      else if (e.key === '+' || e.key === '=') zoom(0.8)
      else if (e.key === '-') zoom(1.25)
      else if (e.key === 'f') cinema ? leaveCinema() : enterCinema()
      else if (BODIES[e.key - 1]) go(BODIES[e.key - 1].id)
    }
    addEventListener('keydown', key)
    return () => removeEventListener('keydown', key)
  })

  const range = body.range, isNow = sim.offset === 0 && !sim.playing
  const at = 50 + (sim.offset / range) * 50
  const credit = surface && body.surfaceCredit ? body.surfaceCredit : body.credit

  return (
    <>
      <div className="stage" data-off={tab !== 'observe'}><Scene key={life} onError={setError} paused={tab !== 'observe' || (onGround && landed)} /></div>
      {onGround && <GroundStage key={'g' + life} place={place} onReady={setLanded} onFail={(id) => { setError(id); setSpot(null) }} />}
      {tab === 'live' && <LiveStage live={live} />}
      {tab === 'tonight' && <TonightStage key={'t' + life} tonight={tonight} />}
      {tab === 'launch' && <LaunchStage key={mission.to + life} onReady={(ok) => { setFlight(ok ? 'ready' : 'wait'); if (ok && resume.current) { resume.current = false; mission.playing = true } }} onFail={() => setFlight('failed')} />}

      <div className="marks" aria-hidden="true" hidden={tab !== 'observe' || onGround}>
        {body.landmarks.map(({ name }, i) => (
          <div key={bodyId + name} onClick={() => visit(i)} ref={(n) => { sim.labels[i] = n }} className="mark"><span>{name}</span></div>
        ))}
      </div>

      <div className="ui" ref={ui} data-hidden={hidden || !!welcome} data-tab={tab} data-walk={(tab === 'launch' && walk.on) || undefined} data-bright={(tab === 'launch' && flight === 'ready' && mission.bright) || undefined} data-close={onGround || tab === 'tonight' || tab === 'launch' || (tab === 'live' ? live.view.zoom > 1.35 : sim.dist < sim.fit * 0.82)} inert={hidden || covered}>
        <div className="shade" /><div className="shade soft" />
        <header>
          <h1 className="logo">
            <svg viewBox="0 0 32 32" width="30" height="30" aria-hidden="true"><circle cx="15" cy="17" r="12.500" fill="none" stroke="currentColor" opacity=".75" /><circle cx="24.500" cy="8" r="3" fill="currentColor" /></svg>
            OBSERVA
          </h1>
          <nav className="tabs" aria-label="Sections">
            <a href="#observe" aria-current={tab === 'observe' ? 'page' : undefined}>Observe</a>
            <a href="#live" aria-current={tab === 'live' ? 'page' : undefined}>Live imagery</a>
            <a href="#tonight" aria-current={tab === 'tonight' ? 'page' : undefined}>Tonight</a>
            <a href="#launch" aria-current={tab === 'launch' ? 'page' : undefined}>Launch</a>
          </nav>
          <div className="tools">
            <button aria-label="Sound" aria-pressed={sound} title="Sound"
              onClick={() => { chooseSound(!sound, body.note); if (!sound) wakeVoice(); tick((n) => n + 1) }}>{sound ? ICONS.sound : ICONS.mute}</button>
            <button aria-label="Cinematic mode" aria-pressed={cinema} title="Cinematic mode (F)"
              onClick={cinema ? leaveCinema : enterCinema}>{ICONS.full}</button>
            {store.app && <button aria-label="Settings" title="Settings" onClick={() => { mission.playing = false; setPanel('settings') }}>{ICONS.settings}</button>}
          </div>
        </header>

        {tab === 'live' ? <LiveUI live={live} onObserve={openObserve} /> : tab === 'tonight' ? <TonightUI tonight={tonight} onObserve={openObserve} /> : tab === 'launch' ? <LaunchUI ready={flight === 'ready'} failed={flight === 'failed'} refresh={() => tick((n) => n + 1)} /> : <>
        <nav className="bodies" aria-label="Choose a body">
          {BODIES.map((b) => (
            <button key={b.id} aria-current={b.id === bodyId || undefined} onClick={() => go(b.id)}>
              <img src={`${import.meta.env.BASE_URL}thumbs/${b.id}.webp`} width="30" height="30" alt="" />{b.name}
            </button>
          ))}
        </nav>

        <section className="title" aria-live="polite">
          <h2>{place ? place.name : body.title}</h2>
          <p>{place ? (landed ? <><span className="keys">Drag to look, scroll to zoom, click to fly there</span><span className="touch">Drag to look, pinch to zoom, tap to fly there</span></> : 'Loading terrain') : body.subtitle}</p>
        </section>

        <aside className="panel" aria-label="Observation">
          <div className="heading">
            <h3>{surface ? 'Surface' : 'Observation'}</h3>
            <p>{place ? `Real terrain, height ×${exaggeration(place)}` : surface && body.landmarks.some((p) => p.id === error) ? 'That place did not load' : surface && body.landmarks.length ? 'Choose a place to land' : error === bodyId ? 'Surface map did not load' : surface && bodyId === 'venus' ? 'Radar view' : 'Simulated view'}</p>
          </div>
          {surface && body.landmarks.length > 0 ? (
            <ul className="spots" tabIndex={-1}>
              {body.landmarks.map(({ name, note }, i) => (
                <li key={name}><button aria-pressed={spot === i} onClick={() => visit(i)}><span>{name}</span><em>{note}</em></button></li>
              ))}
            </ul>
          ) : (
            <dl>{body.rows(state).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
          )}
          <div className="actions">
            <button className="cta" onClick={() => place ? leaveGround() : toggleSurface(!surface)}>{place ? 'Back to globe' : surface ? 'Back to orbit' : 'Explore surface'}</button>
            {['sun', 'earth'].includes(bodyId) ? <button className="quiet" onClick={() => openLive(bodyId)}>View imagery</button> :
            <a className="quiet" href={body.imagery} target="_blank" rel="noreferrer">View imagery<i className="sr"> on NASA’s site, opens a new tab</i></a>}
          </div>
          <p className="credit">{place ? GROUND_CREDIT[bodyId] : credit}</p>
        </aside>

        <div className="controls">
          <div className="set">
            <button className="box" aria-label="Reset view" title="Reset view" onClick={onGround ? groundReset : resetView}>{ICONS.planet}</button>
            <span className="gap" />
            <button className="box" aria-label="Zoom out" title="Zoom out" onClick={() => onGround ? groundZoom(1.33) : zoom(1.25)}>{ICONS.minus}</button>
            <button className="box" aria-label="Zoom in" title="Zoom in" onClick={() => onGround ? groundZoom(0.75) : zoom(0.8)}>{ICONS.plus}</button>
            <span className="rule" />
            {onGround ? <button className="box" aria-label={ground.playing ? 'Pause sunlight' : 'Play sunlight'} title={ground.playing ? 'Pause' : 'Move the Sun'} onClick={toggleLight}>{ground.playing ? ICONS.pause : ICONS.play}</button> :
            <button className="box" aria-label={sim.playing ? 'Pause time' : 'Play time'} title={sim.playing ? 'Pause' : 'Play'} onClick={togglePlay}>{sim.playing ? ICONS.pause : ICONS.play}</button>}
          </div>
          {onGround ? <div className="time">
            <button aria-label="Earlier light" onClick={() => setLight(ground.light - 0.25)}>{ICONS.prev}</button>
            <div className="track">
              <span className="when" style={{ left: `${50 + ground.light * 50}%` }}>{sunLabel(ground.light)}</span>
              <div className="ticks">{Array.from({ length: 9 }, (_, i) => <i key={i} />)}</div>
              <b style={{ left: `${50 + ground.light * 50}%` }} />
              <input type="range" aria-label="Sunlight" aria-valuetext={sunLabel(ground.light)} min={-100} max={100} value={Math.round(ground.light * 100)} onChange={(e) => setLight(e.target.value / 100)} />
              <time>Sunlight</time>
            </div>
            <button aria-label="Later light" onClick={() => setLight(ground.light + 0.25)}>{ICONS.next}</button>
          </div> :
          <div className="time">
            <button aria-label="Step back" onClick={() => setOffset(sim.offset - range / 8)}>{ICONS.prev}</button>
            <div className="track">
              <button className="when" style={{ left: `${at}%` }} disabled={isNow} onClick={() => setOffset(0)} title={isNow ? undefined : 'Back to now'}>{offsetLabel(sim.offset)}</button>
              <div className="ticks">{Array.from({ length: 9 }, (_, i) => <i key={i} />)}</div>
              <b style={{ left: `${at}%` }} />
              <input type="range" aria-label="Time" aria-valuetext={`${offsetLabel(sim.offset)}, ${fmtDate.format(date)}`}
                min={-1000} max={1000} value={Math.round((sim.offset / range) * 1000)} onChange={(e) => setOffset((e.target.value / 1000) * range)} />
              <time dateTime={date.toISOString()}>{fmtDate.format(date)}</time>
            </div>
            <button aria-label="Step forward" onClick={() => setOffset(sim.offset + range / 8)}>{ICONS.next}</button>
          </div>}
        </div>
        </>}
      </div>

      {cinema && <p className="hint" role="status">Tap anywhere to leave full screen</p>}
      {welcome === 'splash' && <Splash short={seen()} onDone={() => setWelcome(seen() ? null : 'intro')} />}
      {welcome === 'intro' && <Intro tonight={tonight} onDone={() => (owned ? enter('observe') : setWelcome('offer'))} />}
      {welcome === 'offer' && <Paywall onLater={() => enter('observe')} />}
      {panel === 'settings' && <Settings onOffer={() => setPanel('offer')} onIntro={() => { setPanel(null); setWelcome('intro') }} onClose={() => setPanel(null)} />}
      {panel === 'offer' && <Paywall later="Not now" onLater={() => setPanel(null)} onFly={fly} />}
      {!welcome && offer && <Paywall sheet onLater={() => { store.offer = false; tick((n) => n + 1) }} />}
    </>
  )
}
