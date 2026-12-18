import { describe, expect, it } from 'bun:test'

import { toThreadId, type ThreadId } from '@dltech/atlas-core'
import { ESpan } from '@dltech/atlas-observability'
import { RecordingTracer } from '@dltech/atlas-observability/testing'

import type { BranchObserver } from '../branch-observer'
import { HeldObservation } from '../held-observation'
import type { HeldSessionDeps } from '../held-session-deps'
import type { SessionRuntime } from '../ports'
import type { SessionRecord } from '../record/record-adapter'

const SESSION = 'session-preparation'
const THREAD_ID: ThreadId = toThreadId('thread-preparation')

type Gate = { promise: Promise<void>; open(): void }

const gateOf = (): Gate => {
  let open!: () => void
  const promise = new Promise<void>((resolve) => (open = resolve))
  return { promise, open }
}

const rigOf = (args?: { failRefresh?: boolean; gate?: Gate; gates?: Gate[]; restore?: Gate }) => {
  const order: string[] = []
  const warnings: unknown[] = []
  let requests = 0
  let refreshes = 0
  const trace = new RecordingTracer()
  const deps = {
    sessionId: SESSION,
    plane: {},
    ids: { nextRunId: () => 'run-preparation' },
    timers: { now: () => 0, setTimeout, clearTimeout },
    log: {
      info: () => undefined,
      warn: (line: unknown) => warnings.push(line),
      error: (line: unknown) => warnings.push(line),
    },
  } as unknown as HeldSessionDeps
  const branches = {
    refresh: async () => {
      refreshes += 1
      order.push('refresh')
      const gate = args?.gates?.[refreshes - 1] ?? args?.gate
      if (gate !== undefined) await gate.promise
      if (args?.failRefresh === true) throw new Error('branches down')
    },
    stop: () => order.push('stop'),
  } as unknown as BranchObserver
  const observation = new HeldObservation({
    deps,
    runtime: { trace } as unknown as SessionRuntime,
    record: {} as SessionRecord,
    threadId: THREAD_ID,
    branches,
    ...(args?.restore === undefined
      ? {}
      : { restoreRunning: () => args.restore?.promise ?? Promise.resolve() }),
    request: () => {
      requests += 1
    },
  })
  return {
    observation,
    trace,
    warnings,
    order,
    refreshes: () => refreshes,
    requests: () => requests,
  }
}

describe('preparing the final observation before an idle release', () => {
  it('prepares once, reports readiness, and finalises without a second read', async () => {
    const rig = rigOf()

    expect(rig.observation.prepareRelease()).toBe(false)
    expect(rig.observation.prepareRelease()).toBe(false)

    expect(await waitForReadiness(rig)).toBe(true)
    expect(rig.refreshes()).toBe(1)
    expect(rig.requests()).toBe(1)

    await rig.observation.observeBeforeRelease()

    expect(rig.refreshes()).toBe(1)
    const [span] = rig.trace.named(ESpan.ReleasePrepare)
    expect(span?.ended).toBe(true)
    expect(span?.parent).toBeUndefined()
    expect(span?.fields.sessionId).toBe(SESSION)
    expect(span?.fields.timings).toEqual({
      contextRestore: 0,
      contextRescan: 0,
      branchesRefresh: 0,
    })
  })

  it('starts a fresh snapshot when the generation was invalidated', async () => {
    const rig = rigOf()

    rig.observation.prepareRelease()
    rig.observation.invalidateRelease()
    await settleTicks(4)
    expect(rig.requests()).toBe(0)
    expect(rig.refreshes()).toBe(1)

    expect(rig.observation.prepareRelease()).toBe(false)
    expect(await waitForReadiness(rig)).toBe(true)
    expect(rig.refreshes()).toBe(2)
  })

  it('logs a failed observation and lets the release go ahead', async () => {
    const rig = rigOf({ failRefresh: true })

    rig.observation.prepareRelease()
    expect(await waitForReadiness(rig)).toBe(true)

    expect(rig.warnings.length).toBe(1)
    expect(rig.observation.prepareRelease()).toBe(true)
    await rig.observation.observeBeforeRelease()
    expect(rig.refreshes()).toBe(1)
  })

  it('never reawakens the holder once the observation stopped', async () => {
    const gate = gateOf()
    const rig = rigOf({ gate })

    rig.observation.prepareRelease()
    await untilRefreshed(rig)
    await rig.observation.stop()
    gate.open()
    await settleTicks(4)

    expect(rig.requests()).toBe(0)
    expect(rig.observation.prepareRelease()).toBe(false)
    await settleTicks(4)
    expect(rig.observation.prepareRelease()).toBe(false)
    expect(rig.refreshes()).toBe(1)
  })

  it('never finalises an old generation over the work that replaced it', async () => {
    const first = gateOf()
    const second = gateOf()
    const rig = rigOf({ gates: [first, second] })

    expect(rig.observation.prepareRelease()).toBe(false)
    await untilRefreshed(rig)
    rig.observation.invalidateRelease()
    expect(rig.observation.prepareRelease()).toBe(false)
    await untilRefreshed(rig)
    expect(rig.refreshes()).toBe(2)
    expect(rig.requests()).toBe(0)

    first.open()
    await settleTicks(4)
    expect(rig.observation.prepareRelease()).toBe(false)
    expect(rig.requests()).toBe(0)

    second.open()
    expect(await waitForReadiness(rig)).toBe(true)
    expect(rig.requests()).toBe(1)
    expect(rig.refreshes()).toBe(2)
  })

  it('shares the prepared work when it is finalised outside the guard', async () => {
    const rig = rigOf()

    await rig.observation.observeBeforeRelease()

    expect(rig.refreshes()).toBe(1)
    expect(rig.trace.named(ESpan.ReleasePrepare).length).toBe(1)
  })

  it('does not report readiness while a context restore is still running', async () => {
    const restore = gateOf()
    const rig = rigOf({ restore })

    expect(rig.observation.prepareRelease()).toBe(false)
    await untilRefreshed(rig)
    await settleTicks(4)
    expect(rig.observation.prepareRelease()).toBe(false)
    expect(rig.requests()).toBe(0)

    restore.open()
    expect(await waitForReadiness(rig)).toBe(true)
    expect(rig.requests()).toBe(1)
    expect(rig.trace.named(ESpan.ReleasePrepare).length).toBe(1)
  })

  it('reports readiness at once when no context restore is running', async () => {
    const rig = rigOf()

    expect(rig.observation.prepareRelease()).toBe(false)
    expect(await waitForReadiness(rig)).toBe(true)
    expect(rig.requests()).toBe(1)
  })
})

const waitForReadiness = async (rig: ReturnType<typeof rigOf>): Promise<boolean> => {
  for (let tick = 0; tick < 50; tick += 1) {
    if (rig.observation.prepareRelease()) return true
    await settleTicks(1)
  }
  return false
}

const untilRefreshed = async (rig: ReturnType<typeof rigOf>): Promise<void> => {
  const at = rig.refreshes()
  for (let tick = 0; tick < 50 && rig.refreshes() === at; tick += 1) await settleTicks(1)
}

const settleTicks = async (count: number): Promise<void> => {
  for (let tick = 0; tick < count; tick += 1) await new Promise<void>((done) => setImmediate(done))
}
