import { EBacklogState, EPublisher, ESessionStatus } from '@dltech/atlas-core'
import type { BacklogItemSummary, Routine, RoutineRunRow } from '@dltech/atlas-protocol'

import {
  STORY_BACKLOG,
  STORY_DECISIONS,
  STORY_SHIPPED,
} from '@/features/factory/factory-story-data'
import { dependenciesJob, storyAgo, storyDayAt } from '@/features/factory/factory-story-jobs'

export const STORY_ROUTINE_ID = 'rt-audit'

const HOUR = 60 * 60 * 1000

export const storyRoutine = (over: Partial<Routine> = {}): Routine => ({
  ...dependenciesJob.routine,
  routineId: STORY_ROUTINE_ID,
  name: 'Dependency audit',
  jobKind: null,
  publisher: EPublisher.AtlasBot,
  prompt: 'Find unused and duplicate packages. Open one small pull request.',
  lastSessionId: 's-run',
  lastRunAt: storyAgo(2 * HOUR),
  createdAt: storyAgo(30 * 24 * HOUR),
  ...over,
})

export const LONG_PROMPT = [
  'Find unused and duplicate packages across every workspace of the repository.',
  ...Array.from(
    { length: 14 },
    (_, index) =>
      `${index + 1}. Check the lockfile and the manifest of each package before you remove anything, run its tests, and write down why the change is safe. Skip a package that a build script loads by path.`,
  ),
  'Open one small pull request. Never bump a pinned version.',
].join('\n')

export const storyRuns = (over: Partial<RoutineRunRow> = {}): RoutineRunRow[] =>
  [0, -1, -2, -3].map((days, index) => ({
    runId: `run${days}`,
    scheduledFor: storyDayAt({ days, hour: 8 }),
    at: storyDayAt({ days, hour: 8 }),
    outcome: index === 2 ? 'skipped-busy' : 'started',
    reason: index === 2 ? 'The previous run was still working.' : null,
    sessionId: index === 2 ? null : 's-run',
    state: ESessionStatus.Idle,
    ...(index === 0 ? over : {}),
  }))

export const storyRunsWithoutState = (): RoutineRunRow[] =>
  storyRuns().map(({ state: _state, ...run }) => run)

const own = (item: BacklogItemSummary): BacklogItemSummary => ({
  ...item,
  routineId: STORY_ROUTINE_ID,
  routineName: 'Dependency audit',
})

const decisions = STORY_DECISIONS.slice(0, 1).map(own)

export const storyOpenItems = (): BacklogItemSummary[] => [
  ...decisions,
  ...STORY_BACKLOG.slice(0, 3).map(own),
  ...STORY_BACKLOG.slice(3)
    .map(own)
    .map((item) => ({ ...item, state: EBacklogState.Found })),
]

export const storyShippedItems = (): BacklogItemSummary[] => STORY_SHIPPED.map(own)
