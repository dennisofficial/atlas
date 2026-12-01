import { db } from '@dltech/atlas-db'
import { seedUser, useTestDatabase } from '@dltech/atlas-db/testing'
import { BadRequestException } from '@nestjs/common'
import { beforeEach, describe, expect, it } from 'bun:test'
import type { IEmailMessage } from '../../../_lib/email/email-sender'
import { IdentityConfirmationService } from './identity-confirmation.service'

const USER = 'user-a'
const SESSION = 'ses-a'
const EMAIL = 'user-a@test.local'
const authOf = (overrides: Partial<{ userId: string; sessionId: string; email: string }> = {}) => ({
  userId: USER,
  sessionId: SESSION,
  email: EMAIL,
  ...overrides,
})
const challengeRow = () =>
  db.orm.public.Verification.first({ id: `identity-confirmation:${SESSION}` })
const proofRow = () => db.orm.public.Verification.first({ id: `identity-confirmed:${SESSION}` })

const codeFrom = (message: IEmailMessage): string => {
  const code = message.text.split('\n').find((line) => /^\d{6}$/.test(line))
  if (code === undefined) throw new Error('no code in email')
  return code
}

describe('IdentityConfirmationService', () => {
  useTestDatabase()
  const sent: IEmailMessage[] = []
  let failSend = false
  const service = new IdentityConfirmationService(async (message) => {
    if (failSend) throw new Error('smtp down')
    sent.push(message)
    return { id: `mail-${sent.length}` }
  })

  const sendCode = async (): Promise<string> => {
    await service.sendEmailCode({ auth: authOf() })
    const message = sent.at(-1)
    if (message === undefined) throw new Error('nothing sent')
    return codeFrom(message)
  }

  const guessWrong = async (times: number): Promise<void> => {
    for (let attempt = 0; attempt < times; attempt += 1)
      await expect(
        service.confirmWithEmailCode({ auth: authOf(), code: '000000' }),
      ).rejects.toThrow('wrong')
  }

  const endResendCooldown = async (): Promise<void> => {
    await db.orm.public.Verification.where({
      id: `identity-confirmation:${SESSION}`,
    }).updateAndCount({ createdAt: new Date(Date.now() - 61_000) })
  }

  beforeEach(async () => {
    sent.length = 0
    failSend = false
    await seedUser({ db, id: USER })
  })

  it('offers an email code to a provider-only account and no password option', async () => {
    const methods = await service.methods({ auth: authOf() })

    expect(methods).toEqual({ password: false, emailCode: true, email: EMAIL })
  })

  it('offers password when the account holds a credential', async () => {
    await db.orm.public.Account.create({
      id: 'acct-a',
      accountId: USER,
      providerId: 'credential',
      userId: USER,
    })

    expect((await service.methods({ auth: authOf() })).password).toBe(true)
  })

  it('emails a six-digit code to the account address and stores only a salted hash', async () => {
    const code = await sendCode()

    expect(sent).toHaveLength(1)
    expect(sent[0]?.to).toBe(EMAIL)
    expect(sent[0]?.text).toContain('ten minutes')
    const row = await challengeRow()
    expect(row?.value).not.toContain(code)
    expect(row?.value).toContain('scrypt:')
  })

  it('confirms the session with the emailed code and records a sixty-minute proof', async () => {
    const code = await sendCode()

    await service.confirmWithEmailCode({ auth: authOf(), code })

    expect(await service.recentlyConfirmed({ auth: authOf() })).toBe(true)
    expect(await challengeRow()).toBeNull()
    const proof = await proofRow()
    expect(proof?.expiresAt.getTime()).toBeGreaterThan(Date.now() + 59 * 60_000)
  })

  it('refuses the code for a different session and leaves no proof', async () => {
    const code = await sendCode()

    await expect(
      service.confirmWithEmailCode({ auth: authOf({ sessionId: 'ses-b' }), code }),
    ).rejects.toThrow(BadRequestException)
    expect(await service.recentlyConfirmed({ auth: authOf({ sessionId: 'ses-b' }) })).toBe(false)
  })

  it('refuses the code after the account email changed', async () => {
    const code = await sendCode()
    await db.orm.public.User.where({ id: USER }).updateAndCount({ email: 'new@test.local' })

    await expect(service.confirmWithEmailCode({ auth: authOf(), code })).rejects.toThrow(
      BadRequestException,
    )
    expect(await challengeRow()).toBeNull()
  })

  it('refuses an expired code and clears it', async () => {
    const code = await sendCode()
    await db.orm.public.Verification.where({
      id: `identity-confirmation:${SESSION}`,
    }).updateAndCount({
      expiresAt: new Date(Date.now() - 1_000),
    })

    await expect(service.confirmWithEmailCode({ auth: authOf(), code })).rejects.toThrow('expired')
    expect(await challengeRow()).toBeNull()
  })

  it('consumes a code once', async () => {
    const code = await sendCode()
    await service.confirmWithEmailCode({ auth: authOf(), code })

    await expect(service.confirmWithEmailCode({ auth: authOf(), code })).rejects.toThrow(
      'Send a code',
    )
  })

  it('counts five wrong attempts and refuses the right code until it expires', async () => {
    const code = await sendCode()
    for (let attempt = 0; attempt < 5; attempt += 1)
      await expect(
        service.confirmWithEmailCode({ auth: authOf(), code: '000000' }),
      ).rejects.toThrow('wrong')

    await expect(service.confirmWithEmailCode({ auth: authOf(), code })).rejects.toThrow(
      'Too many attempts',
    )
  })

  it('does not let a resend reset an exhausted attempt budget before expiry', async () => {
    await sendCode()
    await guessWrong(5)
    await endResendCooldown()

    await expect(service.sendEmailCode({ auth: authOf() })).rejects.toThrow('Too many attempts')
  })

  it('keeps the attempt budget across a resend until the challenge expires', async () => {
    await sendCode()
    await guessWrong(4)
    await endResendCooldown()

    const code = await sendCode()
    await expect(service.confirmWithEmailCode({ auth: authOf(), code: '000000' })).rejects.toThrow(
      'wrong',
    )

    await expect(service.confirmWithEmailCode({ auth: authOf(), code })).rejects.toThrow(
      'Too many attempts',
    )
    expect(await service.recentlyConfirmed({ auth: authOf() })).toBe(false)
    await endResendCooldown()
    await expect(service.sendEmailCode({ auth: authOf() })).rejects.toThrow('Too many attempts')
  })

  it('resets the attempt budget once the challenge expires', async () => {
    await sendCode()
    await guessWrong(5)
    await db.orm.public.Verification.where({
      id: `identity-confirmation:${SESSION}`,
    }).updateAndCount({
      expiresAt: new Date(Date.now() - 1_000),
      createdAt: new Date(Date.now() - 61_000),
    })

    const code = await sendCode()
    await service.confirmWithEmailCode({ auth: authOf(), code })

    expect(await service.recentlyConfirmed({ auth: authOf() })).toBe(true)
  })

  it('refuses a resend inside the cooldown', async () => {
    await sendCode()

    await expect(service.sendEmailCode({ auth: authOf() })).rejects.toThrow('Wait')
  })

  it('serialises concurrent wrong guesses so every attempt counts', async () => {
    await sendCode()

    const results = await Promise.allSettled([
      service.confirmWithEmailCode({ auth: authOf(), code: '111111' }),
      service.confirmWithEmailCode({ auth: authOf(), code: '222222' }),
      service.confirmWithEmailCode({ auth: authOf(), code: '333333' }),
    ])
    const row = await challengeRow()
    const state = JSON.parse(row?.value ?? '{}') as { attempts?: number }

    expect(results.every((result) => result.status === 'rejected')).toBe(true)
    expect(state.attempts).toBe(3)
  })

  it('lets exactly one concurrent confirmation consume the code', async () => {
    const code = await sendCode()

    const results = await Promise.allSettled([
      service.confirmWithEmailCode({ auth: authOf(), code }),
      service.confirmWithEmailCode({ auth: authOf(), code }),
    ])

    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1)
    expect(await service.recentlyConfirmed({ auth: authOf() })).toBe(true)
  })

  it('leaves no cooldown behind when the mail send fails', async () => {
    failSend = true
    await expect(service.sendEmailCode({ auth: authOf() })).rejects.toThrow('smtp down')
    expect(await challengeRow()).toBeNull()

    failSend = false
    const code = await sendCode()
    await service.confirmWithEmailCode({ auth: authOf(), code })
    expect(await service.recentlyConfirmed({ auth: authOf() })).toBe(true)
  })

  it('expires the proof after an hour and keeps it bound to one session', async () => {
    const code = await sendCode()
    await service.confirmWithEmailCode({ auth: authOf(), code })
    const proof = await proofRow()

    expect(
      await service.recentlyConfirmed({
        auth: authOf(),
        now: new Date(proof?.expiresAt.getTime() ?? 0),
      }),
    ).toBe(false)
    expect(await service.recentlyConfirmed({ auth: authOf({ sessionId: 'ses-b' }) })).toBe(false)
  })

  it('refuses a fresh session that never confirmed identity', async () => {
    expect(await service.recentlyConfirmed({ auth: authOf() })).toBe(false)
  })
})
