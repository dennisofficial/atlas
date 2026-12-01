import type { FactRecord } from '@dltech/atlas-core'

import type { RecordCache } from './record-cache'

export type FactCache = Pick<RecordCache, 'hostState' | 'factValue'>

export const factsOfKindIn = async (args: {
  cache: FactCache
  kind: string
}): Promise<readonly FactRecord[]> => {
  const facts = args.cache.hostState().book.facts.filter((fact) => fact.kind === args.kind)
  return await Promise.all(
    facts.map(async (fact) => ({
      type: 'fact-recorded' as const,
      key: fact.key,
      kind: fact.kind,
      value: await args.cache.factValue({ value: fact.value }),
    })),
  )
}
