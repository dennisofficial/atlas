import { ESessionStatus } from '@dltech/atlas-core'
import type { BacklogItemSummary, Routine, RoutineRunRow } from '@dltech/atlas-protocol'

import {
  FactoryStage,
  type StoryInput,
  type StoryReplies,
} from '@/features/factory/factory-story-stage'
import { storyAgo, storyDayAt } from '@/features/factory/factory-story-jobs'

import {
  LONG_PROMPT,
  STORY_ROUTINE_ID,
  storyOpenItems,
  storyRoutine,
  storyRuns,
  storyRunsWithoutState,
  storyShippedItems,
} from './routine-detail-story-data'
import { RoutineDetailRoute } from './routines-detail-route'

export default {
  title: 'App/Routines/Page',
  parameters: {
    layout: 'fullscreen',
    nextjs: {
      appDirectory: true,
      navigation: {
        pathname: `/routines/${STORY_ROUTINE_ID}`,
        segments: ['routines', ['routineId', STORY_ROUTINE_ID]],
      },
    },
  },
}

type Scene = {
  routine?: Routine
  runs?: RoutineRunRow[]
  open?: BacklogItemSummary[]
  shipped?: BacklogItemSummary[]
  session?: ESessionStatus
  replies?: StoryReplies
}

const listOf = (items: BacklogItemSummary[]) => ({ items, total: items.length })

const repliesOf = (scene: Scene): StoryReplies => ({
  'routines.list': () => ({ routines: [scene.routine ?? storyRoutine()] }),
  'routines.runs': () => ({ runs: scene.runs ?? storyRuns() }),
  'projects.list': () => [{ id: 'harbor', name: 'Harbor Hosting', repoUrls: [] }],
  'backlog.list': (input: StoryInput) =>
    input.states?.includes('shipped') === true
      ? listOf(scene.shipped ?? storyShippedItems())
      : listOf(scene.open ?? storyOpenItems()),
  'sessions.list': () => ({
    sessions: [
      {
        sessionId: 's-run',
        title: 'Audit',
        status: { state: scene.session ?? ESessionStatus.Idle },
      },
    ],
  }),
  ...scene.replies,
})

const rememberVisit = () =>
  window.localStorage.setItem(
    `atlas:routine-visit:${STORY_ROUTINE_ID}`,
    JSON.stringify({ since: storyAgo(24 * 60 * 60 * 1000), seenAt: storyAgo(0) }),
  )

const story = (scene: () => Scene) => ({
  render: () => {
    rememberVisit()
    return (
      <FactoryStage replies={repliesOf(scene())}>
        <RoutineDetailRoute />
      </FactoryStage>
    )
  },
})

const openDetails = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    const summary = canvasElement.querySelector<HTMLElement>('details > summary')
    if (summary !== null) {
      summary.click()
      return
    }
    await new Promise<void>((done) => setTimeout(done, 50))
  }
  throw new Error('no prompt details')
}

const answerOf = (args: { status: number; code: string; message: string }) => () =>
  Response.json(
    {
      error: {
        message: args.message,
        code: -32004,
        data: { code: args.code, httpStatus: args.status },
      },
    },
    { status: args.status },
  )

const olderApi = (procedure: string) =>
  answerOf({
    status: 404,
    code: 'NOT_FOUND',
    message: `No procedure found on path "${procedure}"`,
  })

const nothing = { open: [], shipped: [] }

export const Daily = story(() => ({}))

export const Details = { ...story(() => ({})), play: openDetails }

export const LongPrompt = {
  ...story(() => ({ routine: storyRoutine({ prompt: LONG_PROMPT }) })),
  play: openDetails,
}

export const Loading = story(() => ({
  replies: { 'routines.list': () => new Promise(() => {}) },
}))

export const NoRunsYet = story(() => ({
  routine: storyRoutine({ kpis: [], lastRunAt: null, lastSessionId: null }),
  runs: [],
  ...nothing,
}))

export const NoKpis = story(() => ({ routine: storyRoutine({ kpis: [] }) }))

export const FailedRun = story(() => ({
  runs: storyRuns({
    outcome: 'failed',
    reason: 'The package registry timed out. No PR was opened.',
    sessionId: 's-failed',
    state: null,
  }),
  shipped: [],
}))

export const WaitingForYou = story(() => ({
  runs: storyRuns({ state: ESessionStatus.WaitingForOperator }),
  session: ESessionStatus.WaitingForOperator,
}))

export const Running = story(() => ({
  runs: storyRuns({ at: storyAgo(2 * 60 * 1000), state: ESessionStatus.RunningTool }),
  session: ESessionStatus.RunningTool,
}))

export const Paused = story(() => ({ routine: storyRoutine({ enabled: false }) }))

export const FinishedOneTime = story(() => ({
  routine: storyRoutine({
    name: 'Move the backup bucket',
    once: true,
    enabled: false,
    nextRunAt: storyDayAt({ days: -1, hour: 8 }),
    lastRunAt: storyDayAt({ days: -1, hour: 8 }),
    kpis: [],
  }),
  runs: storyRuns().slice(1, 2),
  ...nothing,
}))

export const OlderApi = story(() => {
  const { kpis: _kpis, jobKind: _jobKind, ...routine } = storyRoutine()
  return {
    routine,
    runs: storyRunsWithoutState(),
    replies: {
      'backlog.list': (input: StoryInput) =>
        input.states?.includes('shipped') === true
          ? olderApi('backlog.list')()
          : listOf(storyOpenItems()),
    },
  }
})

export const NoRoutinesApi = story(() => ({
  replies: { 'routines.list': olderApi('routines.list') },
}))

export const LoadFailed = story(() => ({
  replies: {
    'routines.list': answerOf({
      status: 500,
      code: 'INTERNAL_SERVER_ERROR',
      message: 'The database is busy.',
    }),
  },
}))

export const Gone = story(() => ({
  replies: { 'routines.list': () => ({ routines: [] }) },
}))
