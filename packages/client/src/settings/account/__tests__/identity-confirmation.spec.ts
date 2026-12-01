import { describe, expect, it } from 'bun:test'

import {
  createIdentityConfirmationApi,
  EIdentityConfirmationMethod,
  type IdentityConfirmationTransport,
} from '../identity-confirmation'

const methodsAnswer = { password: true, emailCode: true, email: 'dennis@byatlas.io' }

const transportOf = (
  calls: { route: string; input?: unknown }[],
): IdentityConfirmationTransport => ({
  identityConfirmation: {
    methods: {
      query: async () => {
        calls.push({ route: 'methods' })
        return methodsAnswer
      },
    },
    sendEmailCode: {
      mutate: async () => {
        calls.push({ route: 'sendEmailCode' })
        return { sent: true }
      },
    },
    confirm: {
      mutate: async (input) => {
        calls.push({ route: 'confirm', input })
        return { confirmed: true }
      },
    },
  },
})

describe('identity confirmation transport', () => {
  it('loads the methods the server allows', async () => {
    const calls: { route: string; input?: unknown }[] = []
    const confirmation = createIdentityConfirmationApi({ api: transportOf(calls) })

    await expect(confirmation.methods()).resolves.toEqual(methodsAnswer)
    expect(calls).toEqual([{ route: 'methods' }])
  })

  it('sends the email code to the server-owned address', async () => {
    const calls: { route: string; input?: unknown }[] = []
    const confirmation = createIdentityConfirmationApi({ api: transportOf(calls) })

    await expect(confirmation.sendEmailCode()).resolves.toBeUndefined()
    expect(calls).toEqual([{ route: 'sendEmailCode' }])
  })

  it('confirms with a password without creating a signed-in session', async () => {
    const calls: { route: string; input?: unknown }[] = []
    const confirmation = createIdentityConfirmationApi({ api: transportOf(calls) })

    await expect(
      confirmation.confirm({
        method: EIdentityConfirmationMethod.Password,
        password: 'correct horse',
      }),
    ).resolves.toBeUndefined()
    expect(calls).toEqual([
      {
        route: 'confirm',
        input: { method: EIdentityConfirmationMethod.Password, password: 'correct horse' },
      },
    ])
  })

  it('confirms with an email code', async () => {
    const calls: { route: string; input?: unknown }[] = []
    const confirmation = createIdentityConfirmationApi({ api: transportOf(calls) })

    await confirmation.confirm({ method: EIdentityConfirmationMethod.EmailCode, code: '123456' })
    expect(calls).toEqual([
      {
        route: 'confirm',
        input: { method: EIdentityConfirmationMethod.EmailCode, code: '123456' },
      },
    ])
  })

  it('keeps the wire values of the confirmation methods', () => {
    expect(String(EIdentityConfirmationMethod.Password)).toBe('password')
    expect(String(EIdentityConfirmationMethod.EmailCode)).toBe('email-code')
  })

  it('reports a rejected confirmation to the caller', async () => {
    const confirmation = createIdentityConfirmationApi({
      api: {
        identityConfirmation: {
          methods: { query: async () => methodsAnswer },
          sendEmailCode: { mutate: async () => ({ sent: true }) },
          confirm: {
            mutate: async () => {
              throw new Error('That password is not correct')
            },
          },
        },
      },
    })

    await expect(
      confirmation.confirm({ method: EIdentityConfirmationMethod.Password, password: 'wrong' }),
    ).rejects.toThrow('That password is not correct')
  })
})
