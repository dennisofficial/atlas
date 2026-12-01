import { randomBytes, randomInt, scryptSync, timingSafeEqual } from 'node:crypto'
import type { IncomingHttpHeaders } from 'node:http'
import { BadRequestException, Inject, Injectable } from '@nestjs/common'
import { db, type Tx } from '@dltech/atlas-db'
import type { IdentityConfirmationMethods } from '@dltech/atlas-wire/web'
import { fromNodeHeaders } from 'better-auth/node'
import { IDENTITY_CONFIRMATION_EMAIL } from '../../../_core/ports/identity-confirmation'
import type { VerifiedSession } from '../../../_core/types/auth.types'
import { renderIdentityConfirmationEmail } from '../../../_lib/email/auth-emails'
import type { EmailSender } from '../../../_lib/email/email-sender'
import { FRESH_SESSION_WINDOW_MS } from '../../../_module/session/fresh-session'
import { auth } from './auth.server'

const CODE_TTL_MS = 10 * 60_000
const RESEND_COOLDOWN_MS = 60_000
const MAX_ATTEMPTS = 5
const CODE_LENGTH = 6
const HASH_ALGORITHM = 'scrypt'
const CHALLENGE_PREFIX = 'identity-confirmation:'
const PROOF_PREFIX = 'identity-confirmed:'

interface ChallengeState {
  userId: string
  email: string
  codeHash: string
  attempts: number
}

enum EConfirmationOutcome {
  Confirmed = 'confirmed',
  Missing = 'missing',
  Expired = 'expired',
  Mismatch = 'mismatch',
  Exhausted = 'exhausted',
  Wrong = 'wrong',
}

const challengeIdOf = (sessionId: string): string => `${CHALLENGE_PREFIX}${sessionId}`
const proofIdOf = (sessionId: string): string => `${PROOF_PREFIX}${sessionId}`
const proofValueOf = (auth: VerifiedSession): string => `${auth.userId}:${auth.email}`

const randomCode = (): string =>
  randomInt(0, 10 ** CODE_LENGTH)
    .toString()
    .padStart(CODE_LENGTH, '0')

const hashOf = ({ code, salt }: { code: string; salt: string }): string =>
  `${HASH_ALGORITHM}:${salt}:${scryptSync(code, salt, 32).toString('hex')}`

const codeMatches = ({ code, stored }: { code: string; stored: string }): boolean => {
  const [algorithm, salt, expected] = stored.split(':')
  if (algorithm !== HASH_ALGORITHM || salt === undefined || expected === undefined) return false
  const actual = scryptSync(code, salt, 32)
  const expectedBytes = Buffer.from(expected, 'hex')
  return expectedBytes.length === actual.length && timingSafeEqual(actual, expectedBytes)
}

const parseChallenge = (value: string): ChallengeState | null => {
  try {
    const parsed: unknown = JSON.parse(value)
    if (typeof parsed !== 'object' || parsed === null) return null
    const state = parsed as Partial<ChallengeState>
    if (
      typeof state.userId !== 'string' ||
      typeof state.email !== 'string' ||
      typeof state.codeHash !== 'string' ||
      typeof state.attempts !== 'number'
    )
      return null
    return {
      userId: state.userId,
      email: state.email,
      codeHash: state.codeHash,
      attempts: state.attempts,
    }
  } catch {
    return null
  }
}

@Injectable()
export class IdentityConfirmationService {
  constructor(@Inject(IDENTITY_CONFIRMATION_EMAIL) private readonly email: EmailSender) {}

  async methods({
    auth: session,
  }: {
    auth: VerifiedSession
  }): Promise<IdentityConfirmationMethods> {
    const user = await db.orm.public.User.first({ id: session.userId })
    const credential = await db.orm.public.Account.first({
      userId: session.userId,
      providerId: 'credential',
    })
    const email = user?.email ?? session.email
    return { password: credential !== null, emailCode: email.length > 0, email }
  }

  async sendEmailCode({ auth: session }: { auth: VerifiedSession }): Promise<void> {
    const user = await db.orm.public.User.first({ id: session.userId })
    const email = user?.email ?? session.email
    if (email.length === 0)
      throw new BadRequestException('This account has no email address to send a code to.')

    const code = randomCode()
    const salt = randomBytes(16).toString('hex')
    await this.withSessionLock({
      sessionId: session.sessionId,
      work: async (tx) => {
        const now = new Date()
        const existing = await tx.orm.public.Verification.first({
          id: challengeIdOf(session.sessionId),
        })
        if (existing !== null) this.assertCanResend({ existing, now })

        await this.email({
          to: email,
          ...renderIdentityConfirmationEmail({ code }),
        })
        await this.writeChallenge({
          tx,
          session,
          email,
          codeHash: hashOf({ code, salt }),
          now,
          previous: existing,
        })
      },
    })
  }

  async confirmWithEmailCode(args: { auth: VerifiedSession; code: string }): Promise<void> {
    const user = await db.orm.public.User.first({ id: args.auth.userId })
    const email = user?.email ?? args.auth.email
    const outcome = await this.withSessionLock({
      sessionId: args.auth.sessionId,
      work: async (tx): Promise<EConfirmationOutcome> => {
        const now = new Date()
        const row = await tx.orm.public.Verification.first({
          id: challengeIdOf(args.auth.sessionId),
        })
        if (row === null) return EConfirmationOutcome.Missing
        if (row.expiresAt.getTime() <= now.getTime()) {
          await this.deleteRow({ tx, id: row.id })
          return EConfirmationOutcome.Expired
        }
        const state = parseChallenge(row.value)
        if (state === null || state.userId !== args.auth.userId || state.email !== email) {
          await this.deleteRow({ tx, id: row.id })
          return EConfirmationOutcome.Mismatch
        }
        if (state.attempts >= MAX_ATTEMPTS) return EConfirmationOutcome.Exhausted
        if (!codeMatches({ code: args.code, stored: state.codeHash })) {
          await tx.orm.public.Verification.where({ id: row.id }).updateAndCount({
            value: JSON.stringify({ ...state, attempts: state.attempts + 1 }),
            updatedAt: now,
          })
          return EConfirmationOutcome.Wrong
        }
        await this.deleteRow({ tx, id: row.id })
        await this.writeProof({ tx, auth: args.auth, now })
        return EConfirmationOutcome.Confirmed
      },
    })
    this.throwUnlessConfirmed(outcome)
  }

  private throwUnlessConfirmed(outcome: EConfirmationOutcome): void {
    if (outcome === EConfirmationOutcome.Confirmed) return
    if (outcome === EConfirmationOutcome.Missing)
      throw new BadRequestException('Send a code before confirming.')
    if (outcome === EConfirmationOutcome.Expired)
      throw new BadRequestException('That code expired. Send a new code.')
    if (outcome === EConfirmationOutcome.Mismatch)
      throw new BadRequestException('Send a new code before confirming.')
    if (outcome === EConfirmationOutcome.Exhausted)
      throw new BadRequestException('Too many attempts. Wait for this code to expire.')
    throw new BadRequestException('That code is wrong. Try again.')
  }

  async confirmWithPassword(args: {
    auth: VerifiedSession
    password: string
    headers: IncomingHttpHeaders
  }): Promise<void> {
    const headers = fromNodeHeaders(args.headers)
    const session = await auth.api.getSession({ headers })
    if (
      session === null ||
      session.user.id !== args.auth.userId ||
      session.session.id !== args.auth.sessionId
    )
      throw new BadRequestException('Confirm from the session you are signed in with.')
    try {
      const verified = await auth.api.verifyPassword({ headers, body: { password: args.password } })
      if (verified.status !== true) throw new Error('password refused')
    } catch {
      throw new BadRequestException('That password is wrong.')
    }
    const now = new Date()
    await db.transaction(async (tx) => this.writeProof({ tx, auth: args.auth, now }))
  }

  async recentlyConfirmed(args: { auth: VerifiedSession; now?: Date }): Promise<boolean> {
    const now = args.now ?? new Date()
    const row = await db.orm.public.Verification.first({ id: proofIdOf(args.auth.sessionId) })
    if (row === null) return false
    if (row.expiresAt.getTime() <= now.getTime()) return false
    return row.value === proofValueOf(args.auth)
  }

  private assertCanResend(args: {
    existing: { createdAt: Date; expiresAt: Date; value: string }
    now: Date
  }): void {
    const state = parseChallenge(args.existing.value)
    const waitMs = args.existing.createdAt.getTime() + RESEND_COOLDOWN_MS - args.now.getTime()
    if (waitMs > 0)
      throw new BadRequestException(
        `Wait ${Math.ceil(waitMs / 1000)} seconds before sending another code.`,
      )
    if (
      state !== null &&
      state.attempts >= MAX_ATTEMPTS &&
      args.existing.expiresAt.getTime() > args.now.getTime()
    )
      throw new BadRequestException('Too many attempts. Wait for this code to expire.')
  }

  private async writeChallenge(args: {
    tx: Tx
    session: VerifiedSession
    email: string
    codeHash: string
    now: Date
    previous: { expiresAt: Date; value: string } | null
  }): Promise<void> {
    const id = challengeIdOf(args.session.sessionId)
    const value = JSON.stringify({
      userId: args.session.userId,
      email: args.email,
      codeHash: args.codeHash,
      attempts: this.carriedAttempts({ previous: args.previous, now: args.now }),
    } satisfies ChallengeState)
    const expiresAt = new Date(args.now.getTime() + CODE_TTL_MS)
    await args.tx.orm.public.Verification.upsert({
      conflictOn: { id },
      create: { id, identifier: id, value, expiresAt, createdAt: args.now, updatedAt: args.now },
      update: { identifier: id, value, expiresAt, createdAt: args.now, updatedAt: args.now },
    })
  }

  private carriedAttempts(args: {
    previous: { expiresAt: Date; value: string } | null
    now: Date
  }): number {
    if (args.previous === null || args.previous.expiresAt.getTime() <= args.now.getTime()) return 0
    return parseChallenge(args.previous.value)?.attempts ?? 0
  }

  private async writeProof(args: { tx: Tx; auth: VerifiedSession; now: Date }): Promise<void> {
    const id = proofIdOf(args.auth.sessionId)
    const expiresAt = new Date(args.now.getTime() + FRESH_SESSION_WINDOW_MS)
    await args.tx.orm.public.Verification.upsert({
      conflictOn: { id },
      create: {
        id,
        identifier: id,
        value: proofValueOf(args.auth),
        expiresAt,
        createdAt: args.now,
        updatedAt: args.now,
      },
      update: { identifier: id, value: proofValueOf(args.auth), expiresAt, updatedAt: args.now },
    })
  }

  private async deleteRow(args: { tx: Tx; id: string }): Promise<void> {
    await args.tx.orm.public.Verification.where({ id: args.id }).delete()
  }

  private async withSessionLock<T>(args: {
    sessionId: string
    work: (tx: Tx) => Promise<T>
  }): Promise<T> {
    return db.transaction(async (tx) => {
      const statement = tx.raw
        .sql`SELECT pg_advisory_xact_lock(hashtext(${`${CHALLENGE_PREFIX}${args.sessionId}`}))`
        .affectedCount()
        .build()
      await tx.execute(statement)
      return args.work(tx)
    })
  }
}
