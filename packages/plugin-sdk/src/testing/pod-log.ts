import {
  foldPluginViews,
  pluginViewOf,
  type PluginViewFold,
  type RecordEvent,
} from '@dltech/atlas-core'

import type { PluginPodContext } from '../slots'

export const podLogOf = (args: {
  views: readonly PluginViewFold[]
  events: () => readonly RecordEvent[]
}): Pick<PluginPodContext, 'view' | 'history' | 'events'> => ({
  view: <T>(name: string): T =>
    pluginViewOf<T>({
      views: args.views,
      bag: args
        .events()
        .reduce<Readonly<Record<string, unknown>>>(
          (bag, event) => foldPluginViews({ bag, views: args.views, event }),
          {},
        ),
      name,
    }),
  history: async () => args.events(),
  events: args.events,
})
