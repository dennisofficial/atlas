import { HOOK_FACT_KIND } from '@dltech/atlas-agent'
import { MAX_READ_LIMIT } from '@dltech/atlas-control'
import { isSeqRef, type BookState, type HostState } from '@dltech/atlas-core'

import type { ClaimPort } from './record-claim'
import { readPagesOf } from './record-pages'

const FACT_TYPE = 'fact-recorded'
const READ_ON_DEMAND_KINDS: ReadonlySet<string> = new Set([HOOK_FACT_KIND])

const neededAtClaim = (fact: { kind: string; value: unknown }): boolean =>
  isSeqRef(fact.value) && !READ_ON_DEMAND_KINDS.has(fact.kind)

export const spilledFactSeqsOf = (book: BookState): number[] => {
  const seqs = new Set<number>()
  for (const fact of book.facts) if (neededAtClaim(fact)) seqs.add(fact.seq)
  for (const first of book.firstFacts.values()) if (neededAtClaim(first)) seqs.add(first.seq)
  return [...seqs].sort((left, right) => left - right)
}

export const patchFactRefs = (args: {
  state: HostState
  valueAt: ReadonlyMap<number, unknown>
}): HostState => {
  const { book } = args.state
  const valueOf = (entry: { seq: number; value: unknown }): unknown =>
    isSeqRef(entry.value) && args.valueAt.has(entry.seq) ? args.valueAt.get(entry.seq) : entry.value
  return {
    ...args.state,
    book: {
      ...book,
      facts: book.facts.map((fact) => ({ ...fact, value: valueOf(fact) })),
      firstFacts: new Map(
        [...book.firstFacts].map(([key, first]) => [key, { ...first, value: valueOf(first) }]),
      ),
    },
  }
}

export const resolveSpilledFacts = async (args: {
  port: ClaimPort
  state: HostState
}): Promise<HostState | undefined> => {
  const seqs = spilledFactSeqsOf(args.state.book)
  if (seqs.length === 0) return args.state
  const { port } = args
  const valueAt = new Map<number, unknown>()
  for (let start = 0; start < seqs.length; start += MAX_READ_LIMIT) {
    const onlySeqs = seqs.slice(start, start + MAX_READ_LIMIT)
    const events = await readPagesOf({
      plane: port.plane,
      threadId: port.threadId,
      afterSeq: seqs[start - 1] ?? 0,
      throughSeq: onlySeqs.at(-1),
      visible: false,
      onlyTypes: [FACT_TYPE],
      onlySeqs,
      meter: port.meter,
      onPage: (page) => port.resolveBlobsOf(page, port.meter),
    })
    for (const event of events) {
      const resolved = port.resolvedEvent(event)
      if (resolved.type === FACT_TYPE) valueAt.set(event.seq, resolved.value)
    }
    if (onlySeqs.some((seq) => !valueAt.has(seq))) return undefined
  }
  return patchFactRefs({ state: args.state, valueAt })
}
