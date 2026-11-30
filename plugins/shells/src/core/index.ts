import { shellKillCommands } from './commands'
import type { PluginViewFold } from '@dltech/atlas-core'

import { openShellsView } from './open-view'
import { shellsView } from './roster'

export * from './commands'
export * from './open-view'
export * from './roster'

export const shellsCoreSlots = {
  events: [] as readonly never[],
  views: [shellsView],
  hostViews: [openShellsView] as readonly PluginViewFold[],
  commands: shellKillCommands,
} as const
