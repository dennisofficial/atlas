import type { PluginViewFold } from '@dltech/atlas-core'

import { goalCommands } from './commands'
import { goalEvents } from './events'
import { goalView } from './view'

export * from './commands'
export * from './continuation'
export * from './events'
export * from './view'

export const goalCoreSlots = {
  events: goalEvents,
  views: [] as readonly PluginViewFold[],
  hostViews: [goalView] as readonly PluginViewFold[],
  commands: goalCommands,
} as const
