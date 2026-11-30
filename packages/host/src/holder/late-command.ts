import { EHeldOutcome, type HeldOutcome } from '@dltech/atlas-core'
import { logFieldsOf } from '@dltech/atlas-observability'

import { isCommandEntry, readFullInbox, understandsCommand } from './held-inbox'
import type { HeldSessionDeps } from './held-session-deps'

const asksNothing = (outcome: HeldOutcome): boolean =>
  outcome.kind === EHeldOutcome.Idle && !outcome.needsHolder

const commandWaits = async (deps: HeldSessionDeps): Promise<boolean> =>
  (await readFullInbox(deps)).some(
    (entry) => isCommandEntry(entry) && understandsCommand(deps, entry),
  )

export const askAgainForLateCommand = async (args: {
  deps: HeldSessionDeps
  outcome: HeldOutcome
}): Promise<void> => {
  const { deps } = args
  if (!asksNothing(args.outcome)) return
  try {
    const { lease } = await deps.plane.currentLease({ sessionId: deps.sessionId })
    if (lease.holderHostId !== null || lease.wantsHolder) return
    if (!(await commandWaits(deps))) return
    await deps.plane.revoke({
      sessionId: deps.sessionId,
      epoch: lease.epoch,
      wantsHolder: true,
    })
  } catch (error) {
    deps.log?.warn({
      source: 'holder.settle',
      message: `asking again for a command posted while ${deps.sessionId} released failed`,
      ...logFieldsOf({ error }),
    })
  }
}
