import type { PluginViewFold } from '@dltech/atlas-core'

import { serviceCommands } from './commands'
import { openServicesView } from './open-view'
import { previewsReadySchema } from './previews-event'
import { serviceReadySchema } from './ready-event'
import { servicesView } from './roster'

export * from './chain'
export * from './commands'
export * from './declared'
export * from './open-view'
export * from './placement'
export * from './previews-event'
export * from './ready-event'
export * from './roster'

export const servicesCoreSlots = {
  events: [serviceReadySchema, previewsReadySchema],
  views: [servicesView],
  hostViews: [openServicesView] as readonly PluginViewFold[],
  commands: serviceCommands,
} as const
