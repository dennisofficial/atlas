import type { ThreadId } from '@dltech/atlas-core'
import { ESpan, spanWith, type TracePort } from '@dltech/atlas-observability'

import type { WorkspaceGate } from '../calls/workspace-gate'
import { awaitSandboxWake, type WakeWaitResult } from './held-wake'
import type { PrepareResult } from './ports'

type WakeWaitArgs = Parameters<typeof awaitSandboxWake>[0]

const preparedAttemptOf = async (
  gate: WorkspaceGate,
): Promise<Extract<PrepareResult, { ok: true }> | undefined> => {
  if (gate.settled === 'pending') return undefined
  const result = await gate.result.then(
    (outcome) => outcome,
    () => undefined,
  )
  return result?.ok === true ? result : undefined
}

export const awaitWakeWithSpan = async (
  args: WakeWaitArgs & { threadId: ThreadId; trace: TracePort | undefined },
): Promise<WakeWaitResult> => {
  const { gate } = args
  if (gate === undefined || gate.settled === 'prepared') return awaitSandboxWake(args)
  const { trace, threadId, ...wait } = args
  return spanWith(trace, {
    name: ESpan.WakeWait,
    root: true,
    fields: { sessionId: wait.sessionId, threadId },
    run: async (span) => {
      const woke = await awaitSandboxWake(wait)
      const attempt = await preparedAttemptOf(gate)
      span.set({
        extra: {
          state: woke.state,
          ...(attempt?.reused === undefined ? {} : { reused: attempt.reused }),
        },
        ...(attempt?.timings === undefined ? {} : { timings: attempt.timings }),
      })
      return woke
    },
  })
}
