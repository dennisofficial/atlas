import { sha256Hex } from '../../events/event-identity'
import { canonicalJson } from '../canonical'
import type { RecordEvent, RecordEventBody } from '../event'
import { bodyOf } from '../resource-loaded'
import type { PluginViewFold } from './plugin-view'

export const RESOURCES_VIEW = 'resources'

export type LoadedResource = {
  id: string
  threadId: string
  fingerprint: string
  value: unknown
}

export type ResourcesViewState = {
  latest: Readonly<Record<string, LoadedResource>>
  announced: Readonly<Record<string, string>>
}

export const EMPTY_RESOURCES_VIEW: ResourcesViewState = { latest: {}, announced: {} }

const encoder = new TextEncoder()

export const digestOfBody = (body: object): string => sha256Hex(encoder.encode(canonicalJson(body)))

export const resourcesViewOf = (args: {
  announced: readonly string[]
}): PluginViewFold<ResourcesViewState> => {
  const tracked: ReadonlySet<string> = new Set(args.announced)
  return {
    name: RESOURCES_VIEW,
    probes: [...tracked].map((type) => [{ type } as unknown as RecordEventBody]),
    initial: EMPTY_RESOURCES_VIEW,
    fold: (state, event: RecordEvent) => {
      if (event.type === 'resource-loaded') {
        const loaded: LoadedResource = {
          id: event.id,
          threadId: event.threadId,
          fingerprint: event.fingerprint,
          value: event.value,
        }
        return { ...state, latest: { ...state.latest, [event.resource]: loaded } }
      }
      if (!tracked.has(event.type)) return state
      return {
        ...state,
        announced: { ...state.announced, [event.type]: digestOfBody(bodyOf(event)) },
      }
    },
  }
}

export const latestResourceIn = (args: {
  state: ResourcesViewState
  resource: string
}): LoadedResource | undefined =>
  Object.hasOwn(args.state.latest, args.resource) ? args.state.latest[args.resource] : undefined

export const resourceScopeOf = (fingerprint: string): string =>
  fingerprint.replace(/^[^:]+:(?:\d+|unarmed):/, '')

export const repeatsResourceIn = (args: {
  state: ResourcesViewState
  resource: string
  fingerprint: string
  value: unknown
}): boolean => {
  const latest = latestResourceIn({ state: args.state, resource: args.resource })
  if (latest === undefined) return false
  if (resourceScopeOf(latest.fingerprint) !== resourceScopeOf(args.fingerprint)) return false
  return canonicalJson(latest.value) === canonicalJson(args.value)
}

export const repeatsAnnouncedIn = (args: {
  state: ResourcesViewState
  draft: { type: string }
}): boolean => {
  const { type } = args.draft
  if (!Object.hasOwn(args.state.announced, type)) return false
  return args.state.announced[type] === digestOfBody(args.draft)
}
