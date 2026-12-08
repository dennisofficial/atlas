import type { ControlCommandHandler } from '@dltech/atlas-commands'
import type { ControlPlane } from '@dltech/atlas-control'
import { replacePodArgs } from '@dltech/atlas-native-commands'

import type { JobsProjectDispatcher } from '../../_core/ports/job-dispatcher'
import { podSessionIdOf, sessionOf } from '../pod-resize/pod-resize-session'
import { podReplaceIdempotencyKey, podReplaceTaskContract } from './pod-replace.contract'

export const podReplaceHandlerOf = (args: {
  plane: ControlPlane
  dispatcher: JobsProjectDispatcher
}): ControlCommandHandler<ControlPlane, unknown> => {
  return async ({ sessionId, args: raw }) => {
    replacePodArgs.parse(raw)
    const session = await sessionOf({ plane: args.plane, sessionId })
    const podSessionId = podSessionIdOf(session)
    const podSession =
      podSessionId === session.sessionId
        ? session
        : await args.plane.readSession({ sessionId: podSessionId })
    const instanceId = podSession?.sandboxInstanceId ?? null
    if (instanceId === null) return
    const payload = { podSessionId, instanceId }
    await args.dispatcher.dispatch({
      task: podReplaceTaskContract,
      payload,
      idempotencyKey: podReplaceIdempotencyKey(payload),
    })
  }
}
