import { describe, expect, it } from 'bun:test'
import { createHmac } from 'node:crypto'

import {
  TERMINAL_TICKET_TTL_SECONDS,
  mintTerminalTicket,
  terminalTicketValid,
} from '../terminal-ticket'

const daemonToken = 'pod-a-token'
const otherDaemonToken = 'pod-b-token'
const nowMs = 1_765_000_000_000

const keyOf = (token: string): Buffer =>
  createHmac('sha256', token).update('atlas.terminal-ticket.v1').digest()

const signatureOf = (args: { daemonToken: string; payloadSegment: string }): string =>
  createHmac('sha256', keyOf(args.daemonToken)).update(args.payloadSegment).digest('base64url')

const forgedTicket = (args: { daemonToken: string; payload: unknown }): string => {
  const payloadSegment = Buffer.from(JSON.stringify(args.payload)).toString('base64url')
  return `tt1.${payloadSegment}.${signatureOf({
    daemonToken: args.daemonToken,
    payloadSegment,
  })}`
}

const minted = mintTerminalTicket({
  daemonToken,
  sessionId: 'pod-session-1',
  userId: 'user-1',
  ttlSeconds: TERMINAL_TICKET_TTL_SECONDS,
  nowMs,
})

describe('terminal tickets', () => {
  it('mints a tt1 ticket that verifies back to its claims', () => {
    expect(minted.ticket.startsWith('tt1.')).toBe(true)
    expect(minted.ticket.split('.').length).toBe(3)
    expect(minted.expiresAt).toBe(nowMs + TERMINAL_TICKET_TTL_SECONDS * 1000)
    expect(terminalTicketValid({ daemonToken, ticket: minted.ticket, nowMs })).toEqual({
      sessionId: 'pod-session-1',
      userId: 'user-1',
    })
    expect(
      terminalTicketValid({ daemonToken, ticket: minted.ticket, nowMs: minted.expiresAt - 1 }),
    ).toEqual({ sessionId: 'pod-session-1', userId: 'user-1' })
  })

  it('refuses the ticket at its expiry instant', () => {
    expect(
      terminalTicketValid({ daemonToken, ticket: minted.ticket, nowMs: minted.expiresAt }),
    ).toBeNull()
  })

  it('refuses a ticket whose payload was swapped under a valid signature', () => {
    const [, , signatureSegment] = minted.ticket.split('.')
    const payloadSegment = Buffer.from(
      JSON.stringify({
        aud: 'atlas-terminal',
        sessionId: 'someone-else',
        userId: 'user-1',
        exp: Math.floor(nowMs / 1000) + 60,
      }),
    ).toString('base64url')
    const tampered = `tt1.${payloadSegment}.${signatureSegment}`
    expect(terminalTicketValid({ daemonToken, ticket: tampered, nowMs })).toBeNull()
  })

  it("refuses another pod's ticket because the key is that pod's token", () => {
    expect(
      terminalTicketValid({ daemonToken: otherDaemonToken, ticket: minted.ticket, nowMs }),
    ).toBeNull()
    expect(terminalTicketValid({ daemonToken: '', ticket: minted.ticket, nowMs })).toBeNull()
  })

  it('refuses a correctly signed ticket for another audience', () => {
    const ticket = forgedTicket({
      daemonToken,
      payload: {
        aud: 'atlas-host',
        sessionId: 'pod-session-1',
        userId: 'user-1',
        exp: Math.floor(nowMs / 1000) + 60,
      },
    })
    expect(terminalTicketValid({ daemonToken, ticket, nowMs })).toBeNull()
  })

  it('refuses malformed tickets', () => {
    const badJsonSegment = Buffer.from('not json').toString('base64url')
    const malformed = [
      '',
      'nonsense',
      `ct1.${minted.ticket.split('.').slice(1).join('.')}`,
      `tt1.${minted.ticket.split('.')[1]}`,
      `${minted.ticket}.extra`,
      `tt1.${badJsonSegment}.${signatureOf({ daemonToken, payloadSegment: badJsonSegment })}`,
      `tt1.${minted.ticket.split('.')[1]}.${'a'}`,
    ]
    for (const ticket of malformed) {
      expect(terminalTicketValid({ daemonToken, ticket, nowMs })).toBeNull()
    }
  })

  it('minting needs a daemon token', () => {
    expect(() =>
      mintTerminalTicket({
        daemonToken: '',
        sessionId: 'pod-session-1',
        userId: 'user-1',
        ttlSeconds: TERMINAL_TICKET_TTL_SECONDS,
        nowMs,
      }),
    ).toThrow()
  })
})
