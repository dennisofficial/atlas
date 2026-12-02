import type { StepReading } from '../events/body'
import type { Event } from '../events/envelope'
import { latestReliefSeq } from '../record/rotation'

const readingOf = (event: Event): StepReading | undefined =>
  event.type === 'assistant-said' || event.type === 'tool-called' ? event.usage : undefined

const carriesRatio = (reading: StepReading): boolean =>
  (reading.requestChars ?? 0) > 0 && reading.inputTokens > 0

function newestReading(args: {
  events: readonly Event[]
  after?: number | undefined
  wants?: ((reading: StepReading) => boolean) | undefined
}): StepReading | undefined {
  for (let index = args.events.length - 1; index >= 0; index -= 1) {
    const event = args.events[index]
    if (event === undefined) continue
    if (args.after !== undefined && event.seq <= args.after) continue
    const reading = readingOf(event)
    if (reading === undefined) continue
    if (args.wants === undefined || args.wants(reading)) return reading
  }
  return undefined
}

export function projectedRequestTokens(args: {
  events: readonly Event[]
  nextRequestChars: number
}): number | null {
  const ratio = newestReading({ events: args.events, wants: carriesRatio })
  const ratioChars = ratio?.requestChars ?? 0
  if (ratio !== undefined && ratioChars > 0)
    return Math.ceil((args.nextRequestChars * ratio.inputTokens) / ratioChars)
  const recent = newestReading({ events: args.events, after: latestReliefSeq(args.events) })
  if (recent === undefined) return null
  return recent.inputTokens + recent.outputTokens
}
