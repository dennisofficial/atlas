import { mcpServerChangedSchema, mcpServerRemovedSchema } from './roster-events'
import { mcpInstructionsOfferedView } from './instructions-offered'
import { mcpRosterView } from './roster'
import { mcpSignInResolvedSchema, mcpSignInStartedSchema } from './sign-in'

export * from './icon-brand-pick'
export * from './icon-candidates'
export * from './icon-contrast'
export * from './icon-host'
export * from './icon-outcome'
export * from './instructions-offered'
export * from './roster'
export * from './roster-events'
export * from './row'
export * from './sign-in'
export * from './sources'
export * from './specs'

export const mcpCoreSlots = {
  events: [
    mcpServerChangedSchema,
    mcpServerRemovedSchema,
    mcpSignInStartedSchema,
    mcpSignInResolvedSchema,
  ],
  views: [mcpRosterView],
  hostViews: [mcpInstructionsOfferedView],
  commands: [],
} as const
