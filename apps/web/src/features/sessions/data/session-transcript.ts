import {
  isTurnRunning,
  transcriptEventsOf,
  type SessionSnapshot,
} from '@dltech/atlas-client/stream'
import {
  EThinkingVisibility,
  openTaskCallIdsOf,
  overlayStepOf,
  type RevealGate,
  type TranscriptFold,
} from '@dltech/atlas-client/transcript'
import { turnAnswerIdsOf } from '@dltech/atlas-client/transcript'
import { resumePointOf } from '@dltech/atlas-core'

import {
  durableTranscriptOf,
  transcriptViewOf,
  type DurableTranscript,
  type SessionNameOf,
  type ThreadTranscriptView,
} from '@/features/threads/data/transcript-items'
import { spawnFeedOf, type SpawnFeed } from '@/features/threads/data/transcript-spawn-feed'
import { sessionEntryFolds, sessionEventTypes } from '../registered-plugins'

type TranscriptExtras = {
  reveal?: RevealGate | null
  sessionNameOf?: SessionNameOf | undefined
}

export type SessionTranscript = ThreadTranscriptView & {
  spawns: SpawnFeed
  answers: ReadonlySet<string>
}

export const sessionDurableOf = (args: {
  events: SessionSnapshot['events']
  foldable: SessionSnapshot['foldable']
  pending: SessionSnapshot['pending']
  fold?: TranscriptFold | undefined
}) => {
  const transcript = durableTranscriptOf({
    events: transcriptEventsOf(args.events, sessionEventTypes),
    lifecycle: transcriptEventsOf(args.foldable, sessionEventTypes),
    inbox: { pending: args.pending, events: args.events },
    pluginEntries: sessionEntryFolds,
    fold: args.fold,
  })
  return {
    transcript,
    resume: resumePointOf({ events: args.foldable }),
    answers: turnAnswerIdsOf(args.events),
    spawns: spawnFeedOfEvents({
      durable: transcript,
      events: args.events,
      foldable: args.foldable,
      pending: args.pending,
    }),
  }
}

const isFeedEvent = (event: SessionSnapshot['events'][number]): boolean =>
  event.depth === 0 &&
  (event.type === 'turn-started' ||
    event.type === 'turn-ended' ||
    event.type === 'agent-spawned' ||
    event.type === 'agent-restarted' ||
    event.type === 'agent-ended' ||
    event.type === 'background-shell-started' ||
    event.type === 'background-shell-ended' ||
    event.type === 'input-posted')

const spawnFeedOfEvents = (args: {
  durable: DurableTranscript
  events: SessionSnapshot['events']
  foldable: SessionSnapshot['foldable']
  pending: SessionSnapshot['pending']
}): SpawnFeed =>
  spawnFeedOf({
    spawns: args.durable.spawns,
    events: args.events.filter(isFeedEvent),
    lifecycle: args.foldable.filter(isFeedEvent),
    pending: args.pending,
  })

export const sessionTranscriptWith = (
  snapshot: Pick<SessionSnapshot, 'overlay' | 'toolOutputs' | 'status'> &
    TranscriptExtras & {
      durable: ReturnType<typeof sessionDurableOf>
      openTaskCallIds: ReadonlySet<string>
    },
): SessionTranscript => {
  const view = transcriptViewOf({
    durable: snapshot.durable.transcript,
    live: overlayStepOf(snapshot.overlay),
    outputs: snapshot.toolOutputs,
    openTaskCallIds: snapshot.openTaskCallIds,
    thinking: EThinkingVisibility.Keep,
    claimSpawns: false,
    resume: snapshot.durable.resume,
    activeBrowser: isTurnRunning(snapshot.status),
    ...(snapshot.reveal === undefined ? {} : { reveal: snapshot.reveal }),
    ...(snapshot.sessionNameOf === undefined ? {} : { sessionNameOf: snapshot.sessionNameOf }),
  })
  return {
    ...view,
    spawns: snapshot.durable.spawns,
    answers: snapshot.durable.answers,
  }
}

export const sessionTranscriptOf = (
  snapshot: Pick<
    SessionSnapshot,
    'events' | 'foldable' | 'pending' | 'overlay' | 'toolOutputs' | 'status' | 'view'
  > &
    TranscriptExtras,
): SessionTranscript =>
  sessionTranscriptWith({
    ...snapshot,
    durable: sessionDurableOf(snapshot),
    openTaskCallIds: openTaskCallIdsOf(snapshot.view?.mcpTasks ?? []),
  })
