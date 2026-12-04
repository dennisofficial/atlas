import { createHmac, timingSafeEqual } from 'node:crypto'

import { z } from 'zod'

const TICKET_PREFIX = 'tt1'
const TICKET_AUDIENCE = 'atlas-terminal'
const KEY_CONTEXT = 'atlas.terminal-ticket.v1'

export const TERMINAL_TICKET_TTL_SECONDS = 60

const payloadSchema = z.strictObject({
  aud: z.literal(TICKET_AUDIENCE),
  sessionId: z.string().min(1),
  userId: z.string().min(1),
  exp: z.number(),
})

export type TerminalTicketClaims = { sessionId: string; userId: string }

const keyOf = (daemonToken: string): Buffer =>
  createHmac('sha256', daemonToken).update(KEY_CONTEXT).digest()

const signatureOf = (args: { daemonToken: string; payloadSegment: string }): Buffer =>
  createHmac('sha256', keyOf(args.daemonToken)).update(args.payloadSegment).digest()

const parsedPayload = (segment: string): z.infer<typeof payloadSchema> | null => {
  try {
    const parsed = payloadSchema.safeParse(JSON.parse(Buffer.from(segment, 'base64url').toString()))
    return parsed.success ? parsed.data : null
  } catch {
    return null
  }
}

export const mintTerminalTicket = (args: {
  daemonToken: string
  sessionId: string
  userId: string
  ttlSeconds: number
  nowMs: number
}): { ticket: string; expiresAt: number } => {
  if (args.daemonToken.length === 0) throw new Error('a terminal ticket needs a daemon token')
  const exp = Math.floor(args.nowMs / 1000) + args.ttlSeconds
  const payloadSegment = Buffer.from(
    JSON.stringify({
      aud: TICKET_AUDIENCE,
      sessionId: args.sessionId,
      userId: args.userId,
      exp,
    }),
  ).toString('base64url')
  const signature = signatureOf({ daemonToken: args.daemonToken, payloadSegment })
  return {
    ticket: `${TICKET_PREFIX}.${payloadSegment}.${signature.toString('base64url')}`,
    expiresAt: exp * 1000,
  }
}

export const terminalTicketValid = (args: {
  daemonToken: string
  ticket: string
  nowMs: number
}): TerminalTicketClaims | null => {
  if (args.daemonToken.length === 0) return null
  const segments = args.ticket.split('.')
  const [prefix, payloadSegment, signatureSegment] = segments
  if (segments.length !== 3 || prefix !== TICKET_PREFIX) return null
  if (payloadSegment === undefined || signatureSegment === undefined) return null

  const expected = signatureOf({ daemonToken: args.daemonToken, payloadSegment })
  const offered = Buffer.from(signatureSegment, 'base64url')
  if (offered.length !== expected.length || !timingSafeEqual(offered, expected)) return null

  const payload = parsedPayload(payloadSegment)
  if (payload === null || payload.exp * 1000 <= args.nowMs) return null
  return { sessionId: payload.sessionId, userId: payload.userId }
}
