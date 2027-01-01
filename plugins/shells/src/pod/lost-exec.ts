import type { RecordEvent, ShellLifecycle } from '@dltech/atlas-core'
import type { PluginPodContext } from '@dltech/atlas-plugin-sdk'
import { z } from 'zod'

import { claimExec } from './daemon'

const lostContactOutputSchema = z.object({
  lostContact: z.literal(true),
  shellId: z.string().min(1),
  execKey: z.string().min(1),
})

const execKeysIn = (events: readonly RecordEvent[]): ReadonlyMap<string, string> => {
  const keys = new Map<string, string>()
  for (const event of events) {
    if (event.type !== 'tool-result' || event.name !== 'bash') continue
    const parsed = lostContactOutputSchema.safeParse(event.output)
    if (parsed.success) keys.set(parsed.data.shellId, parsed.data.execKey)
  }
  return keys
}

export type ClaimedShells = {
  lostContact: ReadonlySet<string>
  unanswered: ReadonlySet<string>
}

export const claimLostExecs = async (args: {
  ctx: PluginPodContext
  open: readonly ShellLifecycle[]
  execKeys: ReadonlyMap<string, string>
}): Promise<ClaimedShells> => {
  await args.ctx.history()
  const keys = new Map([...execKeysIn(args.ctx.events()), ...args.execKeys])
  const lostContact = new Set<string>()
  const unanswered = new Set<string>()
  for (const { shellId } of args.open) {
    const execKey = keys.get(shellId)
    if (execKey === undefined) continue
    lostContact.add(shellId)
    const claimed = await claimExec({ ctx: args.ctx, execKey, shellId })
    if (claimed.ok) continue
    unanswered.add(shellId)
    args.ctx.log(`shells: claiming ${shellId} went unanswered: ${claimed.reason}`)
  }
  return { lostContact, unanswered }
}
