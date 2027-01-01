import { describe, expect, test } from 'bun:test'

import { createBrowserControl } from '../browser-control.js'
import { createSignInCall } from '../sign-in-actions.js'
import { SECRET, cookie, fakeDialog, fakePanes, fakeWindow } from './sign-in-fixture.js'
import { apply, copy, fileOf, other, setup } from './sign-in-setup.js'

const OTHER_PROFILE = '0f8fad5b-d9cb-469f-a165-70867728950e'

describe('copying sign-ins', () => {
  test('returns only the cookies of the chosen sites', async () => {
    const { run, store, prepared } = setup()

    const result = await run(copy)

    expect(result).toEqual({
      ok: true,
      message: 'Copied sign-ins for stripe.com',
      signIns: fileOf([cookie()]),
    })
    expect(prepared).toEqual([{ profileId: 'default', partition: 'persist:spike' }])
    expect(store.pages.map((page) => [page.url, page.destroyed])).toEqual([['about:blank', true]])
  })

  test('looks the profile up with the profile of a live tab of the session', async () => {
    const tabs = [{ id: 'pane:s1:t1', url: 'https://a.com/', profileId: OTHER_PROFILE }]
    const { run, asked } = setup({ tabs })

    await run(copy)

    expect(asked).toEqual([{ sessionId: 's1', liveProfileId: OTHER_PROFILE }])
  })

  test.each([[['com']], [['co.uk']], [['127.0.0.1']], [[]]])(
    'refuses the sites %p without asking',
    async (sites) => {
      const { run, dialog } = setup()

      const result = await run({ ...copy, sites })

      expect(result.message).toContain('not a public suffix or an IP address')
      expect(dialog.asked).toHaveLength(0)
    },
  )

  test('fails without asking when the profile is unknown', async () => {
    const { run, dialog } = setup({ known: false })

    const result = await run(copy)

    expect(result.message).toContain("Open this session's Browser pane once")
    expect(dialog.asked).toHaveLength(0)
  })

  test('fails without asking while the session is taken over', async () => {
    const { run, dialog } = setup({ taken: 'Browser control is taken over on this Mac' })

    const result = await run(copy)

    expect(result.message).toContain('taken over')
    expect(dialog.asked).toHaveLength(0)
  })

  test('runs one request at a time', async () => {
    const dialog = fakeDialog(null)
    const { run } = setup({ dialog })

    const first = run(copy)
    const second = await run(apply, { signIns: fileOf([cookie()]) })
    dialog.answers[0]({ response: 0 })
    await first
    const third = run(copy)
    dialog.answers[1]({ response: 0 })

    expect(second.message).toContain('already waiting')
    expect((await third).message).toContain('did not allow')
  })

  test('keeps cookie values out of a failure', async () => {
    const page = {
      loadURL: async () => undefined,
      isDestroyed: () => false,
      close: () => undefined,
      debugger: {
        attach: () => undefined,
        detach: () => undefined,
        isAttached: () => true,
        sendCommand: async () => {
          throw new Error(`failed with ${SECRET}`)
        },
      },
    }
    const call = createSignInCall({
      dialog: fakeDialog(),
      createCookiePage: () => page,
      profileOf: () => ({ id: 'default', name: 'Default' }),
      prepareProfile: () => undefined,
      panes: fakePanes(),
      windowNow: () => fakeWindow(),
      takenOver: () => undefined,
    })

    const result = await call({
      request: { sessionId: 's1', input: copy },
      signal: new AbortController().signal,
    })

    expect(result).toEqual({ ok: false, message: 'Could not read the cookies on this Mac.' })
  })
})

describe('applying sign-ins', () => {
  const tabs = [
    { id: 'pane:s1:t1', url: 'https://dashboard.stripe.com/home' },
    { id: 'pane:s2:t2', url: 'https://stripe.com/' },
    { id: 'pane:s2:t3', url: 'https://notstripe.com/' },
    { id: 'pane:s2:t4', url: 'about:blank' },
    { id: 'pane:s3:t5', url: 'https://stripe.com/', profileId: OTHER_PROFILE },
  ]

  test('replaces the cookies and reloads the tabs of that profile on those sites', async () => {
    const { run, store, panes } = setup({ cookies: [cookie({ value: 'old' }), other], tabs })

    const result = await run(apply, { signIns: fileOf([cookie()]) })

    expect(result).toEqual({ ok: true, message: 'Applied sign-ins for stripe.com' })
    expect(store.values()).toHaveLength(2)
    expect(store.values()).toEqual(expect.arrayContaining([other, cookie()]))
    expect(panes.applied).toEqual([
      { kind: 'reload', id: 'pane:s1:t1' },
      { kind: 'reload', id: 'pane:s2:t2' },
    ])
  })

  test('changes nothing when refused', async () => {
    const before = cookie({ value: 'old' })
    const { run, store, panes } = setup({ cookies: [before], dialog: fakeDialog(0), tabs })

    const result = await run(apply, { signIns: fileOf([cookie()]) })

    expect(result.message).toContain('Nothing was changed')
    expect(store.values()).toEqual([before])
    expect(panes.applied).toEqual([])
  })

  test.each([
    ['no file', undefined],
    ['another version', { ...fileOf([]), version: 2 }],
    ['a public suffix', { ...fileOf([]), sites: ['com'] }],
    ['a cookie outside the sites', fileOf([cookie({ domain: 'linear.app' })])],
    ['a cookie for the whole suffix', fileOf([cookie({ domain: '.com' })])],
    ['a cookie with no value', fileOf([{ name: 'a', domain: 'stripe.com', path: '/' }])],
  ])('refuses %s without asking', async (_label, signIns) => {
    const { run, dialog } = setup()

    const result = await run(apply, { signIns })

    expect(result).toEqual({ ok: false, message: 'That is not a sign-in file this Mac can apply' })
    expect(dialog.asked).toHaveLength(0)
  })

  test('reports a failure part way with the old cookies back and no reload', async () => {
    const before = cookie({ value: 'old' })
    const { run, store, panes } = setup({
      cookies: [before],
      faults: { reject: (cookies) => cookies.some((c) => c.value === SECRET) },
      tabs,
    })

    const result = await run(apply, { signIns: fileOf([cookie()]) })

    expect(result).toEqual({
      ok: false,
      message: 'Could not apply the sign-ins on this Mac. The cookies from before were restored.',
    })
    expect(store.values()).toEqual([before])
    expect(panes.applied).toEqual([])
  })
})

describe('the browser control', () => {
  const control = (signInsOf) =>
    createBrowserControl({ panes: fakePanes(), run: async () => ({ ok: true }), signInsOf })

  const request = { sessionId: 's1', callId: 'c1', input: copy }

  test('runs a sign-in action without a tab', async () => {
    const seen = []
    const { execute } = control(() => async (args) => {
      seen.push(args.request.input.action)
      return { ok: true, message: 'Copied' }
    })

    expect(await execute(request)).toEqual({ ok: true, message: 'Copied' })
    expect(seen).toEqual(['copySignIns'])
  })

  test('says a build without the host cannot', async () => {
    expect(await control().execute(request)).toEqual({
      ok: false,
      message: 'This Atlas build cannot copy sign-ins',
    })
  })
})
