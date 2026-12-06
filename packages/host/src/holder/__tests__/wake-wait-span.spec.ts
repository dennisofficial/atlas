import { toEventId, toRunId, toThreadId, type IdPort } from '@dltech/atlas-core'
import { ESpan } from '@dltech/atlas-observability'
import { RecordingTracer } from '@dltech/atlas-observability/testing'
import { describe, expect, it } from 'bun:test'

import { WorkspaceGate } from '../../calls/workspace-gate'
import { EWakeWait } from '../held-wake'
import { ELastWake, type HostTimers, type PrepareResult, type SandboxWakeWatch } from '../ports'
import { awaitWakeWithSpan } from '../wake-wait-span'

const THREAD = toThreadId('thread-1')
const START_MS = Date.parse('2026-12-01T10:00:00.000Z')

const clockOf = (): HostTimers => {
  let at = START_MS
  return {
    now: () => {
      at += 1
      return at
    },
    setTimeout: () => 0,
    clearTimeout: () => undefined,
    random: () => 0,
  }
}

const idsOf = (): IdPort =>
  ({ nextEventId: () => toEventId('7'), nextRunId: () => toRunId('run-1') }) as unknown as IdPort

const deferred = <T>(): { promise: Promise<T>; settle(value: T): void } => {
  let settle: (value: T) => void = () => undefined
  const promise = new Promise<T>((resolve) => {
    settle = resolve
  })
  return { promise, settle }
}

const watch: SandboxWakeWatch = {
  provider: 'agent37',
  instanceId: async () => 'inst-1',
  sleptForMs: async () => undefined,
  lastWake: () => ELastWake.Pending,
  wakeStartedAtMs: () => undefined,
}

const waitOn = (args: { gate: WorkspaceGate; trace: RecordingTracer; signal?: AbortSignal }) => ({
  sessionId: 'session-1',
  threadId: THREAD,
  trace: args.trace,
  watch,
  gate: args.gate,
  preparedBefore: true,
  signal: args.signal ?? new AbortController().signal,
  timers: clockOf(),
  ids: idsOf(),
  append: async () => undefined,
})

const flush = async (): Promise<void> => {
  for (let turn = 0; turn < 5; turn += 1) await Promise.resolve()
}

describe('holder.wake-wait span', () => {
  it('times the wait on a gate that is still pending and records the attempt', async () => {
    const trace = new RecordingTracer()
    const gate = new WorkspaceGate()
    const prepare = deferred<PrepareResult>()
    gate.arm(prepare.promise)
    const opened = performance.now()
    const waiting = awaitWakeWithSpan(waitOn({ gate, trace }))
    await flush()
    expect(trace.named(ESpan.WakeWait).map((span) => span.ended)).toEqual([false])

    const settled = performance.now()
    prepare.settle({ ok: true, reused: true, timings: { link: 4, reuse: 2 } })
    expect(await waiting).toEqual({ state: EWakeWait.Ready })
    const after = performance.now()

    const [span] = trace.named(ESpan.WakeWait)
    if (span === undefined) throw new Error('expected a holder.wake-wait span')
    expect(span.fields.sessionId).toBe('session-1')
    expect(span.fields.threadId).toBe(THREAD)
    expect(span.fields.extra).toEqual({ state: EWakeWait.Ready, reused: true })
    expect(span.fields.timings).toEqual({ link: 4, reuse: 2 })
    expect(span.startedAtMs).toBeGreaterThanOrEqual(opened - 1)
    expect(span.endedAtMs).toBeGreaterThanOrEqual(settled)
    expect(span.endedAtMs).toBeLessThanOrEqual(after + 1)
  })

  it('records nothing when the gate was already prepared', async () => {
    const trace = new RecordingTracer()
    const gate = new WorkspaceGate()
    expect(await awaitWakeWithSpan(waitOn({ gate, trace }))).toEqual({ state: EWakeWait.Ready })
    expect(trace.spans).toEqual([])
  })

  it('names a failed attempt and carries no reuse or timings', async () => {
    const trace = new RecordingTracer()
    const gate = new WorkspaceGate()
    gate.arm(Promise.resolve({ ok: false, reason: 'no capacity' }))
    const woke = await awaitWakeWithSpan(waitOn({ gate, trace }))
    expect(woke.state).toBe(EWakeWait.Failed)

    const [span] = trace.named(ESpan.WakeWait)
    expect(span?.fields.extra).toEqual({ state: EWakeWait.Failed })
    expect(span?.fields.timings).toBeUndefined()
  })

  it('ends the span at the abort without waiting for the attempt to settle', async () => {
    const trace = new RecordingTracer()
    const gate = new WorkspaceGate()
    const prepare = deferred<PrepareResult>()
    gate.arm(prepare.promise)
    const controller = new AbortController()
    const waiting = awaitWakeWithSpan(waitOn({ gate, trace, signal: controller.signal }))
    await flush()
    controller.abort()
    expect(await waiting).toEqual({ state: EWakeWait.Aborted })

    const [span] = trace.named(ESpan.WakeWait)
    expect(span?.fields.extra).toEqual({ state: EWakeWait.Aborted })
    expect(span?.ended).toBe(true)
  })
})
