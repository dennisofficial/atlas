import { isMessageInputKind, type PendingInputsState, type RecordEvent } from '@dltech/atlas-core'

import { ESkillDrafts, type CommandIntake } from './command-intake'
import type { AppendDrafts, Drainable, LoggedMessage } from './staged-log'
import { ETextPlan, type SkillNames } from './text-command'

export const consumedInboxIdsOf = (events: readonly RecordEvent[]): ReadonlySet<number> =>
  new Set(events.flatMap((event) => (event.type === 'input-consumed' ? [event.inboxId] : [])))

const loggedMessagesOf = (pending: PendingInputsState): LoggedMessage[] =>
  pending.pending.flatMap((entry) =>
    isMessageInputKind(entry.kind) && entry.message !== undefined
      ? [{ inboxId: entry.inboxId, message: entry.message }]
      : [],
  )

const NO_SKILL_NAMES: SkillNames = async () => []

export const skillsForPassOf = (intake: CommandIntake | undefined): SkillNames =>
  intake === undefined ? NO_SKILL_NAMES : intake.skillsForPass()

export const loggedDrainablesOf = async (args: {
  pending: PendingInputsState
  staged: ReadonlySet<number>
  skills: SkillNames
  intake: CommandIntake | undefined
  appendDrafts: AppendDrafts
}): Promise<Drainable[]> => {
  const drainable: Drainable[] = []
  for (const item of loggedMessagesOf(args.pending)) {
    if (args.staged.has(item.inboxId)) continue
    if (args.intake === undefined) {
      drainable.push({ inboxId: item.inboxId, message: item.message, posted: true })
      continue
    }
    const plan = await args.intake.planText(item.message.text, args.skills)
    if (plan.kind === ETextPlan.Command) continue
    if (plan.kind === ETextPlan.Skill) {
      const result = await args.intake.draftsOfSkill(plan)
      if (result.kind === ESkillDrafts.Loaded) {
        drainable.push({
          inboxId: item.inboxId,
          message: item.message,
          posted: true,
          context: result.drafts,
        })
        continue
      }
      if (result.kind === ESkillDrafts.Refused) {
        await args.appendDrafts([
          { type: 'input-refused', inboxId: item.inboxId, reason: result.reason },
        ])
        continue
      }
    }
    drainable.push({ inboxId: item.inboxId, message: item.message, posted: true })
  }
  return drainable
}
