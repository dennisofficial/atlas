import {
  FactoryNotFoundError,
  FactoryRefusedError,
  RoutineInvalidError,
  type ControlPlane,
} from '@dltech/atlas-control'
import type { Db } from '@dltech/atlas-db'
import type { PodControlClient } from '@dltech/atlas-host'

import { receiptOf } from './control-receipt'
import { sessionOfThreadOf } from './session-of-thread'

const NOT_IN_A_PROJECT =
  'this session has no Atlas Cloud project, and a software factory belongs to a project'

const refused = (failure: unknown): never => {
  if (
    failure instanceof FactoryRefusedError ||
    failure instanceof FactoryNotFoundError ||
    failure instanceof RoutineInvalidError
  ) {
    throw new Error(failure.message)
  }
  throw failure
}

export const localFactoryOf = (args: {
  db: Db
  plane: ControlPlane
}): PodControlClient['routines']['factory'] => {
  const scopeOf = async (threadId: string): Promise<{ userId: string; projectId: string }> => {
    const session = await sessionOfThreadOf({ db: args.db, threadId })
    if (session.projectId === null) throw new Error(NOT_IN_A_PROJECT)
    return { userId: session.userId, projectId: session.projectId }
  }

  const { factory } = args.plane

  return {
    read: async ({ threadId }) => {
      const scope = await scopeOf(threadId)
      return await factory.read(scope).catch(refused)
    },
    turnOn: async ({ threadId, stepKey, ...input }) => {
      const scope = await scopeOf(threadId)
      const receipt = receiptOf({ threadId, stepKey })
      return await factory.turnOn({ ...input, ...scope, receipt }).catch(refused)
    },
    turnOff: async ({ threadId, stepKey }) => {
      const scope = await scopeOf(threadId)
      const receipt = receiptOf({ threadId, stepKey })
      return await factory.turnOff({ ...scope, receipt }).catch(refused)
    },
    change: async ({ threadId, stepKey, ...input }) => {
      const scope = await scopeOf(threadId)
      const receipt = receiptOf({ threadId, stepKey })
      return await factory.change({ ...input, ...scope, receipt }).catch(refused)
    },
    addJob: async ({ threadId, stepKey, timezone, ...job }) => {
      const scope = await scopeOf(threadId)
      return await factory
        .addJob({ ...scope, timezone, job, receipt: receiptOf({ threadId, stepKey }) })
        .catch(refused)
    },
  }
}
