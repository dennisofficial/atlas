import type { PromptMark, RecordEvent } from '@dltech/atlas-core'

export type RailPromptMark = PromptMark & { loaded: boolean }

export const railPromptMarksOf = (args: {
  prompts: readonly PromptMark[]
  events: readonly RecordEvent[]
}): RailPromptMark[] => {
  const loaded = new Set<string>(
    args.events.flatMap((event) => (event.type === 'user-said' ? [event.id] : [])),
  )
  return args.prompts.map((mark) => ({ ...mark, loaded: loaded.has(mark.key) }))
}

export const railJumpKeysOf = (args: {
  marks: readonly RailPromptMark[]
  key: string
}): string[] => {
  const index = args.marks.findIndex((mark) => mark.key === args.key)
  if (index < 0) return []
  return args.marks
    .slice(0, index + 1)
    .map((mark) => mark.key)
    .reverse()
}
