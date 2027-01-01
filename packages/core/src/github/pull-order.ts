import { EPrState, type PullSample } from './pr-observation'

type OrderKey = readonly (number | string)[]

export enum EPullReadTiming {
  Now = 'now',
  Later = 'later',
}

const STATE_RANK: Record<EPrState, number> = {
  [EPrState.Merged]: 3,
  [EPrState.Closed]: 2,
  [EPrState.Draft]: 1,
  [EPrState.Open]: 0,
}

export function instantOf(iso: string | null | undefined): number | null {
  if (iso === null || iso === undefined) return null
  const ms = Date.parse(iso)

  return Number.isNaN(ms) ? null : ms
}

function pullOrderKeyOf(sample: PullSample): OrderKey {
  return [
    instantOf(sample.pullUpdatedAt) ?? 0,
    sample.state === EPrState.Merged ? 1 : 0,
    instantOf(sample.readAt) ?? 0,
    STATE_RANK[sample.state],
    instantOf(sample.mergedAt) ?? 0,
    instantOf(sample.closedAt) ?? 0,
    sample.headSha,
    sample.baseBranch,
    sample.title,
  ]
}

function compareKeys(left: OrderKey, right: OrderKey): number {
  for (let index = 0; index < left.length; index += 1) {
    const a = left[index] ?? ''
    const b = right[index] ?? ''
    if (a === b) continue
    if (typeof a === 'number' && typeof b === 'number') return a < b ? -1 : 1

    return String(a) < String(b) ? -1 : 1
  }

  return 0
}

export function comparePullSamples(args: { a: PullSample; b: PullSample }): number {
  return compareKeys(pullOrderKeyOf(args.a), pullOrderKeyOf(args.b))
}

export function pullShapeOf(sample: PullSample): string {
  return [sample.headSha, sample.baseBranch, sample.state].join(' ')
}

export function pullReadsDueOf(args: {
  held: PullSample | null
  incoming: PullSample
}): readonly EPullReadTiming[] {
  const { held, incoming } = args
  if (held === null) return []
  if (instantOf(held.pullUpdatedAt) !== instantOf(incoming.pullUpdatedAt)) return []
  if (held.state === EPrState.Merged || incoming.state === EPrState.Merged) return []
  if (pullShapeOf(held) === pullShapeOf(incoming)) return []

  const needsNow = instantOf(incoming.readAt) === null || readReopens({ held, incoming })

  return needsNow ? [EPullReadTiming.Now, EPullReadTiming.Later] : [EPullReadTiming.Later]
}

function readReopens(args: { held: PullSample; incoming: PullSample }): boolean {
  return (
    args.held.state === EPrState.Closed &&
    args.incoming.state !== EPrState.Closed &&
    comparePullSamples({ a: args.incoming, b: args.held }) > 0
  )
}
