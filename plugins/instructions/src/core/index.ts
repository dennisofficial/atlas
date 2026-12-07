import type { PluginViewFold } from '@dltech/atlas-core'

import { descentInstructionsView } from './descent-view'
import { nestedInstructionsView } from './nested-view'

export * from './descent-view'
export * from './nested-view'

export const instructionsCoreSlots = {
  events: [] as readonly never[],
  views: [] as readonly never[],
  hostViews: [nestedInstructionsView, descentInstructionsView] as readonly PluginViewFold[],
  commands: [] as readonly never[],
} as const
