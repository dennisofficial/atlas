import { inboxIdsOfAgents, subagentIdsIn, type InboxEntry } from '@dltech/atlas-core'

import type { RotationHold } from './inbox-intake-args'
import { EIntakeScope } from './intake-scope'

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
