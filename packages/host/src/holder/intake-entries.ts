import {
  INBOX_KIND_EVENT,
  INBOX_KIND_RECORD,
  INBOX_KIND_RETRY,
  INBOX_KIND_STOP,
  INBOX_KIND_WAKE_RETRY,
  retryReopenDraftsOf,
  startRetriedDraftsOf,
  type InboxEntry,
  type PendingInputsState,
  type RecordEvent,
} from '@dltech/atlas-core'
import { INBOX_KIND_MESSAGE } from '@dltech/atlas-protocol'
import { INBOX_KIND_OPERATOR_ANSWER } from '@dltech/atlas-plugin-operator/core'

import { planAtStepBoundary } from './boundary-command'
import { childRetryAgentIdOf } from './child-retry'
import { isResizeEntry } from './held-inbox'
import {
  commandRunsNow,
  consumeQuietly,
  consumeUnknown,
  runCommand,
  type CommandGlue,
} from './command-intake-glue'
import { ESkillDrafts, isCommandKind } from './command-intake'
import { EIntakeScope, skipsInChildScope } from './intake-scope'
import { drainEventEntry, stagedMessageOf, type DraftRelease } from './notice-drain'
import type { OperatorAnswerHandling, OperatorAnswerIntake } from './operator-answer'
import type { AppendDrafts, StagedDrainable } from './staged-log'
import { ETextPlan, type SkillNames } from './text-command'

export type EntryDrain = { drainable: StagedDrainable[]; wakesTurn: boolean }

export const cancelOpenForMessage = async (args: {
  scope: EIntakeScope
  operatorAnswers?: OperatorAnswerIntake | undefined
}): Promise<void> => {
  if (args.scope !== EIntakeScope.Main || args.operatorAnswers === undefined) return
  await args.operatorAnswers.cancelOpen({
    reason: 'the operator sent a message instead of answering',
  })
}

const drainAnswer = async (args: {
  entry: InboxEntry
  glue: CommandGlue
  operatorAnswers?: OperatorAnswerIntake | undefined
  handling?: OperatorAnswerHandling | undefined
  postAnswer?: ((entry: InboxEntry) => Promise<void>) | undefined
}): Promise<boolean> => {
  await args.postAnswer?.(args.entry)
  const outcome = await args.operatorAnswers?.handle(args.entry, args.handling)
  if (outcome?.pending === true) return false
  await consumeQuietly({ ...args.glue, entry: args.entry })
  return outcome?.wakesTurn === true
}

export const drainLoggedAnswers = async (args: {
  pending: PendingInputsState
  staged: ReadonlySet<number>
  readEntry: (inboxId: number) => Promise<InboxEntry | undefined>
  glue: CommandGlue
  operatorAnswers?: OperatorAnswerIntake | undefined
  handling?: OperatorAnswerHandling | undefined
}): Promise<boolean> => {
  if (args.operatorAnswers === undefined) return false
  let wakesTurn = false
  for (const input of args.pending.pending) {
    if (input.kind !== INBOX_KIND_OPERATOR_ANSWER || args.staged.has(input.inboxId)) continue
    const entry = await args.readEntry(input.inboxId)
    if (entry === undefined || entry.kind !== INBOX_KIND_OPERATOR_ANSWER) continue
    if (await drainAnswer({ ...args, entry })) wakesTurn = true
  }
  return wakesTurn
}

export const drainEntries = async (args: {
  entries: readonly InboxEntry[]
  events: readonly RecordEvent[]
  scope: EIntakeScope
  resolved: ReadonlySet<number>
  superseded: ReadonlySet<number>
  glue: CommandGlue
  appendDrafts: AppendDrafts
  skills?: SkillNames | undefined
  release: DraftRelease
  operatorAnswers?: OperatorAnswerIntake | undefined
  handling?: OperatorAnswerHandling | undefined
  postAnswer?: ((entry: InboxEntry) => Promise<void>) | undefined
}): Promise<EntryDrain> => {
  const drainable: StagedDrainable[] = []
  let wakesTurn = false
  let reopened = false
  let restarted = false
  for (const entry of args.entries) {
    if (args.scope === EIntakeScope.Child && skipsInChildScope(entry)) continue
    if (args.resolved.has(entry.inboxId)) continue
    if (args.superseded.has(entry.inboxId)) {
      await consumeQuietly({ ...args.glue, entry })
      continue
    }
    if (entry.kind === INBOX_KIND_OPERATOR_ANSWER) {
      if (await drainAnswer({ ...args, entry })) wakesTurn = true
      continue
    }
    if (entry.kind === INBOX_KIND_STOP) continue
    if (entry.kind === INBOX_KIND_WAKE_RETRY) {
      await consumeQuietly({ ...args.glue, entry })
      continue
    }
    if (entry.kind === INBOX_KIND_RETRY) {
      if (childRetryAgentIdOf(entry) !== undefined) continue
      const retried = restarted
        ? []
        : startRetriedDraftsOf({ events: args.events, inboxId: entry.inboxId })
      if (retried.length > 0) restarted = true
      const reopen = reopened ? [] : retryReopenDraftsOf({ events: args.events })
      if (reopen.length > 0) {
        reopened = true
        wakesTurn = true
      }
      await consumeQuietly({ ...args.glue, entry, drafts: [...retried, ...reopen] })
      continue
    }
    if (isResizeEntry(entry)) continue
    if (entry.kind === INBOX_KIND_EVENT || entry.kind === INBOX_KIND_RECORD) {
      if (
        await drainEventEntry({
          entry,
          appendDrafts: args.appendDrafts,
          release: args.release,
        })
      )
        wakesTurn = true
      continue
    }
    if (entry.kind === INBOX_KIND_MESSAGE) {
      const staged = await stagedMessageOf({ entry, appendDrafts: args.appendDrafts })
      if (staged === undefined) continue
      const intake = args.glue.commandIntake
      if (intake === undefined) {
        drainable.push(staged)
        continue
      }
      const plan = await intake.planText(staged.message.text, args.skills)
      if (plan.kind === ETextPlan.Message) {
        drainable.push(staged)
        continue
      }
      if (plan.kind === ETextPlan.Skill) {
        const result = await intake.draftsOfSkill(plan)
        if (result.kind === ESkillDrafts.Loaded) {
          drainable.push({ ...staged, context: result.drafts })
          continue
        }
        if (result.kind === ESkillDrafts.Refused) {
          await intake.refuseText({ entry, message: staged.message, reason: result.reason })
          continue
        }
        drainable.push(staged)
        continue
      }
      if (
        plan.kind === ETextPlan.Command &&
        !(await commandRunsNow({ ...args.glue, atStepBoundary: planAtStepBoundary(plan) }))
      ) {
        await intake.stageText({ entry, message: staged.message })
        continue
      }
      await intake.runText({ entry, message: staged.message, plan })
      continue
    }
    if (isCommandKind(entry.kind)) {
      await runCommand({ ...args.glue, entry })
      continue
    }
    await consumeUnknown({ ...args.glue, entry })
  }
  return { drainable, wakesTurn }
}
