import {
  EMPTY_PROMPT,
  defaultPipeline,
  type AssemblyPipeline,
  type PromptContext,
  type PromptFragment,
  type PromptSource,
  type ProviderIdentity,
  type SystemBlock,
} from '@dltech/atlas-core'

export const buildAssembly = (args: {
  systemPrompt?: string | undefined
  prompts: readonly PromptFragment[]
  provider: () => ProviderIdentity
  launchDirectory: string
}): AssemblyPipeline => {
  const text = args.systemPrompt?.trim() ?? ''
  if (text === '' && args.prompts.length === 0)
    return defaultPipeline({ prompt: () => EMPTY_PROMPT, launchDirectory: args.launchDirectory })

  const context = (): PromptContext => ({
    groups: [],
    provider: args.provider(),
    projectDirectory: args.launchDirectory,
  })
  const prompt: PromptSource = () => {
    const built = context()
    const blocks: SystemBlock[] = []
    if (text !== '') blocks.push({ text })
    for (const fragment of args.prompts) {
      if (fragment.applies(built)) blocks.push({ text: fragment.text(built) })
    }
    return { blocks, parts: [], skipped: [] }
  }
  return defaultPipeline({ prompt, launchDirectory: args.launchDirectory })
}
