import test from 'node:test'
import assert from 'node:assert/strict'
import { store, locked, ask, buy } from '../src/store.js'

test('the website never asks for money', () => {
  assert.equal(store.app, false); assert.equal(locked(), false); assert.equal(ask(), true); assert.equal(store.offer, false)
})
test('in the app, the flights open the offer until they are bought', async () => {
  store.app = true
  assert.equal(ask(), false); assert.equal(store.offer, true)
  assert.equal(await buy(), 'owned'); assert.equal(store.offer, false); assert.equal(ask(), true)
})
