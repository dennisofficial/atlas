import { describe, expect, it } from 'bun:test'

import type { TerminalStreamAttachInput, TerminalTicketOutput } from '@dltech/atlas-protocol'
import { ETerminalConnection } from '@dltech/atlas-ui/ai/terminal-states'

import { ETerminalOp, type TerminalProblem } from '../terminal-model'
import type { TerminalSocketLike } from '../terminal-socket'
import {
  createTerminalTransport,
  type TerminalApi,
  type TerminalStreamHandlers,
} from '../terminal-transport'

const encoded = (text: string): string => btoa(text)

type Failures = { open?: Error; write?: Error; resize?: Error }

type Options = Failures & {
  read?: { offset: number; data: string; totalBytes: number }
  writeGate?: Promise<void>
  ticket?: (input: { sessionId: string }) => Promise<TerminalTicketOutput>
}

const issuedTicket = (over: Partial<TerminalTicketOutput> = {}): TerminalTicketOutput => ({
  url: 'wss://47301-label.byatlas.dev',
  ticket: 'tt1.payload.signature',
  expiresAt: 1_800_000_000_000,
  sessionId: 'pod-1',
  ...over,
})

type FakeSocket = TerminalSocketLike & {
  url: string
  sent: unknown[]
  open: () => void
  receive: (frame: unknown) => void
  shutdown: () => void
}

const fakeSocketOf = (url: string): FakeSocket => {
  const listeners = {
    open: [] as (() => void)[],
    message: [] as ((data: string) => void)[],
    close: [] as (() => void)[],
  }
  const socket: FakeSocket = {
    url,
    sent: [],
    send: (data) => socket.sent.push(JSON.parse(data)),
    close: () => undefined,
    onOpen: (listener) => listeners.open.push(listener),
    onMessage: (listener) => listeners.message.push(listener),
    onClose: (listener) => listeners.close.push(listener),
    open: () => {
      for (const listener of listeners.open) listener()
    },
    receive: (frame) => {
      for (const listener of listeners.message) listener(JSON.stringify(frame))
    },
    shutdown: () => {
      for (const listener of listeners.close) listener()
    },
  }
  return socket
}

type Harness = {
  transport: ReturnType<typeof createTerminalTransport>
  send: (frame: unknown) => void
  fail: (failure: unknown) => void
  attach: () => TerminalStreamAttachInput | undefined
  readOffsets: number[]
  unsubscribed: () => number
  outputs: { terminalId: string; offset: number; text: string }[]
  links: ETerminalConnection[]
  problems: (TerminalProblem | undefined)[]
  writes: string[]
  closes: string[]
  sockets: FakeSocket[]
  tickets: () => number
}

function harness(options: Options = {}) {
  const readOffsets: number[] = []
  const outputs: Harness['outputs'] = []
  const links: ETerminalConnection[] = []
  const problems: (TerminalProblem | undefined)[] = []
  const writes: string[] = []
  const closes: string[] = []
  const sockets: FakeSocket[] = []
  let tickets = 0
  let attachInput: TerminalStreamAttachInput | undefined
  let handlers: TerminalStreamHandlers | undefined
  let closed = 0
  const failures = { open: options.open, write: options.write, resize: options.resize }
  const take = (key: keyof Failures): Error | undefined => {
    const failure = failures[key]
    failures[key] = undefined
    return failure
  }
  const failOnce = (failure: Error | undefined): void => {
    if (failure !== undefined) throw failure
  }

  const api: TerminalApi = {
    list: async () => ({ terminals: [] }),
    open: async () => {
      failOnce(take('open'))
      return { state: 'open', terminalId: 't1', pid: 1 }
    },
    rename: async () => ({ state: 'done' }),
    write: async (input) => {
      failOnce(take('write'))
      await options.writeGate
      writes.push(input.data)
      return { state: 'done' }
    },
    resize: async () => {
      failOnce(take('resize'))
      return { state: 'done' }
    },
    close: async () => ({ state: 'done' }),
    read: async (input) => {
      readOffsets.push(input.offset)
      const result = options.read ?? { offset: input.offset, data: '', totalBytes: input.offset }
      return { ...result, data: encoded(result.data), exited: null }
    },
  }

  const transport = createTerminalTransport({
    sessionId: 'ses-1',
    api,
    ...(options.ticket === undefined
      ? {}
      : {
          socket: {
            ticket: (input: { sessionId: string }) => {
              tickets += 1
              return options.ticket?.(input) ?? Promise.resolve(issuedTicket())
            },
            socketOf: (url: string) => {
              const socket = fakeSocketOf(url)
              sockets.push(socket)
              return socket
            },
          },
        }),
    subscribe: (input, listen) => {
      attachInput = input
      handlers = listen
      return { unsubscribe: () => (closed += 1) }
    },
    onOutput: (frame) =>
      outputs.push({
        terminalId: frame.terminalId,
        offset: frame.offset,
        text: Buffer.from(frame.data).toString('utf8'),
      }),
    onExit: () => undefined,
    onClosed: (reason) => closes.push(reason),
    onLink: (state) => links.push(state),
    onProblem: (problem) => problems.push(problem),
  })

  transport.reconnect([{ terminalId: 't1', offset: 0 }])

  return {
    transport,
    send: (frame: unknown) => handlers?.onData(frame),
    fail: (failure: unknown) => handlers?.onError(failure),
    attach: () => attachInput,
    readOffsets,
    unsubscribed: () => closed,
    outputs,
    links,
    problems,
    writes,
    closes,
    sockets,
    tickets: () => tickets,
  }
}

const tick = () => new Promise((resolve) => setTimeout(resolve, 0))

describe('terminal transport', () => {
  it('attaches with the cursors it was given', () => {
    const test = harness()
    expect(test.attach()).toEqual({
      sessionId: 'ses-1',
      cursors: [{ terminalId: 't1', offset: 0 }],
    })
  })

  it('treats a parked frame as a dropped stream so the retry loop takes over', () => {
    const test = harness()
    test.send({ type: 'parked' })
    expect(test.unsubscribed()).toBe(1)
    expect(test.links.at(-1)).toBe(ETerminalConnection.Paused)
    expect(test.problems.at(-1)).toEqual({
      op: ETerminalOp.Stream,
      message: "couldn't reach the session — retrying",
    })
  })

  it('pauses and reports an attach failure with the server message', () => {
    const test = harness()
    test.fail(new Error('no host picked this session up in time — retry the stream'))
    expect(test.links.at(-1)).toBe(ETerminalConnection.Paused)
    expect(test.problems.at(-1)).toEqual({
      op: ETerminalOp.Stream,
      message: 'no host picked this session up in time — retry the stream',
    })
  })

  it('clears the problem once a stream is ready', () => {
    const test = harness()
    test.fail(new Error('no host picked this session up in time — retry the stream'))
    test.send({ type: 'ready', sessionId: 'ses-1' })
    expect(test.problems.at(-1)).toBeUndefined()
    expect(test.links.at(-1)).toBe(ETerminalConnection.Connected)
  })

  it('reports a failed write, keeps the queue moving, and clears on the next one', async () => {
    const test = harness({ write: new Error('pod is asleep') })
    test.transport.write('t1', 'ls\n')
    await tick()
    expect(test.problems.at(-1)).toEqual({ op: ETerminalOp.Write, message: 'pod is asleep' })

    test.transport.write('t1', 'pwd\n')
    await tick()
    expect(test.problems.at(-1)).toBeUndefined()
    expect(test.writes).toEqual(['pwd\n'])
  })

  it('sends the keystrokes that arrive during a write as one write', async () => {
    let release = (): void => undefined
    const writeGate = new Promise<void>((resolve) => (release = resolve))
    const test = harness({ writeGate })
    test.transport.write('t1', 'a')
    test.transport.write('t1', 'b')
    test.transport.write('t1', 'c')
    await tick()
    expect(test.writes).toEqual([])
    release()
    await tick()
    await tick()
    expect(test.writes).toEqual(['a', 'bc'])
  })

  it('reconnects after a detached close instead of showing the pod asleep', () => {
    const test = harness()
    test.send({ type: 'closed', reason: 'detached' })
    expect(test.links.at(-1)).toBe(ETerminalConnection.Paused)
    expect(test.unsubscribed()).toBe(1)
  })

  it('shows the pod asleep when the close reason is parked', () => {
    const test = harness()
    test.send({ type: 'closed', reason: 'asleep' })
    expect(test.links.at(-1)).toBe(ETerminalConnection.Disconnected)
  })

  it('falls back to its own wording when a failure carries no message', async () => {
    const test = harness({ resize: new Error() })
    test.transport.resize('t1', 80, 24)
    await tick()
    expect(test.problems.at(-1)).toEqual({
      op: ETerminalOp.Resize,
      message: "couldn't reach the session — retrying",
    })
  })

  it('reports a failed open and rejects it to the caller', async () => {
    const test = harness({ open: new Error('pod is asleep') })
    const opening = test.transport.open({ cols: 80, rows: 24 })
    await expect(opening).rejects.toThrow('pod is asleep')
    expect(test.problems.at(-1)).toEqual({ op: ETerminalOp.Open, message: 'pod is asleep' })
  })

  it('routes output frames to their own terminal and advances by decoded bytes', async () => {
    const test = harness()
    test.send({ type: 'ready', sessionId: 'ses-1' })
    test.send({ type: 'output', terminalId: 't1', offset: 0, data: encoded('hi') })
    test.send({ type: 'output', terminalId: 't2', offset: 0, data: encoded('yo') })
    expect(test.outputs).toEqual([
      { terminalId: 't1', offset: 0, text: 'hi' },
      { terminalId: 't2', offset: 0, text: 'yo' },
    ])
    expect(test.links).toEqual([ETerminalConnection.Connecting, ETerminalConnection.Connected])

    test.send({ type: 'gap', terminalId: 't1', offset: 9 })
    await tick()
    expect(test.readOffsets).toEqual([2])
  })

  it('reads from the cursor it has rendered when a gap drops bytes', async () => {
    const test = harness({
      read: { offset: 4, data: 'missed', totalBytes: 10 },
    })
    test.send({ type: 'output', terminalId: 't1', offset: 0, data: encoded('hi') })
    test.send({ type: 'gap', terminalId: 't1', offset: 4 })
    await tick()
    expect(test.readOffsets).toEqual([2])
    expect(test.outputs.at(-1)).toEqual({ terminalId: 't1', offset: 4, text: 'missed' })
  })

  it('stops delivering frames once disposed', () => {
    const test = harness()
    test.transport.dispose()
    test.send({ type: 'output', terminalId: 't1', offset: 0, data: encoded('hi') })
    expect(test.outputs).toEqual([])
  })
})

describe('terminal transport on the socket lane', () => {
  const connected = async (test: ReturnType<typeof harness>): Promise<FakeSocket | undefined> => {
    await tick()
    test.sockets[0]?.open()
    return test.sockets[0]
  }

  it('sends keystrokes straight down the socket without waiting on a write', async () => {
    let release = (): void => undefined
    const writeGate = new Promise<void>((resolve) => (release = resolve))
    const test = harness({ writeGate, ticket: async () => issuedTicket() })
    await connected(test)
    test.transport.write('t1', 'a')
    test.transport.write('t1', 'b')
    expect(test.writes).toEqual([])
    expect(test.sockets[0]?.sent).toEqual([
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
    await connected(test)
    test.transport.write('t1', 'a')
    test.transport.write('t2', 'b')
    expect(test.sockets[0]?.sent.slice(1)).toEqual([
      { t: 'input', terminalId: 't1', data: 'a' },
      { t: 'input', terminalId: 't2', data: 'b' },
    ])
  })

  it('mints a fresh ticket and attaches with the current cursors when it reconnects', async () => {
    const test = harness({ ticket: async () => issuedTicket() })
    await connected(test)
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

  it('maps output, gap, read, lost and closed frames onto the stream callbacks', async () => {
    const test = harness({ ticket: async () => issuedTicket() })
    const socket = await connected(test)
    socket?.receive({ t: 'ready', sessionId: 'pod-1', terminals: [] })
    expect(test.links.at(-1)).toBe(ETerminalConnection.Connected)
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

    socket?.receive({ t: 'lost', terminalId: 't1' })
    expect(test.closes.at(-1)).toBe('asleep')
    expect(test.links.at(-1)).toBe(ETerminalConnection.Disconnected)
  })

  it('drops to the retry lane when the socket closes', async () => {
    const test = harness({ ticket: async () => issuedTicket() })
    const socket = await connected(test)
    socket?.shutdown()
    expect(test.links.at(-1)).toBe(ETerminalConnection.Paused)
    expect(test.problems.at(-1)).toEqual({
      op: ETerminalOp.Stream,
      message: "couldn't reach the session — retrying",
    })
  })
})
