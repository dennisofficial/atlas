import {
  catalogueForSurface,
  catalogueOf,
  EClientAction,
  ESurface,
  skillEntryOf,
  type CommandEntry,
} from '@dltech/atlas-commands'
import type { RecordEvent } from '@dltech/atlas-core'
import { latestSkillsOf } from '@dltech/atlas-plugin-skills/client'
import type { SessionModelChoice } from '@dltech/atlas-protocol'

import { type IModelOption, type IModelSelection, selectionOf } from '../../composer/model-options'

export type ModelSetArgs = { model: string; effort?: string; fast?: boolean }

export const skillEntriesOf = (events: readonly RecordEvent[]): readonly CommandEntry[] =>
  latestSkillsOf(events).map((skill) =>
    skillEntryOf({
      name: skill.name,
      description: skill.description,
      argumentHint: skill.argumentHint,
    }),
  )

export const mobileEntriesOf = (args: {
  commands: readonly CommandEntry[]
  events: readonly RecordEvent[]
}): readonly CommandEntry[] =>
  catalogueForSurface({
    entries: catalogueOf({ commands: args.commands, skills: skillEntriesOf(args.events) }),
    surface: ESurface.Mobile,
  })

export const composerActionsOf = (args: {
  openModelPicker: () => void
  openCommandList: () => void
  reportHidden: (name: string) => void
}): Record<EClientAction, () => void> => ({
  [EClientAction.ModelPicker]: args.openModelPicker,
  [EClientAction.CommandList]: args.openCommandList,
  [EClientAction.Skills]: () => args.reportHidden('skills'),
  [EClientAction.Mcp]: () => args.reportHidden('mcp'),
  [EClientAction.Shells]: () => args.reportHidden('shells'),
  [EClientAction.Artifacts]: () => args.reportHidden('artifacts'),
})

export const modelSetArgsOf = (selection: IModelSelection): ModelSetArgs => ({
  model: selection.model.id,
  effort: selection.effort,
  ...(selection.fast ? { fast: true } : {}),
})

export const selectionOfChoice = (args: {
  models: readonly IModelOption[]
  choice: SessionModelChoice | null | undefined
}): IModelSelection | null => {
  if (args.choice === null || args.choice === undefined) return null
  return selectionOf({
    models: args.models,
    modelId: args.choice.ref,
    effort: args.choice.effort,
    fast: args.choice.fast,
  })
}

export type SessionRowModel = { sessionId: string; model: SessionModelChoice }

export const choiceOfSessionRows = (
  rows: readonly SessionRowModel[],
  sessionId: string,
): SessionModelChoice | null => rows.find((row) => row.sessionId === sessionId)?.model ?? null

export const selectionOfSessionRows = (args: {
  models: readonly IModelOption[]
  rows: readonly SessionRowModel[] | undefined
  sessionId: string
}): IModelSelection | null =>
  selectionOfChoice({
    models: args.models,
    choice: choiceOfSessionRows(args.rows ?? [], args.sessionId),
  })
