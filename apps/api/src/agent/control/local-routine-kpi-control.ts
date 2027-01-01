import type { ControlPlane, RoutineKpiScope } from '@dltech/atlas-control'
import { RoutineKpiRefusedError, RoutineNotFoundError } from '@dltech/atlas-control'
import type { Db } from '@dltech/atlas-db'
import type { PodControlClient } from '@dltech/atlas-host'

import { receiptOf } from './control-receipt'
import { sessionOfThreadOf } from './session-of-thread'

const NOT_IN_A_PROJECT = 'this session has no Atlas Cloud project, and routines belong to a project'

const NOT_A_RUN =
  'this session is not a run of a routine, so pass routineId. The `routine` tool with action "list" names the routines.'

type Called = { threadId: string; routineId?: string | undefined }

type Caller = { scope: RoutineKpiScope; sessionId: string }

const refused = (failure: unknown): never => {
  if (failure instanceof RoutineKpiRefusedError || failure instanceof RoutineNotFoundError) {
    throw new Error(failure.message)
  }
  throw failure
}

export const localRoutineKpisOf = (args: {
  db: Db
  plane: ControlPlane
}): PodControlClient['routines']['kpis'] => {
  const callerOf = async ({ threadId, routineId }: Called): Promise<Caller> => {
    const session = await sessionOfThreadOf({ db: args.db, threadId })
    if (session.projectId === null) throw new Error(NOT_IN_A_PROJECT)
    const named = routineId ?? session.routineId
    if (named === null) throw new Error(NOT_A_RUN)
    return {
      scope: { userId: session.userId, projectId: session.projectId, routineId: named },
      sessionId: session.id,
    }
  }

  return {
    list: async (call) => {
      const { scope } = await callerOf(call)
      return await args.plane.routineKpis.list(scope).catch(refused)
    },
    define: async ({ threadId, stepKey, routineId, points, ...draft }) => {
      const { scope } = await callerOf({ threadId, routineId })
      return await args.plane.routineKpis
        .define({ ...scope, draft, points, receipt: receiptOf({ threadId, stepKey }) })
        .catch(refused)
    },
    change: async ({ threadId, stepKey, routineId, key, ...patch }) => {
      const { scope } = await callerOf({ threadId, routineId })
      return await args.plane.routineKpis
        .change({ ...scope, key, patch, receipt: receiptOf({ threadId, stepKey }) })
        .catch(refused)
    },
    record: async ({ threadId, stepKey, routineId, key, value }) => {
      const { scope, sessionId } = await callerOf({ threadId, routineId })
      return await args.plane.routineKpis
        .record({ ...scope, key, value, sessionId, receipt: receiptOf({ threadId, stepKey }) })
        .catch(refused)
    },
    remove: async ({ threadId, stepKey, routineId, key }) => {
      const { scope } = await callerOf({ threadId, routineId })
      return await args.plane.routineKpis
        .remove({ ...scope, key, receipt: receiptOf({ threadId, stepKey }) })
        .catch(refused)
    },
  }
}
