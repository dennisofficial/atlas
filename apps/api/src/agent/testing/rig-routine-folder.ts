import { ROUTINE_FOLDERS_PREFIX, routineFolderAccessOf } from '@dltech/atlas-control/s3'

import type { RoutineRun } from '../config/agent-host-config'
import type { RoutineFolderAccess } from '../runtime/routine-folder'

const endpoint = (): string | undefined => process.env.ROUTINE_FOLDER_ENDPOINT || undefined

const routineIdOf = (sessionId: string): string => `routine-of-${sessionId}`

export const rigRoutineKeyOf = (args: { sessionId: string; path: string }): string =>
  `${ROUTINE_FOLDERS_PREFIX}/${routineIdOf(args.sessionId)}/live/${args.path}`

export const rigRoutineRunOf = (sessionId: string): { routineRun?: RoutineRun } =>
  endpoint() === undefined
    ? {}
    : {
        routineRun: { routineId: routineIdOf(sessionId), snapshot: sessionId, hasKpis: false },
      }

export const rigRoutineFoldersOf = (): { routineFolders?: RoutineFolderAccess } => {
  const url = endpoint()
  if (url === undefined) return {}
  const settings = {
    endpoint: url,
    region: 'auto',
    bucket: 'rig',
    accessKeyId: 'rig',
    secretAccessKey: 'rig-secret',
  }
  return {
    routineFolders: ({ routineId, readOnly }) =>
      routineFolderAccessOf({ settings, routineId, readOnly, nowMs: Date.now() }),
  }
}
