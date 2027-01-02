import type { ControlPlane } from '@dltech/atlas-control'
import { EBacklogState, EStage, type HookRegistrations, type ThreadId } from '@dltech/atlas-core'
import { bootDraftOf } from '@dltech/atlas-host'
import { logFieldsOf, type LogPort } from '@dltech/atlas-observability'

import type { RoutineRun } from '../config/agent-host-config'

export type RoutineBacklog = Pick<ControlPlane['backlog'], 'list'>

const HOOK_NAME = 'routine-backlog'

const OPEN_ITEMS_LINE =
  "Open items wait in this routine's backlog. Read them with `backlog` action `list`."

export const routineBacklogHooksOf = (args: {
  run: RoutineRun | undefined
  userId: string
  projectId: string | null
  mainThreadId: ThreadId
  backlog: RoutineBacklog | undefined
  log?: Pick<LogPort, 'warn'> | undefined
}): HookRegistrations => {
  const { run, userId, projectId, backlog } = args
  if (run === undefined || projectId === null || backlog === undefined) return {}

  const draftsFor = async (threadId: ThreadId) => {
    if (threadId !== args.mainThreadId) return {}
    try {
      const { total } = await backlog.list({
        userId,
        projectId,
        routineId: run.routineId,
        states: [EBacklogState.Found],
      })
      const content = total === 0 ? '' : OPEN_ITEMS_LINE
      return { drafts: [bootDraftOf({ slot: HOOK_NAME, content })] }
    } catch (error) {
      args.log?.warn({
        source: 'agent.routine-backlog',
        message: 'could not read the backlog of the routine',
        ...logFieldsOf({ error }),
      })
      return {}
    }
  }

  return {
    beforeTurn: [
      {
        name: HOOK_NAME,
        order: { stage: EStage.Observe, nudge: 0 },
        awaited: true,
        run: ({ threadId }) => draftsFor(threadId),
        prepare: ({ threadId }) => {
          const early = draftsFor(threadId)
          return () => early
        },
      },
    ],
  }
}
