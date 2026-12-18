import { MAX_ROOM_MESSAGE_BYTES, MAX_ROOM_SOCKETS } from '@dltech/atlas-artifacts'
import { DurableObject } from 'cloudflare:workers'

import { jsonError } from './data-http'
import type { ArtifactHostEnv } from './env'
import { securityHeaders } from './http-headers'
import { PUBLISH_PATH } from './realtime-http'
import {
  broadcastMessage,
  broadcastPeers,
  broadcastToOthers,
  bytesOfText,
  partitionLiveSockets,
  ROOM_PING_FRAME,
  ROOM_PONG_FRAME,
  STALE_SOCKET_CLOSE_CODE,
  readClientMessageOf,
  type SocketLiveness,
} from './realtime-room'

const websocketUpgrade = (request: Request): boolean =>
  (request.headers.get('upgrade') ?? '').toLowerCase() === 'websocket'

const publishResponse = ({ delivered }: { delivered: number }): Response =>
  new Response(JSON.stringify({ delivered }), {
    status: 200,
    headers: {
      ...securityHeaders(),
      'Cache-Control': 'no-store',
      'Content-Type': 'application/json; charset=utf-8',
    },
  })

const acceptedAtOf = (ws: WebSocket): number => {
  try {
    const attachment = ws.deserializeAttachment() as { acceptedAt?: unknown } | null
    return typeof attachment?.acceptedAt === 'number' ? attachment.acceptedAt : 0
  } catch {
    return 0
  }
}

export class ArtifactRoom extends DurableObject<ArtifactHostEnv> {
  constructor(ctx: DurableObjectState, env: ArtifactHostEnv) {
    super(ctx, env)
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair(ROOM_PING_FRAME, ROOM_PONG_FRAME))
  }

  override async fetch(request: Request): Promise<Response> {
    const pathname = new URL(request.url).pathname
    if (pathname === PUBLISH_PATH) return this.publish(request)
    if (!websocketUpgrade(request)) {
      return jsonError({
        status: 426,
        error: 'websocket upgrade required',
        method: request.method,
        headers: { Upgrade: 'websocket', Connection: 'Upgrade' },
      })
    }
    if (this.ctx.getWebSockets().length >= MAX_ROOM_SOCKETS) {
      return jsonError({ status: 429, error: 'room is full', method: request.method })
    }
    const pair = new WebSocketPair()
    const client = pair[0]
    const server = pair[1]
    this.ctx.acceptWebSocket(server)
    server.serializeAttachment({ acceptedAt: Date.now() })
    broadcastPeers({ sockets: this.liveSockets() })
    return new Response(null, { status: 101, webSocket: client })
  }

  override async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    const frame = readClientMessageOf(message)
    if (frame.kind === 'drop') return
    if (frame.kind === 'close') {
      ws.close(frame.code, frame.reason)
      return
    }
    broadcastToOthers({ sockets: this.ctx.getWebSockets(), sender: ws, data: frame.data })
  }

  override async webSocketClose(ws: WebSocket, code: number, reason: string): Promise<void> {
    this.closeQuietly({ ws, code, reason })
    this.broadcastPeersExcept({ ws })
  }

  override async webSocketError(ws: WebSocket): Promise<void> {
    this.closeQuietly({ ws, code: 1011, reason: 'socket error' })
    this.broadcastPeersExcept({ ws })
  }

  private async publish(request: Request): Promise<Response> {
    const text = await request.text()
    if (bytesOfText(text) > MAX_ROOM_MESSAGE_BYTES) {
      return jsonError({
        status: 413,
        error: 'value exceeds the room limit',
        method: request.method,
      })
    }
    let data: unknown
    try {
      data = JSON.parse(text)
    } catch {
      return jsonError({ status: 400, error: 'body must be json', method: request.method })
    }
    const delivered = broadcastMessage({ sockets: this.ctx.getWebSockets(), data })
    return publishResponse({ delivered })
  }

  private broadcastPeersExcept({ ws }: { ws: WebSocket }): void {
    const others = this.liveSockets().filter((socket) => socket !== ws)
    broadcastPeers({ sockets: others })
  }

  private liveSockets(): WebSocket[] {
    const now = Date.now()
    const sockets = this.ctx.getWebSockets().map((socket) => ({
      socket,
      liveness: {
        acceptedAt: acceptedAtOf(socket),
        lastPongAt: this.lastPongAtOf(socket),
      } satisfies SocketLiveness,
    }))
    const { live, stale } = partitionLiveSockets({ sockets, now })
    for (const socket of stale) {
      this.closeQuietly({ ws: socket, code: STALE_SOCKET_CLOSE_CODE, reason: 'socket is stale' })
    }
    return live
  }

  private lastPongAtOf(ws: WebSocket): number | null {
    try {
      const stamp = this.ctx.getWebSocketAutoResponseTimestamp(ws)
      return stamp === null ? null : stamp.getTime()
    } catch {
      return null
    }
  }

  private closeQuietly({
    ws,
    code,
    reason,
  }: {
    ws: WebSocket
    code: number
    reason: string
  }): void {
    try {
      ws.close(code, reason)
    } catch {
      return
    }
  }
}
