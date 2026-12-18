import { jsonError } from './data-http'
import type { ArtifactHostEnv } from './env'
import { REALTIME_PATH } from './realtime-script'
import { originProblemOf, roomNameProblem, serializedDataOf } from './realtime-room'

const ROOM_KEY_SEPARATOR = ':'

export const PUBLISH_PATH = '/publish'

export type RoomStub = { fetch(request: Request): Promise<Response> }

export type RoomLookup = (args: { subdomain: string; room: string }) => RoomStub | null

export const roomKeyOf = ({ subdomain, room }: { subdomain: string; room: string }): string =>
  `${subdomain}${ROOM_KEY_SEPARATOR}${room}`

export const roomLookupOf =
  (env: ArtifactHostEnv): RoomLookup =>
  ({ subdomain, room }) => {
    const rooms = env.ROOMS
    if (rooms === undefined) return null
    return rooms.get(rooms.idFromName(roomKeyOf({ subdomain, room })))
  }

export const realtimeRequested = (pathname: string): boolean => pathname === REALTIME_PATH

const upgradeRequested = (request: Request): boolean =>
  (request.headers.get('upgrade') ?? '').toLowerCase() === 'websocket'

const upgradeRequired = ({ method }: { method: string }): Response =>
  jsonError({
    status: 426,
    error: 'websocket upgrade required',
    method,
    headers: { Upgrade: 'websocket', Connection: 'Upgrade' },
  })

export async function handleRealtimeRequest({
  request,
  subdomain,
  roomOf,
}: {
  request: Request
  subdomain: string
  roomOf: RoomLookup
}): Promise<Response | null> {
  if (!realtimeRequested(new URL(request.url).pathname)) return null
  if (request.method !== 'GET') {
    return jsonError({
      status: 405,
      error: 'method not allowed',
      method: request.method,
      allow: 'GET',
    })
  }
  if (!upgradeRequested(request)) return upgradeRequired({ method: request.method })
  const origin = request.headers.get('origin')
  const host = request.headers.get('host') ?? new URL(request.url).host
  const originProblem = originProblemOf({ origin, host })
  if (originProblem !== null) {
    return jsonError({ status: 403, error: originProblem, method: request.method })
  }
  const room = new URL(request.url).searchParams.get('room')
  if (room === null) {
    return jsonError({ status: 400, error: 'room is required', method: request.method })
  }
  const problem = roomNameProblem(room)
  if (problem !== null) {
    return jsonError({ status: 400, error: problem, method: request.method })
  }
  const stub = roomOf({ subdomain, room })
  if (stub === null) {
    return jsonError({ status: 503, error: 'realtime is not configured', method: request.method })
  }
  return stub.fetch(request)
}

export async function publishToRoom({
  roomOf,
  subdomain,
  room,
  data,
}: {
  roomOf: RoomLookup
  subdomain: string
  room: string
  data: unknown
}): Promise<{ delivered: number }> {
  const problem = roomNameProblem(room)
  if (problem !== null) throw new Error(problem)
  const serialized = serializedDataOf(data)
  if (!serialized.ok) throw new Error(serialized.reason)
  const stub = roomOf({ subdomain, room })
  if (stub === null) throw new Error('realtime is not configured')
  const response = await stub.fetch(
    new Request(`https://artifact-room${PUBLISH_PATH}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: serialized.text,
    }),
  )
  if (!response.ok) throw new Error(`realtime publish failed (${response.status})`)
  const body = (await response.json()) as { delivered?: unknown }
  return { delivered: typeof body.delivered === 'number' ? body.delivered : 0 }
}
