import type { Event } from '../events/envelope'
import { transcriptOfRange } from './render-range'

export const TRANSCRIPT_PAYLOAD_LIMIT = 20_000

export const TRANSCRIPT_RESERVED_TOKENS = 8_000

export const TRANSCRIPT_CHARS_PER_TOKEN = 3

export function transcriptReserveCharsOf(args: {
  windowTokens: number | null | undefined
  carriedChars?: number | undefined
  charsPerToken?: number | undefined
}): number {
  if (args.windowTokens === null || args.windowTokens === undefined) return Number.POSITIVE_INFINITY
  const tokens = args.windowTokens - TRANSCRIPT_RESERVED_TOKENS
  return Math.max(
    0,
    tokens * (args.charsPerToken ?? TRANSCRIPT_CHARS_PER_TOKEN) - (args.carriedChars ?? 0),
  )
}

export const withoutEarlierSummaries = (events: readonly Event[]): readonly Event[] =>
  events.filter((event) => event.type !== 'history-compacted')

type Range = {
  events: readonly Event[]
  fromSeq?: number | undefined
  throughSeq: number
}

const render = (args: { range: Range; payloadLimit: number; proseLimit: number }): string =>
  transcriptOfRange({
    events: args.range.events,
    fromSeq: args.range.fromSeq,
    throughSeq: args.range.throughSeq,
    payloadLimit: args.payloadLimit,
    proseLimit: args.proseLimit,
    operatorProseLimit: Number.POSITIVE_INFINITY,
  })

function largestFitting(args: {
  high: number
  budget: number
  at: (limit: number) => string
}): number | undefined {
  let low = 0
  let high = args.high
  let best: number | undefined
  while (low <= high) {
    const middle = Math.floor((low + high) / 2)
    if (args.at(middle).length <= args.budget) {
      best = middle
      low = middle + 1
    } else {
      high = middle - 1
    }
  }
  return best
}

export function transcriptForWindow(args: {
  events: readonly Event[]
  fromSeq?: number | undefined
  throughSeq: number
  windowTokens: number | null | undefined
  carriedChars?: number | undefined
  charsPerToken?: number | undefined
  budgetChars?: number | undefined
  payloadLimit?: number | undefined
}): string {
  const payloadLimit = args.payloadLimit ?? TRANSCRIPT_PAYLOAD_LIMIT
  const unbounded = Number.POSITIVE_INFINITY
  const whole = render({ range: args, payloadLimit, proseLimit: unbounded })
  const budget =
    args.budgetChars ??
    transcriptReserveCharsOf({
      windowTokens: args.windowTokens,
      carriedChars: args.carriedChars,
      charsPerToken: args.charsPerToken,
    })
  if (whole.length <= budget) return whole

  const payload = largestFitting({
    high: payloadLimit,
    budget,
    at: (limit) => render({ range: args, payloadLimit: limit, proseLimit: unbounded }),
  })
  if (payload !== undefined)
    return render({ range: args, payloadLimit: payload, proseLimit: unbounded })

  const prose = largestFitting({
    high: whole.length,
    budget,
    at: (limit) => render({ range: args, payloadLimit: 0, proseLimit: limit }),
  })
  return render({ range: args, payloadLimit: 0, proseLimit: prose ?? 0 })
}
