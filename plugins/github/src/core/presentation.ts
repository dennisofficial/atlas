import {
  ESubscriptionTone,
  neutralPresentationOf,
  type SubscriptionPresentation,
  type SubscriptionPresentationInput,
  type SubscriptionPresenters,
} from '@dltech/atlas-core'

import { GITHUB_RUN_PROVIDER, runSelectorTitleOf, runTargetOf, type RunTarget } from './run-target'
import { GITHUB_PROVIDER, labelOf, targetOf } from './target'

const runTitleOf = (target: RunTarget): string =>
  target.kind === 'run' ? `run ${target.runId}` : runSelectorTitleOf(target)

export const presentPullRequest = (
  input: SubscriptionPresentationInput,
): SubscriptionPresentation => {
  const target = targetOf(input.target)
  if (target === null) return neutralPresentationOf(input)
  return {
    icon: 'git-pull-request',
    tone: ESubscriptionTone.Open,
    title: labelOf(target),
    meta: ['Pull request'],
  }
}

export const presentWorkflowRun = (
  input: SubscriptionPresentationInput,
): SubscriptionPresentation => {
  const target = runTargetOf(input.target)
  return {
    icon: 'circle-play',
    tone: ESubscriptionTone.Running,
    title: target === null ? input.label : runTitleOf(target),
    meta: ['Workflow run'],
  }
}

export const githubPresenters: SubscriptionPresenters = {
  [GITHUB_PROVIDER]: presentPullRequest,
  [GITHUB_RUN_PROVIDER]: presentWorkflowRun,
}
