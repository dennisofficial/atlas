import { transcriptEventsOf, type SessionSnapshot } from '@dltech/atlas-client/stream'
import {
  EThinkingVisibility,
  overlayStepOf,
  type RevealGate,
  type TranscriptFold,
} from '@dltech/atlas-client/transcript'
import { resumePointOf } from '@dltech/atlas-core'

import {
  durableTranscriptOf,
  transcriptViewOf,
  type DurableTranscript,
  type SessionNameOf,
  type ThreadTranscriptView,
} from '@/features/threads/data/transcript-items'
import {
  EMPTY_SPAWN_FEED,
  spawnFeedOf,
  type SpawnFeed,
} from '@/features/threads/data/transcript-spawn-feed'
import { sessionEntryFolds, sessionEventTypes } from '../registered-plugins'

type TranscriptExtras = {
  reveal?: RevealGate | null
  sessionNameOf?: SessionNameOf | undefined
}

export type SessionTranscript = ThreadTranscriptView & { spawns: SpawnFeed }

export const sessionDurableOf = (args: {
  events: SessionSnapshot['events']
  foldable?: SessionSnapshot['foldable'] | undefined
  fold?: TranscriptFold | undefined
}): DurableTranscript =>
  durableTranscriptOf({
    events: transcriptEventsOf(args.events, sessionEventTypes),
    lifecycle: transcriptEventsOf(args.foldable ?? [], sessionEventTypes),
    pluginEntries: sessionEntryFolds,
    fold: args.fold,
  })

const spawnFeedOfEvents = (args: {
  durable: DurableTranscript
  events: SessionSnapshot['events']
  foldable: SessionSnapshot['foldable']
}): SpawnFeed =>
  args.durable.spawns.length === 0
    ? EMPTY_SPAWN_FEED
    : spawnFeedOf({
        spawns: args.durable.spawns,
        events: args.events.filter((event) => event.depth === 0),
        lifecycle: args.foldable.filter((event) => event.depth === 0),
      })

export const sessionTranscriptWith = (
  snapshot: Pick<SessionSnapshot, 'foldable' | 'overlay' | 'events'> &
    TranscriptExtras & { durable: DurableTranscript },
): SessionTranscript => {
  const view = transcriptViewOf({
    durable: snapshot.durable,
    live: overlayStepOf(snapshot.overlay),
    thinking: EThinkingVisibility.Keep,
    claimSpawns: false,
    resume: resumePointOf({ events: snapshot.foldable }),
    ...(snapshot.reveal === undefined ? {} : { reveal: snapshot.reveal }),
    ...(snapshot.sessionNameOf === undefined ? {} : { sessionNameOf: snapshot.sessionNameOf }),
  })
  return {
    ...view,
    spawns: spawnFeedOfEvents({
      durable: snapshot.durable,
      events: snapshot.events,
      foldable: snapshot.foldable,
    }),
  }
}

export const sessionTranscriptOf = (
  snapshot: Pick<SessionSnapshot, 'events' | 'foldable' | 'overlay'> & TranscriptExtras,
): SessionTranscript => sessionTranscriptWith({ ...snapshot, durable: sessionDurableOf(snapshot) })
