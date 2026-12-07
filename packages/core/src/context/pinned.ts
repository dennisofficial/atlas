import type { Event, EventOfType } from '../events/envelope'
import { latestReliefSeq } from '../record/rotation'
import { DEFERRED_TOOLS_SOURCE } from '../tools/deferred'
import { EContextSlot } from './slot'

type ContextLoaded = EventOfType<'context-loaded'>

export enum EPinnedSlot {
  Instructions = 'instructions',
  MemoryIndex = 'memory-index',
  RepoAgents = 'repo-agents',
  DeferredTools = 'deferred-tools',
  Environment = 'environment',
}

export enum EPinnedKey {
  MemoryIndex = 'index',
  RepoAgents = 'types',
  SkillListing = 'available',
  DeferredTools = 'listing',
  Today = 'today',
}

export type PinnedContextSlot = { slot: string; key?: string | undefined; source: string }

export const PINNED_SYSTEM_SLOTS: readonly PinnedContextSlot[] = [
  { slot: EPinnedSlot.Instructions, source: 'instructions' },
  { slot: EPinnedSlot.MemoryIndex, key: EPinnedKey.MemoryIndex, source: 'memory-index' },
  { slot: EPinnedSlot.RepoAgents, key: EPinnedKey.RepoAgents, source: 'repo-agents' },
  { slot: EContextSlot.SkillListing, key: EPinnedKey.SkillListing, source: 'skills-listing' },
  { slot: EPinnedSlot.DeferredTools, key: EPinnedKey.DeferredTools, source: DEFERRED_TOOLS_SOURCE },
  { slot: EPinnedSlot.Environment, key: EPinnedKey.Today, source: 'environment' },
]

export type PinnedContext = { event: ContextLoaded; pin: PinnedContextSlot }

const isModelStep = (event: Event): boolean =>
  event.type === 'assistant-said' || event.type === 'tool-called'

const pinOf = (args: {
  event: ContextLoaded
  pins: readonly PinnedContextSlot[]
}): PinnedContextSlot | undefined =>
  args.pins.find(
    (pin) => pin.slot === args.event.slot && (pin.key === undefined || pin.key === args.event.key),
  )

const openingEndOf = (events: readonly Event[]): number => {
  const boundary = latestReliefSeq(events) ?? 0
  return events.find((event) => event.seq > boundary && isModelStep(event))?.seq ?? Infinity
}

export function pinnedContextOf({
  events,
  pins = PINNED_SYSTEM_SLOTS,
}: {
  events: readonly Event[]
  pins?: readonly PinnedContextSlot[]
}): readonly PinnedContext[] {
  const openingEnd = openingEndOf(events)
  const latest = new Map<string, PinnedContext>()

  for (const event of events) {
    if (event.seq >= openingEnd) break
    if (event.type !== 'context-loaded') continue
    const pin = pinOf({ event, pins })
    if (pin === undefined) continue
    latest.set(JSON.stringify([event.slot, event.key]), { event, pin })
  }

  const pinned = [...latest.values()].filter(({ event }) => event.content.trim() !== '')
  return pins.flatMap((pin) =>
    pinned.filter((entry) => entry.pin === pin).sort((a, b) => a.event.seq - b.event.seq),
  )
}

export function pinnedContextIds(args: {
  events: readonly Event[]
  pins?: readonly PinnedContextSlot[]
}): ReadonlySet<string> {
  return new Set(pinnedContextOf(args).map(({ event }) => event.id))
}
