import type { Provider } from '@nestjs/common'
import { changesSettingsOf, routineFolderAccessOf } from '@dltech/atlas-control/s3'

import { EnvService } from '../../_core/config/env/env.service'
import { changesEnvOf } from '../../_lib/changes/s3-change-content-store'
import type { RoutineFolderAccess } from '../runtime/routine-folder'
import { ROUTINE_FOLDERS } from './tokens'

export const routineFoldersOf = (
  env: Record<string, string | undefined>,
): RoutineFolderAccess | null => {
  if (!env['CHANGES_S3_BUCKET'] && !env['ARTIFACT_S3_BUCKET']) return null
  const { settings } = changesSettingsOf(env)
  return ({ routineId, readOnly }) =>
    routineFolderAccessOf({ settings, routineId, readOnly, nowMs: Date.now() })
}

export const routineFoldersProvider: Provider = {
  provide: ROUTINE_FOLDERS,
  useFactory: (env: EnvService) => routineFoldersOf(changesEnvOf(env)),
  inject: [EnvService],
}
