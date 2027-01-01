import { describe, expect, expectTypeOf, test } from 'bun:test'

import * as port from '../src/port'
import type { ControlStorePort, ControlTx } from '../src/port'

const SESSION_METHODS = [
  'now',
  'useSnapshot',
  'resolveSessionModel',
  'createSession',
  'setSessionModel',
  'setSandboxInstanceId',
  'setSandboxStatus',
  'clearSandboxStatusReason',
  'parkPod',
  'failPodPark',
  'clearPodPark',
  'readSession',
  'readNestedChildren',
  'readOwnedProjects',
  'readProjectOwner',
  'lockSession',
  'lockPodRetire',
  'setSessionPodDesired',
  'setSessionPodApplied',
  'setSessionPodDisk',
  'setSessionPodFailed',
  'setSessionPodWaiting',
  'takeSessionPodWait',
  'setSessionPodWaitCancelled',
  'setSessionArchived',
  'setSessionReadSeq',
  'setSessionTitleIfUntitled',
  'setSessionTitle',
  'clearTitleFrom',
  'listSessions',
  'listSessionDigests',
  'readMarkReadFacts',
  'readMarkReadViews',
  'countSessionBuckets',
  'podPeersPlaced',
  'podSessionsPlaced',
] as const

const THREAD_METHODS = [
  'createThread',
  'ensureThread',
  'openAppend',
  'commitAppend',
  'lockThread',
  'readThread',
  'readThreadWithClock',
  'readThreads',
  'writeThreadHead',
  'insertEvents',
  'readEvents',
  'readEventCursor',
  'readOpenCallSeqs',
  'readEventsByBytes',
  'readSessionView',
  'readSessionViews',
  'readDigestViews',
  'writeSessionView',
  'queuedThreadIds',
] as const

const CONTENT_METHODS = [
  'insertBlobs',
  'insertBlobRefs',
  'readBlob',
  'blobsExist',
  'blobReferencedBy',
  'changeBlobsPresent',
  'upsertChanges',
  'readChanges',
  'readChangesSummary',
  'readChangeFile',
  'changesUpdatedAt',
  'changeBlobsUnreferenced',
  'deleteChangeBlobs',
  'upsertContextFiles',
  'removeContextFiles',
  'listContextFiles',
  'markContextRestorePending',
  'readContextRestorePending',
  'consumeContextRestorePending',
  'contextFileOf',
  'contextDigestsReferenced',
  'lockContextDigest',
] as const

const CHECKPOINT_METHODS = [
  'readCheckpointRow',
  'upsertCheckpoint',
  'pruneCheckpoints',
  'sweepStaleCheckpoints',
  'readThreadSummaries',
] as const

const GITHUB_METHODS = [
  'insertSessionBranches',
  'insertSessionPullRequests',
  'sessionsTrackingHead',
  'sessionsTrackingPullRequest',
  'readTrackedPullRequests',
  'upsertTrackingTarget',
  'releasePullRequestTracking',
  'lockPullRequests',
  'lockPullRequestHeads',
  'readPullRequestState',
  'openPullRequestsOfBranches',
  'upsertSubscriptionLease',
  'deleteSubscriptionLease',
  'lockSubscriptionKey',
  'findSubscription',
  'readSubscription',
  'readSessionSubscriptionRows',
  'insertSubscriptionRow',
  'updateSubscriptionRow',
  'deleteSubscriptionRow',
  'deleteSubscriptionRowIfEndedBefore',
] as const

const MCP_TASK_METHODS = [
  'findOpenMcpTask',
  'insertMcpTask',
  'lockMcpTask',
  'readSessionMcpTasks',
  'claimMcpTasks',
  'updateMcpTask',
  'endMcpTask',
  'endSessionMcpTasks',
  'releaseMcpTasks',
  'requestMcpTaskCancel',
  'answerMcpTaskLink',
  'nextMcpTaskPollAt',
] as const

const BACKLOG_METHODS = [
  'lockBacklog',
  'nextBacklogNumber',
  'readBacklogItem',
  'listBacklogItems',
  'countBacklogItems',
  'backlogItemsHeldBy',
  'insertBacklogItem',
  'writeBacklogItem',
  'writeBacklogSeats',
  'insertBacklogEntries',
  'readBacklogEntries',
  'readBacklogNames',
  'readBacklogLimit',
  'announceBacklog',
  'openBacklogDecisions',
  'backlogItemsOfPullRequest',
] as const

const ROUTINE_KPI_METHODS = [
  'listRoutineKpis',
  'insertRoutineKpi',
  'updateRoutineKpi',
  'deleteRoutineKpi',
  'upsertRoutineKpiPoint',
  'insertRoutineKpiPoints',
  'newestRoutineKpiPoints',
  'announceRoutines',
] as const

const FACTORY_METHODS = [
  'readFactoryProject',
  'readOwnedFactoryProjects',
  'lockFactoryProject',
  'writeFactoryProject',
  'listProjectRoutines',
  'listFactoryRoutines',
  'latestRoutineRuns',
  'readMainThreads',
  'factoryBacklogCounts',
  'oldestBacklogDecisions',
  'readAccessNames',
  'readUserSetting',
] as const

const COORDINATION_METHODS = [
  'readLease',
  'readLeases',
  'leasesHeldBy',
  'lockLease',
  'shareLease',
  'writeLease',
  'claimNeeding',
  'allocateInboxId',
  'insertInboxEntry',
  'readInboxEntry',
  'markInboxConsumed',
  'deleteInboxEntry',
  'readInboxEntries',
  'recentInboxEntries',
  'firstUnconsumedMessages',
  'notifyWake',
  'announce',
  'announceAll',
  'hostPresent',
  'hostsPresent',
  'lockRoutine',
  'readRoutine',
  'advanceRoutine',
  'insertRoutineRun',
  'insertRoutine',
  'updateRoutine',
  'deleteRoutine',
  'claimEffectReceipt',
  'readEffectReceipt',
  'completeEffectReceipt',
] as const

const STORE_METHODS = [
  'transact',
  'listTerminals',
  'readTerminal',
  'createTerminal',
  'renameTerminal',
  'markTerminalOpen',
  'endTerminal',
  'endTerminals',
  'deleteTerminal',
  'listDueRoutines',
  'listRoutines',
  'readRoutineForUser',
  'listRoutineRuns',
  'readCheckpoints',
] as const

type ControlTxMethod =
  | (typeof SESSION_METHODS)[number]
  | (typeof THREAD_METHODS)[number]
  | (typeof CONTENT_METHODS)[number]
  | (typeof CHECKPOINT_METHODS)[number]
  | (typeof GITHUB_METHODS)[number]
  | (typeof MCP_TASK_METHODS)[number]
  | (typeof BACKLOG_METHODS)[number]
  | (typeof ROUTINE_KPI_METHODS)[number]
  | (typeof FACTORY_METHODS)[number]
  | (typeof COORDINATION_METHODS)[number]

describe('control port surface', () => {
  test('exports the store port, the sequence conflict and the subject key at runtime', () => {
    expect(Object.keys(port).sort()).toEqual([
      'ControlStorePort',
      'SeqConflictError',
      'subscriptionSubjectKey',
    ])
  })

  test('keys a pull request subject by number and a workflow run by selector', () => {
    expect(port.subscriptionSubjectKey({ kind: 'pull-request', number: 42 })).toBe('#42')
    expect(
      port.subscriptionSubjectKey({ kind: 'workflow-run', selector: '#workflow:ci.yml@main' }),
    ).toBe('#workflow:ci.yml@main')
  })

  test('names a sequence conflict error', () => {
    const error = new port.SeqConflictError()
    expect(error).toBeInstanceOf(Error)
    expect(error.name).toBe('SeqConflictError')
    expect(error.message).toBe('thread sequence conflict')
  })

  test('keeps every transaction method once and the byte-bounded read optional', () => {
    const all = [
      ...SESSION_METHODS,
      ...THREAD_METHODS,
      ...CONTENT_METHODS,
      ...CHECKPOINT_METHODS,
      ...GITHUB_METHODS,
      ...MCP_TASK_METHODS,
      ...BACKLOG_METHODS,
      ...ROUTINE_KPI_METHODS,
      ...FACTORY_METHODS,
      ...COORDINATION_METHODS,
    ]
    expect(new Set(all).size).toBe(all.length)
    expectTypeOf<keyof ControlTx>().toEqualTypeOf<ControlTxMethod>()
    expectTypeOf<undefined>().toExtend<ControlTx['readEventsByBytes']>()
    expectTypeOf<undefined>().not.toExtend<ControlTx['readEvents']>()
  })

  test('keeps every store method', () => {
    expect(new Set(STORE_METHODS).size).toBe(STORE_METHODS.length)
    expectTypeOf<keyof ControlStorePort>().toEqualTypeOf<(typeof STORE_METHODS)[number]>()
  })
})
