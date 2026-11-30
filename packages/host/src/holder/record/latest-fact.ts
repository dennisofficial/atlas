import type { SessionRecord } from './record-adapter'

export const holdsLatestFact = async (args: {
  record: Pick<SessionRecord, 'eventCache'>
  draft: { type: string; key?: string; value?: unknown }
}): Promise<boolean> => {
  const { draft } = args
  if (draft.type !== 'fact-recorded' || draft.key === undefined) return false
  const cache = args.record.eventCache()
  const latest = cache
    .bookkeeping()
    .factsWithPrefix(draft.key)
    .findLast((fact) => fact.key === draft.key)
  if (latest === undefined) return false
  return (
    JSON.stringify(await cache.factValue({ value: latest.value })) === JSON.stringify(draft.value)
  )
}
