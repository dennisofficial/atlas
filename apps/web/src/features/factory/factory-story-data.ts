import {
  EBacklogPullRequestState,
  EBacklogState,
  EDataSource,
  ESessionStatus,
} from '@dltech/atlas-core'
import type { BacklogItemSummary, FactoryListOutput, FactoryView } from '@dltech/atlas-protocol'

import { factoryItemFixture, factoryViewFixture } from './factory-fixtures'
import {
  dependenciesJob,
  simplifyJob,
  STORY_DAY,
  STORY_HOUR,
  STORY_JOBS,
  storyAgo,
  storyDayAt,
  testHealthJob,
} from './factory-story-jobs'

const ranked = (over: Partial<BacklogItemSummary>): BacklogItemSummary =>
  factoryItemFixture({
    createdAt: storyAgo(STORY_DAY),
    updatedAt: storyAgo(STORY_HOUR),
    ...over,
  })

const simplify = { routineId: simplifyJob.routine.routineId, routineName: 'Simplify' }
const testHealth = { routineId: testHealthJob.routine.routineId, routineName: 'Test health' }
const dependencies = { routineId: dependenciesJob.routine.routineId, routineName: 'Dependencies' }

export const STORY_BACKLOG: readonly BacklogItemSummary[] = [
  ranked({
    ...simplify,
    number: 21,
    title: 'Remove duplicate renewal emails',
    state: EBacklogState.InReview,
    sessionId: 's-renewal',
    holderTitle: 'Renewal cleanup',
    pullRequest: { repo: 'acme/harbor', number: 248, state: EBacklogPullRequestState.Open },
  }),
  ranked({
    ...testHealth,
    number: 22,
    title: 'Fix the intermittent server restore test',
    state: EBacklogState.InProgress,
    sessionId: 's-restore',
    holderTitle: 'Restore tests',
  }),
  ranked({ ...dependencies, number: 23, title: 'Update the backup client to v4' }),
  ranked({ ...simplify, number: 24, title: 'Share coupon validation between cart and checkout' }),
  ranked({ ...testHealth, number: 25, title: 'Test expired password reset links' }),
]

const decisionOf = (args: {
  number: number
  title: string
  question: string
  options: readonly string[]
  why: string
  askedIn?: string
}): BacklogItemSummary =>
  ranked({
    ...simplify,
    number: args.number,
    title: args.title,
    state: EBacklogState.NeedsDecision,
    sessions: {
      found: null,
      asked: args.askedIn === undefined ? null : { sessionId: 's-ask', title: args.askedIn },
      worked: null,
    },
    decision: {
      question: args.question,
      options: [...args.options],
      recommended: args.options[0] ?? '',
      why: args.why,
      askedAt: storyAgo(3 * STORY_HOUR),
      askedBy: 's-ask',
      answer: null,
    },
  })

export const STORY_DECISIONS: readonly BacklogItemSummary[] = [
  decisionOf({
    number: 31,
    title: 'Renewal price rounding differs between pages',
    question: 'Two pages round prices differently. Which one is right?',
    options: ['Use checkout · $19.99', 'Use invoice · $20.00'],
    why: 'Use checkout. It matches the amount customers actually pay.',
    askedIn: 'Renewal pricing',
  }),
  decisionOf({
    number: 32,
    title: 'Old hosting panel still has tests',
    question: 'Should we still test the old hosting panel?',
    options: ['Remove the tests', 'Keep them'],
    why: 'Nobody has opened the panel since the move.',
  }),
  decisionOf({
    number: 33,
    title: 'Node 18 support',
    question: 'Can we stop supporting Node 18?',
    options: ['Drop Node 18', 'Keep it'],
    why: 'Every deployment runs Node 22.',
  }),
]

const shippedOf = (args: {
  number: number
  title: string
  pullRequest: number
  hoursAgo: number
  job: { routineId: string; routineName: string }
}): BacklogItemSummary =>
  ranked({
    ...args.job,
    number: args.number,
    title: args.title,
    state: EBacklogState.Shipped,
    closedAt: storyAgo(args.hoursAgo * STORY_HOUR),
    sessions: { found: null, asked: null, worked: { sessionId: 's-ship', title: args.title } },
    pullRequest: {
      repo: 'acme/harbor',
      number: args.pullRequest,
      state: EBacklogPullRequestState.Merged,
    },
  })

export const STORY_SHIPPED: readonly BacklogItemSummary[] = [
  shippedOf({
    number: 8,
    title: 'Updated the payment SDK to clear 6 dependency findings',
    pullRequest: 247,
    hoursAgo: 2,
    job: dependencies,
  }),
  shippedOf({
    number: 7,
    title: 'Cached browser downloads in CI',
    pullRequest: 246,
    hoursAgo: 3,
    job: testHealth,
  }),
]

export const storyView = (over: Partial<FactoryView> = {}): FactoryView =>
  factoryViewFixture({
    jobs: [...STORY_JOBS],
    shipped: [...STORY_SHIPPED],
    missingSources: [EDataSource.Posthog, EDataSource.Planetscale],
    ...over,
  })

type ProjectSummary = FactoryListOutput['projects'][number]

const summaryOf = (
  over: Partial<ProjectSummary> & { projectId: string; projectName: string },
): ProjectSummary => ({
  factory: { enabled: true },
  shipped: 0,
  inReview: 0,
  decisions: 0,
  nextRunAt: storyDayAt({ days: 1, hour: 7 }),
  failedJobs: [],
  lastRuns: [],
  ...over,
})

const failedRun = (): ProjectSummary['lastRuns'][number] => ({
  routineId: dependenciesJob.routine.routineId,
  name: 'Dependencies',
  runId: 'run-failed',
  at: storyDayAt({ days: 0, hour: 8 }),
  outcome: 'failed',
  reason: 'The package registry timed out.',
  sessionId: 's-failed',
  state: null,
})

const parkedRun = (): ProjectSummary['lastRuns'][number] => ({
  ...failedRun(),
  runId: 'run-waiting',
  outcome: 'started',
  reason: null,
  sessionId: 's-waiting',
  state: ESessionStatus.WaitingForOperator,
})

export const storyList = (
  args: {
    decisions?: readonly BacklogItemSummary[]
    waiting?: number
    failed?: boolean
    parked?: boolean
    unset?: boolean
  } = {},
): FactoryListOutput => {
  const decisions = args.decisions ?? STORY_DECISIONS.slice(0, 1)
  const waiting = args.waiting ?? decisions.length
  const runs = args.failed === true ? [failedRun()] : []
  const parked = args.parked === true ? [parkedRun()] : []
  const meridian = decisionOf({
    number: 12,
    title: 'Old sign-in command',
    question: 'Should the CLI keep its old sign-in command?',
    options: ['Keep it for one release', 'Remove it now'],
    why: 'Scripts still call it.',
  })
  return {
    projects: [
      summaryOf({
        projectId: 'harbor',
        projectName: 'Harbor Hosting',
        factory: args.unset === true ? null : { enabled: true },
        shipped: 2,
        inReview: 1,
        decisions: waiting,
        lastRuns: [...runs, ...parked],
        failedJobs: runs.map(({ routineId, name, at, reason, sessionId }) => ({
          routineId,
          name,
          at,
          reason,
          sessionId,
        })),
      }),
      summaryOf({
        projectId: 'meridian',
        projectName: 'Meridian Labs',
        shipped: 1,
        inReview: 1,
        decisions: 1,
      }),
      summaryOf({ projectId: 'northwind', projectName: 'Northwind' }),
      summaryOf({
        projectId: 'kestrel',
        projectName: 'Kestrel Studio',
        factory: null,
        nextRunAt: null,
      }),
    ],
    decisions: [
      ...decisions.map((item) => ({ ...item, projectName: 'Harbor Hosting' })),
      { ...meridian, projectId: 'meridian', projectName: 'Meridian Labs' },
    ],
    decisionsTotal: waiting + 1,
  }
}
