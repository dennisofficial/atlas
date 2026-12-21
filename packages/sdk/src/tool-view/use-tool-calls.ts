import { useMemo } from 'react'

import type { ToolView } from '@dltech/atlas-tool-view'

import { toolViewsIn } from './calls'

export type UseToolCallsOptions = {
  cwd?: string | undefined
}

/**
 * Turns AI SDK UI messages, tool parts, stored rows or bare calls into the views the parts draw.
 * A view passes through unchanged. The SDK adapter reads every other item, so an event policy mark
 * and an approval behave as they do in `@byatlas/agent-sdk/tool-parts`.
 */
export function useToolCalls(
  items: readonly unknown[],
  options: UseToolCallsOptions = {},
): readonly ToolView[] {
  const { cwd } = options

  return useMemo(() => toolViewsIn(items, cwd), [items, cwd])
}
