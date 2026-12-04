import {
  podOomGroupCommandsOf,
  podOomGroupTitle,
  type EventOfType,
  type PodOomKills,
} from '@dltech/atlas-core'

import { EAuthor, EEntryKind, type PodOomEntry, type TranscriptEntry } from './transcript-model'

const entryOfKills = (args: { key: string; kills: PodOomKills }): PodOomEntry => ({
  kind: EEntryKind.PodOom,
  author: EAuthor.Model,
  key: args.key,
  text: podOomGroupTitle(args.kills),
  command: podOomGroupCommandsOf(args.kills),
  kills: args.kills,
})

export const podOomEntryOf = (event: EventOfType<'pod-ran-out-of-memory'>): PodOomEntry =>
  entryOfKills({
    key: event.id,
    kills: [
      {
        scope: event.scope,
        command: event.command,
        processes: event.processes,
        memory: event.memory,
      },
    ],
  })

export function withPodOomsGrouped(entries: readonly TranscriptEntry[]): TranscriptEntry[] {
  const grouped: TranscriptEntry[] = []

  for (const entry of entries) {
    const open = grouped.at(-1)
    if (entry.kind !== EEntryKind.PodOom || open?.kind !== EEntryKind.PodOom) {
      grouped.push(entry)
      continue
    }
    grouped[grouped.length - 1] = entryOfKills({
      key: open.key,
      kills: [...open.kills, ...entry.kills],
    })
  }

  return grouped
}
