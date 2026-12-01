import type { ControlCommandHandler } from '@dltech/atlas-commands'
import type { ControlPlane } from '@dltech/atlas-control'
import { podSizingOf } from '@dltech/atlas-core'
import { resizeArgs } from '@dltech/atlas-native-commands'

import type { JobsProjectDispatcher } from '../../_core/ports/job-dispatcher'
import { podResizeIdempotencyKey, podResizeTaskContract } from './pod-resize.contract'
import { podSessionIdOf, sessionOf } from './pod-resize-session'
import { assertDiskWithinShapeLimit } from './pod-disk-limit'
import { assertWithinShapeLimit } from './pod-vcpu-limit'

export const podResizeHandlerOf = (args: {
  plane: ControlPlane
  dispatcher: JobsProjectDispatcher
}): ControlCommandHandler<ControlPlane, unknown> => {
  return async ({ sessionId, args: raw }) => {
    const session = await sessionOf({ plane: args.plane, sessionId })
    const { vcpus, memoryGb, diskGb, whenIdle } = resizeArgs.parse(raw)
    assertWithinShapeLimit({
      shape: { vcpus, memoryGb },
      sizing: podSizingOf(),
    })
    const podSessionId = podSessionIdOf(session)
    const podSession =
      podSessionId === session.sessionId
        ? session
        : await args.plane.readSession({ sessionId: podSessionId })
    assertDiskWithinShapeLimit({
      shape: { vcpus, memoryGb },
      requestedDiskGb: diskGb,
      podDiskGb:
        podSession === undefined || podSession.podResizeError !== null
          ? undefined
          : (podSession.podDesiredDiskGb ?? undefined),
    })
    const generation = await args.plane.recordPodDesired({
      sessionId: podSessionId,
      vcpus,
      memoryGb,
      ...(diskGb === undefined ? {} : { diskGb }),
    })
    const payload = {
      sessionId: podSessionId,
      generation,
      vcpus,
      memoryGb,
      ...(diskGb === undefined ? {} : { diskGb }),
      ...(whenIdle === undefined ? {} : { whenIdle }),
    }
    await args.dispatcher.dispatch({
      task: podResizeTaskContract,
      payload,
      idempotencyKey: podResizeIdempotencyKey(payload),
    })
  }
}
