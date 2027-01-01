import { describe, expect, test } from 'bun:test'

import { CONSENT, CONSENT_TIMEOUT_MS, askSignInConsent } from '../sign-in-consent.js'
import { SECRET, cookie, fakeDialog, fakeWindow } from './sign-in-fixture.js'
import { apply, copy, fileOf, setup } from './sign-in-setup.js'

describe('sign-in consent', () => {
  test('asks with the sites, the direction and the session, and Don’t Allow as default', async () => {
    const win = fakeWindow()
    const { run, dialog } = setup({ win })

    await run(copy)

    const [{ options }] = dialog.asked
    expect(dialog.asked[0].win).toBe(win)
    expect(options).toMatchObject({
      type: 'warning',
      buttons: ["Don't Allow", 'Allow'],
      defaultId: 0,
      cancelId: 0,
      message: 'Copy your sign-ins for stripe.com to a cloud sandbox?',
    })
    expect(options.detail).toContain('Session s1')
    expect(options.detail).toContain('“Default”')
    expect(options.signal).toBeInstanceOf(AbortSignal)
    expect(JSON.stringify(options)).not.toContain(SECRET)
  })

  test('names the other direction for an apply', async () => {
    const { run, dialog } = setup()

    await run(apply, { signIns: fileOf([cookie()]) })

    const [{ options }] = dialog.asked
    expect(options.message).toBe('Replace your sign-ins for stripe.com on this Mac?')
    expect(options.detail).toContain('Session s1')
    expect(options.detail).toContain('with 1 cookie from a file')
    expect(JSON.stringify(options)).not.toContain(SECRET)
  })

  test('asks every time', async () => {
    const { run, dialog } = setup()

    await run(copy)
    await run(copy)

    expect(dialog.asked).toHaveLength(2)
  })

  test.each([
    ['refuses', { dialog: fakeDialog(0) }, 'The operator did not allow it.'],
    ['has a hidden window', { win: fakeWindow({ visible: false }) }, 'not on screen'],
    ['has a minimized window', { win: fakeWindow({ minimized: true }) }, 'not on screen'],
    ['is not answered', { dialog: fakeDialog(null), consentTimeoutMs: 5 }, 'Nobody answered'],
  ])('copies nothing when the operator %s', async (_label, options, message) => {
    const { run, store } = setup(options)

    const result = await run(copy)

    expect(result.ok).toBe(false)
    expect(result.message).toContain(message)
    expect(result.signIns).toBeUndefined()
    expect(store.pages).toHaveLength(0)
  })

  test('shows no dialog without a window on screen', async () => {
    for (const win of [fakeWindow({ visible: false }), fakeWindow({ minimized: true })]) {
      const { run, dialog } = setup({ win })
      await run(copy)
      expect(dialog.asked).toHaveLength(0)
    }
  })

  test('shows no dialog when there is no window at all', async () => {
    const dialog = fakeDialog()

    const consent = await askSignInConsent({
      dialog,
      win: undefined,
      message: 'm',
      detail: 'd',
      signal: new AbortController().signal,
    })

    expect(consent).toBe(CONSENT.Hidden)
    expect(dialog.asked).toHaveLength(0)
  })

  test('dismisses the dialog on timeout and ignores a late Allow', async () => {
    const dialog = fakeDialog(null)
    const { run, store } = setup({ dialog, consentTimeoutMs: 5 })

    const result = await run(copy)
    dialog.answers[0]({ response: 1 })
    await new Promise((resolve) => setTimeout(resolve, 5))

    expect(result.ok).toBe(false)
    expect(dialog.asked[0].options.signal.aborted).toBe(true)
    expect(store.pages).toHaveLength(0)
  })

  test('dismisses the dialog when the call is cancelled, even with an Allow', async () => {
    const dialog = fakeDialog(null)
    const { run, store } = setup({ dialog })
    const controller = new AbortController()

    const pending = run(copy, { signal: controller.signal })
    controller.abort()
    dialog.answers[0]?.({ response: 1 })

    expect(await pending).toEqual({ ok: false, message: 'The browser action was cancelled' })
    expect(dialog.asked[0].options.signal.aborted).toBe(true)
    expect(store.pages).toHaveLength(0)
  })

  test('waits 45 seconds, inside the 60 second action budget', () => {
    expect(CONSENT_TIMEOUT_MS).toBe(45_000)
  })

  test('treats a dialog that fails to open as a refusal', async () => {
    const dialog = { showMessageBox: () => Promise.reject(new Error('no display')) }

    expect((await setup({ dialog }).run(copy)).message).toContain('did not allow')
  })
})
