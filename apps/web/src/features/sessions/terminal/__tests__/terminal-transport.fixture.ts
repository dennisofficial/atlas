import type {
  TerminalExitInput,
  TerminalStreamAttachInput,
  TerminalTicketOutput,
} from '@dltech/atlas-protocol'
import { ETerminalConnection } from '@dltech/atlas-ui/ai/terminal-states'

import type { TerminalProblem } from '../terminal-model'
import type { TerminalSocketLike } from '../terminal-socket'
import {
  createTerminalTransport,
  type TerminalApi,
  type TerminalStreamHandlers,
} from '../terminal-transport'

export const encoded = (text: string): string => btoa(text)

export type Failures = { open?: Error; write?: Error; resize?: Error }

export type Options = Failures & {
  read?: { offset: number; data: string; totalBytes: number }
  writeGate?: Promise<void>
  ticket?: (input: { sessionId: string }) => Promise<TerminalTicketOutput>
}

export const issuedTicket = (over: Partial<TerminalTicketOutput> = {}): TerminalTicketOutput => ({
  url: 'wss://47301-label.byatlas.dev',
  ticket: 'tt1.payload.signature',
  expiresAt: 1_800_000_000_000,
  sessionId: 'pod-1',
  ...over,
})

export type FakeSocket = TerminalSocketLike & {
  url: string
  sent: unknown[]
  open: () => void
  receive: (frame: unknown) => void
  shutdown: () => void
}

export const fakeSocketOf = (url: string): FakeSocket => {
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

export type Harness = {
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
  losts: string[]
  exited: TerminalExitInput[]
  sockets: FakeSocket[]
  tickets: () => number
}

export function harness(options: Options = {}) {
  const readOffsets: number[] = []
  const outputs: Harness['outputs'] = []
  const links: ETerminalConnection[] = []
  const problems: (TerminalProblem | undefined)[] = []
  const writes: string[] = []
  const closes: string[] = []
  const losts: string[] = []
  const exited: TerminalExitInput[] = []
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
    exited: async (input) => {
      exited.push(input)
      return { state: 'done' }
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
    onLost: (terminalId) => losts.push(terminalId),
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
    losts,
    exited,
    sockets,
    tickets: () => tickets,
  }
}

export const tick = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0))
