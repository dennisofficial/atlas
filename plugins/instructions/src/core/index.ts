import type { PluginViewFold } from '@dltech/atlas-core'

import { nestedInstructionsView } from './nested-view'

export * from './nested-view'

export const instructionsCoreSlots = {
  events: [] as readonly never[],
  views: [] as readonly never[],
  hostViews: [nestedInstructionsView] as readonly PluginViewFold[],
  commands: [] as readonly never[],
} as const
