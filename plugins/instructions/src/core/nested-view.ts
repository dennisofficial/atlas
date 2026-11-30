import { EContextSlot, sha256Hex, type PluginViewFold } from '@dltech/atlas-core'

export const NESTED_VIEW = 'instructions.nested'

export type NestedInstructionsState = Readonly<Record<string, string>>

const encoder = new TextEncoder()

export const nestedDigestOf = (content: string): string => sha256Hex(encoder.encode(content))

export const nestedInstructionsView: PluginViewFold<NestedInstructionsState> = {
  name: NESTED_VIEW,
  version: 1,
  initial: {},
  fold: (state, event) => {
    if (event.type !== 'context-loaded' || event.slot !== EContextSlot.NestedInstructions) {
      return state
    }
    return { ...state, [event.key]: nestedDigestOf(event.content) }
  },
}

export const nestedRecordsContent = (args: {
  state: NestedInstructionsState
  key: string
  content: string
}): boolean =>
  Object.hasOwn(args.state, args.key) && args.state[args.key] === nestedDigestOf(args.content)
