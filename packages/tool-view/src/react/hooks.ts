import { useMemo } from 'react'

import { toolViewsFrom } from '../read-calls'
import { toolViewOf } from '../view/tool-view'
import type { ToolView } from '../view/types'
import type { ToolCallInput } from '../tool-runs'

export type UseToolCallsOptions = {
  /** Read items this hook does not recognise, for example a surface's own stored rows. */
  callsOf?: ((items: readonly unknown[]) => readonly ToolCallInput[]) | undefined
  cwd?: string | undefined
}

/**
 * Turns AI SDK messages, tool parts, stored rows or bare calls into the views the parts draw.
 * Views pass through unchanged, so a surface can hand in what it already has.
 */
export function useToolCalls(
  items: readonly unknown[],
  options: UseToolCallsOptions = {},
): readonly ToolView[] {
  const { callsOf, cwd } = options

  return useMemo(() => {
    if (callsOf === undefined) return toolViewsFrom(items)
    return callsOf(items).map((call) => toolViewOf({ call, cwd: call.cwd ?? cwd ?? '' }))
  }, [items, callsOf, cwd])
}
