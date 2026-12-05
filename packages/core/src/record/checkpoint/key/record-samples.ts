import { ECompactionAnchor } from '../../../events/body'
import { ERetryReason } from '../../../models/retry'
import { EInputConsumed, ERewindCause, type RecordBody } from '../../event'
import { ESandboxWakeOutcome } from '../../sandbox-wake'
import { ETurnCause, ETurnEndedBy, ETurnOutcome } from '../../turns'
import { EWorkspaceStep, EWorkspaceStepState } from '../../workspace'

export type RecordSamples = { readonly [K in RecordBody['type']]: Extract<RecordBody, { type: K }> }

export const POSTED_AT = '2026-11-02T12:00:00.000Z'

export const RECORD_SAMPLES: RecordSamples = {
  'history-rewound': { type: 'history-rewound', toSeq: 2, cause: ERewindCause.Operator },
  'history-summarised': {
    type: 'history-summarised',
    fromSeq: 2,
    throughSeq: 3,
    anchor: ECompactionAnchor.Prefix,
    summary: 'earlier work',
  },
  'input-consumed': { type: 'input-consumed', inboxId: 1, consumed: EInputConsumed.Message },
  'input-posted': {
    type: 'input-posted',
    inboxId: 1,
    kind: 'message',
    postedAt: POSTED_AT,
    message: { text: 'go' },
  },
  'input-withdrawn': { type: 'input-withdrawn', inboxId: 1 },
  'input-refused': { type: 'input-refused', inboxId: 1, reason: 'busy' },
  'idle-released': { type: 'idle-released', inboxHead: 1 },
  'fact-recorded': { type: 'fact-recorded', key: 'note-1', kind: 'note', value: { n: 1 } },
  'retry-scheduled': {
    type: 'retry-scheduled',
    key: 'retry-1',
    notBefore: '2026-11-02T12:05:00.000Z',
    attempt: 1,
    reason: ERetryReason.RateLimited,
  },
  'resource-loaded': {
    type: 'resource-loaded',
    resource: 'memory',
    fingerprint: 'fp-1',
    value: { text: 'v' },
  },
  'context-changed': { type: 'context-changed', paths: ['AGENTS.md'] },
  'branches-observed': {
    type: 'branches-observed',
    repo: 'github.com/owner/repo',
    head: 'main',
    branches: [{ name: 'main', sha: 'abc' }],
    worktrees: [],
  },
  'workspace-prepared': { type: 'workspace-prepared', instanceId: 'inst-1' },
  'workspace-prepare-failed': {
    type: 'workspace-prepare-failed',
    reason: 'boom',
    inboxHead: 1,
    attempt: 1,
  },
  'workspace-step': {
    type: 'workspace-step',
    step: EWorkspaceStep.Setup,
    state: EWorkspaceStepState.Started,
    command: 'bun install',
    attempt: 1,
  },
  'workspace-attempt-started': { type: 'workspace-attempt-started', attempt: 1 },
  'sandbox-wake-started': { type: 'sandbox-wake-started', wakeId: 'wake-1', provider: 'agent37' },
  'sandbox-wake-ended': {
    type: 'sandbox-wake-ended',
    wakeId: 'wake-1',
    outcome: ESandboxWakeOutcome.Failed,
    durationMs: 5,
    reason: 'slow',
    inboxHead: 1,
  },
  'session-start-failed': {
    type: 'session-start-failed',
    reason: 'no sandbox',
    inboxHead: 1,
    permanent: false,
  },
  'session-start-retried': { type: 'session-start-retried', inboxId: 2 },
  'turn-started': { type: 'turn-started', turnId: 'turn-1', cause: ETurnCause.Input },
  'turn-ended': {
    type: 'turn-ended',
    turnId: 'turn-1',
    outcome: ETurnOutcome.Completed,
    by: ETurnEndedBy.Agent,
  },
}
