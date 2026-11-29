import type { SummariseReach } from '@dltech/atlas-core'
import { useCallback, useRef } from 'react'

import type { AgentLinks } from './agent-links'

export type Same<T> = (previous: T, next: T) => boolean

export const sameSet = (previous: ReadonlySet<string>, next: ReadonlySet<string>): boolean =>
  previous.size === next.size && [...previous].every((key) => next.has(key))

export const sameMap = <V>({
  previous,
  next,
  sameValue,
}: {
  previous: ReadonlyMap<string, V>
  next: ReadonlyMap<string, V>
  sameValue: Same<V>
}): boolean => {
  if (previous.size !== next.size) return false
  for (const [key, value] of previous) {
    const other = next.get(key)
    if (other === undefined || !sameValue(value, other)) return false
  }
  return true
}

const sameString: Same<string> = (previous, next) => previous === next

export const sameAgentLinks: Same<AgentLinks> = (previous, next) =>
  sameMap({ previous: previous.byEventId, next: next.byEventId, sameValue: sameString }) &&
  sameMap({ previous: previous.byCallId, next: next.byCallId, sameValue: sameString })

const sameReach: Same<SummariseReach> = (previous, next) =>
  previous.throughSeq === next.throughSeq && previous.messages === next.messages

export const sameSummarisePoints: Same<ReadonlyMap<string, SummariseReach>> = (previous, next) =>
  sameMap({ previous, next, sameValue: sameReach })

export const stableOf = <T>({
  previous,
  next,
  same,
}: {
  previous: T
  next: T
  same: Same<T>
}): T => (previous === next || same(previous, next) ? previous : next)

export const useStable = <T>({ value, same }: { value: T; same: Same<T> }): T => {
  const held = useRef(value)
  held.current = stableOf({ previous: held.current, next: value, same })
  return held.current
}

export const useStableCallback = <A extends unknown[], R>(
  handler: (...args: A) => R,
): ((...args: A) => R) => {
  const latest = useRef(handler)
  latest.current = handler
  return useCallback((...args: A) => latest.current(...args), [])
}
