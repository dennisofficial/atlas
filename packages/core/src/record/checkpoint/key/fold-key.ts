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

export type IgnoredPath = readonly [string, ...string[]]

export type FoldSubject<S extends Record<string, unknown>> = {
  initial: S
  fold: (args: { state: S; events: readonly RecordEvent[] }) => S
  ignored: readonly IgnoredPath[]
}

export const ADVANCED_BY_EVERY_EVENT: readonly IgnoredPath[] = [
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

const topLevelIgnoredOf = (ignored: readonly IgnoredPath[]): ReadonlySet<string> =>
  new Set(ignored.filter((path) => path.length === 1).map(([head]) => head))

const nestedIgnoredOf = (args: { ignored: readonly IgnoredPath[]; field: string }): string[][] =>
  args.ignored
    .filter((path) => path.length > 1 && path[0] === args.field)
    .map((path) => path.slice(1))

const comparableJsonOf = (args: {
  ignored: readonly IgnoredPath[]
  field: string
  value: unknown
}): string =>
  canonicalJson(
    nestedIgnoredOf(args).reduce(
      (wire, path) => withoutPath({ value: wire, path }),
      toWire(args.value),
    ),
  )

export const probeCasesOf = (views: readonly PluginViewFold[]): FoldCase[] =>
  views.flatMap((view) =>
    (view.probes ?? []).flatMap((events, index) => {
      const event = events.at(-1)
      if (event === undefined) return []
      return [{ name: `${view.name}:probe-${index}`, prefix: events.slice(0, -1), event }]
    }),
  )

type Folded<S> = { state: S; jsons: Map<string, string> }

type Memo<S> = Map<readonly RecordEventBody[], Folded<S>>

const foldedPrefixOf = <S extends Record<string, unknown>>(args: {
  subject: FoldSubject<S>
  prefix: readonly RecordEventBody[]
  memo: Memo<S>
}): Folded<S> => {
  const known = args.memo.get(args.prefix)
  if (known !== undefined) return known
  const state = args.subject.fold({
    state: args.subject.initial,
    events: stamped(args.prefix),
  })
  const folded = { state, jsons: new Map<string, string>() }
  args.memo.set(args.prefix, folded)
  return folded
}

const beforeJsonOf = <S extends Record<string, unknown>>(args: {
  ignored: readonly IgnoredPath[]
  before: Folded<S>
  field: string
}): string => {
  const known = args.before.jsons.get(args.field)
  if (known !== undefined) return known
  const json = comparableJsonOf({
    ignored: args.ignored,
    field: args.field,
    value: args.before.state[args.field],
  })
  args.before.jsons.set(args.field, json)
  return json
}

const changedFieldsOf = <S extends Record<string, unknown>>(args: {
  ignored: readonly IgnoredPath[]
  before: Folded<S>
  after: S
}): { field: string; json: string }[] => {
  const topLevel = topLevelIgnoredOf(args.ignored)
  return Object.keys(args.after)
    .filter((field) => !topLevel.has(field))
    .flatMap((field) => {
      const value = args.after[field]
      if (value === args.before.state[field]) return []
      const json = comparableJsonOf({ ignored: args.ignored, field, value })
      return json === beforeJsonOf({ ignored: args.ignored, before: args.before, field })
        ? []
        : [{ field, json }]
    })
}

const contributionOf = <S extends Record<string, unknown>>(args: {
  subject: FoldSubject<S>
  fold: FoldCase
  sha256: Sha256Hex
  memo: Memo<S>
}): FoldContribution | undefined => {
  const { subject } = args
  const before = foldedPrefixOf({ subject, prefix: args.fold.prefix, memo: args.memo })
  const event = stampedAt({ body: args.fold.event, seq: args.fold.prefix.length + 1 })
  const after = subject.fold({ state: before.state, events: [event] })
  const changed = changedFieldsOf({ ignored: subject.ignored, before, after })
  if (changed.length === 0) return undefined
  const json = changed.map(({ field, json: member }) => `${field}=${member}`).join('\n')
  return { name: args.fold.name, digest: digestJson({ json, sha256: args.sha256 }) }
}

const byName = (left: FoldContribution, right: FoldContribution): number =>
  left.name < right.name ? -1 : left.name > right.name ? 1 : 0

export type FoldKeyOverArgs<S extends Record<string, unknown>> = {
  subject: FoldSubject<S>
  views: readonly PluginViewFold[]
  corpus?: readonly FoldCase[] | undefined
  sha256?: Sha256Hex | undefined
}

export const foldContributionsOver = <S extends Record<string, unknown>>(
  args: FoldKeyOverArgs<S>,
): FoldContribution[] => {
  const sha256 = args.sha256 ?? sha256Hex
  const memo: Memo<S> = new Map()
  return [...(args.corpus ?? FOLD_CASES), ...probeCasesOf(args.views)]
    .flatMap((fold) => contributionOf({ subject: args.subject, fold, memo, sha256 }) ?? [])
    .sort(byName)
}

export const foldKeyOver = <S extends Record<string, unknown>>(args: FoldKeyOverArgs<S>): string =>
  digestJson({
    json: canonicalJson(foldContributionsOver(args).map(({ name, digest }) => [name, digest])),
    sha256: args.sha256 ?? sha256Hex,
  })

export type FoldKeyArgs = {
  views: readonly PluginViewFold[]
  corpus?: readonly FoldCase[] | undefined
  sha256?: Sha256Hex | undefined
}

const hostSubjectOf = (views: readonly PluginViewFold[]): FoldSubject<HostState> => ({
  initial: initialHostState,
  fold: ({ state, events }) => foldHostState({ state, events, views }),
  ignored: ADVANCED_BY_EVERY_EVENT,
})

export const foldContributionsOf = (args: FoldKeyArgs): FoldContribution[] =>
  foldContributionsOver({ ...args, subject: hostSubjectOf(args.views) })

export const foldKeyOf = (args: FoldKeyArgs): string =>
  foldKeyOver({ ...args, subject: hostSubjectOf(args.views) })
