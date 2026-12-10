import { unheldDraftOf } from '@dltech/atlas-core'
import type { LogPort } from '@dltech/atlas-observability'

import { boundaryOpenOf, turnOpenOf, type CommandGlue } from './command-intake-glue'
import type { CommandIntake } from './command-intake'
import { EIntakeScope } from './intake-scope'
import { releaseNothingDraft, type DraftRelease } from './notice-drain'
import type { SessionRecord } from './record/record-adapter'
import type { AppendDrafts } from './staged-log'

export const commandGlueOf = (args: {
  commandIntake: CommandIntake | undefined
  record: SessionRecord
  threadId: Parameters<typeof turnOpenOf>[0]['threadId']
  now: () => number
  log: LogPort | undefined
  appendDrafts: AppendDrafts
}): CommandGlue => ({
  commandIntake: args.commandIntake,
  appendDrafts: args.appendDrafts,
  turnOpen: () => turnOpenOf({ record: args.record, threadId: args.threadId }),
  boundaryOpen: () => boundaryOpenOf({ record: args.record, threadId: args.threadId }),
  now: args.now,
  log: args.log,
})

export const releaseDraftOf = (args: {
  scope: EIntakeScope
  crewRunning: (() => number) | undefined
}): DraftRelease => {
  const running = args.crewRunning
  if (args.scope !== EIntakeScope.Main || running === undefined) return releaseNothingDraft
  return (input) => (running() === 0 ? unheldDraftOf(input) : input)
}
