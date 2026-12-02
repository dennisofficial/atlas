import {
  supersededRewindIdsOfState,
  type HostState,
  type InboxEntry,
  type RecordEvent,
} from '@dltech/atlas-core'
import { INBOX_KIND_MESSAGE } from '@dltech/atlas-protocol'

import { consumeQuietly, type CommandGlue } from './command-intake-glue'
import { isCommandKind, type CommandIntake } from './command-intake'
import { isQuietNotice, isResizeEntry } from './held-inbox'
import { consumedInboxIdsOf, skillsForPassOf } from './logged-drainables'
import { drainEventEntry, stagedMessageOf, type DraftRelease } from './notice-drain'
import type { AppendDrafts } from './staged-log'
import { ETextPlan } from './text-command'

export async function runIntakeCommands(args: {
  entries: readonly InboxEntry[]
  intake: CommandIntake | undefined
  glue: CommandGlue
  events: readonly RecordEvent[]
  state: HostState
  appendDrafts: AppendDrafts
  release: DraftRelease
}): Promise<boolean> {
  const { intake } = args
  const skills = skillsForPassOf(intake)
  const superseded = supersededRewindIdsOfState({ entries: args.entries, state: args.state })
  const consumed = consumedInboxIdsOf(args.events)
  let ran = false
  for (const entry of args.entries) {
    if (consumed.has(entry.inboxId)) continue
    if (isQuietNotice(entry) && !isResizeEntry(entry)) {
      await drainEventEntry({ entry, appendDrafts: args.appendDrafts, release: args.release })
      ran = true
      continue
    }
    if (intake === undefined) continue
    if (entry.kind === INBOX_KIND_MESSAGE) {
      const staged = await stagedMessageOf({ entry, appendDrafts: args.appendDrafts })
      if (staged === undefined) continue
      const plan = await intake.planText(staged.message.text, skills)
      if (plan.kind === ETextPlan.Message || plan.kind === ETextPlan.Skill) break
      await intake.runText({ entry, message: staged.message, plan })
      ran = true
      continue
    }
    if (!isCommandKind(entry.kind)) continue
    if (superseded.has(entry.inboxId)) {
      await consumeQuietly({ ...args.glue, entry })
      ran = true
      continue
    }
    const resolved = intake.resolve(entry)
    if (resolved === undefined) continue
    await intake.run({ entry, ...resolved })
    ran = true
  }
  return ran
}
