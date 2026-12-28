import { describe, expect, it } from 'bun:test'
import { ESessionStatus, EShellStatus, ETurnCause, type RecordEventBody } from '@dltech/atlas-core'
import {
  EStreamBlockKind,
  EStreamErrorCode,
  EStreamResetReason,
  type StreamServerMessage,
} from '@dltech/atlas-protocol'

import { COALESCE_FLUSH_MS } from '../follower-render'
import { EStreamConnectionState } from '../connection-machine'
import { memorySessionLog, type SessionLog } from '../session-log'
import { createSessionFollower, ESessionConnection } from '../session-follower'
import { createFakeScheduler, eventsMessage, headOf, mintEvents, mintUserEvents } from './support'

const turnStarted: RecordEventBody = {
  type: 'turn-started',
  turnId: 'turn-1',
  cause: ETurnCause.Input,
}
const openTurn = () => mintEvents({ bodies: [turnStarted, { type: 'user-said', text: 'a' }] })

const statusView = (params: { at: number; state?: ESessionStatus }): StreamServerMessage => ({
  type: 'view',
  id: 's1',
  name: 'status',
  at: params.at,
  value: {
    state: params.state ?? ESessionStatus.Idle,
    lease: { epoch: 1, holderHostId: 7, live: true },
  },
})

const sessionView = (params: { at: number; live: boolean }): StreamServerMessage => ({
  type: 'view',
  id: 's1',
  name: 'session',
  at: params.at,
  value: {
    at: params.at,
    status: {
      state: ESessionStatus.Idle,
      lease: { epoch: 1, holderHostId: 7, live: params.live },
    },
    context: null,
    compute: { costUsd: null, running: false, tick: null },
    spend: {
      rows: [],
      tally: {
        inputTokens: 0,
        outputTokens: 0,
        cacheReadTokens: 0,
        cacheWriteTokens: 0,
        uncachedInputTokens: 0,
        costUsd: null,
      },
    },
    checkouts: { repos: [], primary: null },
    pullRequests: [],
    subscriptions: [],
    mcpTasks: [],
    pluginViews: {},
  },
})

const setup = (log: SessionLog = memorySessionLog()) => {
  const clock = createFakeScheduler()
  const resnaps: string[] = []
  const follower = createSessionFollower({
    sessionId: 'session-1',
    log,
    scheduler: clock.scheduler,
    onResnap: () => resnaps.push('resnap'),
  })
  return { follower, clock, resnaps, log }
}

describe('the session follower', () => {
  it('applies event pages to the window and moves the cursor', () => {
    const { follower } = setup()
    const events = mintUserEvents({ count: 3 })
    follower.handleMessage(eventsMessage({ id: 's1', events, live: true }))
    const snapshot = follower.getSnapshot()
    expect(snapshot.events.map((event) => event.seq)).toEqual([1, 2, 3])
    expect(snapshot.cursor).toEqual(headOf(events))
  })

  it('keeps the log-derived status when a status frame disagrees', () => {
    const { follower } = setup()
    follower.handleMessage(eventsMessage({ id: 's1', events: openTurn(), live: true }))
    follower.handleMessage(statusView({ at: 2, state: ESessionStatus.Idle }))
    const status = follower.getSnapshot().status
    expect(status?.state).toBe(ESessionStatus.Resuming)
    expect(status?.lease).toEqual({ epoch: 0, holderHostId: null, live: false })
  })

  it('takes the lease of every session view, behind the cursor or not', () => {
    const { follower } = setup()
    follower.handleMessage(
      eventsMessage({ id: 's1', events: mintUserEvents({ count: 20 }), live: true }),
    )
    follower.handleMessage(sessionView({ at: 5, live: true }))
    expect(follower.getSnapshot().view?.status.lease.live).toBe(true)
    follower.handleMessage(sessionView({ at: 5, live: false }))
    expect(follower.getSnapshot().view?.status.lease.live).toBe(false)
    follower.handleMessage(sessionView({ at: 20, live: true }))
    expect(follower.getSnapshot().view?.status.lease.live).toBe(true)
    follower.handleMessage(sessionView({ at: 20, live: false }))
    expect(follower.getSnapshot().view?.status.lease.live).toBe(false)
  })

  it('sends a resnap request on a delta gap', () => {
    const { follower, resnaps } = setup()
    const key = { runId: 'run-1', step: 1, attempt: 0 }
    follower.handleMessage({ type: 'overlay', id: 's1', key, afterSeq: 0, blocks: [] })
    follower.handleMessage({
      type: 'delta',
      id: 's1',
      key,
      block: 'b0',
      kind: EStreamBlockKind.Text,
      from: 12,
      text: 'x',
    })
    expect(resnaps).toEqual(['resnap'])
  })

  it('clears the window and status on reset', () => {
    const { follower } = setup()
    follower.handleMessage(
      eventsMessage({ id: 's1', events: mintUserEvents({ count: 3 }), live: true }),
    )
    follower.handleMessage(sessionView({ at: 3, live: true }))
    follower.handleMessage({
      type: 'reset',
      id: 's1',
      reason: EStreamResetReason.Fork,
      tailFrom: 1,
    })
    const snapshot = follower.getSnapshot()
    expect(snapshot.events).toEqual([])
    expect(snapshot.cursor).toBeUndefined()
    expect(snapshot.status).toBeUndefined()
  })

  it('derives the connection from the machine phase and the live flag', () => {
    const { follower } = setup()
    const seen = (): ESessionConnection => follower.getSnapshot().connection
    follower.setConnection(EStreamConnectionState.Open)
    expect(seen()).toBe(ESessionConnection.CatchingUp)
    follower.handleMessage(
      eventsMessage({ id: 's1', events: mintUserEvents({ count: 2 }), live: false }),
    )
    expect(seen()).toBe(ESessionConnection.CatchingUp)
    follower.handleMessage(
      eventsMessage({
        id: 's1',
        events: mintUserEvents({
          count: 1,
          from: { seq: 2, hash: headOf(mintUserEvents({ count: 2 })).hash },
        }),
        live: true,
      }),
    )
    expect(seen()).toBe(ESessionConnection.Live)
    follower.setConnection(EStreamConnectionState.Backoff)
    expect(seen()).toBe(ESessionConnection.Reconnecting)
    follower.setConnection(EStreamConnectionState.Closed)
    expect(seen()).toBe(ESessionConnection.Offline)
    follower.setConnection(EStreamConnectionState.Open)
    expect(seen()).toBe(ESessionConnection.CatchingUp)
  })

  it('skips an event it cannot read and keeps the rest of the page', () => {
    const { follower, resnaps } = setup()
    const warned: unknown[][] = []
    const original = console.warn
    console.warn = (...args: unknown[]) => void warned.push(args)
    try {
      follower.setServerEventTypes(['from-the-future', 'user-said'])
      follower.setConnection(EStreamConnectionState.Open)
      const events = mintUserEvents({ count: 3 })
      const raw = [{ ...events[0] }, { seq: 2, type: 'from-the-future' }, { ...events[2] }]
      follower.handleMessage({
        type: 'events',
        id: 's1',
        events: raw,
        head: headOf(events),
        live: true,
      })
      const snapshot = follower.getSnapshot()
      expect(snapshot.connection).toBe(ESessionConnection.Live)
      expect(snapshot.events.map((event) => event.seq)).toEqual([1, 3])
      expect(snapshot.cursor).toEqual(headOf(events))
      expect(snapshot.skipped).toBe(1)
      expect(snapshot.writerAhead).toBe(true)
      expect(warned).toHaveLength(1)
      expect(String(warned[0]?.[0])).toContain('1')
      expect(resnaps).toEqual([])
    } finally {
      console.warn = original
    }
  })

  it('goes back to catching up and drops the open overlay when it resubscribes', () => {
    const { follower } = setup()
    const key = { runId: 'run-1', step: 1, attempt: 0 }
    follower.setConnection(EStreamConnectionState.Open)
    follower.handleMessage(
      eventsMessage({ id: 's1', events: mintUserEvents({ count: 1 }), live: true }),
    )
    follower.handleMessage({ type: 'overlay', id: 's1', key, afterSeq: 0, blocks: [] })
    follower.markResubscribing()
    const snapshot = follower.getSnapshot()
    expect(snapshot.connection).toBe(ESessionConnection.CatchingUp)
    expect(snapshot.overlay).toBeUndefined()
  })

  it('keeps one snapshot object until it flushes, then notifies once', () => {
    const { follower, clock } = setup()
    const first = follower.getSnapshot()
    expect(follower.getSnapshot()).toBe(first)
    let calls = 0
    const unsubscribe = follower.subscribe(() => void (calls += 1))
    follower.handleMessage(
      eventsMessage({ id: 's1', events: mintUserEvents({ count: 1 }), live: true }),
    )
    expect(calls).toBe(0)
    expect(follower.getSnapshot()).not.toBe(first)
    clock.advance(COALESCE_FLUSH_MS)
    expect(calls).toBe(1)
    follower.handleMessage({ type: 'pong' })
    clock.advance(COALESCE_FLUSH_MS)
    expect(calls).toBe(1)
    unsubscribe()
    follower.handleMessage(statusView({ at: 1 }))
    clock.advance(COALESCE_FLUSH_MS)
    expect(calls).toBe(1)
  })

  it('keeps an error frame in the snapshot until the next events page', () => {
    const { follower } = setup()
    follower.handleMessage({ type: 'error', id: 's1', code: EStreamErrorCode.Internal })
    expect(follower.getSnapshot().error).toBe(EStreamErrorCode.Internal)
    follower.handleMessage(
      eventsMessage({ id: 's1', events: mintUserEvents({ count: 1 }), live: true }),
    )
    expect(follower.getSnapshot().error).toBeUndefined()
  })
})

describe('live shell output', () => {
  const shellFrame = (args: { offset: number; text: string }) => ({
    type: 'frame' as const,
    id: 's1',
    frame: { type: 'shell-output' as const, shellId: 'shell-1', ...args },
  })

  it('keeps a tail per shell, appending only the bytes it has not seen', () => {
    const { follower } = setup()

    follower.handleMessage(shellFrame({ offset: 0, text: 'one\n' }))
    follower.handleMessage(shellFrame({ offset: 0, text: 'one\ntwo\n' }))
    follower.handleMessage(shellFrame({ offset: 4, text: 'two\nthree\n' }))
    follower.handleMessage(shellFrame({ offset: 0, text: 'one\n' }))

    expect(follower.getSnapshot().shells).toEqual({
      'shell-1': { text: 'one\ntwo\nthree\n', at: 14 },
    })
  })

  it('forgets the tail of a shell once its ending is in the journal', () => {
    const { follower } = setup()
    follower.handleMessage(shellFrame({ offset: 0, text: 'one\n' }))
    follower.handleMessage(
      eventsMessage({
        id: 's1',
        live: true,
        events: mintEvents({
          bodies: [
            {
              type: 'background-shell-ended',
              shellId: 'shell-1',
              command: 'ticker',
              status: EShellStatus.Exited,
              output: 'one\n',
              droppedCharacters: 0,
              remainingCharacters: 0,
            },
          ],
        }),
      }),
    )

    expect(follower.getSnapshot().shells).toEqual({})
  })

  it('starts over on a reset', () => {
    const { follower } = setup()
    follower.handleMessage(shellFrame({ offset: 0, text: 'one\n' }))

    follower.handleMessage({
      type: 'reset',
      id: 's1',
      reason: EStreamResetReason.Ahead,
      tailFrom: 0,
    })

    expect(follower.getSnapshot().shells).toEqual({})
  })
})
