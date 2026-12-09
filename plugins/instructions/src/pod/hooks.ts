import type { RegisteredBeforeTurn, RegisteredHook } from '@dltech/atlas-agent'
import {
  EContextSlot,
  EPinnedSlot,
  EStage,
  type AfterTool,
  type EventDraft,
} from '@dltech/atlas-core'
import type { PluginPodContext } from '@dltech/atlas-plugin-sdk'
import { readResource } from '@dltech/atlas-plugin-sdk'

import {
  DESCENT_VIEW,
  NESTED_VIEW,
  nestedRecordsContent,
  type DescentInstructionsState,
  type NestedInstructionsState,
} from '../core'
import { additionalRepoDraftsOf } from './additional-repos'
import {
  blockOf,
  GROUP_HEADER,
  instructionPathOf,
  PERSONAL_HEADER,
  PROJECT_HEADER,
  projectHeader,
} from './blocks'
import {
  instructionsResource,
  type InstructionsPodOptions,
  type InstructionsSnapshot,
} from './resources'
import { descentOf, nestedDirectoriesOf, touchedDirectoriesOf } from './sources'

type Ctx = Pick<PluginPodContext, 'view' | 'log' | 'call' | 'additionalRepoDirectories'>

const ORDER = { stage: EStage.Observe, nudge: 0 } as const

const NESTED_SLOT = EContextSlot.NestedInstructions

type DescentBlock = { key: string; text: string }

export const instructionsBlocks = (args: {
  ctx: Ctx
  options: InstructionsPodOptions
}): RegisteredBeforeTurn => ({
  name: 'instructions-blocks',
  order: ORDER,
  awaited: true,
  run: async () => {
    const snapshot = snapshotOf(args)
    if (snapshot === undefined) return {}
    const blocks = descentBlocksOf({ snapshot })
    const current = new Set(blocks.map((block) => block.key))
    const shown = Object.keys(args.ctx.view<DescentInstructionsState>(DESCENT_VIEW))
    const retired = shown.filter((key) => !current.has(key)).map((key) => ({ key, text: '' }))
    const drafts: EventDraft[] = [...blocks, ...retired].map((block) => ({
      type: 'context-loaded',
      slot: EPinnedSlot.Instructions,
      key: block.key,
      content: block.text,
    }))
    return drafts.length === 0 ? {} : { drafts }
  },
})

export const instructionsTouch = (args: {
  ctx: Ctx
  options: InstructionsPodOptions
}): RegisteredHook<AfterTool> => ({
  name: 'instructions-touch',
  order: ORDER,
  run: async ({ call, result, projectDirectory }) => {
    if (!result.ok) return {}
    const touched = touchedDirectoriesOf({ input: call.input, projectDirectory })
    if (touched.length === 0) return {}
    const recorded = args.ctx.view<NestedInstructionsState>(NESTED_VIEW)
    const snapshot = snapshotOf(args)
    const drafts = [
      ...(snapshot === undefined ? [] : nestedDraftsOf({ snapshot, touched, recorded })),
      ...(await additionalRepoDraftsOf({ ctx: args.ctx, touched, recorded })),
    ]
    return drafts.length === 0 ? {} : { drafts }
  },
})

const snapshotOf = (args: {
  ctx: Ctx
  options: InstructionsPodOptions
}): InstructionsSnapshot | undefined =>
  readResource({ ctx: args.ctx, resource: instructionsResource(args.options) })

const nestedDraftsOf = (args: {
  snapshot: InstructionsSnapshot
  touched: readonly string[]
  recorded: NestedInstructionsState
}): readonly EventDraft[] => {
  const { snapshot } = args
  const directories = nestedDirectoriesOf({
    root: snapshot.root,
    covered: descentOf({ root: snapshot.root, directory: snapshot.directory }),
    touched: args.touched,
  })

  const drafts: EventDraft[] = []
  for (const directory of directories) {
    const key = instructionPathOf(directory)
    const content = (snapshot.files[key] ?? '').trim()
    if (content === '' || nestedRecordsContent({ state: args.recorded, key, content })) continue
    drafts.push({ type: 'context-loaded', slot: NESTED_SLOT, key, content })
  }
  return drafts
}

const descentBlocksOf = (args: { snapshot: InstructionsSnapshot }): readonly DescentBlock[] => {
  const { snapshot } = args
  const blocks: DescentBlock[] = []

  const personal = blockOf({ header: PERSONAL_HEADER, content: snapshot.personal ?? '' })
  if (personal !== null) blocks.push({ key: 'personal', text: personal })

  const group = blockOf({ header: GROUP_HEADER, content: snapshot.group ?? '' })
  if (group !== null) blocks.push({ key: 'group', text: group })

  const project = blockOf({ header: PROJECT_HEADER, content: snapshot.project ?? '' })
  if (project !== null) blocks.push({ key: 'project', text: project })

  for (const directory of descentOf({ root: snapshot.root, directory: snapshot.directory })) {
    const path = instructionPathOf(directory)
    const content = snapshot.files[path]
    if (content === undefined) continue
    const block = blockOf({ header: projectHeader(path), content })
    if (block !== null) blocks.push({ key: path, text: block })
  }
  return blocks
}
