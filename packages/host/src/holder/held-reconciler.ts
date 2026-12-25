import type { LoopTurnRunner } from '@dltech/atlas-agent'
import type { ThreadId } from '@dltech/atlas-core'

import type { HeldActions } from './held-actions'
import type { Lapped } from './held-action-args'
import type { HeldSessionDeps } from './held-session-deps'
import { logReconcileFault } from './held-runner'
import { ETakeoverLap } from './held-takeover'
import { Reconciler } from './reconciler'
import type { HeldRotation } from './rotation'

export type { Reconciler } from './reconciler'

export const heldReconcilerOf = (args: {
  deps: HeldSessionDeps
  rotation: HeldRotation
  actions: HeldActions
  runner: LoopTurnRunner
  threadId: ThreadId
  lap: Lapped
}): Reconciler =>
  new Reconciler({
    timers: args.deps.timers,
    step: async () => {
      await args.lap({
        lap: ETakeoverLap.Context,
        work: () => args.rotation.releasePending(),
      })
      await args.actions.step({ runner: args.runner, threadId: args.threadId, lap: args.lap })
    },
    onError: (error) => logReconcileFault({ deps: args.deps, error }),
  })
