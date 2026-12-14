import { EAgentStatus } from '../agents/status'
import type { ThreadId } from '../events/ids'
import type { RunFailureAgent } from '../events/run-failure'
import type { RecordEvent } from '../record/event'
import { ERepairSource, type OpenStop, REPAIRABLE_FAILURE_KINDS } from './open-stop'

const agentOfEnding = (event: Extract<RecordEvent, { type: 'agent-ended' }>): RunFailureAgent => ({
  agentId: event.agentId,
  agentType: event.agentType,
  intent: event.intent,
})

export const stopOfFailure = (
  event: Extract<RecordEvent, { type: 'run-failed' }>,
): OpenStop | null => {
  if (!REPAIRABLE_FAILURE_KINDS.has(event.failure.kind)) return null
  return {
    seq: event.seq,
    at: event.at,
    source: ERepairSource.Failure,
    providerId: event.failure.providerId ?? null,
    accountId: event.failure.accountId ?? null,
    modelId: event.failure.modelId ?? null,
    kind: event.failure.kind,
    reason: null,
    resetAt: event.failure.resetAt ?? null,
    main: true,
    agent: null,
  }
}

export const stopOfEnding = (
  event: Extract<RecordEvent, { type: 'agent-ended' }>,
): OpenStop | null => {
  const failure = event.failure
  if (event.status !== EAgentStatus.Failed || failure === undefined) return null
  if (!REPAIRABLE_FAILURE_KINDS.has(failure.kind)) return null
  return {
    seq: event.seq,
    at: event.at,
    source: ERepairSource.Failure,
    providerId: failure.providerId ?? null,
    accountId: failure.accountId ?? null,
    modelId: failure.modelId ?? null,
    kind: failure.kind,
    reason: null,
    resetAt: failure.resetAt ?? null,
    main: false,
    agent: agentOfEnding(event),
  }
}

const dismisses = ({ stop, failureSeq }: { stop: OpenStop; failureSeq: number }): boolean =>
  stop.seq === failureSeq

export function failureStopsOf({
  mainThreadId,
  events,
}: {
  mainThreadId: ThreadId
  events: readonly RecordEvent[]
}): readonly OpenStop[] {
  const openMain = new Map<number, OpenStop>()
  const openChild = new Map<string, OpenStop>()
  for (const event of events) {
    switch (event.type) {
      case 'run-failed': {
        const stop = stopOfFailure(event)
        if (stop !== null && event.threadId === mainThreadId) openMain.set(stop.seq, stop)
        break
      }
      case 'run-failure-dismissed': {
        for (const [seq, stop] of openMain) {
          if (dismisses({ stop, failureSeq: event.failureSeq })) openMain.delete(seq)
        }
        for (const [agentId, stop] of openChild) {
          if (dismisses({ stop, failureSeq: event.failureSeq })) openChild.delete(agentId)
        }
        break
      }
      case 'turn-started': {
        if (event.threadId === mainThreadId) openMain.clear()
        break
      }
      case 'user-said': {
        openChild.clear()
        if (event.threadId === mainThreadId) openMain.clear()
        break
      }
      case 'agent-ended': {
        openChild.delete(event.agentId)
        const stop = stopOfEnding(event)
        if (stop !== null) openChild.set(event.agentId, stop)
        break
      }
      case 'agent-restarted': {
        openChild.delete(event.agentId)
        break
      }
      default:
        break
    }
  }
  return [...openMain.values(), ...openChild.values()]
}
