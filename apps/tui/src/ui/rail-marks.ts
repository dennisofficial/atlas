import type { PromptMark, RecordEvent } from '@dltech/atlas-core'
import { railPromptMarksOf, type RailPromptMark } from '@dltech/atlas-client/stream'
import { promptMarksOf } from '@dltech/atlas-client/transcript'

import type { TranscriptEntry } from '../store'

const promptsFromEntries = (entries: readonly TranscriptEntry[]): readonly PromptMark[] =>
  promptMarksOf(entries).map((mark) => ({
    key: mark.key,
    seq: 0,
    preview: mark.preview,
    text: mark.preview,
  }))

export function railMarksOf(args: {
  prompts?: readonly PromptMark[] | undefined
  entries: readonly TranscriptEntry[]
  events?: readonly RecordEvent[] | undefined
}): RailPromptMark[] {
  const prompts = args.prompts ?? []
  if (prompts.length === 0) {
    return promptsFromEntries(args.entries).map((mark) => ({ ...mark, loaded: true }))
  }

  return railPromptMarksOf({ prompts, events: args.events ?? [] })
}
