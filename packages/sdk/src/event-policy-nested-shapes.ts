import type {
  AgentModel,
  ContextPart,
  FilesChanged,
  ModelUsage,
  NoticeStamp,
  OomMemory,
  ObservedBranch,
  ObservedRemote,
  ObservedWorktree,
  PrFailedCheck,
  PrFailedCheckAnnotation,
  RewoundCode,
  StepReading,
  TurnNotify,
  WaitEpisodeRef,
  WaitingForModel,
  WorkspaceStepRepo,
} from '@dltech/atlas-core'

import {
  pathOf,
  recordOf,
  scalarOf,
  stringsOf,
  type NestedContext,
  type Obj,
} from './event-policy-nested-values'

const partOf = (value: ContextPart): Obj[] => [scalarOf<ContextPart>(value, ['label', 'tokens'])]

const breakdownOf = (value: StepReading): Obj[] | undefined => {
  const parts = recordOf(value)?.breakdown
  return Array.isArray(parts) ? parts.flatMap(partOf) : undefined
}

export const usageOf = (value: StepReading): Obj => {
  const breakdown = breakdownOf(value)
  return {
    ...scalarOf<ModelUsage>(value, [
      'inputTokens',
      'outputTokens',
      'cacheReadTokens',
      'cacheWriteTokens',
    ]),
    ...scalarOf<StepReading>(value, [
      'contextWindow',
      'requestChars',
      'providerId',
      'modelId',
      'costUsd',
    ]),
    ...(breakdown === undefined ? {} : { breakdown }),
  }
}

export const filesChangedOf = (value: FilesChanged): Obj =>
  scalarOf<FilesChanged>(value, ['count', 'added', 'removed'])

export const noticeOf = (value: NoticeStamp): Obj => scalarOf<NoticeStamp>(value, ['id', 'stage'])

export const memoryOf = (value: OomMemory): Obj =>
  scalarOf<OomMemory>(value, ['commandLimitBytes', 'podBytes'])

export const checksTallyOf = (value: { passed: number; failed: number; running: number }): Obj =>
  scalarOf<{ passed: number; failed: number; running: number }>(value, [
    'passed',
    'failed',
    'running',
  ])

export const modelRefOf = (value: { ref: string; label: string }): Obj =>
  scalarOf<{ ref: string; label: string }>(value, ['ref', 'label'])

export const agentModelOf = (value: AgentModel): Obj =>
  scalarOf<AgentModel>(value, ['ref', 'label', 'effort', 'fast'])

export const worktreeOf = (
  value: { path: string; branch: string },
  context: NestedContext,
): Obj => ({
  ...scalarOf<{ path: string; branch: string }>(value, context.keepPaths ? ['path', 'branch'] : []),
  ...(context.keepPaths ? scalarOf<{ base?: string }>(value, ['base']) : {}),
  ...scalarOf<{ adopted?: boolean }>(value, ['adopted']),
})

const annotationOf = (value: unknown, context: NestedContext): Obj | undefined => {
  const annotation = recordOf(value)
  if (annotation === undefined) return undefined
  return {
    ...(pathOf(annotation.path, context) === undefined
      ? {}
      : { path: pathOf(annotation.path, context) }),
    ...scalarOf<PrFailedCheckAnnotation>(annotation, ['line']),
    ...scalarOf<PrFailedCheckAnnotation>(annotation, ['message', 'title']),
  }
}

const annotationsOf = (value: unknown, context: NestedContext): Obj[] | undefined => {
  if (!Array.isArray(value)) return undefined
  const out: Obj[] = []
  for (const item of value) {
    const annotation = annotationOf(item, context)
    if (annotation !== undefined) out.push(annotation)
  }
  return out
}

const failedCheckOf = (value: unknown, context: NestedContext): Obj | undefined => {
  const check = recordOf(value)
  if (check === undefined) return undefined
  const annotations = context.keepErrorText ? annotationsOf(check.annotations, context) : undefined
  return {
    ...scalarOf<PrFailedCheck>(check, ['name', 'app', 'url', 'checkRunId', 'conclusion']),
    ...(context.keepErrorText ? scalarOf<PrFailedCheck>(check, ['title', 'summary']) : {}),
    ...(annotations === undefined ? {} : { annotations }),
  }
}

export const failedChecksOf = (value: unknown, context: NestedContext): Obj[] | undefined => {
  if (!Array.isArray(value)) return undefined
  const out: Obj[] = []
  for (const item of value) {
    const check = failedCheckOf(item, context)
    if (check !== undefined) out.push(check)
  }
  return out
}

const observedBranchOf = (value: ObservedBranch, context: NestedContext): Obj =>
  context.keepPaths
    ? scalarOf<ObservedBranch>(value, ['name', 'sha', 'pushRemote'])
    : scalarOf<ObservedBranch>(value, ['sha'])

const observedWorktreeOf = (value: ObservedWorktree, context: NestedContext): Obj =>
  context.keepPaths
    ? scalarOf<ObservedWorktree>(value, ['path', 'branch', 'sha', 'detached'])
    : scalarOf<ObservedWorktree>(value, ['sha', 'detached'])

const observedRemoteOf = (value: ObservedRemote, context: NestedContext): Obj =>
  scalarOf<ObservedRemote>(value, context.keepPaths ? ['name', 'url'] : [])

export const branchesOf = (value: unknown, context: NestedContext): Obj[] | undefined =>
  Array.isArray(value)
    ? value.map((item) => observedBranchOf(item as ObservedBranch, context))
    : undefined

export const worktreesOf = (value: unknown, context: NestedContext): Obj[] | undefined =>
  Array.isArray(value)
    ? value.map((item) => observedWorktreeOf(item as ObservedWorktree, context))
    : undefined

export const remotesOf = (value: unknown, context: NestedContext): Obj[] | undefined =>
  context.keepPaths && Array.isArray(value)
    ? value.map((item) => observedRemoteOf(item as ObservedRemote, context))
    : undefined

export const checkoutsOf = (
  value: unknown,
  context: NestedContext,
): readonly string[] | undefined => (context.keepPaths ? stringsOf(value) : undefined)

export const pathsOf = (value: unknown, context: NestedContext): readonly string[] | undefined =>
  context.keepPaths ? stringsOf(value) : undefined

export const warningsOf = (
  value: unknown,
  context: NestedContext,
): readonly string[] | undefined => (context.keepErrorText ? stringsOf(value) : undefined)

export const reposOf = (value: unknown, context: NestedContext): Obj[] | undefined =>
  Array.isArray(value)
    ? value.map((item) => ({
        ...scalarOf<WorkspaceStepRepo>(item, ['repo', 'state']),
        ...(context.keepErrorText ? scalarOf<WorkspaceStepRepo>(item, ['reason']) : {}),
      }))
    : undefined

const discardOf = (value: unknown): Obj =>
  scalarOf<{ fromSeq: number; throughSeq: number }>(value, ['fromSeq', 'throughSeq'])

export const discardsOf = (value: unknown): Obj[] | undefined =>
  Array.isArray(value) ? value.map(discardOf) : undefined

export const notifyOf = (value: TurnNotify): Obj => {
  const pending = stringsOf(value.pending)
  return {
    ...(pending === undefined ? {} : { pending }),
    ...scalarOf<TurnNotify>(value, ['operatorTurn']),
  }
}

export const codeOf = (value: RewoundCode): Obj =>
  scalarOf<RewoundCode>(value, ['checkpointRef', 'backupRef'])

export const autoOf = (value: unknown): Obj => scalarOf<{ percent: number }>(value, ['percent'])

export const senderOf = (value: unknown): Obj => scalarOf<{ session: string }>(value, ['session'])

const availabilityKeyOf = (value: unknown): Obj =>
  scalarOf<{ accountId: string; providerId: string; modelId: string }>(value, [
    'accountId',
    'providerId',
    'modelId',
  ])

export const episodeOf = (value: WaitEpisodeRef): Obj => {
  const episode = recordOf(value)
  if (episode === undefined) return {}
  if (episode.kind === 'credential')
    return {
      kind: episode.kind,
      key: availabilityKeyOf(episode.key),
      ...scalarOf<{ generation: number }>(episode, ['generation']),
    }
  return scalarOf<Extract<WaitEpisodeRef, { kind: 'control-plane' }>>(episode, [
    'kind',
    'code',
    'providerId',
    'modelId',
  ])
}

export const waitingOf = (value: WaitingForModel): Obj => {
  const episode = recordOf(value)?.episode
  const threads = stringsOf(recordOf(value)?.affectedThreadIds)
  return {
    ...(episode === undefined ? {} : { episode: episodeOf(episode as WaitEpisodeRef) }),
    ...scalarOf<WaitingForModel>(value, [
      'cause',
      'providerId',
      'accountId',
      'modelId',
      'reason',
      'resetAt',
    ]),
    ...(threads === undefined ? {} : { affectedThreadIds: threads }),
  }
}
