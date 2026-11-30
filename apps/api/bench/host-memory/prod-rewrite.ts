import {
  canonicalJson,
  chainHash,
  GENESIS_HASH,
  type Hash,
  type RecordEvent,
} from '@dltech/atlas-core'

import type { FixtureEventRow } from './prod-fixture'

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g

export const uuidsIn = (id: string): string[] => id.match(UUID) ?? []

export const tagOf = (index: number): string => `b${index.toString(16).padStart(7, '0')}`

export const idMapOf = (args: { ids: readonly string[]; tag: string }): Map<string, string> =>
  new Map(uuidsIn(args.ids.join(' ')).map((uuid) => [uuid, `${args.tag}${uuid.slice(8)}`]))

export const replaceIds = (args: { text: string; map: ReadonlyMap<string, string> }): string =>
  args.text.replace(UUID, (uuid) => args.map.get(uuid) ?? uuid)

export type RewrittenThread = {
  rows: FixtureEventRow[]
  headSeq: number
  headHash: string
  maxEpoch: number
}

export const rewriteThread = (args: {
  rows: readonly FixtureEventRow[]
  map: ReadonlyMap<string, string>
}): RewrittenThread => {
  let prevHash: string = GENESIS_HASH
  let maxEpoch = 0
  const rows = args.rows.map((row) => {
    const event = JSON.parse(replaceIds({ text: row.canonical, map: args.map })) as RecordEvent
    const linked = { ...event, prevHash: prevHash as Hash } as RecordEvent
    const hash = chainHash(linked)
    prevHash = hash
    maxEpoch = Math.max(maxEpoch, row.epoch)
    return {
      ...row,
      threadId: linked.threadId,
      id: linked.id,
      runId: linked.runId,
      prevHash: linked.prevHash,
      hash,
      canonical: canonicalJson(linked),
    }
  })
  return { rows, headSeq: rows.at(-1)?.seq ?? 0, headHash: prevHash, maxEpoch }
}

export const verifiedChain = (rows: readonly FixtureEventRow[]): boolean => {
  let prevHash: string = GENESIS_HASH
  return rows.every((row) => {
    const event = JSON.parse(row.canonical) as RecordEvent
    const ok = event.prevHash === prevHash && chainHash(event) === row.hash
    prevHash = row.hash
    return ok
  })
}
