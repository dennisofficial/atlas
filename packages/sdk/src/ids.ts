import {
  toCallId,
  toEventId,
  toRunId,
  toThreadId,
  type CallId,
  type EventId,
  type IdPort,
  type RunId,
  type ThreadId,
} from '@dltech/atlas-core'

export class RandomIds implements IdPort {
  nextThreadId(): ThreadId {
    return toThreadId(`sdk_${crypto.randomUUID()}`)
  }

  nextRunId(): RunId {
    return toRunId(`run_${crypto.randomUUID()}`)
  }

  nextEventId(): EventId {
    return toEventId(`evt_${crypto.randomUUID()}`)
  }

  nextCallId(): CallId {
    return toCallId(`cal_${crypto.randomUUID()}`)
  }
}
