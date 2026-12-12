import type { Event } from '@dltech/atlas-core'

import { durableEntries } from './durable-entries'
import type { TranscriptEntryFold } from './entry-builders'
import type { FragmentCache } from './fragments'
import type { TranscriptEntry } from './transcript-model'
import type { TurnSpend } from './turn-spend'

export type TranscriptFoldInput = {
  events: readonly Event[]
  turns?: readonly TurnSpend[] | undefined
  pluginEntries?: readonly TranscriptEntryFold[] | undefined
}

export type TranscriptFold = (input: TranscriptFoldInput) => readonly TranscriptEntry[]

export const createTranscriptFold = (): TranscriptFold => {
  const fragments: FragmentCache = new WeakMap()
  let last: { input: TranscriptFoldInput; entries: readonly TranscriptEntry[] } | undefined
  return (input) => {
    if (
      last !== undefined &&
      last.input.events === input.events &&
      last.input.turns === input.turns &&
      last.input.pluginEntries === input.pluginEntries
    ) {
      return last.entries
    }
    const entries = durableEntries({ ...input, fragments })
    last = { input, entries }
    return entries
  }
}
