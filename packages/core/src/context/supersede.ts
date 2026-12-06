import type { EventDraft } from '../events/body'
import type { Event, EventOfType } from '../events/envelope'

type ContextLoaded = EventOfType<'context-loaded'>

const supersedes = (later: ContextLoaded, earlier: ContextLoaded): boolean =>
  later.slot === earlier.slot && later.key === earlier.key

export function currentContextEvents(events: readonly Event[]): readonly ContextLoaded[] {
  const current: ContextLoaded[] = []
  const later: ContextLoaded[] = []

  for (let index = events.length - 1; index >= 0; index -= 1) {
    const event = events[index]
    if (event === undefined || event.type !== 'context-loaded') continue
    if (later.some((seen) => supersedes(seen, event))) continue
    later.push(event)
    current.unshift(event)
  }

  return current
}

export enum EContextRendering {
  Fresh = 'fresh',
  Replacement = 'replacement',
  Retirement = 'retirement',
}

const isModelStep = (event: Event): boolean =>
  event.type === 'assistant-said' || event.type === 'tool-called'

const chainOf = (event: ContextLoaded): string => JSON.stringify([event.slot, event.key])

const isRetirement = (event: { content: string }): boolean => event.content.trim() === ''

export function contextRenderingsOf(
  events: readonly Event[],
): ReadonlyMap<string, EContextRendering> {
  const renderings = new Map<string, EContextRendering>()
  const pending = new Map<string, { event: ContextLoaded; stepsBefore: number }>()
  const shown = new Set<string>()
  let steps = 0

  const settle = (event: ContextLoaded): void => {
    const chain = chainOf(event)
    const replaces = shown.has(chain)
    if (isRetirement(event)) {
      shown.delete(chain)
      if (replaces) renderings.set(event.id, EContextRendering.Retirement)
      return
    }
    shown.add(chain)
    renderings.set(event.id, replaces ? EContextRendering.Replacement : EContextRendering.Fresh)
  }

  for (const event of events) {
    if (isModelStep(event)) steps += 1
    if (event.type !== 'context-loaded') continue
    const chain = chainOf(event)
    const earlier = pending.get(chain)
    if (earlier !== undefined && steps > earlier.stepsBefore) settle(earlier.event)
    pending.set(chain, { event, stepsBefore: steps })
  }

  for (const { event } of pending.values()) settle(event)

  return renderings
}

export function carriedContextIds(events: readonly Event[]): ReadonlySet<string> {
  return new Set(
    currentContextEvents(events)
      .filter((event) => !isRetirement(event))
      .map((event) => event.id),
  )
}

export function contextCarriedAcrossRotation(events: readonly Event[]): readonly EventDraft[] {
  return currentContextEvents(events)
    .filter((event) => !isRetirement(event))
    .map((event) => ({
      type: 'context-loaded' as const,
      slot: event.slot,
      key: event.key,
      content: event.content,
    }))
}

export function withoutRepeatedContext(args: {
  events: readonly Event[]
  drafts: readonly EventDraft[]
}): readonly EventDraft[] {
  const recorded = new Map<string, Map<string, string>>()
  for (const event of currentContextEvents(args.events)) {
    const byKey = recorded.get(event.slot) ?? new Map<string, string>()
    byKey.set(event.key, event.content)
    recorded.set(event.slot, byKey)
  }

  const kept: EventDraft[] = []
  for (const draft of args.drafts) {
    if (draft.type !== 'context-loaded') {
      kept.push(draft)
      continue
    }
    const byKey = recorded.get(draft.slot) ?? new Map<string, string>()
    recorded.set(draft.slot, byKey)
    if (byKey.get(draft.key) === draft.content) continue
    if (isRetirement(draft) && !byKey.has(draft.key)) continue
    byKey.set(draft.key, draft.content)
    kept.push(draft)
  }

  return kept
}

export function supersededContextIds(events: readonly Event[]): ReadonlySet<string> {
  const current = new Set(currentContextEvents(events).map((event) => event.id))

  return new Set(
    events
      .filter((event) => event.type === 'context-loaded' && !current.has(event.id))
      .map((event) => event.id),
  )
}
