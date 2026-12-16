import { describe, expect, it } from 'bun:test'

import type { RecordEvent, ThreadId } from '@dltech/atlas-core'
import { UnknownThreadError, type ControlPlane } from '@dltech/atlas-control'

import type { RemoteCalls } from '../../../calls/remote-calls'
import { AppendRetry } from '../append-retry'
import type { LeaseLostError } from '../lease-lost-error'
import type { RecordCache } from '../record-cache'

const BUDGET_MS = 2_500
const threadId = 'thread-1' as ThreadId

const fakeClock = () => {
  let now = 1_000
  const pending: Array<{ at: number; handler: () => void }> = []
  const timers = {
    now: () => now,
    random: () => 0,
    setTimeout: (handler: () => void, ms: number) => {
      pending.push({ at: now + ms, handler })
      return handler
    },
    clearTimeout: () => undefined,
  }
  const advance = async () => {
    pending.sort((a, b) => a.at - b.at)
    const next = pending.shift()
    if (next === undefined) return false
    now = Math.max(now, next.at)
    next.handler()
    await Promise.resolve()
    return true
  }
  return { timers, advance, startedAt: now }
}

const retryWith = (args: { outageEndsAt: number; random: () => number; failure?: Error }) => {
  const clock = fakeClock()
  const attemptTimes: number[] = []
  const lost: LeaseLostError[] = []
  const plane = {
    append: async (params: { events: RecordEvent[] }) => {
      attemptTimes.push(clock.timers.now())
      if (clock.timers.now() < args.outageEndsAt)
        throw args.failure ?? new Error('connection refused')
      return { ok: true as const, head: { seq: params.events.length, hash: 'h' } }
    },
  }
  const cache = {
    extend: () => undefined,
    reloadAfterEdit: async () => undefined,
    committedHashAtSeq: () => undefined,
  }
  const retry = new AppendRetry({
    plane: plane as unknown as ControlPlane,
    threadId,
    epoch: 1,
    cache: cache as unknown as RecordCache,
    daemonTools: new Set(),
    remoteCalls: {} as RemoteCalls,
    timers: { ...clock.timers, random: args.random },
    appendRetryMs: BUDGET_MS,
    isFenced: () => false,
    onLeaseLost: (error) => lost.push(error),
  })
  const commit = retry.commit({ threadId, events: [], blobs: [], resolved: new Map() }).then(
    () => 'committed' as const,
    (error: unknown) => error,
  )
  return { clock, commit, attemptTimes, lost }
}

const drive = async (args: { clock: ReturnType<typeof fakeClock>; commit: Promise<unknown> }) => {
  let done = false
  void args.commit.then(() => {
    done = true
  })
  for (let turn = 0; turn < 200 && !done; turn += 1) {
    await Promise.resolve()
    await Promise.resolve()
    await args.clock.advance()
  }
  return args.commit
}

describe('AppendRetry deadline', () => {
  it('reports a permanent failure without the error name or a retry', async () => {
    const { commit, attemptTimes } = retryWith({
      outageEndsAt: Number.POSITIVE_INFINITY,
      random: () => 0.5,
      failure: new UnknownThreadError(threadId),
    })
    expect(await commit).toMatchObject({
      message: 'append failed permanently: unknown thread thread-1',
    })
    expect(attemptTimes).toHaveLength(1)
  })

  it('makes a last attempt at the deadline when the schedule ends exactly there', async () => {
    const { clock, commit, attemptTimes, lost } = retryWith({
      outageEndsAt: 1_000 + BUDGET_MS - 50,
      random: () => 0.5,
    })
    const outcome = await drive({ clock, commit })
    expect(outcome).toBe('committed')
    expect(lost).toEqual([])
    expect(attemptTimes.at(-1)).toBeLessThanOrEqual(clock.startedAt + BUDGET_MS)
  })

  it('never sleeps past the deadline', async () => {
    const { clock, commit, attemptTimes } = retryWith({
      outageEndsAt: Number.POSITIVE_INFINITY,
      random: () => 0.5,
    })
    await drive({ clock, commit })
    const failingSince = attemptTimes[0] ?? 0
    expect(Math.max(...attemptTimes)).toBe(failingSince + BUDGET_MS)
  })

  it('self-fences with retry-exhausted when the store never answers', async () => {
    const { clock, commit, lost } = retryWith({
      outageEndsAt: Number.POSITIVE_INFINITY,
      random: () => 0.5,
    })
    const outcome = await drive({ clock, commit })
    expect(outcome).toBeInstanceOf(Error)
    expect(lost.map((error) => error.refusal)).toEqual(['retry-exhausted'])
  })
})
