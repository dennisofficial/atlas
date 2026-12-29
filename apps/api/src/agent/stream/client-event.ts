import type { RecordEvent, UserContentPart } from '@dltech/atlas-core'

const withoutFileBytes = (part: UserContentPart): UserContentPart =>
  part.type === 'file' ? { ...part, data: '' } : part

export const clientEventOf = (event: RecordEvent): RecordEvent => {
  if (event.type !== 'tool-result') return event
  return {
    ...event,
    envelopeBody: undefined,
    modelParts: event.modelParts?.map(withoutFileBytes),
  }
}
