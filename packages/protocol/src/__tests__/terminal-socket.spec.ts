import { describe, expect, it } from 'bun:test'

import {
  TERMINAL_SOCKET_CLOSE,
  terminalSocketClientFrameSchema,
  terminalSocketServerFrameSchema,
  type TerminalSocketClientFrame,
  type TerminalSocketServerFrame,
} from '../terminal-socket'

const exited = { exitCode: 0, signal: null }

const clientFrames: TerminalSocketClientFrame[] = [
  {
    t: 'attach',
    v: 1,
    ticket: 'tt1.payload.signature',
    cursors: [{ terminalId: 'term-1', offset: 0 }],
  },
  { t: 'input', terminalId: 'term-1', data: 'ls\r' },
  { t: 'resize', terminalId: 'term-1', cols: 120, rows: 40 },
  { t: 'read', terminalId: 'term-1', offset: 12, reqId: 'r1' },
  { t: 'ping' },
]

const serverFrames: TerminalSocketServerFrame[] = [
  {
    t: 'ready',
    sessionId: 'pod-session-1',
    terminals: [{ terminalId: 'term-1', offset: 0, totalBytes: 4, exited: null }],
  },
  { t: 'output', terminalId: 'term-1', offset: 4, data: 'aGk=' },
  { t: 'exit', terminalId: 'term-1', ...exited },
  {
    t: 'read',
    terminalId: 'term-1',
    reqId: 'r1',
    offset: 0,
    data: 'aGk=',
    totalBytes: 4,
    exited,
  },
  { t: 'lost', terminalId: 'term-1' },
  { t: 'gap', terminalId: 'term-1', offset: 4 },
  { t: 'closed', reason: 'restarted' },
  { t: 'pong', now: 1_765_000_000_000 },
]

describe('terminal socket frames', () => {
  it('parses every client frame', () => {
    for (const frame of clientFrames) {
      expect(terminalSocketClientFrameSchema.parse(frame)).toEqual(frame)
    }
  })

  it('parses every server frame', () => {
    for (const frame of serverFrames) {
      expect(terminalSocketServerFrameSchema.parse(frame)).toEqual(frame)
    }
  })

  it('rejects an unknown frame type in either direction', () => {
    expect(
      terminalSocketClientFrameSchema.safeParse({ t: 'output', terminalId: 'x' }).success,
    ).toBe(false)
    expect(terminalSocketServerFrameSchema.safeParse({ t: 'input', terminalId: 'x' }).success).toBe(
      false,
    )
  })

  it('rejects a frame that carries fields the schema does not name', () => {
    expect(terminalSocketClientFrameSchema.safeParse({ t: 'ping', extra: true }).success).toBe(
      false,
    )
    expect(
      terminalSocketServerFrameSchema.safeParse({ t: 'closed', reason: 'asleep' }).success,
    ).toBe(false)
  })

  it('rejects an attach without the version or the ticket', () => {
    expect(
      terminalSocketClientFrameSchema.safeParse({ t: 'attach', v: 1, cursors: [] }).success,
    ).toBe(false)
    expect(
      terminalSocketClientFrameSchema.safeParse({ t: 'attach', v: 2, ticket: 'x', cursors: [] })
        .success,
    ).toBe(false)
  })

  it('rejects non-base64 output data', () => {
    expect(
      terminalSocketServerFrameSchema.safeParse({
        t: 'output',
        terminalId: 'term-1',
        offset: 0,
        data: 'not base64!',
      }).success,
    ).toBe(false)
  })

  it('names the two close codes', () => {
    expect(TERMINAL_SOCKET_CLOSE).toEqual({ unauthorized: 4401, replaced: 4409 })
  })
})
