import type { RegisteredHook } from '@dltech/atlas-agent'
import {
  DEFERRED_TOOLS_SOURCE,
  EStage,
  TOOL_SEARCH_NAME,
  serverListingTextOf,
  toolNamesByServerOf,
  type BeforeStep,
  type ToolDeclaration,
} from '@dltech/atlas-core'

const LISTING_INTRO = [
  `These tools can be found and loaded with ${TOOL_SEARCH_NAME}.`,
  'A matching search loads the schema and makes the tool callable on the following step.',
  'A tool you discovered stays callable without another search.',
].join(' ')

export const deferredListingHook = (args: {
  declarations: () => readonly ToolDeclaration[]
}): RegisteredHook<BeforeStep> => ({
  name: 'deferred-listing',
  awaited: true,
  order: { stage: EStage.Observe, nudge: 30 },
  run: async ({ assembled }) => {
    const groups = toolNamesByServerOf(args.declarations())
    if (groups.size === 0) return assembled
    const text = [LISTING_INTRO, serverListingTextOf(groups)].join('\n\n')
    return { ...assembled, system: [...assembled.system, { text, source: DEFERRED_TOOLS_SOURCE }] }
  },
})
