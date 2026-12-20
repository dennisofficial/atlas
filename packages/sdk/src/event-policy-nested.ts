import type { BODY, RECORD, RecordOnlyType } from './event-policy-fields'
import {
  assistantTextOf,
  errorTextOf,
  pathOf,
  stringsOf,
  type NestedContext,
  type Projector,
} from './event-policy-nested-values'
import {
  autoOf,
  branchesOf,
  checkoutsOf,
  checksTallyOf,
  codeOf,
  discardsOf,
  episodeOf,
  failedChecksOf,
  filesChangedOf,
  memoryOf,
  modelRefOf,
  noticeOf,
  notifyOf,
  pathsOf,
  remotesOf,
  reposOf,
  senderOf,
  usageOf,
  waitingOf,
  warningsOf,
  worktreeOf,
  worktreesOf,
} from './event-policy-nested-shapes'

type BodyKeys<K extends keyof typeof BODY> = (typeof BODY)[K][number]
type RecordKeys<K extends RecordOnlyType> = (typeof RECORD)[K][number]

type NestedKey =
  | { [K in keyof typeof BODY]: `${K & string}.${BodyKeys<K> & string}` }[keyof typeof BODY]
  | { [K in RecordOnlyType]: `${K & string}.${RecordKeys<K> & string}` }[RecordOnlyType]

/**
 * Every nested field the allowlist copies has its own projection here, so an upstream field added
 * to a nested shape cannot leave. A key that is not in a table fails to compile.
 */
const NESTED_PROJECTORS = {
  'agent-ended.filesChanged': filesChangedOf,
  'agent-ended.leftServices': stringsOf,
  'agent-ended.notice': noticeOf,
  'agent-ended.prose': assistantTextOf,
  'agent-files-changed.filesChanged': filesChangedOf,
  'agent-reported.notice': noticeOf,
  'agent-reported.prose': assistantTextOf,
  'agent-restarted.intent': assistantTextOf,
  'agent-spawned.intent': assistantTextOf,
  'agent-spawned.model': modelRefOf,
  'agent-spawned.worktree': worktreeOf,
  'approval-requested.reason': assistantTextOf,
  'assistant-said.usage': usageOf,
  'background-shell-awaiting-input.notice': noticeOf,
  'background-shell-awaiting-input.outputPath': pathOf,
  'background-shell-ended.memory': memoryOf,
  'background-shell-ended.notice': noticeOf,
  'background-shell-ended.outputPath': pathOf,
  'background-shell-matched.notice': noticeOf,
  'background-shell-matched.outputPath': pathOf,
  'background-shell-started.outputPath': pathOf,
  'branches-observed.branches': branchesOf,
  'branches-observed.base': pathOf,
  'branches-observed.checkouts': checkoutsOf,
  'branches-observed.defaultBranch': pathOf,
  'branches-observed.remotes': remotesOf,
  'branches-observed.worktrees': worktreesOf,
  'checkout-observed.branch': pathOf,
  'checkout-observed.path': pathOf,
  'classifier-judged.dimensions': stringsOf,
  'context-changed.paths': pathsOf,
  'directory-changed.path': pathOf,
  'history-compacted.usage': usageOf,
  'history-rewound.code': codeOf,
  'input-refused.reason': errorTextOf,
  'location-changed.branch': pathOf,
  'location-changed.cwd': pathOf,
  'location-changed.remoteUrl': pathOf,
  'model-fell-back.from': modelRefOf,
  'model-fell-back.to': modelRefOf,
  'model-wait-cleared.episode': episodeOf,
  'model-waiting.waiting': waitingOf,
  'operator-input-requested.description': assistantTextOf,
  'operator-input-requested.path': pathOf,
  'operator-input-requested.url': pathOf,
  'parked.reason': assistantTextOf,
  'permission-granted.dimensions': stringsOf,
  'pod-ran-out-of-memory.memory': memoryOf,
  'pr-event.checks': checksTallyOf,
  'pr-event.failedChecks': failedChecksOf,
  'pr-event.baseBranch': pathOf,
  'pr-event.notice': noticeOf,
  'pr-event.path': pathOf,
  'pull-request-linked.branch': pathOf,
  'pull-request-linked.worktreePath': pathOf,
  'resume-marked.callIds': stringsOf,
  'resume-marked.discards': discardsOf,
  'rotated.auto': autoOf,
  'rotation-pending.auto': autoOf,
  'run-event.failedJobs': stringsOf,
  'run-event.branch': pathOf,
  'run-event.notice': noticeOf,
  'sandbox-wake-ended.reason': errorTextOf,
  'sandbox-wake-ended.report': errorTextOf,
  'sandbox-wake-ended.sandboxReason': errorTextOf,
  'service-ended.logPath': pathOf,
  'service-ended.memory': memoryOf,
  'service-ended.notice': noticeOf,
  'service-started.branch': pathOf,
  'service-started.cwd': pathOf,
  'service-started.root': pathOf,
  'service-started.url': pathOf,
  'session-start-failed.reason': errorTextOf,
  'subscription-created.events': stringsOf,
  'tool-called.cwd': pathOf,
  'tool-called.usage': usageOf,
  'tool-denied.reason': assistantTextOf,
  'tool-result.discoveredTools': stringsOf,
  'tool-result.usage': usageOf,
  'turn-ended.notify': notifyOf,
  'user-said.sender': senderOf,
  'worktree-entered.base': pathOf,
  'worktree-entered.branch': pathOf,
  'worktree-entered.path': pathOf,
  'worktree-exited.path': pathOf,
  'worktree-exited.returnTo': pathOf,
  'workspace-prepare-failed.reason': errorTextOf,
  'workspace-prepared.warnings': warningsOf,
  'workspace-step.reason': errorTextOf,
  'workspace-step.repos': reposOf,
} satisfies Partial<Record<NestedKey, Projector>>

/** The projection for one allowlisted field, or `undefined` when the field is a plain scalar. */
export const projectorOf = (
  type: string,
  field: string,
): ((value: unknown, context: NestedContext) => unknown) | undefined => {
  const key = `${type}.${field}`
  if (!Object.hasOwn(NESTED_PROJECTORS, key)) return undefined
  const projectors = NESTED_PROJECTORS as Partial<Record<NestedKey, Projector>>
  return projectors[key as NestedKey] as
    | ((value: unknown, context: NestedContext) => unknown)
    | undefined
}
