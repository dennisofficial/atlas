import { EContextSlot, type EventDraft } from '@dltech/atlas-core'

import type { OfferedInstructionsState } from '../core/instructions-offered'
import { EMcpServerStatus, type McpServerTools } from './snapshot'

const SLOT = EContextSlot.McpInstructions

const offeredOf = (state: OfferedInstructionsState): ReadonlyMap<string, string> =>
  new Map(state.map((entry) => [entry.key, entry.content]))

const draftOf = (args: { key: string; content: string }): EventDraft => ({
  type: 'context-loaded',
  slot: SLOT,
  key: args.key,
  content: args.content,
})

const desiredOf = (args: {
  server: McpServerTools | undefined
  offered: string | undefined
}): string => {
  if (args.server === undefined) return ''
  if (args.server.status !== EMcpServerStatus.Connected) return args.offered ?? ''
  return args.server.instructions ?? ''
}

export const mcpInstructionsDraftsOf = (args: {
  offered: OfferedInstructionsState
  servers: readonly McpServerTools[]
}): readonly EventDraft[] => {
  const offered = offeredOf(args.offered)
  const byName = new Map(args.servers.map((server) => [server.name, server]))
  const drafts: EventDraft[] = []
  for (const key of new Set([...byName.keys(), ...offered.keys()])) {
    const current = offered.get(key)
    const desired = desiredOf({ server: byName.get(key), offered: current })
    if (desired !== (current ?? '')) drafts.push(draftOf({ key, content: desired }))
  }
  return drafts
}
