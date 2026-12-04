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
  terminalId: string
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
  let attached = false
  let attempt = 0
  let generation = 0
  let ping: ReturnType<typeof setInterval> | undefined
  let reads = 0

  const stopPing = (): void => {
    if (ping !== undefined) clearInterval(ping)
    ping = undefined
  }

  const drop = (failure?: unknown): void => {
    generation += 1
    open = false
    attached = false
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

  const settleLost = (terminalId: string): void => {
    for (const [reqId, read] of pending) {
      if (read.terminalId !== terminalId) continue
      pending.delete(reqId)
      read.reject(new Error(SOCKET_CLOSED))
    }
  }

  const start = (issued: TerminalTicketOutput, cursors: readonly TerminalSocketCursor[]): void => {
    const opened = socketOf(issued.url)
    const mine = ++generation
    const current = (): boolean => mine === generation
    socket = opened
    opened.onMessage((data) => {
      if (!current()) return
      const frame = frameOf(data)
      if (frame === undefined) return
      if (frame.t === 'ready') attached = true
      if (frame.t === 'lost') settleLost(frame.terminalId)
      if (frame.t === 'read') settleRead(frame)
      args.handlers.onFrame(frame)
    })
    opened.onClose(() => {
      if (!current()) return
      const wasAttached = attached
      drop()
      if (wasAttached) args.handlers.onClose()
      else args.handlers.onFallback(cursors, new Error(SOCKET_CLOSED))
    })
    opened.onOpen(() => {
      if (!current()) return
      open = true
      opened.send(
        JSON.stringify({ t: 'attach', v: 1, ticket: issued.ticket, cursors: [...cursors] }),
      )
      ping = setInterval(() => opened.send(JSON.stringify({ t: 'ping' })), pingMs)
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
    ready: () => open && attached,
    send: (frame) => {
      const current = socket
      if (!open || !attached || current === undefined) return false
      current.send(JSON.stringify(frame))
      return true
    },
    read: (terminalId, offset) => {
      const current = socket
      if (!open || current === undefined) return Promise.reject(new Error(SOCKET_CLOSED))
      reads += 1
      const reqId = `r${reads}`
      return new Promise<TerminalReadOutput>((resolve, reject) => {
        pending.set(reqId, { terminalId, resolve, reject })
        current.send(JSON.stringify({ t: 'read', terminalId, offset, reqId }))
      })
    },
    close: () => {
      attempt += 1
      drop()
    },
  }
}
