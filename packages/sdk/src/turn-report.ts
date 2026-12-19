import type { Event } from '@dltech/atlas-core'
import { ETurnStatus, type TurnOutcome } from '@dltech/atlas-agent'

import type { createSdkAnalytics } from './analytics'
import { turnCostOf, type SpendLedger } from './spend-ledger'
import type { SwitchableModelPort } from './switchable-model'

type SdkAnalytics = NonNullable<ReturnType<typeof createSdkAnalytics>>

export const turnReporter =
  ({
    analytics,
    spendLedger,
    model,
    events,
  }: {
    analytics: SdkAnalytics | undefined
    spendLedger: SpendLedger
    model: SwitchableModelPort
    events: () => readonly Event[]
  }) =>
  (outcome: TurnOutcome): void => {
    if (analytics === undefined) return
    try {
      const cost = turnCostOf({
        spend: spendLedger.lastForRun(outcome.runId),
        cost: model.traits().cost,
      })
      const identity = model.identity
      const toolCalls = events().filter(
        (event) => event.runId === outcome.runId && event.type === 'tool-called',
      ).length
      const failureKind = outcome.status === ETurnStatus.Failed ? outcome.failure?.kind : undefined
      analytics.captureTurnEnded({
        status: outcome.status,
        providerId: identity.id,
        modelId: identity.modelId,
        steps: cost.steps,
        toolCalls,
        durationMs: cost.durationMs,
        ...(cost.inputTokens === undefined ? {} : { inputTokens: cost.inputTokens }),
        ...(cost.outputTokens === undefined ? {} : { outputTokens: cost.outputTokens }),
        ...(cost.cacheReadTokens === undefined ? {} : { cacheReadTokens: cost.cacheReadTokens }),
        ...(failureKind === undefined ? {} : { failureKind }),
      })
    } catch {}
  }
