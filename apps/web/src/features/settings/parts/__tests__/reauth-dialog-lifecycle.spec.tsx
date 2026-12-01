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
  mount,
  observed,
  openDialog,
  submit,
  typeInto,
  type IdentityConfirmationInput,
} from './reauth-dialog-harness'

const dialog = await installReauthDialog()

beforeAll(dialog.beforeAll)
afterAll(dialog.afterAll)
beforeEach(dialog.beforeEach)
afterEach(dialog.afterEach)

describe('reveal confirmation lifecycle', () => {
  it('ignores a late success after the dialog closes', async () => {
    const pending = deferred<void>()
    const calls: IdentityConfirmationInput[] = []
    confirmation.confirm = async (input) => {
      calls.push(input)
      await pending.promise
    }
    await mount()

    await typeInto({
      element: inputNamed('reauth-password') as HTMLInputElement,
      value: 'correct horse',
    })
    await submit()
    expect(calls).toEqual([{ method: 'password', password: 'correct horse' }])

    await click(buttonNamed('Cancel'))
    expect(observed.openChanges).toEqual([false])

    pending.resolve()
    await flush()

    expect(observed.confirmedCount).toBe(0)
    expect(observed.openChanges).toEqual([false])
  })

  it('clears the typed password as soon as the dialog closes', async () => {
    await mount()
    await typeInto({
      element: inputNamed('reauth-password') as HTMLInputElement,
      value: 'correct horse',
    })

    await click(buttonNamed('Cancel'))

    expect(observed.openChanges).toEqual([false])
    expect(inputNamed('reauth-password')).toBeNull()

    await openDialog()

    expect((inputNamed('reauth-password') as HTMLInputElement).value).toBe('')
  })

  it('ignores a late success after the parent closes the dialog', async () => {
    const pending = deferred<void>()
    confirmation.confirm = async () => {
      await pending.promise
    }
    await mount()

    await typeInto({
      element: inputNamed('reauth-password') as HTMLInputElement,
      value: 'correct horse',
    })
    await submit()

    await closeDialog()
    pending.resolve()
    await flush()

    expect(observed.confirmedCount).toBe(0)
    expect(observed.openChanges).toEqual([])

    await openDialog()

    expect((inputNamed('reauth-password') as HTMLInputElement).value).toBe('')
  })
})
