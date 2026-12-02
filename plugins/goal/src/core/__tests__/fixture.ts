import {
  toEventId,
  toRunId,
  toThreadId,
  type RecordEventBody,
  type RecordEvent,
  type ThreadId,
} from '@dltech/atlas-core'

export const MAIN_THREAD = toThreadId('t-main')
export const OTHER_THREAD = toThreadId('t-other')

let nextSeq = 0

export const recordOf = <TBody extends RecordEventBody>(
  body: TBody,
  threadId: ThreadId = MAIN_THREAD,
): RecordEvent => {
  nextSeq += 1
  return {
    ...body,
    id: toEventId(`e${nextSeq}`),
    seq: nextSeq,
    threadId,
    runId: toRunId('r1'),
    depth: 0,
    at: '2026-12-02T10:00:00.000Z',
  } as RecordEvent
}
