import { db } from '@dltech/atlas-db'
import {
  jobsControlPlaneOf,
  podRetirerOf,
  readPodsEnv,
  type PodReplaceDeps,
} from '@dltech/atlas-pods'
import { triggerLog } from '../trigger-logger'

export type PodReplaceGraph = { deps: PodReplaceDeps }

export function buildPodReplaceGraph(): PodReplaceGraph {
  const plane = jobsControlPlaneOf({ db })
  const log = (line: string): void => triggerLog.log(line)
  const retirer = podRetirerOf({ env: readPodsEnv(), db, log })
  return {
    deps: {
      retire: (args) => retirer.retire(args),
      unlink: (args) => retirer.unlink(args),
      placed: async (args) =>
        (await plane.podSessionsPlaced(args))
          .filter((target) => target.archivedAt === null)
          .map((target) => target.sessionId),
      lease: async (args) => {
        const current = await plane.currentLease(args)
        return { epoch: current.lease.epoch }
      },
      wake: async (args) => {
        const revoked = await plane.revoke({
          sessionId: args.sessionId,
          wantsHolder: true,
          epoch: args.epoch,
        })
        return { revoked: !('ok' in revoked && !revoked.ok) }
      },
      log,
    },
  }
}
