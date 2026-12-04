import { describe, expect, it } from 'bun:test'

import { ETerminalConnection } from '@dltech/atlas-ui/ai/terminal-states'

import { ETerminalOp } from '../terminal-model'
import {
  type FakeSocket,
  type Harness,
  encoded,
  harness,
  issuedTicket,
  tick,
} from './terminal-transport.fixture'

const ready = (socket: FakeSocket | undefined): void =>
  socket?.receive({ t: 'ready', sessionId: 'pod-1', terminals: [] })

const connected = async (test: Harness): Promise<FakeSocket | undefined> => {
  await tick()
  test.sockets[0]?.open()
  return test.sockets[0]
}

describe('terminal transport on the socket lane', () => {
  it('sends keystrokes straight down the socket without waiting on a write', async () => {
    let release = (): void => undefined
    const writeGate = new Promise<void>((resolve) => (release = resolve))
    const test = harness({ writeGate, ticket: async () => issuedTicket() })
    const socket = await connected(test)
    ready(socket)
    test.transport.write('t1', 'a')
    test.transport.write('t1', 'b')
    expect(test.writes).toEqual([])
    expect(socket?.sent).toEqual([
      {
        t: 'attach',
        v: 1,
        ticket: 'tt1.payload.signature',
        cursors: [{ terminalId: 't1', offset: 0 }],
      },
      { t: 'input', terminalId: 't1', data: 'a' },
      { t: 'input', terminalId: 't1', data: 'b' },
    ])
    release()
  })

  it('does not serialize two terminals behind one queue', async () => {
    const test = harness({ ticket: async () => issuedTicket() })
    const socket = await connected(test)
    ready(socket)
    test.transport.write('t1', 'a')
    test.transport.write('t2', 'b')
    expect(socket?.sent.slice(1)).toEqual([
      { t: 'input', terminalId: 't1', data: 'a' },
      { t: 'input', terminalId: 't2', data: 'b' },
    ])
  })

  it('buffers keystrokes typed while attaching and flushes them after ready', async () => {
    const test = harness({ ticket: async () => issuedTicket() })
    await tick()
    const socket = test.sockets[0]
    test.transport.write('t1', 'a')
    test.transport.write('t1', 'b')
    socket?.open()
    expect(socket?.sent).toEqual([
      {
        t: 'attach',
        v: 1,
        ticket: 'tt1.payload.signature',
        cursors: [{ terminalId: 't1', offset: 0 }],
      },
    ])
    ready(socket)
    expect(socket?.sent.slice(1)).toEqual([
      { t: 'input', terminalId: 't1', data: 'a' },
      { t: 'input', terminalId: 't1', data: 'b' },
    ])
  })

  it('mints a fresh ticket and attaches with the current cursors when it reconnects', async () => {
    const test = harness({ ticket: async () => issuedTicket() })
    const first = await connected(test)
    ready(first)
    test.transport.reconnect([{ terminalId: 't1', offset: 12 }])
    await tick()
    expect(test.tickets()).toBe(2)
    expect(test.sockets).toHaveLength(2)
    const second = test.sockets[1]
    second?.open()
    expect(second?.sent).toEqual([
      {
        t: 'attach',
        v: 1,
        ticket: 'tt1.payload.signature',
        cursors: [{ terminalId: 't1', offset: 12 }],
      },
    ])
  })

  it('lets a stale socket close without dropping its replacement', async () => {
    const test = harness({ ticket: async () => issuedTicket() })
    const first = await connected(test)
    ready(first)
    test.transport.reconnect([{ terminalId: 't1', offset: 12 }])
    await tick()
    const second = test.sockets[1]
    second?.open()
    ready(second)
    first?.shutdown()
    await tick()
    expect(test.links.at(-1)).toBe(ETerminalConnection.Connected)
    expect(test.unsubscribed()).toBe(0)
    expect(test.tickets()).toBe(2)
  })

  it('falls back to the api and stream lanes when the ticket fails', async () => {
    const test = harness({ ticket: async () => Promise.reject(new Error('tunnel down')) })
    await tick()
    expect(test.attach()).toEqual({
      sessionId: 'ses-1',
      cursors: [{ terminalId: 't1', offset: 0 }],
    })
    test.transport.write('t1', 'x')
    await tick()
    expect(test.writes).toEqual(['x'])
  })

  it('falls back to the stream lane when the attach closes before ready and stays there', async () => {
    const test = harness({ ticket: async () => issuedTicket() })
    const socket = await connected(test)
    socket?.shutdown()
    expect(test.attach()).toEqual({
      sessionId: 'ses-1',
      cursors: [{ terminalId: 't1', offset: 0 }],
    })
    expect(test.tickets()).toBe(1)

    test.transport.reconnect([{ terminalId: 't1', offset: 2 }])
    await tick()
    expect(test.tickets()).toBe(1)
    expect(test.sockets).toHaveLength(1)
  })

  it('marks connected only once the daemon answers ready', async () => {
    const test = harness({ ticket: async () => issuedTicket() })
    const socket = await connected(test)
    expect(test.links.at(-1)).toBe(ETerminalConnection.Connecting)
    ready(socket)
    expect(test.links.at(-1)).toBe(ETerminalConnection.Connected)
  })

  it('maps output, gap and read frames onto the stream callbacks', async () => {
    const test = harness({ ticket: async () => issuedTicket() })
    const socket = await connected(test)
    ready(socket)
    socket?.receive({ t: 'output', terminalId: 't1', offset: 0, data: encoded('hi') })
    expect(test.outputs).toEqual([{ terminalId: 't1', offset: 0, text: 'hi' }])

    socket?.receive({ t: 'gap', terminalId: 't1', offset: 2 })
    expect(socket?.sent.at(-1)).toEqual({ t: 'read', terminalId: 't1', offset: 2, reqId: 'r1' })
    socket?.receive({
      t: 'read',
      terminalId: 't1',
      reqId: 'r1',
      offset: 2,
      data: encoded('yo'),
      totalBytes: 4,
      exited: null,
    })
    expect(test.outputs.at(-1)).toEqual({ terminalId: 't1', offset: 2, text: 'yo' })

    const reading = test.transport.read('t1', 4)
    expect(socket?.sent.at(-1)).toEqual({ t: 'read', terminalId: 't1', offset: 4, reqId: 'r2' })
    socket?.receive({
      t: 'read',
      terminalId: 't1',
      reqId: 'r2',
      offset: 4,
      data: encoded('!'),
      totalBytes: 5,
      exited: null,
    })
    await expect(reading).resolves.toEqual({
      offset: 4,
      data: encoded('!'),
      totalBytes: 5,
      exited: null,
    })
  })

  it('marks only the lost terminal ended and keeps the other tabs connected', async () => {
    const test = harness({ ticket: async () => issuedTicket() })
    const socket = await connected(test)
    ready(socket)
    socket?.receive({ t: 'lost', terminalId: 't1' })
    expect(test.losts).toEqual(['t1'])
    expect(test.closes).toEqual([])
    expect(test.links.at(-1)).toBe(ETerminalConnection.Connected)
    expect(test.readOffsets).toEqual([0])

    socket?.receive({ t: 'output', terminalId: 't2', offset: 0, data: encoded('hi') })
    expect(test.outputs).toEqual([{ terminalId: 't2', offset: 0, text: 'hi' }])
  })

  it('settles the lost terminals pending read and leaves the other read alone', async () => {
    const test = harness({ ticket: async () => issuedTicket() })
    const socket = await connected(test)
    ready(socket)
    const reading = test.transport.read('t1', 4)
    socket?.receive({ t: 'lost', terminalId: 't1' })
    await expect(reading).rejects.toThrow('the terminal socket closed')
  })

  it('records an exit the socket reports against the terminal row', async () => {
    const test = harness({ ticket: async () => issuedTicket() })
    const socket = await connected(test)
    ready(socket)
    socket?.receive({ t: 'exit', terminalId: 't1', exitCode: 3, signal: null })
    expect(test.exited).toEqual([
      { sessionId: 'ses-1', terminalId: 't1', exitCode: 3, signal: null },
    ])
  })

  it('drops to the retry lane when the socket closes after ready', async () => {
    const test = harness({ ticket: async () => issuedTicket() })
    const socket = await connected(test)
    ready(socket)
    socket?.shutdown()
    expect(test.links.at(-1)).toBe(ETerminalConnection.Paused)
    expect(test.problems.at(-1)).toEqual({
      op: ETerminalOp.Stream,
      message: "couldn't reach the session — retrying",
    })
  })

  it('keeps the stream lane after a closed frame', async () => {
    const test = harness({ ticket: async () => issuedTicket() })
    const socket = await connected(test)
    ready(socket)
    socket?.receive({ t: 'closed', reason: 'restarted' })
    expect(test.closes.at(-1)).toBe('restarted')
    expect(test.links.at(-1)).toBe(ETerminalConnection.Connecting)
  })
})
