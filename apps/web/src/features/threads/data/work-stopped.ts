import { ETranscriptKind } from './transcript-kind'
import type { WorkItem } from './transcript-turns'

export const workStopped = (items: readonly WorkItem[]): boolean =>
  items.some((item) => item.kind === ETranscriptKind.Thought && item.stopped === true)
