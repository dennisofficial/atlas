import { describe, expect, it } from 'bun:test'

import type { ControlPlane } from '@dltech/atlas-control'
import {
  foldHostState,
  initialHostState,
  toRunId,
  toThreadId,
  type EventDraft,
  type InboxEntry,
  type RecordEvent,
} from '@dltech/atlas-core'

import { InboxIntake } from '../inbox-intake'
import { EIntakeScope } from '../intake-scope'
import type { OperatorAnswerHandling, OperatorAnswerIntake } from '../operator-answer'
import type { AppendBody, SessionRecord } from '../record/record-adapter'
import { eventsOf } from './operator-answer-rig'

const NOW = Date.parse('2026-12-05T12:00:00.000Z')
const PROMPTLY_MS = 50

const answerOf = (inboxId: number, payload: Record<string, unknown>): InboxEntry => ({
  sessionId: 'session-1',
  inboxId,
  kind: 'operator-answer',
  payload: JSON.stringify({ callId: 'call_9', ...payload }),
  postedAt: new Date(NOW).toISOString(),
  consumedSeq: null,
  threadId: null,
  senderSessionId: null,
})

const valueOf = (inboxId: number): InboxEntry => answerOf(inboxId, { sealedValue: 'sealed.dmFs' })
const cancelOf = (inboxId: number): InboxEntry => answerOf(inboxId, { cancel: true })

const settlesWithin = async <T>(work: Promise<T>): Promise<T | 'timeout'> =>
  await Promise.race([
    work,
    new Promise<'timeout'>((resolve) => setTimeout(() => resolve('timeout'), PROMPTLY_MS)),
  ])

const podOf = () => {
  const ready = Promise.withResolvers<boolean>()
  const waits: AbortSignal[] = []
  const podReady = async (signal: AbortSignal): Promise<boolean> => {
    waits.push(signal)
    if (signal.aborted) return false
    return await new Promise<boolean>((resolve) => {
      signal.addEventListener('abort', () => resolve(false), { once: true })
      void ready.promise.then(resolve)
    })
  }
  return {
    podReady,
    waits,
    wake: () => ready.resolve(true),
  }
}

const rigOf = (rows: InboxEntry[]) => {
  const appended: AppendBody[] = []
  const delivered: number[] = []
  const closed: number[] = []
  const pod = podOf()
  const open = () => closed.length === 0 && delivered.length === 0
  const handle = async (row: InboxEntry, handling?: OperatorAnswerHandling) => {
    if (!open()) return { wakesTurn: false }
    if (row.payload.includes('"cancel"')) {
      closed.push(row.inboxId)
      return { wakesTurn: true }
    }
    if (handling?.podless === true) return { wakesTurn: false, pending: true }
    delivered.push(row.inboxId)
    return { wakesTurn: true }
  }
  const operatorAnswers: OperatorAnswerIntake = {
    handle,
    cancelOpen: async () => undefined,
    podReady: pod.podReady,
  }
  const events = () => eventsOf(appended as unknown as EventDraft[])
  const record = {
    append: async ({ drafts }: { drafts: readonly AppendBody[] }) => {
      appended.push(...drafts)
    },
    eventCache: () => ({
      ready: async () => undefined,
      loadedEvents: events,
      hostState: () =>
        foldHostState({
          state: initialHostState,
          events: events() as unknown as RecordEvent[],
        }),
    }),
  } as unknown as SessionRecord
  const isLogged = (row: InboxEntry) =>
    appended.some((draft) => 'inboxId' in draft && draft.inboxId === row.inboxId)
  const intake = new InboxIntake({
    plane: {
      readInbox: async () => rows.filter((row) => !isLogged(row)),
      readInboxEntry: async ({ inboxId }: { inboxId: number }) =>
        rows.find((row) => row.inboxId === inboxId),
    } as unknown as ControlPlane,
    sessionId: 'session-1',
    record,
    scope: EIntakeScope.Main,
    threadId: toThreadId('thread-1'),
    runId: () => toRunId('run-1'),
    operatorAnswers,
  })
  const consumed = () =>
    appended.flatMap((draft) => (draft.type === 'input-consumed' ? [draft.inboxId] : []))
  return { intake, pod, delivered, closed, consumed }
}

const logStaged = (intake: InboxIntake) =>
  intake.logStaged({ willDrain: () => false, prepared: () => false })

describe('an in-turn drain that waits for the pod', () => {
  it('lets a stop interrupt the wait after a staged log queued behind it, and keeps the answer deliverable', async () => {
    const rig = rigOf([valueOf(1)])
    const turn = new AbortController()

    const preparing = rig.intake.prepare({ signal: turn.signal })
    expect(await settlesWithin(logStaged(rig.intake))).not.toBe('timeout')
    turn.abort('stop')

    expect(await settlesWithin(preparing)).toEqual({ drafts: [], wakesTurn: false })
    expect(rig.delivered).toEqual([])
    expect(rig.consumed()).toEqual([])

    rig.pod.wake()
    const next = await rig.intake.prepare({ signal: new AbortController().signal })

    expect(next.wakesTurn).toBe(true)
    expect(rig.delivered).toEqual([1])
    expect(rig.consumed()).toEqual([1])
  })

  it('closes the call at once when a cancel is posted during the wait', async () => {
    const rows = [valueOf(1)]
    const rig = rigOf(rows)
    const turn = new AbortController()

    const preparing = rig.intake.prepare({ signal: turn.signal })
    await settlesWithin(Promise.resolve())
    rows.push(cancelOf(2))
    await logStaged(rig.intake)

    expect(await settlesWithin(preparing)).toEqual({ drafts: [], wakesTurn: true })
    expect(rig.closed).toEqual([2])
    expect(rig.delivered).toEqual([])
    expect(rig.consumed()).toEqual([2])

    await rig.intake.prepare({ signal: turn.signal })

    expect(rig.delivered).toEqual([])
    expect(rig.consumed().toSorted()).toEqual([1, 2])
  })

  it('delivers once after the pod is ready and re-checks the row inside the queue', async () => {
    const rig = rigOf([valueOf(1)])

    const preparing = rig.intake.prepare({ signal: new AbortController().signal })
    const racing = rig.intake.prepare({ signal: new AbortController().signal })
    rig.pod.wake()

    expect((await preparing).wakesTurn || (await racing).wakesTurn).toBe(true)
    expect(rig.delivered).toEqual([1])
    expect(rig.consumed()).toEqual([1])
  })

  it('does not wait for the pod without a turn signal', async () => {
    const rig = rigOf([valueOf(1)])

    expect(await settlesWithin(rig.intake.prepare())).toEqual({ drafts: [], wakesTurn: false })
    expect(rig.pod.waits.every((signal) => signal.aborted)).toBe(true)
    expect(rig.delivered).toEqual([])
  })

  it('does not wait for the pod before the wake', async () => {
    const rig = rigOf([valueOf(1)])

    const outcome = await rig.intake.prepare({
      podless: true,
      signal: new AbortController().signal,
    })

    expect(outcome.wakesTurn).toBe(false)
    expect(rig.pod.waits).toEqual([])
  })
})
