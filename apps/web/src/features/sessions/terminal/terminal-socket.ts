import { ETerminalConnection } from '@dltech/atlas-ui/ai/terminal-states'
import {
  terminalSocketServerFrameSchema,
  type TerminalReadOutput,
  type TerminalSocketClientFrame,
  type TerminalSocketCursor,
  type TerminalSocketServerFrame,
  type TerminalTicketOutput,
} from '@dltech/atlas-protocol'

const PING_INTERVAL_MS = 20_000
const SOCKET_CLOSED = 'the terminal socket closed'

export type TerminalSocketLike = {
  send: (data: string) => void
  close: () => void
  onOpen: (listener: () => void) => void
  onMessage: (listener: (data: string) => void) => void
  onClose: (listener: () => void) => void
}

export type TerminalSocketFactory = (url: string) => TerminalSocketLike

export type TerminalSocketHandlers = {
  onFrame: (frame: TerminalSocketServerFrame) => void
  onOpen: () => void
  onClose: () => void
  onFallback: (cursors: readonly TerminalSocketCursor[], failure: unknown) => void
}

export type TerminalSocketLaneArgs = {
  sessionId: string
  ticket: (input: { sessionId: string }) => Promise<TerminalTicketOutput>
  handlers: TerminalSocketHandlers
  socketOf?: TerminalSocketFactory | undefined
  pingMs?: number | undefined
}

export type TerminalSocketLane = {
  connect: (cursors: readonly TerminalSocketCursor[]) => void
  ready: () => boolean
  send: (frame: TerminalSocketClientFrame) => boolean
  read: (terminalId: string, offset: number) => Promise<TerminalReadOutput>
  close: () => void
}

const browserSocket: TerminalSocketFactory = (url) => {
  const socket = new WebSocket(url)
  return {
    send: (data) => socket.send(data),
    close: () => socket.close(),
    onOpen: (listener) => socket.addEventListener('open', () => listener()),
    onMessage: (listener) =>
      socket.addEventListener('message', (event) => listener(String(event.data))),
    onClose: (listener) => socket.addEventListener('close', () => listener()),
  }
}

type PendingRead = {
  resolve: (value: TerminalReadOutput) => void
  reject: (failure: unknown) => void
}

const frameOf = (data: string): TerminalSocketServerFrame | undefined => {
  try {
    const parsed = terminalSocketServerFrameSchema.safeParse(JSON.parse(data))
    return parsed.success ? parsed.data : undefined
  } catch {
    return undefined
  }
}

export function createTerminalSocketLane(args: TerminalSocketLaneArgs): TerminalSocketLane {
  const socketOf = args.socketOf ?? browserSocket
  const pingMs = args.pingMs ?? PING_INTERVAL_MS
  const pending = new Map<string, PendingRead>()
  let socket: TerminalSocketLike | undefined
  let open = false
  let attempt = 0
  let ping: ReturnType<typeof setInterval> | undefined
  let reads = 0

  const stopPing = (): void => {
    if (ping !== undefined) clearInterval(ping)
    ping = undefined
  }

  const drop = (failure?: unknown): void => {
    open = false
    stopPing()
    const current = socket
    socket = undefined
    current?.close()
    for (const read of pending.values()) read.reject(failure ?? new Error(SOCKET_CLOSED))
    pending.clear()
  }

  const settleRead = (frame: Extract<TerminalSocketServerFrame, { t: 'read' }>): void => {
    const read = pending.get(frame.reqId)
    if (read === undefined) return
    pending.delete(frame.reqId)
    read.resolve({
      offset: frame.offset,
      data: frame.data,
      totalBytes: frame.totalBytes,
      exited: frame.exited,
    })
  }

  const start = (issued: TerminalTicketOutput, cursors: readonly TerminalSocketCursor[]): void => {
    const opened = socketOf(issued.url)
    socket = opened
    opened.onMessage((data) => {
      const frame = frameOf(data)
      if (frame === undefined) return
      if (frame.t === 'read') settleRead(frame)
      args.handlers.onFrame(frame)
    })
    opened.onClose(() => {
      drop()
      args.handlers.onClose()
    })
    opened.onOpen(() => {
      open = true
      opened.send(
        JSON.stringify({ t: 'attach', v: 1, ticket: issued.ticket, cursors: [...cursors] }),
      )
      ping = setInterval(() => opened.send(JSON.stringify({ t: 'ping' })), pingMs)
      args.handlers.onOpen()
    })
  }

  const connect = (cursors: readonly TerminalSocketCursor[]): void => {
    attempt += 1
    const current = attempt
    drop()
    void args.ticket({ sessionId: args.sessionId }).then(
      (issued) => {
        if (current === attempt) start(issued, cursors)
      },
      (failure: unknown) => {
        if (current !== attempt) return
        drop()
        args.handlers.onFallback(cursors, failure)
      },
    )
  }

  return {
    connect,
    ready: () => open,
    send: (frame) => {
      const current = socket
      if (!open || current === undefined) return false
      current.send(JSON.stringify(frame))
      return true
    },
    read: (terminalId, offset) => {
      const current = socket
      if (!open || current === undefined) return Promise.reject(new Error(SOCKET_CLOSED))
      reads += 1
      const reqId = `r${reads}`
      return new Promise<TerminalReadOutput>((resolve, reject) => {
        pending.set(reqId, { resolve, reject })
        current.send(JSON.stringify({ t: 'read', terminalId, offset, reqId }))
      })
    },
    close: () => {
      attempt += 1
      drop()
    },
  }
}

export type TerminalSocketArgs = {
  ticket: (input: { sessionId: string }) => Promise<TerminalTicketOutput>
  socketOf?: TerminalSocketFactory | undefined
  pingMs?: number | undefined
}

export type TerminalSocketStreamArgs = {
  sessionId: string
  socket: TerminalSocketArgs
  onOpen: () => void
  onClose: () => void
  onFallback: (cursors: readonly TerminalSocketCursor[]) => void
  onOutput: (frame: { terminalId: string; offset: number; data: Uint8Array }) => void
  onExit: (frame: { terminalId: string; exitCode: number | null; signal: string | null }) => void
  onLink: (state: ETerminalConnection) => void
  onClosed: (reason: 'asleep' | 'restarted' | 'detached') => void
  cursorOf: (terminalId: string) => number
  advance: (terminalId: string, offset: number, length: number) => void
  decode: (base64: string) => Uint8Array
}

export type TerminalSocketStream = {
  connect: (cursors: readonly TerminalSocketCursor[]) => void
  ready: () => boolean
  send: (frame: TerminalSocketClientFrame) => boolean
  read: (terminalId: string, offset: number) => Promise<TerminalReadOutput>
  close: () => void
}

export function createTerminalSocketStream(args: TerminalSocketStreamArgs): TerminalSocketStream {
  const lane = createTerminalSocketLane({
    sessionId: args.sessionId,
    ticket: args.socket.ticket,
    handlers: {
      onFrame: handleFrame,
      onOpen: args.onOpen,
      onClose: args.onClose,
      onFallback: args.onFallback,
    },
    ...(args.socket.socketOf === undefined ? {} : { socketOf: args.socket.socketOf }),
    ...(args.socket.pingMs === undefined ? {} : { pingMs: args.socket.pingMs }),
  })

  function handleFrame(frame: TerminalSocketServerFrame): void {
    if (frame.t === 'ready') {
      args.onOpen()
      return
    }
    if (frame.t === 'output') {
      const data = args.decode(frame.data)
      args.onOutput({ terminalId: frame.terminalId, offset: frame.offset, data })
      args.advance(frame.terminalId, frame.offset, data.length)
      return
    }
    if (frame.t === 'read') {
      const data = args.decode(frame.data)
      if (data.length > 0)
        args.onOutput({ terminalId: frame.terminalId, offset: frame.offset, data })
      args.advance(frame.terminalId, frame.offset, data.length)
      if (frame.exited !== null) args.onExit({ terminalId: frame.terminalId, ...frame.exited })
      return
    }
    if (frame.t === 'exit') {
      args.onExit({ terminalId: frame.terminalId, exitCode: frame.exitCode, signal: frame.signal })
      return
    }
    if (frame.t === 'gap') {
      void lane.read(frame.terminalId, args.cursorOf(frame.terminalId)).catch(() => undefined)
      return
    }
    if (frame.t === 'lost') {
      args.onClosed('asleep')
      args.onLink(ETerminalConnection.Disconnected)
      return
    }
    if (frame.t === 'pong') return
    args.onClosed(frame.reason === 'restarted' ? 'restarted' : 'detached')
    args.onLink(
      frame.reason === 'restarted' ? ETerminalConnection.Connecting : ETerminalConnection.Paused,
    )
  }

  return {
    connect: lane.connect,
    ready: lane.ready,
    send: lane.send,
    read: lane.read,
    close: lane.close,
  }
}
