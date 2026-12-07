import { EPinnedSlot, type PluginViewFold } from '@dltech/atlas-core'

export const DESCENT_VIEW = 'instructions.descent'

export type DescentInstructionsState = Readonly<Record<string, true>>

export const descentInstructionsView: PluginViewFold<DescentInstructionsState> = {
  name: DESCENT_VIEW,
  initial: {},
  probes: [
    [{ type: 'context-loaded', slot: EPinnedSlot.Instructions, key: 'project', content: 'x' }],
  ],
  fold: (state, event) => {
    if (event.type !== 'context-loaded' || event.slot !== EPinnedSlot.Instructions) return state
    if (event.content.trim() !== '') return { ...state, [event.key]: true }
    return Object.fromEntries(Object.entries(state).filter(([key]) => key !== event.key))
  },
}
