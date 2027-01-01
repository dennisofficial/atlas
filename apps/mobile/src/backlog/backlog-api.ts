import type { ApiClient } from '@dltech/atlas-api-router'
import { CLOSED_BACKLOG_STATES, EBacklogState } from '@dltech/atlas-core'
import type {
  BacklogAddInput,
  BacklogAnswerInput,
  BacklogAnswerOutput,
  BacklogDecisionsOutput,
  BacklogItemView,
  BacklogListOutput,
  BacklogOutcome,
  BacklogReadOutput,
  BacklogReleaseInput,
  BacklogStartInput,
  BacklogStartOutput,
  BacklogTalkInput,
  BacklogUpdateInput,
  Routine,
} from '@dltech/atlas-protocol'

export type BacklogItemKey = { projectId: string; number: number }

export type BacklogListArgs = {
  projectId: string
  routineId?: string | null | undefined
  query?: string | undefined
}

export type BacklogApi = {
  list: (args: BacklogListArgs) => Promise<BacklogListOutput>
  closed: (args: BacklogListArgs) => Promise<BacklogListOutput>
  closedTotal: (args: BacklogListArgs) => Promise<number>
  shipped: (args: { projectId: string; routineId: string }) => Promise<BacklogListOutput>
  read: (key: BacklogItemKey) => Promise<BacklogReadOutput>
  add: (input: BacklogAddInput) => Promise<BacklogItemView>
  update: (input: BacklogUpdateInput) => Promise<BacklogOutcome>
  answer: (input: BacklogAnswerInput) => Promise<BacklogAnswerOutput>
  release: (input: BacklogReleaseInput) => Promise<BacklogOutcome>
  start: (input: BacklogStartInput) => Promise<BacklogStartOutput>
  talk: (input: BacklogTalkInput) => Promise<BacklogStartOutput>
  decisions: () => Promise<BacklogDecisionsOutput['items']>
  routines: (args: { projectId: string }) => Promise<readonly Routine[]>
}

const filtersOf = ({
  routineId,
  query,
}: BacklogListArgs): { routineId?: string | null; query?: string } => ({
  ...(routineId === undefined ? {} : { routineId }),
  ...(query === undefined || query === '' ? {} : { query }),
})

export const backlogApi = ({ api }: { api: ApiClient }): BacklogApi => {
  const closedList = (args: BacklogListArgs & { limit?: number }) =>
    api.backlog.list.query({
      projectId: args.projectId,
      states: [...CLOSED_BACKLOG_STATES],
      ...filtersOf(args),
      ...(args.limit === undefined ? {} : { limit: args.limit }),
    })

  return {
    list: (args) => api.backlog.list.query({ projectId: args.projectId, ...filtersOf(args) }),
    closed: (args) => closedList(args),
    closedTotal: async (args) => (await closedList({ ...args, limit: 1 })).total,
    shipped: ({ projectId, routineId }) =>
      api.backlog.list.query({ projectId, routineId, states: [EBacklogState.Shipped] }),
    read: (key) => api.backlog.read.query(key),
    add: (input) => api.backlog.add.mutate(input),
    update: (input) => api.backlog.update.mutate(input),
    answer: (input) => api.backlog.answer.mutate(input),
    release: (input) => api.backlog.release.mutate(input),
    start: (input) => api.backlog.start.mutate(input),
    talk: (input) => api.backlog.talk.mutate(input),
    decisions: async () => (await api.backlog.decisions.query()).items,
    routines: async ({ projectId }) =>
      (await api.routines.list.query({})).routines.filter(
        (routine) => routine.projectId === projectId,
      ),
  }
}
