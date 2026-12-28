import { EClassifierFault, type ClassifierOutcome } from '../ports/classifier.port'
import {
  askedKindsOf,
  ESplitDecidedBy,
  fallbackSplitOf,
  scoredSplitOf,
  tierPointsOf,
  type SplitChoice,
} from './split-choice'
import { splitBatchesOf, splitQuestionsOf, splitStateOf, type SplitQuestion } from './split-prompt'
import type { SplitWindow } from './split-window'

export enum ESplitFallback {
  ClassifierOff = 'classifier-off',
  NoPoints = 'no-points',
  NoScores = 'no-scores',
}

export type SplitAsk = {
  state: string
  questions: Record<string, SplitQuestion>
}

export type SplitClassify = (ask: SplitAsk) => Promise<ClassifierOutcome | undefined>

export type SplitFault = { fault: EClassifierFault; detail: string }

export type SplitDecision = {
  choice: SplitChoice | undefined
  asked: number
  batches: number
  fallback: ESplitFallback | undefined
  faults: readonly SplitFault[]
}

const ATTEMPTS = 2

const askOnce = async (args: {
  classify: SplitClassify
  ask: SplitAsk
}): Promise<ClassifierOutcome | undefined> => {
  try {
    return await args.classify(args.ask)
  } catch {
    return undefined
  }
}

async function askBatch(args: {
  classify: SplitClassify
  ask: SplitAsk
}): Promise<ClassifierOutcome | undefined> {
  let outcome: ClassifierOutcome | undefined
  for (let attempt = 0; attempt < ATTEMPTS; attempt += 1) {
    outcome = await askOnce(args)
    if (outcome?.ok === true) return outcome
  }
  return outcome
}

const faultOf = (outcome: ClassifierOutcome | undefined): SplitFault => {
  if (outcome === undefined) return { fault: EClassifierFault.Unavailable, detail: 'no answer' }
  if (outcome.ok) return { fault: EClassifierFault.Malformed, detail: 'an answer out of turn' }
  return { fault: outcome.fault, detail: outcome.detail }
}

const scoresOf = (args: { outcome: ClassifierOutcome; scores: Record<string, number> }): void => {
  if (!args.outcome.ok) return
  for (const [name, answer] of Object.entries(args.outcome.answers)) {
    if (typeof answer.noul === 'number') args.scores[name] = answer.noul
  }
}

const fallbackOf = (args: {
  window: SplitWindow
  fallback: ESplitFallback
  asked: number
  batches: number
  faults: readonly SplitFault[]
}): SplitDecision => ({
  choice: fallbackSplitOf(args.window.points),
  asked: args.asked,
  batches: args.batches,
  fallback: args.fallback,
  faults: args.faults,
})

export async function decideSplit(args: {
  window: SplitWindow
  classify?: SplitClassify | undefined
}): Promise<SplitDecision> {
  if (args.classify === undefined) {
    return fallbackOf({
      window: args.window,
      fallback: ESplitFallback.ClassifierOff,
      asked: 0,
      batches: 0,
      faults: [],
    })
  }
  const askedPoints = tierPointsOf({ points: args.window.points })
  const batches = splitBatchesOf(askedPoints)
  if (askedPoints.length === 0) {
    return fallbackOf({
      window: args.window,
      fallback: ESplitFallback.NoPoints,
      asked: 0,
      batches: 0,
      faults: [],
    })
  }
  const kinds = askedKindsOf({ points: args.window.points })
  const state = splitStateOf({ points: args.window.points, kinds })
  const scores: Record<string, number> = {}
  const faults: SplitFault[] = []
  for (const batch of batches) {
    const outcome = await askBatch({
      classify: args.classify,
      ask: { state, questions: splitQuestionsOf({ points: batch, state }) },
    })
    if (outcome?.ok === true) scoresOf({ outcome, scores })
    else faults.push(faultOf(outcome))
  }
  const choice =
    Object.keys(scores).length === 0
      ? undefined
      : scoredSplitOf({ points: args.window.points, scores })
  if (choice !== undefined && choice.decidedBy === ESplitDecidedBy.Jev) {
    return {
      choice,
      asked: askedPoints.length,
      batches: batches.length,
      fallback: undefined,
      faults,
    }
  }
  return fallbackOf({
    window: args.window,
    fallback: ESplitFallback.NoScores,
    asked: askedPoints.length,
    batches: batches.length,
    faults,
  })
}
