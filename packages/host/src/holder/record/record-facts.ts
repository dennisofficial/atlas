import type { FactRecord } from '@dltech/atlas-core'

import type { RecordCache } from './record-cache'

export type FactCache = Pick<RecordCache, 'hostState' | 'factValue'>

export const factsOfKindsIn = async (args: {
  cache: FactCache
  kinds: ReadonlySet<string>
}): Promise<readonly FactRecord[]> => {
  const facts = args.cache.hostState().book.facts.filter((fact) => args.kinds.has(fact.kind))
  return await Promise.all(
    facts.map(async (fact) => ({
      type: 'fact-recorded' as const,
      key: fact.key,
      kind: fact.kind,
      value: await args.cache.factValue({ value: fact.value }),
    })),
  )
}

export const factsOfKindIn = (args: {
  cache: FactCache
  kind: string
}): Promise<readonly FactRecord[]> =>
  factsOfKindsIn({ cache: args.cache, kinds: new Set([args.kind]) })
