import { createSignInCall } from '../sign-in-actions.js'
import { cookie, fakeCookieStore, fakeDialog, fakePanes, fakeWindow } from './sign-in-fixture.js'

export const NOW = Date.parse('2027-01-01T00:00:00.000Z')

export const other = cookie({ name: 'other', domain: 'linear.app' })

export const copy = { action: 'copySignIns', sites: ['Stripe.com'], path: 'signins.json' }

export const apply = { action: 'applySignIns', path: 'signins.json' }

export const fileOf = (cookies) => ({
  version: 1,
  copiedAt: '2027-01-01T00:00:00.000Z',
  profileId: 'default',
  sites: ['stripe.com'],
  cookies,
})

export const setup = ({
  cookies = [cookie(), other],
  faults,
  dialog = fakeDialog(),
  win = fakeWindow(),
  tabs = [],
  known = true,
  taken,
  consentTimeoutMs,
  budgetMs,
  rollbackMs,
} = {}) => {
  const store = fakeCookieStore(cookies, faults)
  const panes = fakePanes(tabs)
  const prepared = []
  const asked = []
  const call = createSignInCall({
    dialog,
    createCookiePage: store.createCookiePage,
    profileOf: (args) => {
      asked.push(args)
      return known ? { id: 'default', name: 'Default' } : undefined
    },
    prepareProfile: (args) => prepared.push(args),
    panes,
    windowNow: () => win,
    takenOver: () => taken,
    consentTimeoutMs,
    budgetMs,
    rollbackMs,
    now: () => NOW,
  })
  const run = (input, { signIns, signal = new AbortController().signal } = {}) =>
    call({ request: { sessionId: 's1', callId: 'c1', input, signIns }, signal })
  return { store, panes, dialog, run, prepared, asked }
}
