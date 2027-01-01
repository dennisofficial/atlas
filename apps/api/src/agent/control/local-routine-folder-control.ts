import { RoutineNotFoundError, routineGetOf, type ControlPlane } from '@dltech/atlas-control'
import type { Db } from '@dltech/atlas-db'
import type { PodControlClient } from '@dltech/atlas-host'

import type { RoutineFolderAccess } from '../runtime/routine-folder'
import { sessionOfThreadOf } from './session-of-thread'

export const localRoutineFolderOf =
  (args: {
    db: Db
    plane: ControlPlane
    routineFolders: RoutineFolderAccess | undefined
  }): PodControlClient['routines']['folder'] =>
  async ({ threadId, routineId }) => {
    const session = await sessionOfThreadOf({ db: args.db, threadId })
    const { userId, projectId } = session
    if (projectId === null) {
      throw new Error('this session has no Atlas Cloud project, and routines belong to a project')
    }
    try {
      await routineGetOf({ plane: args.plane, userId, projectId, routineId })
    } catch (failure) {
      if (failure instanceof RoutineNotFoundError) throw new Error(failure.message)
      throw failure
    }
    if (args.routineFolders === undefined) throw new Error('this Atlas keeps no routine folders')
    if (session.routineId === routineId) return { own: true }
    return { own: false, access: args.routineFolders({ routineId, readOnly: true }) }
  }
