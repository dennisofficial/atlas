import type { TerminalStreamClose } from './terminal-transport-types'

export const isFrameStream = (value: unknown): value is AsyncIterable<unknown> =>
  typeof (value as { [Symbol.asyncIterator]?: unknown } | null)?.[Symbol.asyncIterator] ===
  'function'

export const PARKED_REASONS: readonly TerminalStreamClose[] = ['asleep']

const UNREACHABLE = "couldn't reach the session — retrying"

export const messageOf = (failure: unknown): string => {
  const message = failure instanceof Error ? failure.message : undefined
  return message === undefined || message.length === 0 ? UNREACHABLE : message
}
