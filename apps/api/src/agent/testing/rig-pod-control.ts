import type { ControlPlane } from '@dltech/atlas-control'
import type { Db } from '@dltech/atlas-db'
import type { PodControlClient } from '@dltech/atlas-host'
import { PreviewReconciler, PreviewTunnels } from '@dltech/atlas-previews'
import { SecretCipher } from '@dltech/atlas-pods/config/secret-cipher'

import { localPodControlOf } from '../control/local-pod-control'
import type { RoutineFolderAccess } from '../runtime/routine-folder'
import { rigArtifactsPortOf } from './rig-artifacts-port'
import { rigRoutineFoldersOf } from './rig-routine-folder'

const unconstructed = <T extends object>(type: { prototype: T }): T => Object.create(type.prototype)

export const offlinePodControlOf = (args: {
  db: Db
  plane: ControlPlane
  routineFolders?: RoutineFolderAccess | undefined
}): PodControlClient =>
  localPodControlOf({
    db: args.db,
    plane: args.plane,
    routineFolders: args.routineFolders,
    previews: unconstructed(PreviewTunnels),
    reconciler: unconstructed(PreviewReconciler),
    cipher: unconstructed(SecretCipher),
    artifacts: rigArtifactsPortOf({ workspace: process.env.WORKSPACE_DIR }),
    podOf: async () => {
      throw new Error('this rig has no pod session to expose a port on')
    },
  })

export const rigPodControlOf = (args: {
  db: Db
  plane: ControlPlane
}): PodControlClient | undefined =>
  process.env.RIG_PROD_PORTS === '1'
    ? offlinePodControlOf({ ...args, ...rigRoutineFoldersOf() })
    : undefined
