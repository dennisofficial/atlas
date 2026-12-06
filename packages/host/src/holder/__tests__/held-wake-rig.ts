import { toEventId, toRunId, type IdPort } from '@dltech/atlas-core'

import { WorkspaceGate } from '../../calls/workspace-gate'
import { awaitSandboxWake } from '../held-wake'
import { ELastWake, type HostTimers, type PrepareResult, type SandboxWakeWatch } from '../ports'
import type { AppendBody } from '../record/append-drafts'

export const START_MS = Date.parse('2026-11-30T10:00:00.000Z')

type Clock = HostTimers & { advance(ms: number): void }

const clockOf = (): Clock => {
  let at = START_MS
  let due: { at: number; handler: () => void }[] = []
  return {
    now: () => at,
    setTimeout: (handler, ms) => {
      const entry = { at: at + ms, handler }
      due.push(entry)
      return entry
    },
    clearTimeout: (timer) => {
      due = due.filter((entry) => entry !== timer)
    },
    random: () => 0,
    advance: (ms) => {
      at += ms
      const ready = due.filter((entry) => entry.at <= at)
      due = due.filter((entry) => entry.at > at)
      for (const entry of ready) entry.handler()
    },
  }
}

const idsOf = (): IdPort => {
  let next = 7
  const nextEventId = () => {
    const id = toEventId(String(next))
    next += 1
    return id
  }
  return { nextEventId, nextRunId: () => toRunId('run-1') } as unknown as IdPort
}

const deferred = <T>(): { promise: Promise<T>; settle(value: T): void } => {
  let settle: (value: T) => void = () => undefined
  const promise = new Promise<T>((resolve) => {
    settle = resolve
  })
  return { promise, settle }
}

export const setup = (
  args: {
    waking?: boolean
    lastWake?: ELastWake
    instanceId?: () => Promise<string | undefined>
    sleptForMs?: () => Promise<number | undefined>
    inboxHead?: number
    wakeStartedAtMs?: number
    preparedBefore?: boolean
  } = {},
) => {
  const clock = clockOf()
  const gate = new WorkspaceGate()
  let prepare = deferred<PrepareResult>()
  let lastWake = args.lastWake ?? ELastWake.Pending
  const watch: SandboxWakeWatch = {
    provider: 'agent37',
    instanceId: args.instanceId ?? (async () => 'inst-1'),
    sleptForMs: args.sleptForMs ?? (async () => undefined),
    lastWake: () => lastWake,
    wakeStartedAtMs: () => args.wakeStartedAtMs,
  }
  if (args.waking ?? true) gate.arm(prepare.promise)
  const appended: AppendBody[] = []
  const controller = new AbortController()
  const wait = () =>
    awaitSandboxWake({
      sessionId: 'session-1',
      watch,
      gate,
      preparedBefore: args.preparedBefore ?? true,
      signal: controller.signal,
      timers: clock,
      ids: idsOf(),
      inboxHead: args.inboxHead,
      append: async (drafts) => {
        appended.push(...drafts)
      },
    })
  const rearm = (): void => {
    prepare = deferred<PrepareResult>()
    gate.arm(prepare.promise)
    lastWake = ELastWake.Pending
  }
  const finishWake = (state: ELastWake): void => {
    lastWake = state
  }
  return {
    clock,
    gate,
    appended,
    controller,
    wait,
    rearm,
    finishWake,
    settle: (result: PrepareResult) => prepare.settle(result),
  }
}

export const flush = async (): Promise<void> => {
  for (let turn = 0; turn < 5; turn += 1) await Promise.resolve()
}
