import type { StepReading } from '../events/body'
import type { Event } from '../events/envelope'

export function latestStepReadingOf(events: readonly Event[]): StepReading | undefined {
  for (let index = events.length - 1; index >= 0; index -= 1) {
    const event = events[index]
    if (event === undefined) continue
    if (event.type !== 'assistant-said' && event.type !== 'tool-called') continue
    if (event.usage !== undefined) return event.usage
  }
  return undefined
}

export function projectedRequestTokens(args: {
  reading: StepReading | undefined
  nextRequestChars: number
}): number | null {
  const { reading, nextRequestChars } = args
  if (reading === undefined) return null
  const requestChars = reading.requestChars ?? 0
  if (requestChars > 0 && reading.inputTokens > 0)
    return Math.ceil((nextRequestChars * reading.inputTokens) / requestChars)
  return reading.inputTokens + reading.outputTokens
}
