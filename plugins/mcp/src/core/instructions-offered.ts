import { EContextSlot, type PluginViewFold } from '@dltech/atlas-core'

export const MCP_INSTRUCTIONS_VIEW = 'mcp.instructions'

export type OfferedInstruction = { readonly key: string; readonly content: string }

export type OfferedInstructionsState = readonly OfferedInstruction[]

const offered = (state: OfferedInstructionsState, entry: OfferedInstruction) =>
  state.some((kept) => kept.key === entry.key)
    ? state.map((kept) => (kept.key === entry.key ? entry : kept))
    : [...state, entry]

export const mcpInstructionsOfferedView: PluginViewFold<OfferedInstructionsState> = {
  name: MCP_INSTRUCTIONS_VIEW,
  initial: [],
  probes: [
    [
      {
        type: 'context-loaded',
        slot: EContextSlot.McpInstructions,
        key: 'docs',
        content: 'use it',
      },
    ],
    [
      {
        type: 'context-loaded',
        slot: EContextSlot.McpInstructions,
        key: 'docs',
        content: 'use it',
      },
      { type: 'context-loaded', slot: EContextSlot.McpInstructions, key: 'docs', content: '' },
    ],
  ],
  fold: (state, event) => {
    if (event.type !== 'context-loaded' || event.slot !== EContextSlot.McpInstructions) {
      return state
    }
    if (event.content === '') return state.filter((kept) => kept.key !== event.key)
    return offered(state, { key: event.key, content: event.content })
  },
}
