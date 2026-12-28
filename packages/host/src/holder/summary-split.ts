import {
  decideSplit,
  EModelPurpose,
  ESplitFallback,
  SPLIT_TIMEOUT_MS,
  type ClassifierOutcome,
  type ClassifierPort,
  type SplitAsk,
  type SplitChoice,
  type SplitClassify,
  type SplitDecision,
  type SplitWindow,
} from '@dltech/atlas-core'
import type { LogPort } from '@dltech/atlas-observability'

import type { AutoSummaryRuntime } from './auto-summary'

const FALLBACK_MESSAGES: Readonly<Record<ESplitFallback, string>> = {
  [ESplitFallback.ClassifierOff]:
    'the split fell back to the middle because the classifier is off or unavailable',
  [ESplitFallback.NoPoints]:
    'the split fell back to the nearest point outside the band because the band had no point to ask about',
  [ESplitFallback.NoScores]: 'the split fell back to the middle because no point was scored',
}

const classifierOf = (runtime: AutoSummaryRuntime): SplitClassify | undefined => {
  const classifier = runtime.classifier
  if (classifier === undefined || runtime.classifierStatus?.on !== true) return undefined
  return async (ask: SplitAsk) => classify({ classifier, ask })
}

const classify = async (args: {
  classifier: ClassifierPort
  ask: SplitAsk
}): Promise<ClassifierOutcome | undefined> =>
  args.classifier
    .classify({
      state: args.ask.state,
      questions: args.ask.questions,
      signal: AbortSignal.timeout(SPLIT_TIMEOUT_MS),
      purpose: EModelPurpose.SummarySplit,
    })
    .catch(() => undefined)

const reportOf = (args: { decision: SplitDecision; log: LogPort | undefined }): void => {
  for (const fault of args.decision.faults) {
    args.log?.warn({
      source: 'holder.summary',
      message: 'a split batch failed twice, so its points could not be scored',
      data: { fault: fault.fault, detail: fault.detail },
    })
  }
  if (args.decision.fallback === undefined) return
  args.log?.info({
    source: 'holder.summary',
    message: FALLBACK_MESSAGES[args.decision.fallback],
    data: { asked: args.decision.asked, batches: args.decision.batches },
  })
}

export async function chooseSplitOf(args: {
  window: SplitWindow
  runtime: AutoSummaryRuntime
  log: LogPort | undefined
}): Promise<SplitChoice | undefined> {
  const decision = await decideSplit({
    window: args.window,
    classify: classifierOf(args.runtime),
  })
  reportOf({ decision, log: args.log })
  return decision.choice
}
