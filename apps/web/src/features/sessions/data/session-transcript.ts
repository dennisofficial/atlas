import { transcriptEventsOf, type SessionSnapshot } from '@dltech/atlas-client/stream'
import {
  EThinkingVisibility,
  overlayStepOf,
  type RevealGate,
} from '@dltech/atlas-client/transcript'
import { resumePointOf } from '@dltech/atlas-core'

import {
  durableTranscriptOf,
  transcriptViewOf,
  type DurableTranscript,
  type SessionNameOf,
  type ThreadTranscriptView,
} from '@/features/threads/data/transcript-items'
import { sessionEntryFolds, sessionEventTypes } from '../registered-plugins'

type TranscriptExtras = {
  reveal?: RevealGate | null
  sessionNameOf?: SessionNameOf | undefined
}

export const sessionDurableOf = (events: SessionSnapshot['events']): DurableTranscript =>
  durableTranscriptOf({
    events: transcriptEventsOf(events, sessionEventTypes),
    pluginEntries: sessionEntryFolds,
  })

export const sessionTranscriptWith = (
  snapshot: Pick<SessionSnapshot, 'foldable' | 'overlay'> &
    TranscriptExtras & { durable: DurableTranscript },
): ThreadTranscriptView =>
  transcriptViewOf({
    durable: snapshot.durable,
    live: overlayStepOf(snapshot.overlay),
    thinking: EThinkingVisibility.Keep,
    resume: resumePointOf({ events: snapshot.foldable }),
    ...(snapshot.reveal === undefined ? {} : { reveal: snapshot.reveal }),
    ...(snapshot.sessionNameOf === undefined ? {} : { sessionNameOf: snapshot.sessionNameOf }),
  })

export const sessionTranscriptOf = (
  snapshot: Pick<SessionSnapshot, 'events' | 'foldable' | 'overlay'> & TranscriptExtras,
): ThreadTranscriptView =>
  sessionTranscriptWith({ ...snapshot, durable: sessionDurableOf(snapshot.events) })
