import type { RecordEvent } from '@dltech/atlas-core'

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
