import { useTestDatabase } from '@dltech/atlas-db/testing'
import { beforeAll, describe, expect, it } from 'bun:test'
import { IdentityConfirmationService } from './identity-confirmation.service'

const CREDENTIALS = {
  email: 'confirm-password@test.local',
  password: 'a-long-enough-password',
  name: 'Confirm Password',
}

describe('password confirmation against real better-auth', () => {
  const database = useTestDatabase()
  let auth: typeof import('./auth.server').auth

  beforeAll(async () => {
    ;({ auth } = await import('./auth.server'))
  })

  const signIn = async () => {
    const signedUp = await auth.api.signUpEmail({ body: CREDENTIALS })
    const headers = { authorization: `Bearer ${signedUp.token}` }
    const session = await auth.api.getSession({ headers: new Headers(headers) })
    if (session === null) throw new Error('no session for the signed-up user')
    return { userId: signedUp.user.id, sessionId: session.session.id, headers }
  }

  it('verifies the password of the current bearer session and records proof', async () => {
    const { userId, sessionId, headers } = await signIn()
    const before = await database().db.orm.public.AuthSession.where({ userId }).all()
    const service = new IdentityConfirmationService(async () => ({ id: 'mail' }))

    await service.confirmWithPassword({
      auth: { userId, sessionId, email: CREDENTIALS.email },
      password: CREDENTIALS.password,
      headers,
    })

    const after = await database().db.orm.public.AuthSession.where({ userId }).all()
    expect(after).toHaveLength(before.length)
    expect(after.map((row) => row.id)).toEqual(before.map((row) => row.id))
    expect(
      await service.recentlyConfirmed({ auth: { userId, sessionId, email: CREDENTIALS.email } }),
    ).toBe(true)
  })

  it('refuses a wrong password and records no proof', async () => {
    const { userId, sessionId, headers } = await signIn()
    const service = new IdentityConfirmationService(async () => ({ id: 'mail' }))

    await expect(
      service.confirmWithPassword({
        auth: { userId, sessionId, email: CREDENTIALS.email },
        password: 'not-the-password',
        headers,
      }),
    ).rejects.toThrow('That password is wrong.')
    expect(
      await service.recentlyConfirmed({ auth: { userId, sessionId, email: CREDENTIALS.email } }),
    ).toBe(false)
  })

  it('verifies the password of a cookie session and records proof', async () => {
    const response = await auth.api.signUpEmail({ body: CREDENTIALS, asResponse: true })
    const cookie = response.headers
      .getSetCookie()
      .map((value) => value.split(';')[0] ?? '')
      .join('; ')
    const headers = { cookie }
    const session = await auth.api.getSession({ headers: new Headers(headers) })
    if (session === null) throw new Error('no session for the cookie user')
    const service = new IdentityConfirmationService(async () => ({ id: 'mail' }))

    await service.confirmWithPassword({
      auth: { userId: session.user.id, sessionId: session.session.id, email: CREDENTIALS.email },
      password: CREDENTIALS.password,
      headers,
    })

    expect(
      await service.recentlyConfirmed({
        auth: { userId: session.user.id, sessionId: session.session.id, email: CREDENTIALS.email },
      }),
    ).toBe(true)
  })

  it('refuses a proof for a different user than the verified session', async () => {
    const { sessionId, headers } = await signIn()
    const service = new IdentityConfirmationService(async () => ({ id: 'mail' }))

    await expect(
      service.confirmWithPassword({
        auth: { userId: 'someone-else', sessionId, email: CREDENTIALS.email },
        password: CREDENTIALS.password,
        headers,
      }),
    ).rejects.toThrow('Confirm from the session you are signed in with.')
  })

  it('refuses a proof bound to a session other than the one that verified', async () => {
    const { userId, headers } = await signIn()
    const service = new IdentityConfirmationService(async () => ({ id: 'mail' }))

    await expect(
      service.confirmWithPassword({
        auth: { userId, sessionId: 'ses-other', email: CREDENTIALS.email },
        password: CREDENTIALS.password,
        headers,
      }),
    ).rejects.toThrow('Confirm from the session you are signed in with.')
  })
})
