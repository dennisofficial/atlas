import type { TranscriptEntry } from '@dltech/atlas-client/transcript'

import { transcriptViewOf, type SessionNameOf } from '../transcript-items'

export const entryRowsOf = (args: {
  entries: readonly TranscriptEntry[]
  fast?: ReadonlySet<string>
  sessionNameOf?: SessionNameOf
}) =>
  transcriptViewOf({
    durable: {
      entries: args.entries,
      directory: '',
      stamps: new Map(),
      spawns: [],
      reports: [],
      fast: args.fast ?? new Set(),
      repairs: new Map(),
    },
    live: [],
    sessionNameOf: args.sessionNameOf,
  }).items
