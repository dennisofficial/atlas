import { sha256Hex } from '../../../events/event-identity'
import { toRunId, toThreadId } from '../../../events/ids'
import { GENESIS_HASH } from '../../chain'
import { canonicalJson } from '../../canonical'
import type { RecordEvent, RecordEventBody } from '../../event'
import type { PluginViewFold } from '../../views/plugin-view'
import { foldHostState, initialHostState, type HostState } from '../host-state'
import type { Sha256Hex } from '../codec'
import { toWire } from '../wire'
import type { FoldCase } from './fold-case'
import { FOLD_CASES } from './fold-corpus'

export type FoldContribution = { name: string; digest: string }

export const ADVANCED_BY_EVERY_EVENT: readonly (readonly [string, ...string[]])[] = [
  ['threadId'],
  ['atSeq'],
  ['eventsFolded'],
  ['loop', 'state', 'empty'],
  ['loop', 'state', 'lastSeq'],
  ['loop', 'lastVisibleSeq'],
  ['facts', 'firstSeq'],
  ['turn', 'lastAt'],
]

const THREAD = toThreadId('fold-key')
const RUN = toRunId('fold-key')
const START_MS = Date.parse('2026-11-02T12:00:00.000Z')
const encoder = new TextEncoder()

const stampedAt = (args: { body: RecordEventBody; seq: number }): RecordEvent =>
  ({
    ...args.body,
    id: `${THREAD}:${args.seq}`,
    seq: args.seq,
    threadId: THREAD,
    runId: RUN,
    depth: 0,
    at: new Date(START_MS + (args.seq - 1) * 1000).toISOString(),
    epoch: 1,
    prevHash: GENESIS_HASH,
  }) as RecordEvent

const stamped = (bodies: readonly RecordEventBody[]): RecordEvent[] =>
  bodies.map((body, index) => stampedAt({ body, seq: index + 1 }))

const digestJson = (args: { json: string; sha256: Sha256Hex }): string =>
  args.sha256(encoder.encode(args.json))

const withoutPath = (args: { value: unknown; path: readonly string[] }): unknown => {
  const [head, ...rest] = args.path
  const { value } = args
  if (head === undefined || typeof value !== 'object' || value === null) return value
  if (!Object.hasOwn(value, head)) return value
  const { [head]: member, ...others } = value as Record<string, unknown>
  return rest.length === 0
    ? others
    : { ...others, [head]: withoutPath({ value: member, path: rest }) }
}

const TOP_LEVEL_IGNORED: ReadonlySet<string> = new Set(
  ADVANCED_BY_EVERY_EVENT.filter((path) => path.length === 1).map(([head]) => head),
)

const nestedIgnoredOf = (field: string): (readonly string[])[] =>
  ADVANCED_BY_EVERY_EVENT.filter((path) => path.length > 1 && path[0] === field).map((path) =>
    path.slice(1),
  )

const comparableJsonOf = (args: { field: string; value: unknown }): string =>
  canonicalJson(
    nestedIgnoredOf(args.field).reduce(
      (wire, path) => withoutPath({ value: wire, path }),
      toWire(args.value),
    ),
  )

const fieldsOf = (state: HostState): string[] =>
  Object.keys(state).filter((field) => !TOP_LEVEL_IGNORED.has(field))

const probeCasesOf = (views: readonly PluginViewFold[]): FoldCase[] =>
  views.flatMap((view) =>
    (view.probes ?? []).flatMap((events, index) => {
      const event = events.at(-1)
      if (event === undefined) return []
      return [{ name: `${view.name}:probe-${index}`, prefix: events.slice(0, -1), event }]
    }),
  )

type Folded = { state: HostState; jsons: Map<string, string> }

const foldedPrefixOf = (args: {
  prefix: readonly RecordEventBody[]
  views: readonly PluginViewFold[]
  memo: Map<readonly RecordEventBody[], Folded>
}): Folded => {
  const known = args.memo.get(args.prefix)
  if (known !== undefined) return known
  const events = stamped(args.prefix)
  const state = foldHostState({ state: initialHostState, events, views: args.views })
  const folded = { state, jsons: new Map<string, string>() }
  args.memo.set(args.prefix, folded)
  return folded
}

const beforeJsonOf = (args: { before: Folded; field: string }): string => {
  const known = args.before.jsons.get(args.field)
  if (known !== undefined) return known
  const json = comparableJsonOf({
    field: args.field,
    value: args.before.state[args.field as keyof HostState],
  })
  args.before.jsons.set(args.field, json)
  return json
}

const changedFieldsOf = (args: {
  before: Folded
  after: HostState
}): { field: string; json: string }[] =>
  fieldsOf(args.after).flatMap((field) => {
    const value = args.after[field as keyof HostState]
    if (value === args.before.state[field as keyof HostState]) return []
    const json = comparableJsonOf({ field, value })
    return json === beforeJsonOf({ before: args.before, field }) ? [] : [{ field, json }]
  })

const contributionOf = (args: {
  fold: FoldCase
  views: readonly PluginViewFold[]
  sha256: Sha256Hex
  memo: Map<readonly RecordEventBody[], Folded>
}): FoldContribution | undefined => {
  const before = foldedPrefixOf({ prefix: args.fold.prefix, views: args.views, memo: args.memo })
  const event = stampedAt({ body: args.fold.event, seq: args.fold.prefix.length + 1 })
  const after = foldHostState({ state: before.state, events: [event], views: args.views })
  const changed = changedFieldsOf({ before, after })
  if (changed.length === 0) return undefined
  const json = changed.map(({ field, json: member }) => `${field}=${member}`).join('\n')
  return { name: args.fold.name, digest: digestJson({ json, sha256: args.sha256 }) }
}

const byName = (left: FoldContribution, right: FoldContribution): number =>
  left.name < right.name ? -1 : left.name > right.name ? 1 : 0

export type FoldKeyArgs = {
  views: readonly PluginViewFold[]
  corpus?: readonly FoldCase[] | undefined
  sha256?: Sha256Hex | undefined
}

export const foldContributionsOf = (args: FoldKeyArgs): FoldContribution[] => {
  const sha256 = args.sha256 ?? sha256Hex
  const memo = new Map<readonly RecordEventBody[], Folded>()
  return [...(args.corpus ?? FOLD_CASES), ...probeCasesOf(args.views)]
    .flatMap((fold) => contributionOf({ fold, views: args.views, memo, sha256 }) ?? [])
    .sort(byName)
}

export const foldKeyOf = (args: FoldKeyArgs): string =>
  digestJson({
    json: canonicalJson(foldContributionsOf(args).map(({ name, digest }) => [name, digest])),
    sha256: args.sha256 ?? sha256Hex,
  })
