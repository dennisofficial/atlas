import { DAEMON_MIN_PROTOCOL_HEADER, DAEMON_PROTOCOL_HEADER } from '@dltech/atlas-protocol'
import {
  type DaemonEngine,
  type EngineLink,
  daemonTokenMatches,
} from '@dltech/atlas-protocol/engine'

import type { DaemonCpuReading } from './cpu'
import { PacedOutbox } from './paced-outbox'

type SocketData = { link: EngineLink | null; outbox: PacedOutbox | null }

export type DaemonListener = { port: number; stop(): void }

const DAEMON_DRAIN_DEADLINE_MS = 600_000
const BEARER = /^Bearer (.+)$/

const bearerOf = (request: Request): string => {
  const match = BEARER.exec(request.headers.get('authorization') ?? '')
  return match?.[1] ?? ''
}

const deadlineOf = async (request: Request): Promise<number> => {
  try {
    const body: unknown = await request.json()
    if (typeof body !== 'object' || body === null || !('deadlineMs' in body)) {
      return DAEMON_DRAIN_DEADLINE_MS
    }
    const { deadlineMs } = body
    if (typeof deadlineMs !== 'number' || !Number.isFinite(deadlineMs) || deadlineMs < 0) {
      return DAEMON_DRAIN_DEADLINE_MS
    }
    return deadlineMs
  } catch {
    return DAEMON_DRAIN_DEADLINE_MS
  }
}

export const bundleUrlOf = async (request: Request): Promise<string | undefined> => {
  try {
    const body: unknown = await request.json()
    if (typeof body !== 'object' || body === null || !('bundleUrl' in body)) return undefined
    const { bundleUrl } = body
    return typeof bundleUrl === 'string' && bundleUrl !== '' ? bundleUrl : undefined
  } catch {
    return undefined
  }
}

export const listenWebSocket = (args: {
  engine: DaemonEngine
  port: number
  token: string
  version: string
  protocol: number
  minProtocol: number
  drain(deadlineMs: number): void
  restart(bundleUrl?: string | undefined): void
  cpu(): DaemonCpuReading
}): DaemonListener => {
  let draining = false
  const handleDrain = async (request: Request): Promise<Response> => {
    if (!daemonTokenMatches({ want: args.token, token: bearerOf(request) })) {
      return new Response('forbidden', { status: 403 })
    }
    if (draining) return new Response('draining', { status: 409 })
    draining = true
    const deadlineMs = await deadlineOf(request)
    queueMicrotask(() => args.drain(deadlineMs))
    return new Response('draining', { status: 202 })
  }
  const handleRestart = async (request: Request): Promise<Response> => {
    if (!daemonTokenMatches({ want: args.token, token: bearerOf(request) })) {
      return new Response('forbidden', { status: 403 })
    }
    if (draining) return new Response('draining', { status: 409 })
    draining = true
    const bundleUrl = await bundleUrlOf(request)
    queueMicrotask(() => args.restart(bundleUrl))
    return new Response('restarting', { status: 202 })
  }
  const server = Bun.serve<SocketData>({
    port: args.port,
    fetch(request, server) {
      const { pathname } = new URL(request.url)
      if (request.method === 'POST' && pathname === '/drain') return handleDrain(request)
      if (request.method === 'POST' && pathname === '/restart') return handleRestart(request)
      if (request.method === 'GET' && pathname === '/version') {
        return new Response(args.version, {
          status: 200,
          headers: {
            [DAEMON_PROTOCOL_HEADER]: String(args.protocol),
            [DAEMON_MIN_PROTOCOL_HEADER]: String(args.minProtocol),
          },
        })
      }
      if (request.method === 'GET' && pathname === '/cpu') {
        if (!daemonTokenMatches({ want: args.token, token: bearerOf(request) })) {
          return new Response('forbidden', { status: 403 })
        }
        return Response.json(args.cpu())
      }
      if (server.upgrade(request, { data: { link: null, outbox: null } })) return undefined
      return new Response('atlas-daemon', { status: 200 })
    },
    websocket: {
      closeOnBackpressureLimit: true,
      open(ws) {
        const outbox = new PacedOutbox(ws)
        ws.data.outbox = outbox
        ws.data.link = args.engine.connect({
          send: (text) => outbox.send(text),
          close: ({ code, reason }) => ws.close(code, reason),
        })
      },
      drain(ws) {
        ws.data.outbox?.flush()
      },
      message(ws, message) {
        const text = typeof message === 'string' ? message : Buffer.from(message).toString('utf8')
        ws.data.link?.receive(text)
      },
      close(ws) {
        ws.data.link?.closed()
        ws.data.link = null
        ws.data.outbox?.clear()
        ws.data.outbox = null
      },
    },
  })
  return {
    port: server.port ?? args.port,
    stop: () => {
      void server.stop(true)
    },
  }
}
