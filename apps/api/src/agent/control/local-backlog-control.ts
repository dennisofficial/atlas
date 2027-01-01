import type { ControlPlane } from '@dltech/atlas-control'
import {
  BacklogInvalidError,
  BacklogItemNotFoundError,
  BacklogNotFoundError,
  backlogChangesOf,
} from '@dltech/atlas-control'
import { type BacklogActor, EBacklogActor, EBacklogChange, EBacklogState } from '@dltech/atlas-core'
import type { Db } from '@dltech/atlas-db'
import type { PodControlClient } from '@dltech/atlas-host'
import { EBacklogRoutineWord, type PodBacklogScope } from '@dltech/atlas-plugin-sdk'

import { receiptOf } from './control-receipt'

const NOT_IN_A_PROJECT =
  'this session has no Atlas Cloud project, and a backlog belongs to a project'

type Caller = {
  scope: { userId: string; projectId: string }
  sessionId: string
  by: BacklogActor
  runRoutine: PodBacklogScope | null
}

const refused = (failure: unknown): never => {
  if (
    failure instanceof BacklogInvalidError ||
    failure instanceof BacklogItemNotFoundError ||
    failure instanceof BacklogNotFoundError
  ) {
    throw new Error(failure.message)
  }
  throw failure
}

const sessionOfThreadOf = async (args: { db: Db; threadId: string }) => {
  const main = await args.db.orm.public.Session.where({ mainThreadId: args.threadId })
    .select('id', 'userId', 'projectId', 'routineId')
    .first()
  if (main !== null) return main
  const thread = await args.db.orm.public.Thread.where({ id: args.threadId })
    .select('sessionId')
    .first()
  if (thread === null) throw new Error(`unknown thread ${args.threadId}`)
  const session = await args.db.orm.public.Session.where({ id: thread.sessionId })
    .select('id', 'userId', 'projectId', 'routineId')
    .first()
  if (session === null) throw new Error(`unknown thread ${args.threadId}`)
  return session
}

export const localBacklogOf = (args: {
  db: Db
  plane: ControlPlane
}): PodControlClient['backlog'] => {
  const routineOf = async (call: {
    userId: string
    projectId: string
    routineId: string
  }): Promise<PodBacklogScope | null> => {
    const row = await args.plane.readRoutine({ routineId: call.routineId, userId: call.userId })
    if (row?.projectId !== call.projectId) return null
    return { routineId: row.routineId, name: row.name }
  }

  const callerOf = async (threadId: string): Promise<Caller> => {
    const session = await sessionOfThreadOf({ db: args.db, threadId })
    if (session.projectId === null) throw new Error(NOT_IN_A_PROJECT)
    const scope = { userId: session.userId, projectId: session.projectId }
    return {
      scope,
      sessionId: session.id,
      by: { kind: EBacklogActor.Session, sessionId: session.id },
      runRoutine:
        session.routineId === null
          ? null
          : await routineOf({ ...scope, routineId: session.routineId }),
    }
  }

  const listScopeOf = async (call: {
    caller: Caller
    routine: string | undefined
  }): Promise<PodBacklogScope | null> => {
    const { caller, routine } = call
    if (routine === undefined) return caller.runRoutine
    if (routine === EBacklogRoutineWord.All) return null
    if (routine === EBacklogRoutineWord.None) return { routineId: null, name: null }
    const found = await routineOf({ ...caller.scope, routineId: routine })
    if (found === null) throw new Error(`this project has no routine ${routine}`)
    return found
  }

  const routineIdOf = (routine: string | undefined): string | null | undefined =>
    routine === EBacklogRoutineWord.None ? null : routine

  return {
    list: async ({ threadId, query, states, routine }) => {
      const caller = await callerOf(threadId)
      const scope = await listScopeOf({ caller, routine })
      const everyState = query === undefined ? undefined : Object.values(EBacklogState)
      const listed = await args.plane.backlog
        .list({
          ...caller.scope,
          query,
          states: states ?? everyState,
          routineId: scope === null ? undefined : scope.routineId,
        })
        .catch(refused)
      return { ...listed, scope }
    },
    read: async ({ threadId, number }) => {
      const { scope } = await callerOf(threadId)
      const found = await args.plane.backlog.read({ ...scope, number }).catch(refused)
      if (found === undefined) return refused(new BacklogItemNotFoundError(number))
      return found
    },
    add: async ({ threadId, stepKey, title, problem, evidence = '', report, routine, place }) => {
      const { scope, by, runRoutine } = await callerOf(threadId)
      const named = routineIdOf(routine)
      const routineId = named === undefined ? (runRoutine?.routineId ?? null) : named
      return await args.plane.backlog
        .add({
          ...scope,
          by,
          receipt: receiptOf({ threadId, stepKey }),
          draft: { title, problem, evidence, report, routineId },
          place,
        })
        .catch(refused)
    },
    update: async ({ threadId, stepKey, number, routine, place, pullRequest, ...fields }) => {
      const { scope, by } = await callerOf(threadId)
      return await args.plane.backlog
        .change({
          ...scope,
          by,
          receipt: receiptOf({ threadId, stepKey }),
          number,
          changes: backlogChangesOf({ ...fields, routineId: routineIdOf(routine) }),
          place,
          pullRequest,
        })
        .catch(refused)
    },
    claim: async ({ threadId, stepKey, number, area }) => {
      const { scope, by, sessionId } = await callerOf(threadId)
      return await args.plane.backlog
        .claim({
          ...scope,
          by,
          receipt: receiptOf({ threadId, stepKey }),
          number,
          sessionId,
          area,
        })
        .catch(refused)
    },
    release: async ({ threadId, stepKey, number, note }) => {
      const { scope, by } = await callerOf(threadId)
      return await args.plane.backlog
        .change({
          ...scope,
          by,
          receipt: receiptOf({ threadId, stepKey }),
          number,
          changes: [{ type: EBacklogChange.Release, note }],
        })
        .catch(refused)
    },
    ask: async ({ threadId, stepKey, number, question, options, recommended, why }) => {
      const { scope, by } = await callerOf(threadId)
      return await args.plane.backlog
        .change({
          ...scope,
          by,
          receipt: receiptOf({ threadId, stepKey }),
          number,
          changes: [
            { type: EBacklogChange.Ask, question: { question, options, recommended, why } },
          ],
        })
        .catch(refused)
    },
  }
}
