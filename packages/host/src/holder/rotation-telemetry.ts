import {
  latestRotationOf,
  projectedRequestTokens,
  type EContextThreadKind,
  type Event,
  type ModelPort,
  type ReliefPolicy,
  type ThreadId,
} from '@dltech/atlas-core'
import { ESpan, ESpanOutcome, spanWith, type TracePort } from '@dltech/atlas-observability'

export enum ERotationReason {
  Self = 'self',
  Forced = 'forced',
  Auto = 'auto',
  Manual = 'manual',
}

export enum ERotationStatus {
  Rotated = 'rotated',
  Refused = 'refused',
  Pending = 'pending',
  Held = 'held',
}

type Extra = Record<string, string | number | boolean>

export type RotationSpanArgs = {
  trace: TracePort | undefined
  root: boolean
  threadId: ThreadId
  model: ModelPort
  reason: ERotationReason
  threadKind: EContextThreadKind
  used: number | null
  window: number | null
  policy: ReliefPolicy
  eventsBefore: readonly Event[]
  afterNudge: boolean
  runningAgents: number
  instructed: boolean
  lastFixedChars: number | undefined
  eventsAfter: () => readonly Event[]
  run: () => Promise<ERotationStatus>
}

const thresholdsOf = (args: RotationSpanArgs): Extra => {
  if (args.reason === ERotationReason.Auto) return { atPercent: args.policy.atPercent }
  const rotateAtTokens = args.policy.tokens?.rotateAtTokens
  if (args.reason !== ERotationReason.Forced || rotateAtTokens === undefined) return {}
  return { thresholdTokens: rotateAtTokens }
}

const contextTokensAfterOf = (args: RotationSpanArgs): Extra => {
  if (args.lastFixedChars === undefined) return {}
  const handoff = latestRotationOf(args.eventsAfter())?.handoff
  if (handoff === undefined) return {}
  const after = projectedRequestTokens({
    events: args.eventsBefore,
    nextRequestChars: args.lastFixedChars + handoff.length,
  })
  return after === null ? {} : { contextTokensAfter: after }
}

const rotationExtraOf = (args: RotationSpanArgs & { status: ERotationStatus }): Extra => ({
  threadKind: args.threadKind,
  ...(args.used === null ? {} : { contextTokensBefore: args.used }),
  ...(args.status === ERotationStatus.Rotated ? contextTokensAfterOf(args) : {}),
  ...(args.window === null ? {} : { windowTokens: args.window }),
  ...thresholdsOf(args),
  afterNudge: args.afterNudge,
  runningAgents: args.runningAgents,
  instructed: args.instructed,
})

const outcomeOf = (status: ERotationStatus): ESpanOutcome =>
  status === ERotationStatus.Refused ? ESpanOutcome.Error : ESpanOutcome.Ok

export function rotationSpan(args: RotationSpanArgs): Promise<ERotationStatus> {
  return spanWith(args.trace, {
    name: ESpan.ContextRotation,
    root: args.root,
    fields: {
      threadId: args.threadId,
      provider: args.model.identity.id,
      model: args.model.identity.modelId,
      reason: args.reason,
    },
    run: async (span) => {
      const settle = (status: ERotationStatus): void =>
        span.set({
          status,
          outcome: outcomeOf(status),
          extra: rotationExtraOf({ ...args, status }),
        })
      try {
        const status = await args.run()
        settle(status)
        return status
      } catch (error) {
        settle(ERotationStatus.Refused)
        throw error
      }
    },
  })
}

export function nudgeSpan(args: {
  trace: TracePort | undefined
  threadId: ThreadId
  model: ModelPort
  threadKind: EContextThreadKind
  contextTokens: number
  thresholdTokens: number
  window: number | null
  policy: ReliefPolicy
  run: () => Promise<void>
}): Promise<void> {
  const tokens = args.policy.tokens
  return spanWith(args.trace, {
    name: ESpan.ContextNudge,
    fields: {
      threadId: args.threadId,
      provider: args.model.identity.id,
      model: args.model.identity.modelId,
      extra: {
        threadKind: args.threadKind,
        contextTokens: args.contextTokens,
        thresholdTokens: args.thresholdTokens,
        ...(tokens === undefined ? {} : { rotateAtTokens: tokens.rotateAtTokens }),
        ...(args.window === null ? {} : { windowTokens: args.window }),
      },
    },
    run: async (span) => {
      try {
        await args.run()
        span.set({ outcome: ESpanOutcome.Ok })
      } catch (error) {
        span.set({ outcome: ESpanOutcome.Error })
        throw error
      }
    },
  })
}
