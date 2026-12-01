import { TOOL_SEARCH_NAME } from '../../../tools/deferred'
import type { StepInput } from '../types'

export type ToolSelectionFold = { names: readonly string[] }

export const initial: ToolSelectionFold = { names: [] }

export const step = (state: ToolSelectionFold, input: StepInput): ToolSelectionFold => {
  const { event } = input
  if (!input.surviving) return state
  if (event.type !== 'tool-result') return state
  if (event.name !== TOOL_SEARCH_NAME || event.error !== undefined) return state
  const found = event.discoveredTools ?? []
  if (found.length === 0) return state

  const seen = new Set(state.names)
  const added: string[] = []
  for (const name of found) {
    if (seen.has(name)) continue
    seen.add(name)
    added.push(name)
  }
  return added.length === 0 ? state : { names: [...state.names, ...added] }
}
