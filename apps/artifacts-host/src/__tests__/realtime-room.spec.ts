import { describe, expect, test } from 'bun:test'

import { MAX_ROOM_MESSAGE_BYTES } from '@dltech/atlas-artifacts'

import {
  broadcastMessage,
  broadcastPeers,
  broadcastToOthers,
  bytesOfText,
  lastSeenAtOf,
  originProblemOf,
  partitionLiveSockets,
  peersFrameOf,
  readClientMessageOf,
  roomNameProblem,
  sendFrame,
  serializedDataOf,
  type RoomSocket,
} from '../realtime-room'

type RecordingSocket = RoomSocket & { sent: string[]; fail: boolean }

const socketOf = (): RecordingSocket => {
  const socket: RecordingSocket = {
    sent: [],
    fail: false,
    send(data: string) {
      if (socket.fail) throw new Error('socket closed')
      socket.sent.push(data)
    },
  }
  return socket
}

const frameOf = (data: unknown): string => JSON.stringify({ type: 'message', data })

describe('room names', () => {
  test('requires a name', () => {
    expect(roomNameProblem(null)).toBe('room is required')
    expect(roomNameProblem('')).toBe('room is required')
  })

  test('accepts 200 characters and refuses 201', () => {
    expect(roomNameProblem('a'.repeat(200))).toBeNull()
    expect(roomNameProblem('a'.repeat(201))).toBe(`room exceeds 200 characters`)
  })
})

describe('client messages', () => {
  test('reads a message frame', () => {
    expect(readClientMessageOf(frameOf({ moved: 3 }))).toEqual({
      kind: 'message',
      data: { moved: 3 },
    })
  })

  test('reads a binary frame', () => {
    const bytes = new TextEncoder().encode(frameOf('hello'))
    expect(readClientMessageOf(bytes.buffer as ArrayBuffer)).toEqual({
      kind: 'message',
      data: 'hello',
    })
  })

  test('closes a socket that sends non-json with 1003', () => {
    expect(readClientMessageOf('not json')).toEqual({
      kind: 'close',
      code: 1003,
      reason: 'message must be json',
    })
  })

  test('closes a socket that sends more than the limit with 1009', () => {
    const frame = JSON.stringify({ type: 'message', data: 'a'.repeat(MAX_ROOM_MESSAGE_BYTES) })
    expect(bytesOfText(frame)).toBeGreaterThan(MAX_ROOM_MESSAGE_BYTES)
    expect(readClientMessageOf(frame)).toEqual({
      kind: 'close',
      code: 1009,
      reason: 'message exceeds the room limit',
    })
  })

  test('drops a frame that is not a message', () => {
    expect(readClientMessageOf('42')).toEqual({ kind: 'drop' })
    expect(readClientMessageOf('null')).toEqual({ kind: 'drop' })
    expect(readClientMessageOf(JSON.stringify({ type: 'peers', count: 2 }))).toEqual({
      kind: 'drop',
    })
    expect(readClientMessageOf(JSON.stringify({ type: 'message' }))).toEqual({ kind: 'drop' })
  })

  test('keeps a null data value', () => {
    expect(readClientMessageOf(frameOf(null))).toEqual({ kind: 'message', data: null })
  })
})

describe('broadcast', () => {
  test('sends a message to every socket', () => {
    const sockets = [socketOf(), socketOf()]
    const sent = broadcastMessage({ sockets, data: { ready: true } })

    expect(sent).toBe(2)
    expect(sockets[0]?.sent).toEqual([frameOf({ ready: true })])
    expect(sockets[1]?.sent).toEqual([frameOf({ ready: true })])
  })

  test('leaves the sender out of a peer message', () => {
    const sender = socketOf()
    const other = socketOf()
    const sent = broadcastToOthers({ sockets: [sender, other], sender, data: 1 })

    expect(sent).toBe(1)
    expect(sender.sent).toEqual([])
    expect(other.sent).toEqual([frameOf(1)])
  })

  test('tells every socket how many peers there are', () => {
    const sockets = [socketOf(), socketOf(), socketOf()]
    const sent = broadcastPeers({ sockets })

    expect(sent).toBe(3)
    expect(sockets[0]?.sent).toEqual([peersFrameOf({ count: 3 })])
  })

  test('keeps sending when one socket throws', () => {
    const closed = socketOf()
    closed.fail = true
    const open = socketOf()

    expect(sendFrame({ sockets: [closed, open], frame: 'x' })).toBe(1)
    expect(open.sent).toEqual(['x'])
  })
})

describe('publish data', () => {
  test('serializes a json value', () => {
    expect(serializedDataOf({ type: 'moved', version: 7 })).toEqual({
      ok: true,
      text: '{"type":"moved","version":7}',
    })
  })

  test('refuses a value json cannot carry', () => {
    expect(serializedDataOf(undefined)).toEqual({ ok: false, reason: 'value must be json' })
    const circular: Record<string, unknown> = {}
    circular.self = circular
    expect(serializedDataOf(circular)).toEqual({ ok: false, reason: 'value must be json' })
  })

  test('refuses a value over the limit', () => {
    expect(serializedDataOf('a'.repeat(MAX_ROOM_MESSAGE_BYTES))).toEqual({
      ok: false,
      reason: `value exceeds ${MAX_ROOM_MESSAGE_BYTES} bytes`,
    })
  })
})

describe('socket liveness', () => {
  const NOW = 1_700_000_000_000

  test('counts from the accept time until a pong arrives', () => {
    expect(lastSeenAtOf({ acceptedAt: NOW - 1000, lastPongAt: null })).toBe(NOW - 1000)
  })

  test('takes the later of the accept time and the last pong', () => {
    expect(lastSeenAtOf({ acceptedAt: NOW - 5000, lastPongAt: NOW - 1000 })).toBe(NOW - 1000)
    expect(lastSeenAtOf({ acceptedAt: NOW - 1000, lastPongAt: NOW - 5000 })).toBe(NOW - 1000)
  })

  test('keeps a socket that pinged within a minute', () => {
    const socket = socketOf()
    const { live, stale } = partitionLiveSockets({
      sockets: [{ socket, liveness: { acceptedAt: NOW - 120_000, lastPongAt: NOW - 30_000 } }],
      now: NOW,
    })

    expect(live).toEqual([socket])
    expect(stale).toEqual([])
  })

  test('keeps a socket accepted recently that has not pinged yet', () => {
    const socket = socketOf()
    const { live, stale } = partitionLiveSockets({
      sockets: [{ socket, liveness: { acceptedAt: NOW - 5_000, lastPongAt: null } }],
      now: NOW,
    })

    expect(live).toEqual([socket])
    expect(stale).toEqual([])
  })

  test('marks a socket silent for over a minute as stale', () => {
    const socket = socketOf()
    const { live, stale } = partitionLiveSockets({
      sockets: [{ socket, liveness: { acceptedAt: NOW - 300_000, lastPongAt: NOW - 61_000 } }],
      now: NOW,
    })

    expect(live).toEqual([])
    expect(stale).toEqual([socket])
  })

  test('marks a socket that never pinged long after connecting as stale', () => {
    const socket = socketOf()
    const { stale } = partitionLiveSockets({
      sockets: [{ socket, liveness: { acceptedAt: NOW - 90_000, lastPongAt: null } }],
      now: NOW,
    })

    expect(stale).toEqual([socket])
  })

  test('splits a mixed room', () => {
    const fresh = socketOf()
    const silent = socketOf()
    const { live, stale } = partitionLiveSockets({
      sockets: [
        { socket: fresh, liveness: { acceptedAt: NOW - 1000, lastPongAt: NOW - 1000 } },
        { socket: silent, liveness: { acceptedAt: NOW - 300_000, lastPongAt: NOW - 90_000 } },
      ],
      now: NOW,
    })

    expect(live).toEqual([fresh])
    expect(stale).toEqual([silent])
  })
})

describe('request origin', () => {
  test('allows a request without an origin', () => {
    expect(originProblemOf({ origin: null, host: 'abc.byatlas.site' })).toBeNull()
  })

  test('allows the artifact origin', () => {
    expect(
      originProblemOf({ origin: 'https://abc.byatlas.site', host: 'abc.byatlas.site' }),
    ).toBeNull()
  })

  test('refuses another site', () => {
    expect(originProblemOf({ origin: 'https://evil.example', host: 'abc.byatlas.site' })).toBe(
      'request origin does not match the artifact',
    )
  })

  test('refuses a null or unreadable origin', () => {
    expect(originProblemOf({ origin: 'null', host: 'abc.byatlas.site' })).toBe(
      'request origin does not match the artifact',
    )
    expect(originProblemOf({ origin: 'not a url', host: 'abc.byatlas.site' })).toBe(
      'request origin does not match the artifact',
    )
  })
})
