import {
  EContextThreadKind,
  type ModelPort,
  type SplitChoice,
  type ThreadId,
} from '@dltech/atlas-core'
import { ESpan, ESpanOutcome, spanWith, type TracePort } from '@dltech/atlas-observability'

export enum ESummaryStatus {
  Summarised = 'summarised',
  Skipped = 'skipped',
  Failed = 'failed',
}

export type SummarySpanArgs = {
  trace: TracePort | undefined
  threadId: ThreadId
  model: ModelPort
  threadKind: EContextThreadKind
  used: number | null
  window: number | null
  choice: SplitChoice
  thresholdTokens: number
  run: (
    report: (args: { status: ESummaryStatus; contextTokensAfter?: number }) => void,
  ) => Promise<void>
}

export function summarySpan(args: SummarySpanArgs): Promise<void> {
  return spanWith(args.trace, {
    name: ESpan.ContextSummary,
    fields: {
      threadId: args.threadId,
      provider: args.model.identity.id,
      model: args.model.identity.modelId,
      reason: args.choice.decidedBy,
      extra: {
        threadKind: args.threadKind,
        thresholdTokens: args.thresholdTokens,
        splitKind: args.choice.kind,
        percent: args.choice.percent,
        decidedBy: args.choice.decidedBy,
        ...(args.used === null ? {} : { contextTokensBefore: args.used }),
        ...(args.window === null ? {} : { windowTokens: args.window }),
      },
    },
    run: async (span) => {
      let settled = false
      const report = (result: { status: ESummaryStatus; contextTokensAfter?: number }): void => {
        settled = true
        span.set({
          status: result.status,
          outcome: result.status === ESummaryStatus.Failed ? ESpanOutcome.Error : ESpanOutcome.Ok,
          extra:
            result.contextTokensAfter === undefined
              ? {}
              : { contextTokensAfter: result.contextTokensAfter },
        })
      }
      try {
        await args.run(report)
        if (!settled) report({ status: ESummaryStatus.Skipped })
      } catch (error) {
        if (!settled) report({ status: ESummaryStatus.Failed })
        throw error
      }
    },
  })
}
