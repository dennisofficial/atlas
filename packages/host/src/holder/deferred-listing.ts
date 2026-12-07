import type { RegisteredBeforeTurn } from '@dltech/atlas-agent'
import {
  EPinnedKey,
  EPinnedSlot,
  EStage,
  TOOL_SEARCH_NAME,
  serverListingTextOf,
  toolNamesByServerOf,
  type ToolDeclaration,
} from '@dltech/atlas-core'

const LISTING_INTRO = [
  `These tools can be found and loaded with ${TOOL_SEARCH_NAME}.`,
  'A matching search loads the schema and makes the tool callable on the following step.',
  'A tool you discovered stays callable without another search.',
].join(' ')

export const deferredListingTextOf = (declarations: readonly ToolDeclaration[]): string => {
  const groups = toolNamesByServerOf(declarations)
  if (groups.size === 0) return ''
  return [LISTING_INTRO, serverListingTextOf(groups)].join('\n\n')
}

export const deferredListingHook = (args: {
  declarations: () => readonly ToolDeclaration[]
}): RegisteredBeforeTurn => ({
  name: 'deferred-listing',
  awaited: true,
  order: { stage: EStage.Observe, nudge: 30 },
  run: async () => ({
    drafts: [
      {
        type: 'context-loaded',
        slot: EPinnedSlot.DeferredTools,
        key: EPinnedKey.DeferredTools,
        content: deferredListingTextOf(args.declarations()),
      },
    ],
  }),
})
