import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'bun:test'

import {
  buttonNamed,
  click,
  closeDialog,
  confirmation,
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

describe('reveal confirmation submit', () => {
  it('confirms with the password without a new sign-in or navigation', async () => {
    const calls: IdentityConfirmationInput[] = []
    confirmation.confirm = async (input) => {
      calls.push(input)
    }
    await mount()

    await typeInto({
      element: inputNamed('reauth-password') as HTMLInputElement,
      value: 'correct horse',
    })
    await submit()

    expect(calls).toEqual([{ method: 'password', password: 'correct horse' }])
    expect(observed.confirmedCount).toBe(1)
    expect(observed.openChanges).toEqual([false])
    expect(window.location.href).toBe('https://byatlas.io/settings/secrets')
  })

  it('keeps the dialog open and shows the error when the password is wrong', async () => {
    confirmation.confirm = async () => {
      throw new Error('That password is not correct')
    }
    await mount()

    await typeInto({ element: inputNamed('reauth-password') as HTMLInputElement, value: 'wrong' })
    await submit()

    expect(observed.confirmedCount).toBe(0)
    expect(observed.openChanges).toEqual([])
    expect(document.querySelector('[role=alert]')?.textContent).toBe('That password is not correct')
    expect(inputNamed('reauth-password')).not.toBeNull()
  })

  it('sends a code and confirms with it', async () => {
    let sendCalls = 0
    const calls: IdentityConfirmationInput[] = []
    confirmation.methods = async () => ({
      password: false,
      emailCode: true,
      email: 'dennis@byatlas.io',
    })
    confirmation.sendEmailCode = async () => {
      sendCalls += 1
    }
    confirmation.confirm = async (input) => {
      calls.push(input)
    }
    await mount()

    await click(buttonNamed('Send code'))

    const codeInput = inputNamed('reauth-code') as HTMLInputElement
    expect(sendCalls).toBe(1)
    expect(codeInput).not.toBeNull()
    expect(codeInput.getAttribute('autocomplete')).toBe('one-time-code')
    expect(codeInput.getAttribute('inputmode')).toBe('numeric')

    await typeInto({ element: codeInput, value: '123456' })
    await submit()

    expect(calls).toEqual([{ method: 'email-code', code: '123456' }])
    expect(observed.confirmedCount).toBe(1)
    expect(observed.openChanges).toEqual([false])
  })

  it('keeps the dialog open and shows the error when the code is wrong', async () => {
    confirmation.methods = async () => ({
      password: false,
      emailCode: true,
      email: 'dennis@byatlas.io',
    })
    confirmation.confirm = async () => {
      throw new Error('That code is not valid')
    }
    await mount()

    await click(buttonNamed('Send code'))
    await typeInto({ element: inputNamed('reauth-code') as HTMLInputElement, value: '000000' })
    await submit()

    expect(observed.confirmedCount).toBe(0)
    expect(document.querySelector('[role=alert]')?.textContent).toBe('That code is not valid')
    expect(inputNamed('reauth-code')).not.toBeNull()
  })

  it('ties the failure to the password field and drops it on reopen', async () => {
    confirmation.confirm = async () => {
      throw new Error('That password is not correct')
    }
    await mount()

    await typeInto({ element: inputNamed('reauth-password') as HTMLInputElement, value: 'wrong' })
    await submit()

    const input = inputNamed('reauth-password') as HTMLInputElement
    const describedBy = input.getAttribute('aria-describedby')

    expect(input.getAttribute('aria-invalid')).toBe('true')
    expect(describedBy).not.toBeNull()
    expect(document.getElementById(describedBy ?? '')?.textContent).toBe(
      'That password is not correct',
    )

    await closeDialog()
    await openDialog()

    expect(inputNamed('reauth-password')?.getAttribute('aria-invalid')).toBeNull()
    expect(document.querySelector('[role=alert]')).toBeNull()
  })

  it('drops the password when switching to the email code', async () => {
    await mount()

    await typeInto({
      element: inputNamed('reauth-password') as HTMLInputElement,
      value: 'correct horse',
    })
    await click(buttonNamed('Use email code instead'))
    await click(buttonNamed('Use password instead'))

    expect((inputNamed('reauth-password') as HTMLInputElement).value).toBe('')
  })
})
