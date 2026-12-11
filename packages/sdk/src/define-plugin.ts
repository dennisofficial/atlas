import {
  EMPTY_CONTROL,
  definePlugin,
  type Plugin,
  type PluginSlots,
  type PodSlot,
} from '@dltech/atlas-plugin-sdk'

export type SdkPluginArgs = { name: string } & Pick<PodSlot, 'tools' | 'hooks'> &
  Partial<Pick<PodSlot, 'prompts'>> &
  Partial<Pick<PluginSlots, 'events'>>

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
