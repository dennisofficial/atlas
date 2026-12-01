import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'bun:test'

import {
  buttonNamed,
  click,
  closeDialog,
  confirmation,
  deferred,
  flush,
  inputNamed,
  installReauthDialog,
  methodsDefault,
  mount,
  openDialog,
  type IdentityConfirmationMethods,
} from './reauth-dialog-harness'

const dialog = await installReauthDialog()

beforeAll(dialog.beforeAll)
afterAll(dialog.afterAll)
beforeEach(dialog.beforeEach)
afterEach(dialog.afterEach)

describe('reveal confirmation methods', () => {
  it('offers a password and an email code when the account allows both', async () => {
    await mount()

    expect(inputNamed('reauth-password')).not.toBeNull()
    expect(buttonNamed('Use email code instead')).toBeDefined()
    expect(buttonNamed('Send code')).toBeUndefined()

    await click(buttonNamed('Use email code instead'))

    expect(inputNamed('reauth-password')).toBeNull()
    expect(buttonNamed('Send code')).toBeDefined()
    expect(buttonNamed('Use password instead')).toBeDefined()
  })

  it('uses an emailed code when the account has no password', async () => {
    confirmation.methods = async () => ({
      password: false,
      emailCode: true,
      email: 'dennis@byatlas.io',
    })
    await mount()

    expect(inputNamed('reauth-password')).toBeNull()
    expect(buttonNamed('Send code')).toBeDefined()
    expect(buttonNamed('Continue with Google')).toBeUndefined()
    expect(document.body.textContent).toContain('dennis@byatlas.io')
  })

  it('reports a failed send and lets the user retry', async () => {
    let sendCalls = 0
    confirmation.methods = async () => ({
      password: false,
      emailCode: true,
      email: 'dennis@byatlas.io',
    })
    confirmation.sendEmailCode = async () => {
      sendCalls += 1
      if (sendCalls === 1) throw new Error('Could not send the code')
    }
    await mount()

    await click(buttonNamed('Send code'))

    expect(sendCalls).toBe(1)
    expect(inputNamed('reauth-code')).toBeNull()
    expect(document.querySelector('[role=alert]')?.textContent).toBe('Could not send the code')

    await click(buttonNamed('Send code'))

    expect(sendCalls).toBe(2)
    expect(inputNamed('reauth-code')).not.toBeNull()
  })

  it('shows the methods of the latest open, not a stale load', async () => {
    const loads: ReturnType<typeof deferred<IdentityConfirmationMethods>>[] = []
    confirmation.methods = () => {
      const pending = deferred<IdentityConfirmationMethods>()
      loads.push(pending)
      return pending.promise
    }
    await mount()
    expect(loads).toHaveLength(1)

    await closeDialog()
    await openDialog()
    expect(loads).toHaveLength(2)

    loads[1]?.resolve({ password: false, emailCode: true, email: 'dennis@byatlas.io' })
    await flush()
    expect(buttonNamed('Send code')).toBeDefined()

    loads[0]?.resolve(methodsDefault)
    await flush()
    expect(inputNamed('reauth-password')).toBeNull()
    expect(buttonNamed('Send code')).toBeDefined()
  })

  it('retries loading the methods after a failure', async () => {
    let loadCalls = 0
    confirmation.methods = async () => {
      loadCalls += 1
      if (loadCalls === 1) throw new Error('Could not load confirmation options')
      return methodsDefault
    }
    await mount()

    expect(document.querySelector('[role=alert]')?.textContent).toBe(
      'Could not load confirmation options',
    )

    await click(buttonNamed('Try again'))

    expect(loadCalls).toBe(2)
    expect(inputNamed('reauth-password')).not.toBeNull()
  })

  it('does not tell an account without a password to use one', async () => {
    confirmation.methods = async () => ({
      password: false,
      emailCode: true,
      email: 'dennis@byatlas.io',
    })
    await mount()

    expect(document.body.textContent).not.toContain('password')
  })
})
