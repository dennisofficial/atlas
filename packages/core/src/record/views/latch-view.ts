import { LATCH_KEY_PREFIX } from '../latch'
import type { PluginViewFold } from './plugin-view'

export const LATCH_VIEW = 'latch'

export type LatchViewState = Readonly<Record<string, number>>

export const latchView: PluginViewFold<LatchViewState> = {
  name: LATCH_VIEW,
  initial: {},
  probes: [[{ type: 'fact-recorded', key: `${LATCH_KEY_PREFIX}probe`, kind: 'latch', value: 2 }]],
  fold: (state, event) => {
    if (event.type !== 'fact-recorded' || !event.key.startsWith(LATCH_KEY_PREFIX)) return state
    const name = event.key.slice(LATCH_KEY_PREFIX.length)
    const level = typeof event.value === 'number' ? event.value : 0
    return { ...state, [name]: level }
  },
}

export const firedLatchLevelIn = (args: { state: LatchViewState; name: string }): number =>
  Object.hasOwn(args.state, args.name) ? (args.state[args.name] ?? 0) : 0
