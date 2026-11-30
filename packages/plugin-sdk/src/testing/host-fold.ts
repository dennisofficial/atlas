import {
  foldHostState,
  initialHostState,
  pluginViewOf,
  type PluginViewFold,
  type RecordEvent,
} from '@dltech/atlas-core'

export const foldedViewOf = <T>(args: {
  views: readonly PluginViewFold[]
  log: readonly RecordEvent[]
  name: string
}): T =>
  pluginViewOf<T>({
    views: args.views,
    bag: foldHostState({ state: initialHostState, events: args.log, views: args.views })
      .pluginViews,
    name: args.name,
  })
