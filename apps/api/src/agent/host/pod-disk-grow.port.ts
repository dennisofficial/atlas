import type { PodDiskGrowPort } from '@dltech/atlas-host'
import {
  AGENT37_MAX_DISK_GB,
  requestPodDiskResize,
  type PodDiskResizeRequestDeps,
} from '@dltech/atlas-pods'

import type { JobsProjectDispatcher } from '../../_core/ports/job-dispatcher'
import { podResizeTaskContract } from '../../_lib/pod-resize/pod-resize.contract'

export const podDiskGrowOf = (args: {
  plane: PodDiskResizeRequestDeps['plane']
  dispatcher: JobsProjectDispatcher
}): PodDiskGrowPort => ({
  maxGb: AGENT37_MAX_DISK_GB,
  request: ({ podSessionId, diskGb }) =>
    requestPodDiskResize({
      deps: {
        plane: args.plane,
        dispatch: async ({ payload, idempotencyKey }) => {
          await args.dispatcher.dispatch({
            task: podResizeTaskContract,
            payload,
            idempotencyKey,
          })
        },
      },
      podSessionId,
      diskGb,
    }),
})
