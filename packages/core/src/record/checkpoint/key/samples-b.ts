import { ERiskDimension } from '../../../policy/classifier/dimension'
import { EGrantScope } from '../../../policy/classifier/grant'
import { EClassifierMode, ETriage } from '../../../policy/classifier/triage'
import { EJudgment } from '../../../policy/classifier/verdict'
import { EModelWaitCause } from '../../../model-recovery/waiting'
import { EQualityReviewStatus } from '../../../quality/policy'
import { EServiceStatus } from '../../../services/status'
import { EShellStatus } from '../../../shells/status'
import {
  ESubscriptionActor,
  ESubscriptionEnd,
  ESubscriptionStatus,
} from '../../../subscriptions/subscription'
import { EPrEventKind, EPrVerdict } from '../../../events/body'
import { ERunFailureKind } from '../../../events/run-failure'
import { toEventId } from '../../../events/ids'
import { CALL, SAMPLE_ARGS } from './samples-args'
import type { CoreSamples } from './sample-types'

export const SAMPLES_B = {
  'background-shell-started': {
    type: 'background-shell-started',
    shellId: 'shell-1',
    command: 'bun test',
  },
  'background-shell-ended': {
    type: 'background-shell-ended',
    shellId: 'shell-1',
    command: 'bun test',
    status: EShellStatus.Exited,
    exitCode: 0,
    output: 'green',
    droppedCharacters: 0,
    remainingCharacters: 0,
  },
  'background-shell-awaiting-input': {
    type: 'background-shell-awaiting-input',
    shellId: 'shell-1',
    command: 'bun dev',
    output: 'password:',
    droppedCharacters: 0,
    remainingCharacters: 0,
  },
  'background-shell-matched': {
    type: 'background-shell-matched',
    shellId: 'shell-1',
    command: 'bun dev',
    pattern: 'ready',
    lines: 'ready',
    matchCount: 1,
  },
  'background-shell-still-running': {
    type: 'background-shell-still-running',
    shellId: 'shell-1',
    command: 'bun test',
    runningForMs: 60000,
    silentForMs: 60000,
    checkInMs: 60000,
    tail: 'running',
  },
  'service-started': { type: 'service-started', serviceId: 'svc-1', command: 'bun dev' },
  'service-ended': {
    type: 'service-ended',
    serviceId: 'svc-1',
    command: 'bun dev',
    status: EServiceStatus.Exited,
    tail: 'done',
  },
  'classifier-judged': {
    type: 'classifier-judged',
    callId: CALL,
    mode: EClassifierMode.Nudge,
    triage: ETriage.Clear,
    judgment: EJudgment.Proceed,
    dimensions: [ERiskDimension.Irreversibility],
    signalIds: [],
    consulted: true,
    reason: 'reads only',
    elapsedMs: 12,
  },
  'permission-granted': {
    type: 'permission-granted',
    grantId: 'grant-1',
    dimensions: [ERiskDimension.Irreversibility],
    scope: EGrantScope.Thread,
    subject: 'bun test',
    reason: 'operator allowed it',
  },
  'subscription-created': {
    type: 'subscription-created',
    subscriptionId: 'sub-1',
    provider: 'github.pull-request',
    target: { number: 7 },
    label: 'PR #7',
    createdBy: ESubscriptionActor.Operator,
  },
  'subscription-changed': {
    type: 'subscription-changed',
    subscriptionId: 'sub-1',
    status: ESubscriptionStatus.Active,
    by: ESubscriptionActor.Operator,
  },
  'subscription-ended': {
    type: 'subscription-ended',
    subscriptionId: 'sub-1',
    reason: ESubscriptionEnd.Unsubscribed,
    by: ESubscriptionActor.Operator,
  },
  'pull-request-linked': {
    type: 'pull-request-linked',
    number: 12,
    url: 'https://example.com/pull/12',
    repo: 'github.com/owner/repo',
    branch: 'dennis/envelope',
  },
  'pr-event': {
    type: 'pr-event',
    repo: 'github.com/owner/repo',
    prNumber: 12,
    kind: EPrEventKind.Verdict,
    url: 'https://example.com/pull/12',
    verdict: EPrVerdict.Green,
  },
  'run-event': {
    type: 'run-event',
    repo: 'github.com/owner/repo',
    workflowRunId: 7,
    workflow: 'ci',
    branch: 'main',
    url: 'https://example.com/run/7',
    status: 'completed',
    conclusion: 'success',
  },
  'diagram-repaired': {
    type: 'diagram-repaired',
    messageId: toEventId('event-1'),
    original: 'a',
    repaired: 'b',
    modelId: 'fixture-model',
  },
  'code-quality-reviewed': {
    type: 'code-quality-reviewed',
    callId: CALL,
    workspaceNamespace: '/w',
    path: 'a.ts',
    beforeHash: null,
    afterHash: 'h',
    status: EQualityReviewStatus.Completed,
    assessments: [],
    findings: [],
    durationMs: 10,
  },
  'run-failed': {
    type: 'run-failed',
    failure: { kind: ERunFailureKind.Other, message: 'went wrong' },
  },
  'run-failure-dismissed': { type: 'run-failure-dismissed', failureSeq: 3 },
  'model-waiting': { type: 'model-waiting', waiting: SAMPLE_ARGS.waiting },
  'model-wait-cleared': {
    type: 'model-wait-cleared',
    episode: SAMPLE_ARGS.waiting.episode,
    cause: EModelWaitCause.ControlPlane,
  },
} satisfies Partial<CoreSamples>
