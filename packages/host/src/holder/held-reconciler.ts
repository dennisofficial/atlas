import type { HeldSessionDeps } from './held-session-deps'
import { logReconcileFault } from './held-runner'
import { Reconciler } from './reconciler'
import type { HeldRotation } from './rotation'

export type { Reconciler } from './reconciler'

export const heldReconcilerOf = (args: {
  deps: HeldSessionDeps
  rotation: HeldRotation
  step(): Promise<void>
}): Reconciler =>
  new Reconciler({
    timers: args.deps.timers,
    step: async () => {
      await args.rotation.releasePending()
      await args.step()
    },
    onError: (error) => logReconcileFault({ deps: args.deps, error }),
  })
