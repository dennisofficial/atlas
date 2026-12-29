import { describe, expect, it } from 'bun:test'

import { ScriptedModel } from '@dltech/atlas-agent/testing'
import {
  EContextThreadKind,
  ESplitDecidedBy,
  ESplitKind,
  type SplitChoice,
  toThreadId,
} from '@dltech/atlas-core'
import { ESpan, ESpanOutcome } from '@dltech/atlas-observability'
import { RecordingTracer } from '@dltech/atlas-observability/testing'

import { ESummaryStatus, summarySpan, type SummarySpanArgs } from '../summary-telemetry'

const CHOICE: SplitChoice = {
  seq: 40,
  kind: ESplitKind.Turn,
  percent: 45,
  decidedBy: ESplitDecidedBy.Jev,
}

const spanOf = async (run: SummarySpanArgs['run']) => {
  const tracer = new RecordingTracer()
  await tracer
    .span({
      name: ESpan.Turn,
      root: true,
      run: () =>
        summarySpan({
          trace: tracer,
          threadId: toThreadId('thread-1'),
          model: new ScriptedModel([]),
          threadKind: EContextThreadKind.TopLevel,
          used: 402_000,
          window: 1_000_000,
          choice: CHOICE,
          thresholdTokens: 400_000,
          run,
        }),
    })
    .catch(() => undefined)
  return tracer.spans.find((span) => span.name === ESpan.ContextSummary)
}

describe('the summary span', () => {
  it('names who chose the split once', async () => {
    const span = await spanOf(async (report) => report(ESummaryStatus.Summarised))

    expect(span?.fields).toMatchObject({
      status: ESummaryStatus.Summarised,
      outcome: ESpanOutcome.Ok,
      extra: { decidedBy: ESplitDecidedBy.Jev, contextTokensBefore: 402_000 },
    })
    expect(span?.fields).not.toHaveProperty('reason')
  })

  it('is skipped when the run reports nothing and failed when it throws', async () => {
    const skipped = await spanOf(async () => {})
    const failed = await spanOf(async () => {
      throw new Error('refused')
    })

    expect(skipped?.fields).toMatchObject({ status: ESummaryStatus.Skipped })
    expect(failed?.fields).toMatchObject({
      status: ESummaryStatus.Failed,
      outcome: ESpanOutcome.Error,
    })
  })
})
