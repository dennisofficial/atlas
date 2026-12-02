import type { Event } from '@dltech/atlas-core'
import type { TurnSpend } from '@dltech/atlas-client/transcript'
import { durableEntries, type TranscriptEntry } from '@dltech/atlas-client/transcript'

import { entryFolds } from '../app/registered-plugins'

export function createDurableCache(): (args: {
  events: readonly Event[]
  turns: readonly TurnSpend[]
}) => readonly TranscriptEntry[] {
  let cached: {
    events: readonly Event[]
    turns: readonly TurnSpend[]
    entries: TranscriptEntry[]
  } | null = null

  return ({ events, turns }) => {
    if (cached !== null && cached.events === events && cached.turns === turns) {
      return cached.entries
    }

    const entries = durableEntries({ events, turns, pluginEntries: entryFolds })
    cached = { events, turns, entries }
    return entries
  }
}
