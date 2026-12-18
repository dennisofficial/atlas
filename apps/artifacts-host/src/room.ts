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
  readClientMessageOf,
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

export class ArtifactRoom extends DurableObject<ArtifactHostEnv> {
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
    broadcastPeers({ sockets: this.ctx.getWebSockets() })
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
    broadcastPeers({ sockets: this.othersOf(ws) })
  }

  override async webSocketError(ws: WebSocket): Promise<void> {
    this.closeQuietly({ ws, code: 1011, reason: 'socket error' })
    broadcastPeers({ sockets: this.othersOf(ws) })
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

  private othersOf(ws: WebSocket): WebSocket[] {
    return this.ctx.getWebSockets().filter((socket) => socket !== ws)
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
