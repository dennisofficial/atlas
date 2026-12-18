import { beforeEach, describe, expect, test } from 'bun:test'

import { REALTIME_CLIENT_SCRIPT } from '../realtime-script'
import { ROOM_PING_FRAME, ROOM_PONG_FRAME } from '../realtime-room'

type FrameEvent = { data: string }

class FakeSocket {
  static created: FakeSocket[] = []
  readyState = 0
  sent: string[] = []
  onopen: (() => void) | null = null
  onmessage: ((event: FrameEvent) => void) | null = null
  onclose: (() => void) | null = null
  onerror: (() => void) | null = null

  constructor(readonly url: string) {
    FakeSocket.created.push(this)
  }

  open(): void {
    this.readyState = 1
    this.onopen?.()
  }

  receive(frame: unknown): void {
    this.readyState = 1
    this.onmessage?.({ data: JSON.stringify(frame) })
  }

  receiveRaw(data: string): void {
    this.readyState = 1
    this.onmessage?.({ data })
  }

  drop(): void {
    this.readyState = 3
    this.onclose?.()
  }

  send(text: string): void {
    this.sent.push(text)
  }

  close(): void {
    this.readyState = 3
    this.onclose?.()
  }
}

type Timer = { id: number; run: () => void; delay: number }

const timersOf = () => {
  const queued: Timer[] = []
  let next = 1
  return {
    queued,
    setTimeout: (fn: () => void, delay: number) => {
      const id = next
      next += 1
      queued.push({ id, run: fn, delay })
      return id
    },
    clearTimeout: (id: number) => {
      const index = queued.findIndex((timer) => timer.id === id)
      if (index >= 0) queued.splice(index, 1)
    },
    runNext: () => {
      const timer = queued.shift()
      if (timer === undefined) throw new Error('no timer queued')
      timer.run()
      return timer
    },
  }
}

const listenersOf = () => {
  const listeners: Record<string, Array<() => void>> = {}
  const documentListeners = listeners
  return {
    listeners: documentListeners,
    at: (table: Record<string, Array<() => void>>) => ({
      addEventListener(type: string, fn: () => void) {
        table[type] = [...(table[type] ?? []), fn]
      },
      removeEventListener(type: string, fn: () => void) {
        table[type] = (table[type] ?? []).filter((entry) => entry !== fn)
      },
    }),
    emit: (table: Record<string, Array<() => void>>, type: string) => {
      for (const fn of table[type] ?? []) fn()
    },
  }
}

type Atlas = {
  realtime: {
    join(room: string): {
      on(type: string, handler: (value: never) => void): unknown
      send(data: unknown): boolean
      close(): void
    }
  }
}

type Harness = {
  atlas: Atlas
  windowEvents: Record<string, Array<() => void>>
  documentEvents: Record<string, Array<() => void>>
  document: { visibilityState: string }
  timer: ReturnType<typeof timersOf>
  emitWindow(type: string): void
  emitDocument(type: string): void
}

const harnessOf = (): Harness => {
  FakeSocket.created = []
  const listener = listenersOf()
  const windowEvents: Record<string, Array<() => void>> = {}
  const documentEvents: Record<string, Array<() => void>> = {}
  const windowFake = listener.at(windowEvents)
  const documentFake = { ...listener.at(documentEvents), visibilityState: 'visible' }
  const timer = timersOf()
  const run = new Function(
    'window',
    'document',
    'location',
    'WebSocket',
    'setTimeout',
    'clearTimeout',
    `${REALTIME_CLIENT_SCRIPT}\nreturn window`,
  ) as (
    window: unknown,
    document: unknown,
    location: unknown,
    socket: unknown,
    setTimeout: (fn: () => void, delay: number) => number,
    clearTimeout: (id: number) => void,
  ) => { atlas: Atlas }
  const loaded = run(
    windowFake,
    documentFake,
    { protocol: 'https:', host: 'abc.byatlas.site' },
    FakeSocket,
    timer.setTimeout,
    timer.clearTimeout,
  )
  return {
    atlas: loaded.atlas,
    windowEvents,
    documentEvents,
    document: documentFake,
    timer,
    emitWindow: (type) => listener.emit(windowEvents, type),
    emitDocument: (type) => listener.emit(documentEvents, type),
  }
}

const socketAt = (index: number): FakeSocket => {
  const socket = FakeSocket.created[index]
  if (socket === undefined) throw new Error(`no socket at ${index}`)
  return socket
}

const timerWithDelay = (harness: Harness, delay: number): Timer => {
  const found = harness.timer.queued.find((timer) => timer.delay === delay)
  if (found === undefined) throw new Error(`no timer of ${delay}ms`)
  return found
}

const runTimer = (harness: Harness, delay: number): void => {
  const found = timerWithDelay(harness, delay)
  harness.timer.queued.splice(harness.timer.queued.indexOf(found), 1)
  found.run()
}

const delaysOf = (harness: Harness): number[] =>
  harness.timer.queued.map((timer) => timer.delay).sort((left, right) => left - right)

const connect = (harness: Harness, room = 'game-abc') => {
  const events: string[] = []
  const messages: unknown[] = []
  const peers: number[] = []
  const joined = harness.atlas.realtime.join(room)
  joined.on('open', () => events.push('open'))
  joined.on('close', () => events.push('close'))
  joined.on('message', (data) => messages.push(data))
  joined.on('peers', (count) => peers.push(count))
  return { joined, events, messages, peers }
}

describe('realtime page client', () => {
  beforeEach(() => {
    FakeSocket.created = []
  })

  test('opens a websocket on the same origin with the room', () => {
    const harness = harnessOf()
    connect(harness, 'game-abc')

    expect(socketAt(0).url).toBe('wss://abc.byatlas.site/_atlas/realtime?room=game-abc')
  })

  test('encodes the room in the query', () => {
    const harness = harnessOf()
    connect(harness, 'a b/c')

    expect(socketAt(0).url).toBe('wss://abc.byatlas.site/_atlas/realtime?room=a%20b%2Fc')
  })

  test('uses ws on a plain http origin', () => {
    const harness = harnessOf()
    const run = new Function(
      'window',
      'document',
      'location',
      'WebSocket',
      'setTimeout',
      'clearTimeout',
      `${REALTIME_CLIENT_SCRIPT}\nreturn window`,
    ) as (...args: unknown[]) => { atlas: Atlas }
    const atlas = run(
      { addEventListener() {}, removeEventListener() {} },
      { addEventListener() {}, removeEventListener() {}, visibilityState: 'visible' },
      { protocol: 'http:', host: 'localhost:8787' },
      FakeSocket,
      harness.timer.setTimeout,
      harness.timer.clearTimeout,
    ).atlas
    atlas.realtime.join('lobby')

    expect(socketAt(0).url).toBe('ws://localhost:8787/_atlas/realtime?room=lobby')
  })

  test('fires open, message and peers', () => {
    const harness = harnessOf()
    const room = connect(harness)

    socketAt(0).open()
    socketAt(0).receive({ type: 'peers', count: 2 })
    socketAt(0).receive({ type: 'message', data: { moved: 1 } })

    expect(room.events).toEqual(['open'])
    expect(room.peers).toEqual([2])
    expect(room.messages).toEqual([{ moved: 1 }])
  })

  test('ignores a frame it cannot read', () => {
    const harness = harnessOf()
    const room = connect(harness)
    socketAt(0).open()
    socketAt(0).onmessage?.({ data: 'not json' })

    expect(room.messages).toEqual([])
  })

  test('send returns false while disconnected and true when open', () => {
    const harness = harnessOf()
    const room = connect(harness)

    expect(room.joined.send({ moved: 1 })).toBe(false)
    socketAt(0).open()
    expect(room.joined.send({ moved: 2 })).toBe(true)

    expect(socketAt(0).sent).toEqual(['{"type":"message","data":{"moved":2}}'])
  })

  test('send refuses a value over the limit', () => {
    const harness = harnessOf()
    const room = connect(harness)
    socketAt(0).open()

    expect(() => room.joined.send('a'.repeat(64 * 1024))).toThrow('realtime message exceeds 65536')
    expect(socketAt(0).sent).toEqual([])
  })

  test('reconnects with backoff after the connection drops', () => {
    const harness = harnessOf()
    const room = connect(harness)
    socketAt(0).open()
    socketAt(0).drop()

    expect(room.events).toEqual(['open', 'close'])
    expect(harness.timer.queued).toHaveLength(1)
    const delay = harness.timer.queued[0]?.delay ?? 0
    expect(delay).toBeGreaterThanOrEqual(500)
    expect(delay).toBeLessThanOrEqual(10000)

    harness.timer.runNext()
    expect(FakeSocket.created).toHaveLength(2)
    socketAt(1).open()
    expect(room.events).toEqual(['open', 'close', 'open'])
  })

  test('caps the backoff at ten seconds', () => {
    const harness = harnessOf()
    connect(harness)
    socketAt(0).open()

    const delays: number[] = []
    let index = 0
    for (let round = 0; round < 6; round += 1) {
      socketAt(index).drop()
      const timer = harness.timer.queued[0]
      if (timer === undefined) throw new Error('no retry queued')
      delays.push(timer.delay)
      harness.timer.runNext()
      index += 1
    }

    expect(delays[5]).toBe(10000)
    expect(Math.max(...delays)).toBe(10000)
  })

  test('retries at once when the network comes back', () => {
    const harness = harnessOf()
    connect(harness)
    socketAt(0).open()
    socketAt(0).drop()

    harness.emitWindow('online')

    expect(harness.timer.queued).toHaveLength(0)
    expect(FakeSocket.created).toHaveLength(2)
  })

  test('retries at once when the page becomes visible', () => {
    const harness = harnessOf()
    connect(harness)
    socketAt(0).open()
    socketAt(0).drop()

    harness.document.visibilityState = 'hidden'
    harness.emitDocument('visibilitychange')
    expect(FakeSocket.created).toHaveLength(1)

    harness.document.visibilityState = 'visible'
    harness.emitDocument('visibilitychange')
    expect(FakeSocket.created).toHaveLength(2)
  })

  test('does not retry while a connection is live', () => {
    const harness = harnessOf()
    connect(harness)
    socketAt(0).open()
    socketAt(0).drop()
    harness.timer.runNext()
    socketAt(1).open()

    harness.emitWindow('online')

    expect(FakeSocket.created).toHaveLength(2)
  })

  test('close stops the room and removes the listeners', () => {
    const harness = harnessOf()
    const room = connect(harness)
    socketAt(0).open()

    room.joined.close()
    harness.emitWindow('online')

    expect(socketAt(0).readyState).toBe(3)
    expect(FakeSocket.created).toHaveLength(1)
    expect(harness.timer.queued).toHaveLength(0)
  })

  test('refuses an empty room and one over 200 characters', () => {
    const harness = harnessOf()

    expect(() => harness.atlas.realtime.join('')).toThrow('realtime room is required')
    expect(() => harness.atlas.realtime.join('a'.repeat(201))).toThrow(
      'realtime room exceeds 200 characters',
    )
    expect(FakeSocket.created).toHaveLength(0)
  })

  test('returns the room from on', () => {
    const harness = harnessOf()
    const room = harness.atlas.realtime.join('lobby')

    expect(room.on('open', () => {})).toBe(room)
  })
})

describe('realtime heartbeat', () => {
  test('pings every twenty seconds while open', () => {
    const harness = harnessOf()
    connect(harness)
    socketAt(0).open()

    expect(delaysOf(harness)).toEqual([20000])
    runTimer(harness, 20000)
    expect(socketAt(0).sent).toEqual([ROOM_PING_FRAME])
    expect(delaysOf(harness)).toEqual([10000, 20000])
  })

  test('drops and reconnects a socket that never answers a ping', () => {
    const harness = harnessOf()
    const room = connect(harness)
    socketAt(0).open()
    runTimer(harness, 20000)

    runTimer(harness, 10000)

    expect(room.events).toEqual(['open', 'close'])
    expect(delaysOf(harness)).toHaveLength(1)
    harness.timer.runNext()
    expect(FakeSocket.created).toHaveLength(2)
    socketAt(1).open()
    expect(room.events).toEqual(['open', 'close', 'open'])
  })

  test('keeps a socket that answers with a pong and hides the pong', () => {
    const harness = harnessOf()
    const room = connect(harness)
    socketAt(0).open()
    runTimer(harness, 20000)

    socketAt(0).receiveRaw(ROOM_PONG_FRAME)

    expect(room.messages).toEqual([])
    expect(room.events).toEqual(['open'])
    expect(delaysOf(harness)).toEqual([20000])
  })

  test('treats any frame as a sign of life', () => {
    const harness = harnessOf()
    connect(harness)
    socketAt(0).open()
    runTimer(harness, 20000)

    socketAt(0).receive({ type: 'peers', count: 2 })

    expect(delaysOf(harness)).toEqual([20000])
  })

  test('drops a socket that stays silent after a message', () => {
    const harness = harnessOf()
    const room = connect(harness)
    socketAt(0).open()
    runTimer(harness, 20000)
    socketAt(0).receive({ type: 'message', data: 1 })

    runTimer(harness, 20000)
    runTimer(harness, 10000)

    expect(room.events).toEqual(['open', 'close'])
  })

  test('pings at once with a short deadline when the page becomes visible', () => {
    const harness = harnessOf()
    const room = connect(harness)
    socketAt(0).open()

    harness.emitDocument('visibilitychange')

    expect(socketAt(0).sent).toEqual([ROOM_PING_FRAME])
    expect(delaysOf(harness)).toEqual([3000, 20000])

    runTimer(harness, 3000)
    expect(room.events).toEqual(['open', 'close'])
    expect(delaysOf(harness)).toHaveLength(1)
  })

  test('pings at once with a short deadline when the network comes back', () => {
    const harness = harnessOf()
    connect(harness)
    socketAt(0).open()

    harness.emitWindow('online')

    expect(socketAt(0).sent).toEqual([ROOM_PING_FRAME])
    expect(delaysOf(harness)).toEqual([3000, 20000])
  })

  test('stops the heartbeat on close', () => {
    const harness = harnessOf()
    const room = connect(harness)
    socketAt(0).open()

    room.joined.close()

    expect(delaysOf(harness)).toEqual([])
  })
})
