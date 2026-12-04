import { z } from 'zod'

import type { RecordEvent } from './event'

export enum ESandboxWakeOutcome {
  Ready = 'ready',
  Failed = 'failed',
}

export enum ESandboxWakeStage {
  Wake = 'wake',
  Setup = 'setup',
}

export enum ESandboxWakeFailure {
  Provider = 'provider',
  Deadline = 'deadline',
  Error = 'error',
}

export const sandboxWakeStartedSchema = z.object({
  type: z.literal('sandbox-wake-started'),
  wakeId: z.string().min(1),
  provider: z.string().min(1),
  instanceId: z.string().optional(),
  sleptForMs: z.number().int().min(0).optional(),
  wakeStartedAt: z.string().min(1).optional(),
})

export const sandboxWakeEndedSchema = z.object({
  type: z.literal('sandbox-wake-ended'),
  wakeId: z.string().min(1),
  outcome: z.enum(ESandboxWakeOutcome),
  durationMs: z.number().int().min(0),
  reason: z.string().optional(),
  report: z.string().optional(),
  stage: z.enum(ESandboxWakeStage).optional(),
  failure: z.enum(ESandboxWakeFailure).optional(),
  sandboxReason: z.string().optional(),
  inboxHead: z.number().int().min(0).optional(),
})

export type SandboxWakeStarted = z.infer<typeof sandboxWakeStartedSchema>
export type SandboxWakeEnded = z.infer<typeof sandboxWakeEndedSchema>

export enum ESandboxWakeState {
  Waking = 'waking',
  Ready = 'ready',
  Failed = 'failed',
  Interrupted = 'interrupted',
}

export type SandboxWake = {
  wakeId: string
  provider: string
  instanceId: string | undefined
  sleptForMs: number | undefined
  startedAt: string
  startedSeq: number
  state: ESandboxWakeState
  stage: ESandboxWakeStage
  durationMs: number | undefined
  reason: string | undefined
  report: string | undefined
  failure: ESandboxWakeFailure | undefined
  sandboxReason: string | undefined
}

const endedStateOf = (outcome: ESandboxWakeOutcome): ESandboxWakeState =>
  outcome === ESandboxWakeOutcome.Ready ? ESandboxWakeState.Ready : ESandboxWakeState.Failed

const supersedesWake = (event: RecordEvent): boolean =>
  event.type === 'sandbox-wake-started' || event.type === 'turn-ended'

export const sandboxWakesOf = (events: readonly RecordEvent[]): SandboxWake[] => {
  const wakes: SandboxWake[] = []
  const open = new Map<string, SandboxWake>()
  for (const event of events) {
    if (supersedesWake(event)) {
      for (const wake of open.values()) wake.state = ESandboxWakeState.Interrupted
      open.clear()
    }
    if (event.type === 'sandbox-wake-started') {
      const wake: SandboxWake = {
        wakeId: event.wakeId,
        provider: event.provider,
        instanceId: event.instanceId,
        sleptForMs: event.sleptForMs,
        startedAt: event.wakeStartedAt ?? event.at,
        startedSeq: event.seq,
        state: ESandboxWakeState.Waking,
        stage: ESandboxWakeStage.Wake,
        durationMs: undefined,
        reason: undefined,
        report: undefined,
        failure: undefined,
        sandboxReason: undefined,
      }
      wakes.push(wake)
      open.set(wake.wakeId, wake)
      continue
    }
    if (event.type !== 'sandbox-wake-ended') continue
    const wake = open.get(event.wakeId)
    if (wake === undefined) continue
    wake.state = endedStateOf(event.outcome)
    wake.stage = event.stage ?? ESandboxWakeStage.Wake
    wake.durationMs = event.durationMs
    wake.reason = event.reason
    wake.report = event.report
    wake.failure = event.failure
    wake.sandboxReason = event.sandboxReason
    open.delete(event.wakeId)
  }
  return wakes
}

export const openSandboxWakeOf = (events: readonly RecordEvent[]): SandboxWake | undefined =>
  sandboxWakesOf(events).find((wake) => wake.state === ESandboxWakeState.Waking)

const MINUTE_MS = 60_000
const MINUTES_PER_HOUR = 60

export const sleepAgeLabelOf = (sleptForMs: number): string => {
  const minutes = Math.round(sleptForMs / MINUTE_MS)
  const hours = Math.floor(minutes / MINUTES_PER_HOUR)
  if (hours === 0) return `${minutes} min`
  const rest = minutes % MINUTES_PER_HOUR
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`
}
