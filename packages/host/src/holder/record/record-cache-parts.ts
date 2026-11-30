import type { RecordEvent } from '@dltech/atlas-core'

const eventBytes = (event: RecordEvent): number => JSON.stringify(event).length

export const eventsBytes = (events: readonly RecordEvent[]): number =>
  events.reduce((total, event) => total + eventBytes(event), 0)
