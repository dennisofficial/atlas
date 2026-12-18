import { MAX_ROOM_MESSAGE_BYTES, MAX_ROOM_NAME_CHARS } from '@dltech/atlas-artifacts'

export type RoomSocket = { send(data: string): void }

export const ROOM_PING_FRAME = '{"type":"ping"}'

export const ROOM_PONG_FRAME = '{"type":"pong"}'

export const ROOM_SOCKET_STALE_MS = 60_000

export const STALE_SOCKET_CLOSE_CODE = 1001

export type SocketLiveness = { acceptedAt: number; lastPongAt: number | null }

export const lastSeenAtOf = ({ acceptedAt, lastPongAt }: SocketLiveness): number =>
  lastPongAt === null ? acceptedAt : Math.max(acceptedAt, lastPongAt)

export function partitionLiveSockets<S extends RoomSocket>({
  sockets,
  now,
  staleAfterMs = ROOM_SOCKET_STALE_MS,
}: {
  sockets: readonly { socket: S; liveness: SocketLiveness }[]
  now: number
  staleAfterMs?: number
}): { live: S[]; stale: S[] } {
  const live: S[] = []
  const stale: S[] = []
  for (const entry of sockets) {
    const lastSeenAt = lastSeenAtOf(entry.liveness)
    if (now - lastSeenAt > staleAfterMs) stale.push(entry.socket)
    else live.push(entry.socket)
  }
  return { live, stale }
}

export const originProblemOf = ({
  origin,
  host,
}: {
  origin: string | null
  host: string
}): string | null => {
  if (origin === null || origin.length === 0) return null
  let parsed: URL
  try {
    parsed = new URL(origin)
  } catch {
    return 'request origin does not match the artifact'
  }
  return parsed.host === host ? null : 'request origin does not match the artifact'
}

export type ClientMessage =
  | { kind: 'message'; data: unknown }
  | { kind: 'drop' }
  | { kind: 'close'; code: number; reason: string }

export type SerializedData = { ok: true; text: string } | { ok: false; reason: string }

const encoder = new TextEncoder()

const decoder = new TextDecoder()

export const bytesOfText = (text: string): number => encoder.encode(text).length

export function roomNameProblem(name: string | null): string | null {
  if (name === null || name.length === 0) return 'room is required'
  if (name.length > MAX_ROOM_NAME_CHARS) return `room exceeds ${MAX_ROOM_NAME_CHARS} characters`
  return null
}

export function serializedDataOf(value: unknown): SerializedData {
  let text: string | undefined
  try {
    text = JSON.stringify(value)
  } catch {
    return { ok: false, reason: 'value must be json' }
  }
  if (text === undefined) return { ok: false, reason: 'value must be json' }
  if (bytesOfText(text) > MAX_ROOM_MESSAGE_BYTES) {
    return { ok: false, reason: `value exceeds ${MAX_ROOM_MESSAGE_BYTES} bytes` }
  }
  return { ok: true, text }
}

export function readClientMessageOf(raw: string | ArrayBuffer): ClientMessage {
  const bytes = typeof raw === 'string' ? bytesOfText(raw) : raw.byteLength
  if (bytes > MAX_ROOM_MESSAGE_BYTES) {
    return { kind: 'close', code: 1009, reason: 'message exceeds the room limit' }
  }
  const text = typeof raw === 'string' ? raw : decoder.decode(raw)
  let frame: unknown
  try {
    frame = JSON.parse(text)
  } catch {
    return { kind: 'close', code: 1003, reason: 'message must be json' }
  }
  if (typeof frame !== 'object' || frame === null) return { kind: 'drop' }
  const record = frame as { type?: unknown; data?: unknown }
  if (record.type !== 'message') return { kind: 'drop' }
  if (!('data' in record)) return { kind: 'drop' }
  return { kind: 'message', data: record.data }
}

export const messageFrameOf = (data: unknown): string => JSON.stringify({ type: 'message', data })

export const peersFrameOf = ({ count }: { count: number }): string =>
  JSON.stringify({ type: 'peers', count })

export function sendFrame({
  sockets,
  frame,
}: {
  sockets: readonly RoomSocket[]
  frame: string
}): number {
  let sent = 0
  for (const socket of sockets) {
    try {
      socket.send(frame)
      sent += 1
    } catch {}
  }
  return sent
}

export function broadcastMessage({
  sockets,
  data,
}: {
  sockets: readonly RoomSocket[]
  data: unknown
}): number {
  return sendFrame({ sockets, frame: messageFrameOf(data) })
}

export function broadcastToOthers({
  sockets,
  sender,
  data,
}: {
  sockets: readonly RoomSocket[]
  sender: RoomSocket
  data: unknown
}): number {
  const others = sockets.filter((socket) => socket !== sender)
  return sendFrame({ sockets: others, frame: messageFrameOf(data) })
}

export function broadcastPeers({ sockets }: { sockets: readonly RoomSocket[] }): number {
  return sendFrame({ sockets, frame: peersFrameOf({ count: sockets.length }) })
}
