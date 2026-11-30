import { latchView, resourcesViewOf, type PluginViewFold } from '@dltech/atlas-core'

import type { PodResource } from './resources'

export const hostViewsOf = (args: {
  hostViews: readonly PluginViewFold[]
  resources: readonly PodResource<unknown>[]
}): readonly PluginViewFold[] => {
  const announced = args.resources.flatMap((resource) => resource.announces ?? [])
  return [resourcesViewOf({ announced: [...new Set(announced)] }), latchView, ...args.hostViews]
}
