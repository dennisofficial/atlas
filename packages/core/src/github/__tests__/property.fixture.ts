import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

import {
  EPrSource,
  pullSampleOfPayload,
  type PrObservation,
  type PullSample,
} from '../pr-observation'

const payloadDir = fileURLToPath(
  new URL('../../../../github/src/__fixtures__/payloads/', import.meta.url),
)

export const CLOSED_HEAD = '4b26d3e559172662b7567b8fc9c8992be2062691'
export const PUSHED_HEAD = '27a153b84e77f1d7d7b4fde94a4a14922cff99c6'

function payloadOf(name: string): unknown {
  return JSON.parse(readFileSync(join(payloadDir, name), 'utf8'))
}

export function pullSampleOf(name: string): PullSample {
  const sample = pullSampleOfPayload(payloadOf(name))
  if (sample === null) throw new Error(`fixture ${name} did not map to a pull sample`)

  return sample
}

export const pullObservationOf = (name: string): PrObservation => ({
  kind: 'pull',
  source: EPrSource.WebhookPull,
  observedAt: '2026-11-18T21:06:00.000Z',
  sample: pullSampleOf(name),
})

type MergeabilityArgs = { headSha: string; mergeable: boolean | null; observedAt: string }

export const mergeabilityOf = (args: MergeabilityArgs): PrObservation => ({
  kind: 'mergeability',
  source: EPrSource.Poll,
  observedAt: args.observedAt,
  sample: {
    headSha: args.headSha,
    baseBranch: 'main',
    mergeable: args.mergeable,
    mergeClean: args.mergeable === null ? null : args.mergeable,
    observedAt: args.observedAt,
  },
})

export function randomPermutations<T>(args: {
  items: readonly T[]
  count: number
  seed: number
}): T[][] {
  let seed = args.seed
  const next = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296

    return seed / 4294967296
  }
  const permutations: T[][] = []

  for (let round = 0; round < args.count; round += 1) {
    const shuffled = [...args.items]
    for (let index = shuffled.length - 1; index > 0; index -= 1) {
      const swap = Math.floor(next() * (index + 1))
      const held = shuffled[index]
      const other = shuffled[swap]
      if (held === undefined || other === undefined) continue
      shuffled[index] = other
      shuffled[swap] = held
    }
    permutations.push(shuffled)
  }

  return permutations
}

export const pullObservations: readonly PrObservation[] = [
  'pull-request-opened.json',
  'pull-request-closed-unmerged.json',
  'pull-request-synchronize.json',
  'pull-request-reopened.json',
].map(pullObservationOf)

export const mixedObservations: readonly PrObservation[] = [
  ...pullObservations,
  mergeabilityOf({ headSha: CLOSED_HEAD, mergeable: null, observedAt: '2026-11-18T21:03:50Z' }),
  mergeabilityOf({ headSha: CLOSED_HEAD, mergeable: true, observedAt: '2026-11-18T21:03:53Z' }),
]
