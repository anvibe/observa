// What the iOS app shows around the observatory: the opening, a short introduction, and the offer
import { useEffect, useRef, useState } from 'react'
import gsap from 'gsap'
import { BODIES, indexOf } from './bodies.js'
import { bodyState } from './astro.js'
import { sim, reduced, resting } from './sim.js'
import { store, buy, restore, look, drawn } from './store.js'
import { PlacePicker, whereAmI } from './Tonight.jsx'
import { ICONS } from './icons.jsx'

const SEEN = 'observa.welcome'
export const seen = () => { try { return !!localStorage.getItem(SEEN) } catch { return true } }
export const setSeen = () => { try { localStorage.setItem(SEEN, '1') } catch { /* it shows again next time */ } }
const picture = (n) => `${import.meta.env.BASE_URL}welcome/${n}.webp`

// The ring from the logo. Its dot goes round once, then the ring opens until it is the edge of the real Moon behind it.
export function Splash({ short, onDone }) {
  const box = useRef(), ring = useRef(), dot = useRef(), name = useRef()
  useEffect(() => {
    const still = reduced(), turn = short ? 1.1 : 1.9, t0 = performance.now()
    let wait, tl, spin
    requestAnimationFrame(() => requestAnimationFrame(drawn))
    if (!still) {
      const a = { r: -360 }
      spin = gsap.to(a, { r: 0, duration: turn, ease: 'power2.inOut', onUpdate: () => dot.current?.setAttribute('transform', `rotate(${a.r})`) })
      gsap.fromTo(name.current, { opacity: 0 }, { opacity: 1, duration: 0.6, delay: turn * 0.4 })
    }
    // Wait for the Moon, but never for long
    const open = () => {
      const t = (performance.now() - t0) / 1000
      if (t < (still ? 0.8 : turn + 0.35) || (!sim.shown && t < 7)) { wait = setTimeout(open, 60); return }
      const { y, r } = resting(innerWidth, innerHeight)
      tl = gsap.timeline({ onComplete: onDone })
      if (still) { tl.to(box.current, { opacity: 0, duration: 0.3 }); return }
      tl.to([name.current, dot.current], { opacity: 0, duration: 0.25 }, 0)
        .to(ring.current, { y: y - innerHeight * 0.46, scale: r / 42, duration: 1.1, ease: 'power3.inOut' }, 0)
        .to(box.current, { backgroundColor: 'rgba(0,0,0,0)', duration: 0.75, ease: 'power1.inOut' }, 0.3)
        .to(ring.current, { opacity: 0, duration: 0.4 }, 0.95)
    }
    open()
    return () => { clearTimeout(wait); tl?.kill(); spin?.kill() }
  }, [])
  return (
    <div className="splash" ref={box} role="img" aria-label="OBSERVA">
      <svg ref={ring} viewBox="-60 -60 120 120"><circle r="42" vectorEffect="non-scaling-stroke" /><g ref={dot}><circle cx="29.7" cy="-29.7" r="7.5" /></g></svg>
      <p ref={name}>OBSERVA</p>
    </div>
  )
}

const moonNow = () => { const [[, km], [, lit]] = BODIES[indexOf('moon')].rows(bodyState('moon', new Date())); return `${km} away and ${lit} lit. The light, the phase and the distance are real, minute by minute.` }
const STEPS = [
  { id: 'moon', title: 'The Moon, as it is right now', text: moonNow },
  { id: 'sky', title: 'What to look for tonight', text: () => 'See which planets are up where you are, and the best time to go outside. Your location stays on your phone.' },
  { id: 'fly', title: 'Fly there yourself', text: () => 'Lift off from Cape Canaveral, land on the Moon, step outside and plant your flag.' },
]

export function Intro({ tonight, onDone }) {
  const [at, setAt] = useState(0), [busy, setBusy] = useState(false), [city, setCity] = useState(''), here = useRef(true)
  useEffect(() => { here.current = true; return () => { here.current = false } }, [])
  const step = STEPS[at], next = () => { setCity(''); at + 1 < STEPS.length ? setAt(at + 1) : onDone() }
  const choose = (p) => { tonight.setPlace(p); next() }
  const locate = async () => {
    setBusy(true)
    const r = await whereAmI().catch((e) => ({ note: e.message }))
    if (!here.current) return
    setBusy(false); r.note ? setCity(r.note) : choose(r)
  }
  return (
    <div className="welcome" data-city={!!city || undefined}>
      {['sky', 'fly'].map((id) => <div key={id} className="scene" data-on={id === step.id}><img src={picture(id === 'sky' ? 'sky' : 'fire')} alt="" />{id === 'sky' && <span>Saturn</span>}</div>)}
      <button className="skip" onClick={onDone}>Skip</button>
      {city ? <PlacePicker note={city === 'pick' ? '' : city} onPlace={choose} onCancel={() => setCity('')} /> : (
        <section className="low" aria-label="Introduction">
          <div className="words" aria-live="polite" key={step.id}><h2>{step.title}</h2><p>{step.text()}</p></div>
          <div className="steps" role="progressbar" aria-label="Introduction" aria-valuemin={1} aria-valuemax={STEPS.length} aria-valuenow={at + 1}>{[0, 1, 2, 3].map((i) => <i key={i} style={{ left: `${(i / 3) * 100}%` }} />)}<b style={{ left: `${(at / 3) * 100}%` }} /></div>
          <div className="pair">
            {step.id === 'sky' ? <><button className="cta" disabled={busy} onClick={locate}>{busy ? 'Finding you' : 'Use my location'}</button><button className="quiet" onClick={() => setCity('pick')}>Choose a city</button></>
              : <button className="cta" onClick={next}>Continue</button>}
          </div>
        </section>
      )}
    </div>
  )
}

const TERMS = 'https://www.apple.com/legal/internet-services/itunes/dev/stdeula/', PRIVACY = 'https://anvibe.github.io/observa/privacy.html'

// What the shop is doing, and what it answered
function useShop() {
  const [busy, setBusy] = useState(''), [note, setNote] = useState('')
  useEffect(() => { if (!store.priced) look() }, [])
  const run = (name, work) => async () => {
    setBusy(name); setNote('')
    setNote((await work().catch(() => 'The App Store did not answer. Try again in a moment.')) || ''); setBusy('')
  }
  const pay = run('buy', async () => (await buy()) === 'pending' && 'Waiting for approval. The flights unlock as soon as it is approved.')
  const back = run('restore', async () => { const r = await restore(); return !r.owned && !r.cancelled && 'No earlier purchase was found for this Apple Account.' })
  return { busy, note, pay, back }
}

function Offer({ later, onLater, onFly }) {
  const { busy, note, pay, back } = useShop(), { owned } = store
  return (
    <>
      <h2 id="offer-title">Take the whole flight</h2>
      <dl>
        <div><dt>Fly and land</dt><dd>Moon and Mars</dd></div>
        <div><dt>Step outside</dt><dd>Walk, jump, plant your flag</dd></div>
        <div><dt>Every camera</dt><dd>From the cabin to the crowd</dd></div>
      </dl>
      <p>{owned ? 'All of this is yours. Thank you for supporting OBSERVA.' : 'Pay once, keep it. No subscription. Observe, Live imagery and Tonight are always free.'}</p>
      <div className="pair">
        {owned ? <button className="cta" onClick={onFly}>Go to the launch pad</button> : <button className="cta" disabled={!!busy} onClick={pay}>{busy === 'buy' ? 'One moment' : `Unlock for ${store.price}`}</button>}
        <button className="quiet" onClick={onLater}>{owned ? 'Close' : later}</button>
      </div>
      <p className="note-line" role="status">{note}</p>
      <div className="small">
        {!owned && <button disabled={!!busy} onClick={back}>{busy === 'restore' ? 'Looking' : 'Restore purchase'}</button>}
        <a href={TERMS} target="_blank" rel="noreferrer">Terms</a><a href={PRIVACY} target="_blank" rel="noreferrer">Privacy</a>
      </div>
    </>
  )
}

// After the introduction: the whole screen. Later, when someone presses Launch: a sheet over the launch pad.
export function Paywall({ sheet, later = 'Stay free', onLater, onFly }) {
  const box = useRef()
  useEffect(() => { box.current?.focus({ preventScroll: true }) }, [])
  const key = (e) => { e.stopPropagation(); if (e.key === 'Escape') onLater() }
  return (
    <div className={sheet ? 'welcome over' : 'welcome full'} onClick={sheet ? onLater : undefined}>
      {!sheet && <div className="scene" data-on="true"><img src={picture('flag')} alt="An astronaut on the Moon beside the OBSERVA flag" /></div>}
      <section className="low" ref={box} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="offer-title" onKeyDown={key} onClick={(e) => e.stopPropagation()}>
        <Offer later={sheet ? 'Not now' : later} onLater={onLater} onFly={onFly} />
      </section>
      {!sheet && <button className="shut" aria-label="Close" onClick={onLater}>{ICONS.close}</button>}
    </div>
  )
}

// Opened from the top bar: the way back to the offer, an earlier purchase and the introduction
export function Settings({ onOffer, onIntro, onClose }) {
  const box = useRef(), { busy, note, back } = useShop(), { owned, price } = store
  useEffect(() => { box.current?.focus({ preventScroll: true }) }, [])
  const key = (e) => { e.stopPropagation(); if (e.key === 'Escape') onClose() }
  return (
    <div className="welcome over" onClick={onClose}>
      <section className="low settings" ref={box} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="settings-title" onKeyDown={key} onClick={(e) => e.stopPropagation()}>
        <h2 id="settings-title">Settings</h2>
        <div className="rows">
          <button onClick={onOffer}>Moon and Mars flights<span data-on={!owned}>{owned ? 'Unlocked' : `Unlock for ${price}`}</span>{ICONS.next}</button>
          {!owned && <button disabled={!!busy} onClick={back}>Restore purchase<span>{busy ? 'Looking' : ''}</span>{ICONS.next}</button>}
          <button onClick={onIntro}>See the introduction again<span />{ICONS.next}</button>
        </div>
        <p className="note-line" role="status">{note}</p>
        <div className="small"><a href={TERMS} target="_blank" rel="noreferrer">Terms</a><a href={PRIVACY} target="_blank" rel="noreferrer">Privacy</a></div>
        <button className="shut" aria-label="Close" onClick={onClose}>{ICONS.close}</button>
      </section>
    </div>
  )
}
