import { describe, expect, test } from 'bun:test'

import { createBrowserControl } from '../browser-control.js'
import { SIGN_IN_BUDGET_MS, createSignInCall } from '../sign-in-actions.js'
import { CONSENT_TIMEOUT_MS } from '../sign-in-consent.js'
import { ROLLBACK_MS } from '../sign-in-rollback.js'
import { cookie, fakeCookieStore, fakeDialog, fakePanes, fakeWindow } from './sign-in-fixture.js'
import { apply, copy, fileOf, other, setup } from './sign-in-setup.js'

const CANCELLED = 'The browser action was cancelled'
const UNTOUCHED = `${CANCELLED}. Nothing was changed.`
const RESTORED = `${CANCELLED}. The cookies from before were restored.`

const TAB = 'pane:s1:t1'
const OTHER_SESSION_TAB = 'pane:s2:t9'
const tabs = [
  { id: TAB, url: 'https://stripe.com/' },
  { id: OTHER_SESSION_TAB, url: 'https://linear.app/' },
]

const stale = cookie({ name: 'stale', domain: 'stripe.com', value: 'stale' })
const old = cookie({ value: 'old' })
const before = [old, stale, other]
const signIns = fileOf([cookie()])

const sorted = (cookies) => [...cookies].sort((a, b) => a.name.localeCompare(b.name))
const never = () => new Promise(() => undefined)

const abortingOn = (command, { nth = 1 } = {}) => {
  const controller = new AbortController()
  let seen = 0
  const hook = ({ method }) => {
    if (method !== command) return
    seen += 1
    if (seen === nth) controller.abort()
  }
  return { signal: controller.signal, hook }
}

describe('a sign-in apply the caller gave up on', () => {
  test.each([
    ['before the cookies are read', 'before', 'Network.getAllCookies', UNTOUCHED],
    ['as the first cookie is removed', 'before', 'Network.deleteCookies', RESTORED],
    ['as the cookies are set', 'before', 'Network.setCookies', RESTORED],
  ])('stops %s', async (_label, phase, command, message) => {
    const { signal, hook } = abortingOn(command)
    const { run, store, panes } = setup({ cookies: before, faults: { [phase]: hook }, tabs })

    const result = await run(apply, { signIns, signal })

    expect(result).toEqual({ ok: false, message })
    expect(sorted(store.values())).toEqual(sorted(before))
    expect(panes.applied).toEqual([])
    expect(store.pages.every((page) => page.destroyed)).toBe(true)
  })

  test('stops after the last cookie check and puts the cookies back', async () => {
    const { signal, hook } = abortingOn('Network.getAllCookies', { nth: 2 })
    const { run, store, panes } = setup({ cookies: before, faults: { after: hook }, tabs })

    const result = await run(apply, { signIns, signal })

    expect(result).toEqual({ ok: false, message: RESTORED })
    expect(sorted(store.values())).toEqual(sorted(before))
    expect(panes.applied).toEqual([])
  })

  test('sends no change after the abort', async () => {
    const { signal, hook } = abortingOn('Network.getAllCookies')
    const { run, store } = setup({ cookies: before, faults: { after: hook } })

    await run(apply, { signIns, signal })

    expect(store.sent).toEqual(['Network.getAllCookies'])
  })

  test('stops while the cookie page is still loading', async () => {
    const store = fakeCookieStore(before)
    const controller = new AbortController()
    const pages = []
    const createCookiePage = (args) => {
      const page = store.createCookiePage(args)
      page.loadURL = () => {
        controller.abort()
        return never()
      }
      pages.push(page)
      return page
    }
    const call = createSignInCall({
      dialog: fakeDialog(),
      createCookiePage,
      profileOf: () => ({ id: 'default', name: 'Default' }),
      prepareProfile: () => undefined,
      panes: fakePanes(),
      windowNow: () => fakeWindow(),
      takenOver: () => undefined,
    })

    const result = await call({
      request: { sessionId: 's1', input: apply, signIns },
      signal: controller.signal,
    })

    expect(result).toEqual({ ok: false, message: UNTOUCHED })
    expect(pages.every((page) => page.destroyed)).toBe(true)
  })

  test('copies nothing when it gives up while the cookies are read', async () => {
    const { signal, hook } = abortingOn('Network.getAllCookies')
    const { run } = setup({ faults: { before: hook } })

    expect(await run(copy, { signal })).toEqual({ ok: false, message: CANCELLED })
  })

  test('says when the rollback hangs', async () => {
    const controller = new AbortController()
    const hook = ({ method }) => {
      if (method === 'Network.setCookies') controller.abort()
      if (method === 'Network.getAllCookies' && controller.signal.aborted) return never()
      return undefined
    }
    const { run } = setup({ cookies: before, faults: { before: hook }, rollbackMs: 20 })

    const result = await run(apply, { signIns, signal: controller.signal })

    expect(result.message).toBe(
      `${CANCELLED}, and the cookies from before could not all be restored. Tell the operator to check these sites.`,
    )
  })
})

describe('the time a sign-in apply may take', () => {
  test('ends a wait for a slow cookie change and puts the cookies back', async () => {
    let slowed = false
    const hook = ({ method }) => {
      if (method !== 'Network.setCookies' || slowed) return undefined
      slowed = true
      return new Promise((resolve) => setTimeout(resolve, 60))
    }
    const { run, store } = setup({ cookies: before, faults: { before: hook }, budgetMs: 20 })

    const result = await run(apply, { signIns })

    expect(result.message).toBe(
      'The Mac ran out of time for this sign-in request. The cookies from before were restored.',
    )
    expect(sorted(store.values())).toEqual(sorted(before))
  })

  test('leaves room for the consent and the rollback inside the 60 second action', () => {
    expect(CONSENT_TIMEOUT_MS).toBeLessThan(SIGN_IN_BUDGET_MS)
    expect(SIGN_IN_BUDGET_MS + ROLLBACK_MS).toBeLessThanOrEqual(55_000)
  })
})

describe('take over while a sign-in runs', () => {
  const taken = 'Browser control was taken over'

  const controlled = ({ dialog = fakeDialog(), faults } = {}) => {
    const store = fakeCookieStore(before, faults)
    const panes = fakePanes(tabs)
    const control = createBrowserControl({
      panes,
      run: async () => ({ ok: true }),
      signInsOf: ({ takenOver }) =>
        createSignInCall({
          dialog,
          createCookiePage: store.createCookiePage,
          profileOf: () => ({ id: 'default', name: 'Default' }),
          prepareProfile: () => undefined,
          panes,
          windowNow: () => fakeWindow(),
          takenOver,
        }),
    })
    const execute = () => control.execute({ sessionId: 's1', callId: 'c1', input: apply, signIns })
    return { control, execute, store, panes, dialog }
  }

  test('dismisses the question and changes nothing', async () => {
    const dialog = fakeDialog(null)
    const { control, execute, store } = controlled({ dialog })

    const pending = execute()
    expect(control.control({ id: TAB, human: true })).toEqual({ human: true })
    dialog.answers[0]?.({ response: 1 })

    expect(await pending).toEqual({ ok: false, message: taken })
    expect(dialog.asked[0].options.signal.aborted).toBe(true)
    expect(store.sent).toEqual([])
  })

  test('puts the cookies back when the changes had begun', async () => {
    let control
    const faults = {
      before: ({ method }) => {
        if (method === 'Network.setCookies') control.control({ id: TAB, human: true })
      },
    }
    const built = controlled({ faults })
    control = built.control

    const result = await built.execute()

    expect(result).toEqual({
      ok: false,
      message: `${taken}. The cookies from before were restored.`,
    })
    expect(sorted(built.store.values())).toEqual(sorted(before))
    expect(built.panes.applied).toEqual([])
  })

  test('leaves the sign-in of another session running', async () => {
    const dialog = fakeDialog(null)
    const { control, execute } = controlled({ dialog })

    const pending = execute()
    expect(control.control({ id: OTHER_SESSION_TAB, human: true })).toEqual({ human: true })
    dialog.answers[0]({ response: 1 })

    expect(await pending).toEqual({ ok: true, message: 'Applied sign-ins for stripe.com' })
  })
})
