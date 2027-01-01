import { EDataSource, EMergePolicy, EPublisher, ESessionStatus } from '@dltech/atlas-core'
import type { FactoryView, Routine, RoutineRunRow } from '@dltech/atlas-protocol'
import type { ReactNode } from 'react'

import { RoutineDetail } from '@/features/routines/routine-detail'

import { FactoryJobRoute } from './factory-job-route'
import { FactoryOverviewRoute } from './factory-overview-route'
import { FactoryProjectRoute } from './factory-project-route'
import { FactorySettingsRoute } from './factory-settings-route'
import {
  missingSourceView,
  otherZoneView,
  playSaveOnOtherDevice,
  startOtherDeviceStory,
} from './factory-story-changes'
import { STORY_BACKLOG, STORY_DECISIONS, storyList, storyView } from './factory-story-data'
import {
  dependenciesJob,
  FAILED_JOBS,
  NEW_JOBS,
  storyAgo,
  storyDayAt,
  WAITING_JOBS,
} from './factory-story-jobs'
import { FactoryStage, type StoryInput, type StoryReplies } from './factory-story-stage'

export default {
  title: 'App/Factory',
  parameters: { layout: 'fullscreen' },
}

type Segments = (string | [string, string])[]

const at = (args: { pathname: string; segments: Segments }) => ({
  nextjs: { appDirectory: true, navigation: args },
})

const OVERVIEW = at({ pathname: '/factory', segments: ['factory'] })

const PROJECT = at({
  pathname: '/factory/harbor',
  segments: ['factory', ['projectId', 'harbor']],
})

const SETTINGS = at({
  pathname: '/factory/harbor/settings',
  segments: ['factory', ['projectId', 'harbor'], 'settings'],
})

const JOB = at({
  pathname: `/factory/harbor/jobs/${dependenciesJob.routine.routineId}`,
  segments: [
    'factory',
    ['projectId', 'harbor'],
    'jobs',
    ['routineId', dependenciesJob.routine.routineId],
  ],
})

const runsOf = (state: ESessionStatus | undefined = ESessionStatus.Idle): RoutineRunRow[] =>
  [0, -1].map((days) => ({
    runId: `run${days}`,
    scheduledFor: storyDayAt({ days, hour: 8 }),
    at: storyDayAt({ days, hour: 8 }),
    outcome: 'started',
    reason: null,
    sessionId: 's-run',
    ...(state === undefined ? {} : { state }),
  }))

const backlogOf = (items: typeof STORY_BACKLOG) => (input: StoryInput) => {
  const closed = input.states !== undefined
  const shown = closed
    ? []
    : items.filter((item) => input.routineId === undefined || item.routineId === input.routineId)
  return { items: shown, total: shown.length }
}

const repliesOf = (args: {
  view: FactoryView
  list?: ReturnType<typeof storyList>
  backlog?: typeof STORY_BACKLOG
  runs?: () => RoutineRunRow[]
}): StoryReplies => ({
  'factory.list': () => args.list ?? storyList(),
  'factory.read': () => args.view,
  'backlog.list': backlogOf(args.backlog ?? STORY_BACKLOG),
  'routines.runs': () => ({ runs: (args.runs ?? runsOf)() }),
  'routines.list': () => ({ routines: args.view.jobs.map((job) => job.routine) }),
})

const story = (args: {
  parameters: ReturnType<typeof at>
  replies: () => StoryReplies
  page: () => ReactNode
}) => ({
  parameters: args.parameters,
  render: () => <FactoryStage replies={args.replies()}>{args.page()}</FactoryStage>,
})

const overview = (replies: () => StoryReplies) =>
  story({ parameters: OVERVIEW, replies, page: () => <FactoryOverviewRoute /> })

const project = (replies: () => StoryReplies) =>
  story({ parameters: PROJECT, replies, page: () => <FactoryProjectRoute /> })

export const Loading = project(() => ({
  'factory.list': () => new Promise(() => {}),
  'factory.read': () => new Promise(() => {}),
}))

export const NoProjects = overview(() => ({}))

export const AllProjects = overview(() => ({
  'factory.list': () => storyList({ decisions: STORY_DECISIONS.slice(0, 1) }),
}))

const unsetView = (over: Partial<FactoryView> = {}) =>
  storyView({
    factory: null,
    jobs: [],
    shipped: [],
    repositories: [{ repo: 'acme/harbor', policy: EMergePolicy.Manual }],
    missingSources: [EDataSource.Posthog, EDataSource.Planetscale],
    ...over,
  })

const unsetList = () => storyList({ unset: true, decisions: [] })

export const Setup = project(() => repliesOf({ view: unsetView(), list: unsetList() }))

export const NoRepository = project(() =>
  repliesOf({ view: unsetView({ repositories: [] }), list: unsetList() }),
)

export const Settings = story({
  parameters: SETTINGS,
  replies: () => repliesOf({ view: storyView() }),
  page: () => <FactorySettingsRoute />,
})

export const Daily = project(() => repliesOf({ view: storyView() }))

export const NothingToDecide = project(() =>
  repliesOf({
    view: storyView({ shipped: [] }),
    list: storyList({ decisions: [] }),
    backlog: [],
  }),
)

export const NoRunsYet = project(() =>
  repliesOf({
    view: storyView({ jobs: [...NEW_JOBS], shipped: [] }),
    list: storyList({ decisions: [] }),
    backlog: [],
    runs: () => [],
  }),
)

export const FailedJob = project(() =>
  repliesOf({
    view: storyView({ jobs: [...FAILED_JOBS], shipped: [] }),
    list: storyList({ decisions: [], failed: true }),
    backlog: STORY_BACKLOG.filter((item) => item.pullRequest === null && item.sessionId === null),
  }),
)

export const WaitingRun = project(() =>
  repliesOf({
    view: storyView({ jobs: [...WAITING_JOBS], shipped: [] }),
    list: storyList({ decisions: [], parked: true }),
  }),
)

export const ThreeDecisions = project(() =>
  repliesOf({ view: storyView(), list: storyList({ decisions: STORY_DECISIONS }) }),
)

export const FactoryOff = project(() =>
  repliesOf({
    view: storyView({ factory: { enabled: false }, shipped: [] }),
    list: storyList({ decisions: [] }),
  }),
)

export const Job = story({
  parameters: JOB,
  replies: () => repliesOf({ view: storyView() }),
  page: () => <FactoryJobRoute />,
})

export const StartedRun = story({
  parameters: JOB,
  replies: () => ({
    ...repliesOf({ view: storyView() }),
    'routines.runs': () => ({
      runs: runsOf().map(({ state: _state, ...run }) => run),
    }),
  }),
  page: () => <FactoryJobRoute />,
})

const settings = (replies: () => StoryReplies) =>
  story({ parameters: SETTINGS, replies, page: () => <FactorySettingsRoute /> })

export const OtherTimeZone = settings(() => repliesOf({ view: otherZoneView() }))

export const MissingSource = settings(() => repliesOf({ view: missingSourceView() }))

export const ChangedElsewhere = {
  ...settings(() => {
    const view = startOtherDeviceStory()
    return { ...repliesOf({ view: view() }), 'factory.read': view }
  }),
  play: playSaveOnOtherDevice,
}

const busy = () =>
  Response.json(
    {
      error: {
        message: 'The database is busy.',
        code: -32603,
        data: { code: 'INTERNAL_SERVER_ERROR', httpStatus: 500 },
      },
    },
    { status: 500 },
  )

export const DecisionsFailed = project(() => ({
  ...repliesOf({ view: storyView() }),
  'factory.list': busy,
}))

const longList = () => storyList({ decisions: STORY_DECISIONS, waiting: 60 })

export const MoreThanShown = overview(() => ({ 'factory.list': longList }))

export const MoreThanShownProject = project(() =>
  repliesOf({ view: storyView({ shippedTotal: 72 }), list: longList() }),
)

export const MoreThanShownJob = story({
  parameters: JOB,
  replies: () => repliesOf({ view: storyView({ shippedTotal: 72 }), list: longList() }),
  page: () => <FactoryJobRoute />,
})

const older = () =>
  Response.json(
    {
      error: {
        message: 'No procedure found on path "factory.read"',
        code: -32004,
        data: { code: 'NOT_FOUND', httpStatus: 404 },
      },
    },
    { status: 404 },
  )

export const OlderApi = project(() => ({ 'factory.list': older, 'factory.read': older }))

const auditRoutine = (): Routine => ({
  ...dependenciesJob.routine,
  routineId: 'rt-audit',
  name: 'Dependency audit',
  jobKind: null,
  publisher: EPublisher.AtlasBot,
  prompt: 'Find unused and duplicate packages. Open one small pull request.',
  lastSessionId: 's-run',
  lastRunAt: storyAgo(2 * 60 * 60 * 1000),
  createdAt: storyAgo(30 * 24 * 60 * 60 * 1000),
})

export const RoutinePage = story({
  parameters: at({
    pathname: '/routines/rt-audit',
    segments: ['routines', ['routineId', 'rt-audit']],
  }),
  replies: () => ({
    'routines.list': () => ({ routines: [auditRoutine()] }),
    'routines.runs': () => ({ runs: runsOf() }),
    'projects.list': () => [{ id: 'harbor', name: 'Harbor Hosting', repoUrls: [] }],
    'backlog.list': backlogOf(STORY_BACKLOG.slice(0, 2)),
    'sessions.list': () => ({
      sessions: [{ sessionId: 's-run', title: 'Audit', status: { state: ESessionStatus.Idle } }],
    }),
  }),
  page: () => <RoutineDetail routine={auditRoutine()} />,
})
