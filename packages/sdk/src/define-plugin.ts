import type { HookChainArgs } from '@dltech/atlas-agent'
import type { PromptFragment, ToolDefinition } from '@dltech/atlas-core'
import {
  EMPTY_CONTROL,
  definePlugin,
  type Plugin,
  type PluginPodContext,
  type PodSlot,
} from '@dltech/atlas-plugin-sdk'
import type { z } from 'zod'

export type SdkPluginArgs = {
  name: string
  tools?: ((ctx: PluginPodContext) => readonly ToolDefinition[]) | undefined
  hooks?: ((ctx: PluginPodContext) => HookChainArgs) | undefined
  prompts?: readonly PromptFragment[] | undefined
  events?: readonly z.ZodType[] | undefined
}

export const defineSdkPlugin = (args: SdkPluginArgs): Plugin => {
  const pod: PodSlot = {
    ...(args.tools === undefined ? {} : { tools: args.tools }),
    ...(args.hooks === undefined ? {} : { hooks: args.hooks }),
    prompts: args.prompts ?? [],
  }
  return definePlugin({
    name: args.name,
    events: args.events ?? [],
    views: [],
    commands: [],
    pod,
    control: EMPTY_CONTROL,
    client: { hooks: [] },
    transport: 'none',
  })
}
