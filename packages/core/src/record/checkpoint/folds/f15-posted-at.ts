import { isCached, type StepInput } from '../types'

export const POSTED_AT_LIMIT = 64

export type PostedAtFold = { recent: readonly (readonly [number, string])[] }

export const initial: PostedAtFold = { recent: [] }

export const step = (fold: PostedAtFold, input: StepInput): PostedAtFold => {
  if (!isCached(input) || input.event.type !== 'input-posted') return fold
  const { inboxId, postedAt } = input.event
  const recent = [...fold.recent.filter(([id]) => id !== inboxId), [inboxId, postedAt] as const]
  return { recent: recent.slice(-POSTED_AT_LIMIT) }
}

export const postedAtOf = (args: {
  fold: PostedAtFold
  pending: readonly { inboxId: number; at: string }[]
  inboxId: number
}): string | undefined =>
  args.pending.find((entry) => entry.inboxId === args.inboxId)?.at ??
  args.fold.recent.find(([id]) => id === args.inboxId)?.[1]
