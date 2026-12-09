import { EContextSlot, type EventDraft } from '@dltech/atlas-core'
import type { PluginPodContext } from '@dltech/atlas-plugin-sdk'

import { nestedRecordsContent, type NestedInstructionsState } from '../core'
import { instructionPathOf } from './blocks'
import { textOf } from './daemon'
import { ancestorsOf, depthOf, MAX_INSTRUCTION_BYTES, segmentsBelow } from './sources'

type Ctx = Pick<PluginPodContext, 'call' | 'additionalRepoDirectories'>

export const additionalRepoDirectoriesOf = (args: {
  roots: readonly string[]
  touched: readonly string[]
}): readonly string[] => {
  const found = new Set<string>()
  for (const root of args.roots) {
    for (const path of args.touched) {
      if (segmentsBelow({ root, path }) === null) continue
      found.add(root)
      for (const directory of ancestorsOf({ root, path })) found.add(directory)
    }
  }
  return [...found].sort((left, right) => depthOf(left) - depthOf(right) || (left < right ? -1 : 1))
}

const instructionTextOf = async (args: { ctx: Ctx; path: string }): Promise<string> => {
  const read = await textOf(args)
  if (!read.ok || Buffer.byteLength(read.value, 'utf8') > MAX_INSTRUCTION_BYTES) return ''
  return read.value.trim()
}

export const additionalRepoDraftsOf = async (args: {
  ctx: Ctx
  touched: readonly string[]
  recorded: NestedInstructionsState
}): Promise<readonly EventDraft[]> => {
  const directories = additionalRepoDirectoriesOf({
    roots: args.ctx.additionalRepoDirectories ?? [],
    touched: args.touched,
  })
  const keys = directories.map(instructionPathOf)
  const texts = await Promise.all(
    keys.map(async (path) => await instructionTextOf({ ctx: args.ctx, path })),
  )
  return keys.flatMap((key, index) => {
    const content = texts[index] ?? ''
    if (content === '' || nestedRecordsContent({ state: args.recorded, key, content })) return []
    return [
      { type: 'context-loaded' as const, slot: EContextSlot.NestedInstructions, key, content },
    ]
  })
}
