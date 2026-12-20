// The one purchase: the flights, paid once in the iOS app. On the web everything stays open.
import { Capacitor, registerPlugin } from '@capacitor/core'

// In development, ?app shows the app's welcome and paywall in a browser, with a pretend shop
const pretend = !!import.meta.env?.DEV && typeof location !== 'undefined' && new URLSearchParams(location.search).has('app')
const native = Capacitor.isNativePlatform()
const Shop = native ? registerPlugin('Store') : {
  status: async () => ({ owned: false, price: '€4.99' }), buy: async () => ({ state: 'owned' }), restore: async () => ({ owned: false }), drawn: async () => {}, addListener() {},
}

// The price set in App Store Connect, shown until Apple sends the one for the buyer's own country
export const store = { app: native || pretend, owned: false, price: '€4.99', priced: false, offer: false }
if (typeof window !== 'undefined') window.__store = store

export const locked = () => store.app && !store.owned
// True when the flights may start; otherwise it opens the offer
export function ask() { if (!locked()) return true; store.offer = true; return false }

const own = (yes) => { store.owned = yes; if (yes) store.offer = false }
export const look = () => Shop.status().then(({ owned, price }) => { own(owned); if (price) Object.assign(store, { price, priced: true }) }).catch(() => {})
export async function buy() { const { state } = await Shop.buy(); if (state === 'owned') own(true); return state }
export async function restore() { const r = await Shop.restore(); own(r.owned); return r }
export const drawn = () => Shop.drawn().catch(() => {})

if (store.app) {
  look()
  Shop.addListener('change', ({ owned }) => own(owned))
}
