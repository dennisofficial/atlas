import {
  DEFAULT_WEB_ORIGINS,
  TERMINAL_SOCKET_CLOSE,
  type TerminalSocketClientFrame,
  type TerminalSocketCloseReason,
  type TerminalSocketCursor,
  type TerminalSocketReadyTerminal,
  terminalSocketClientFrameSchema,
} from '@dltech/atlas-protocol'
import { terminalTicketValid } from '@dltech/atlas-protocol/engine'

import { type TerminalHub, type TerminalOutbound, createTerminalOutbound } from './ops/terminal/hub'
import { DAEMON_VERSION } from './version'

const ATTACH_TIMEOUT_MS = 5_000
const MAX_OPEN_SOCKETS = 4
const IDLE_TIMEOUT_SECONDS = 45

type SocketData = {
  attached: boolean
  outbound: TerminalOutbound
  unsubscribes: (() => void)[]
  attachTimer: ReturnType<typeof setTimeout> | null
  socket: { current: Bun.ServerWebSocket<SocketData> | null }
}

export type TerminalSocketListener = {
  port: number
  closeAll(reason: TerminalSocketCloseReason): void
  stop(): void
}

export const webOriginsOf = (value: string | undefined): readonly string[] => {
  if (value === undefined) return DEFAULT_WEB_ORIGINS
  return value
    .split(',')
    .map((entry) => entry.trim())
    .filter((entry) => entry !== '')
}

const patternOf = (entry: string): RegExp =>
  new RegExp(
    `^${entry
      .split('*')
      .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
      .join('[^/]+')}$`,
  )

export const originAllowed = (args: {
  origin: string | null
  allowed: readonly string[]
}): boolean => {
  if (args.allowed.length === 0) return true
  if (args.origin === null) return false
  return args.allowed.some((entry) => patternOf(entry).test(args.origin ?? ''))
}

const parsedFrameOf = (message: string): TerminalSocketClientFrame | null => {
  try {
    const parsed = terminalSocketClientFrameSchema.safeParse(JSON.parse(message))
    return parsed.success ? parsed.data : null
  } catch {
    return null
  }
}

const dataOf = (): SocketData => {
  const socket: SocketData['socket'] = { current: null }
  return {
    attached: false,
    unsubscribes: [],
    attachTimer: null,
    socket,
    outbound: createTerminalOutbound({
      send: (frame) => {
        const ws = socket.current
        if (ws !== null && ws.readyState === 1) {
          try {
            ws.send(JSON.stringify(frame))
          } catch {
            void 0
          }
        }
      },
    }),
  }
}

export const listenTerminalSocket = (args: {
  port: number
  daemonToken: string
  webOrigins: readonly string[]
  terminals: TerminalHub
}): TerminalSocketListener => {
  const sockets = new Set<Bun.ServerWebSocket<SocketData>>()
  const attached = new Set<Bun.ServerWebSocket<SocketData>>()

  const closeSocket = (args2: {
    ws: Bun.ServerWebSocket<SocketData>
    code: number
    reason: string
  }): void => {
    if (args2.ws.readyState === 1 || args2.ws.readyState === 0) {
      args2.ws.close(args2.code, args2.reason)
    }
  }

  const attach = (args2: {
    ws: Bun.ServerWebSocket<SocketData>
    cursors: readonly TerminalSocketCursor[]
    sessionId: string
  }): void => {
    const { ws } = args2
    const ready: TerminalSocketReadyTerminal[] = []
    ws.data.unsubscribes.push(
      args.terminals.subscribeAll({ listener: (frame) => ws.data.outbound.push(frame) }),
    )
    for (const cursor of args2.cursors) {
      if (!args.terminals.has(cursor.terminalId)) {
        ws.data.outbound.push({ t: 'lost', terminalId: cursor.terminalId })
        continue
      }
      const scrollback = args.terminals.scrollbackOf(cursor.terminalId)
      const { offset, bytes } = scrollback.slice({ from: cursor.offset })
      ws.data.outbound.push({
        t: 'output',
        terminalId: cursor.terminalId,
        offset,
        data: Buffer.from(bytes).toString('base64'),
      })
      ready.push({
        terminalId: cursor.terminalId,
        offset,
        totalBytes: scrollback.total,
        exited: scrollback.exited(),
      })
    }
    ws.data.outbound.push({ t: 'ready', sessionId: args2.sessionId, terminals: ready })
  }

  const lost = (args2: { ws: Bun.ServerWebSocket<SocketData>; terminalId: string }): void => {
    args2.ws.data.outbound.push({ t: 'lost', terminalId: args2.terminalId })
  }

  const handleClientFrame = (args2: {
    ws: Bun.ServerWebSocket<SocketData>
    frame: TerminalSocketClientFrame
  }): void => {
    const { ws, frame } = args2
    const outbound = ws.data.outbound
    if (frame.t === 'ping') {
      outbound.push({ t: 'pong', now: Date.now() })
      return
    }
    if (frame.t === 'attach') return
    if (frame.t === 'input') {
      try {
        args.terminals.write({ terminalId: frame.terminalId, data: frame.data })
      } catch {
        lost({ ws, terminalId: frame.terminalId })
      }
      return
    }
    if (frame.t === 'resize') {
      try {
        args.terminals.resize({
          terminalId: frame.terminalId,
          cols: frame.cols,
          rows: frame.rows,
        })
      } catch {
        lost({ ws, terminalId: frame.terminalId })
      }
      return
    }
    try {
      const read = args.terminals.read({ terminalId: frame.terminalId, offset: frame.offset })
      outbound.push({ t: 'read', terminalId: frame.terminalId, reqId: frame.reqId, ...read })
    } catch {
      lost({ ws, terminalId: frame.terminalId })
    }
  }

  const server = Bun.serve<SocketData>({
    port: args.port,
    fetch(request, srv) {
      const { pathname } = new URL(request.url)
      if (request.method === 'GET' && pathname === '/version') {
        return new Response(DAEMON_VERSION, { status: 200 })
      }
      if (!originAllowed({ origin: request.headers.get('origin'), allowed: args.webOrigins })) {
        return new Response('forbidden origin', { status: 401 })
      }
      if (srv.upgrade(request, { data: dataOf() })) return undefined
      return new Response('not found', { status: 404 })
    },
    websocket: {
      idleTimeout: IDLE_TIMEOUT_SECONDS,
      open(ws) {
        ws.data.socket.current = ws
        sockets.add(ws)
        ws.data.attachTimer = setTimeout(() => {
          if (!ws.data.attached) {
            closeSocket({ ws, code: TERMINAL_SOCKET_CLOSE.unauthorized, reason: 'unauthorized' })
          }
        }, ATTACH_TIMEOUT_MS)
        ws.data.attachTimer.unref()
      },
      message(ws, message) {
        const text = typeof message === 'string' ? message : Buffer.from(message).toString('utf8')
        const frame = parsedFrameOf(text)
        if (frame === null) {
          closeSocket({ ws, code: 1002, reason: 'invalid frame' })
          return
        }
        if (ws.data.attached) {
          handleClientFrame({ ws, frame })
          return
        }
        if (frame.t !== 'attach') {
          closeSocket({ ws, code: TERMINAL_SOCKET_CLOSE.unauthorized, reason: 'unauthorized' })
          return
        }
        const claims = terminalTicketValid({
          daemonToken: args.daemonToken,
          ticket: frame.ticket,
          nowMs: Date.now(),
        })
        if (claims === null) {
          closeSocket({ ws, code: TERMINAL_SOCKET_CLOSE.unauthorized, reason: 'unauthorized' })
          return
        }
        if (ws.data.attachTimer !== null) {
          clearTimeout(ws.data.attachTimer)
          ws.data.attachTimer = null
        }
        ws.data.attached = true
        attached.add(ws)
        if (attached.size > MAX_OPEN_SOCKETS) {
          const oldest = attached.values().next().value
          if (oldest !== undefined) {
            closeSocket({ ws: oldest, code: TERMINAL_SOCKET_CLOSE.replaced, reason: 'replaced' })
          }
        }
        attach({ ws, cursors: frame.cursors, sessionId: claims.sessionId })
      },
      close(ws) {
        if (ws.data.attachTimer !== null) {
          clearTimeout(ws.data.attachTimer)
          ws.data.attachTimer = null
        }
        for (const unsubscribe of ws.data.unsubscribes.splice(0)) unsubscribe()
        attached.delete(ws)
        sockets.delete(ws)
      },
    },
  })

  return {
    port: server.port ?? args.port,
    closeAll: (reason) => {
      for (const ws of [...sockets]) {
        ws.data.outbound.push({ t: 'closed', reason })
        ws.data.outbound.flush()
        closeSocket({ ws, code: 1000, reason })
      }
    },
    stop: () => {
      void server.stop(true)
    },
  }
}
