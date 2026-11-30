import type { RecordEvent } from '@dltech/atlas-core'
import type { PodSlash } from '@dltech/atlas-plugin-sdk'

import type { SessionRecord } from './record/record-adapter'

export class LogNotHydratedError extends Error {
  constructor() {
    super('the plugin read the whole log before the host hydrated it')
  }
}

export const resolvedEventsOf = (record: SessionRecord): readonly RecordEvent[] => {
  const cache = record.eventCache()
  const events = cache.hydratedEvents()
  if (events === undefined) throw new LogNotHydratedError()
  return events.map((event) => cache.resolvedEvent(event))
}

export const hydratedSlashOf = (args: {
  slash: PodSlash | undefined
  hydrate: () => Promise<unknown>
}): PodSlash | undefined => {
  const { slash } = args
  if (slash === undefined) return undefined
  return {
    names: async () => {
      await args.hydrate()
      return await slash.names()
    },
    load: async (input) => {
      await args.hydrate()
      return await slash.load(input)
    },
  }
}
