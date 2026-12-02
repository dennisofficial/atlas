import { inboxIdsOfAgents, subagentIdsIn, type InboxEntry } from '@dltech/atlas-core'

import type { RotationHold } from './inbox-intake-args'
import { EIntakeScope } from './intake-scope'

/**
 * The entries a pass may not drain yet: a pending rotation runs before the last sub-agent's
 * ending and report, so that output lands after the rotation boundary.
 */
export const heldEntriesOf = async (args: {
  entries: readonly InboxEntry[]
  rotation: RotationHold | undefined
  scope: EIntakeScope
}): Promise<readonly InboxEntry[]> => {
  if (args.rotation === undefined || args.scope !== EIntakeScope.Main) return args.entries
  const delivering = subagentIdsIn(args.entries)
  if (delivering.length === 0) return args.entries
  const held = await args.rotation.holdBeforeIntake({ delivering })
  if (held.size === 0) return args.entries
  const ids = inboxIdsOfAgents({ entries: args.entries, agents: held })
  return args.entries.filter((entry) => !ids.has(entry.inboxId))
}
