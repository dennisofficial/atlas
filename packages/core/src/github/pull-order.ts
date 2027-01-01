import { EPrState, type PullSample } from './pr-observation'

type OrderKey = readonly (number | string)[]

export const HEAD_SETTLED_AFTER_MS = 60_000

export enum EHeadStanding {
  Reported = 0,
  ReadEarly = 1,
  Pushed = 2,
  ReadSettled = 3,
}

const TERMINAL_RANK: Record<EPrState, number> = {
  [EPrState.Merged]: 2,
  [EPrState.Closed]: 1,
  [EPrState.Draft]: 0,
  [EPrState.Open]: 0,
}

export function instantOf(iso: string | null): number | null {
  if (iso === null) return null
  const ms = Date.parse(iso)

  return Number.isNaN(ms) ? null : ms
}

export function headStandingOf(sample: PullSample): EHeadStanding {
  const attestedAt = instantOf(sample.headAttestedAt ?? null)
  if (attestedAt === null) return EHeadStanding.Reported
  const lag = attestedAt - (instantOf(sample.pullUpdatedAt) ?? 0)
  if (lag === 0) return EHeadStanding.Pushed

  return lag >= HEAD_SETTLED_AFTER_MS ? EHeadStanding.ReadSettled : EHeadStanding.ReadEarly
}

function instantKeyOf(sample: PullSample): OrderKey {
  return [
    instantOf(sample.pullUpdatedAt) ?? 0,
    TERMINAL_RANK[sample.state],
    instantOf(sample.mergedAt) ?? 0,
    instantOf(sample.closedAt) ?? 0,
    headStandingOf(sample) === EHeadStanding.ReadSettled ? 1 : 0,
  ]
}

function attestationKeyOf(sample: PullSample): OrderKey {
  return [headStandingOf(sample), instantOf(sample.headAttestedAt ?? null) ?? 0]
}

function textKeyOf(sample: PullSample): OrderKey {
  return [sample.headSha, sample.baseBranch, sample.title]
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
  const keyOf = (sample: PullSample): OrderKey => [
    ...instantKeyOf(sample),
    ...attestationKeyOf(sample),
    sample.state === EPrState.Draft ? 1 : 0,
    ...textKeyOf(sample),
  ]

  return compareKeys(keyOf(args.a), keyOf(args.b))
}

export function joinedPullOf<T extends PullSample>(args: { held: T; incoming: T }): T {
  const { held, incoming } = args
  const instant = compareKeys(instantKeyOf(incoming), instantKeyOf(held))
  if (instant !== 0) return instant > 0 ? incoming : held

  const headKeyOf = (sample: T): OrderKey => [...attestationKeyOf(sample), ...textKeyOf(sample)]
  const winner = compareKeys(headKeyOf(incoming), headKeyOf(held)) > 0 ? incoming : held
  const drafted = held.state === EPrState.Draft || incoming.state === EPrState.Draft
  if (!drafted || winner.state === EPrState.Draft) return winner

  return { ...winner, state: EPrState.Draft }
}
