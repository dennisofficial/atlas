import {
  type TerminalSocketServerFrame,
  terminalSocketServerFrameSchema,
} from '@dltech/atlas-protocol'
import { mintTerminalTicket } from '@dltech/atlas-protocol/engine'

import { TerminalHub } from '../ops/terminal/hub'
import type { SpawnedTerminal } from '../ops/terminal/pty'
import { type Scrollback, createScrollback } from '../ops/terminal/registry'
import { type TerminalSocketListener, listenTerminalSocket } from '../terminal-socket'

const FRAME_TIMEOUT_MS = 5_000
const OPEN_TIMEOUT_MS = 2_000

export type SocketClosed = { code: number; reason: string }

export type TerminalSocketClient = {
  next(): Promise<TerminalSocketServerFrame>
  send(frame: unknown): void
  closed: Promise<SocketClosed>
  close(): void
}

export const testTicket = (args: {
  daemonToken: string
  sessionId?: string | undefined
  ttlSeconds?: number | undefined
  nowMs?: number | undefined
}): string =>
  mintTerminalTicket({
    daemonToken: args.daemonToken,
    sessionId: args.sessionId ?? 'session-1',
    userId: 'user-1',
    ttlSeconds: args.ttlSeconds ?? 60,
    nowMs: args.nowMs ?? Date.now(),
  }).ticket

const socketOf = (args: {
  port: number
  headers?: Record<string, string> | undefined
}): WebSocket =>
  args.headers === undefined
    ? new WebSocket(`ws://127.0.0.1:${args.port}`)
    : new WebSocket(`ws://127.0.0.1:${args.port}`, { headers: args.headers })

export const connectTerminalSocket = async (args: {
  port: number
  headers?: Record<string, string> | undefined
}): Promise<TerminalSocketClient> => {
  const socket = socketOf(args)
  const inbox: string[] = []
  let wake: (() => void) | null = null
  const closed = new Promise<SocketClosed>((resolve) => {
    socket.addEventListener('close', (event) => resolve({ code: event.code, reason: event.reason }))
  })
  socket.addEventListener('message', (event) => {
    inbox.push(typeof event.data === 'string' ? event.data : String(event.data))
    wake?.()
  })
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error('the terminal socket did not open')),
      OPEN_TIMEOUT_MS,
    )
    socket.addEventListener(
      'open',
      () => {
        clearTimeout(timer)
        resolve()
      },
      { once: true },
    )
    socket.addEventListener(
      'error',
      () => {
        clearTimeout(timer)
        reject(new Error('the terminal socket failed to open'))
      },
      { once: true },
    )
  })
  const raw = async (): Promise<string> => {
    for (;;) {
      const held = inbox.shift()
      if (held !== undefined) return held
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => {
          wake = null
          reject(new Error('timed out waiting for a terminal socket frame'))
        }, FRAME_TIMEOUT_MS)
        wake = () => {
          clearTimeout(timer)
          wake = null
          resolve()
        }
      })
    }
  }
  return {
    next: async () => {
      const parsed = terminalSocketServerFrameSchema.safeParse(JSON.parse(await raw()))
      if (!parsed.success)
        throw new Error(`not a server frame: ${JSON.stringify(parsed.error.issues)}`)
      return parsed.data
    },
    send: (frame) => {
      socket.send(JSON.stringify(frame))
    },
    closed,
    close: () => socket.close(),
  }
}

export const expectRefusedSocket = async (args: {
  port: number
  headers?: Record<string, string> | undefined
}): Promise<void> => {
  const socket = socketOf(args)
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.close()
      reject(new Error('the terminal socket neither opened nor closed'))
    }, OPEN_TIMEOUT_MS)
    socket.addEventListener('open', () => {
      clearTimeout(timer)
      socket.close()
      reject(new Error('the terminal socket opened'))
    })
    socket.addEventListener('error', () => {
      clearTimeout(timer)
      resolve()
    })
    socket.addEventListener('close', () => {
      clearTimeout(timer)
      resolve()
    })
  })
}

export type FakeTerminal = {
  scrollback: Scrollback
  written: string[]
  resizes: Array<{ cols: number; rows: number }>
  write(data: string): void
}

export const openFakeTerminal = (args: {
  hub: TerminalHub
  terminalId: string
  scrollbackLimit?: number | undefined
}): FakeTerminal => {
  const scrollback = createScrollback(args.scrollbackLimit)
  const written: string[] = []
  const resizes: Array<{ cols: number; rows: number }> = []
  const spawned: SpawnedTerminal = {
    pid: 4242,
    write: (data) => {
      written.push(data)
      const bytes = Buffer.from(data)
      const offset = scrollback.push(bytes)
      args.hub.fanout({
        type: 'terminal.output',
        terminalId: args.terminalId,
        offset,
        data: bytes.toString('base64'),
      })
    },
    resize: (size) => {
      resizes.push(size)
    },
    exited: Promise.resolve(0),
    exitState: () => ({ exitCode: 0, signal: null }),
    killTree: () => void 0,
  }
  args.hub.add({ terminalId: args.terminalId, held: { spawned, scrollback } })
  return { scrollback, written, resizes, write: spawned.write }
}

export const bootTerminalSocket = (args: {
  daemonToken: string
  webOrigins: readonly string[]
}): { hub: TerminalHub; listener: TerminalSocketListener; port: number } => {
  const hub = new TerminalHub()
  const listener = listenTerminalSocket({
    port: 0,
    daemonToken: args.daemonToken,
    webOrigins: args.webOrigins,
    terminals: hub,
  })
  return { hub, listener, port: listener.port }
}
