import type { EventDraft } from '../events/body'
import type { RecordEvent } from './event'
import { visibleLoopEvents } from './loop-events'
import { awaitsReplyOf, loopStateOf } from './loop-state'
import { EResumePoint, resumeMarkedDraft } from './resume-point'
import { visibleEvents } from './visibility'

const ANSWERS_OR_ASKS: ReadonlySet<string> = new Set([
  'user-said',
  'assistant-said',
  'nudge',
  'resume-marked',
])

export function retryReopenDraftsOf(args: {
  events: readonly RecordEvent[]
}): readonly EventDraft[] {
  const visible = visibleEvents(args.events)
  const failedIndex = visible.findLastIndex((event) => event.type === 'run-failed')
  if (failedIndex === -1) return []
  const answered = visible.slice(failedIndex + 1).some((event) => ANSWERS_OR_ASKS.has(event.type))
  if (answered) return []
  if (awaitsReplyOf(loopStateOf({ events: visibleLoopEvents(args.events) }))) return []
  const cut = visible.slice(0, failedIndex).findLast((event) => event.type === 'assistant-said')
  if (cut === undefined) return []
  return [
    resumeMarkedDraft({
      point: { kind: EResumePoint.Clean, discard: { fromSeq: cut.seq, throughSeq: cut.seq } },
    }),
  ]
}
