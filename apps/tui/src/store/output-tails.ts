import { EResumePoint, toCallId, type CallId, type Event } from '@dltech/atlas-core'

const MAX_TAIL_CHARACTERS = 60_000

export type OutputTails = {
  readonly map: ReadonlyMap<CallId, string>
  append(args: { callId: CallId; text: string }): void
  prune(events: readonly Event[]): void
  clear(): void
}

export function createOutputTails(): OutputTails {
  const tails = new Map<CallId, string>()

  return {
    map: tails,

    append({ callId, text }) {
      tails.set(callId, ((tails.get(callId) ?? '') + text).slice(-MAX_TAIL_CHARACTERS))
    },

    prune(events) {
      if (tails.size === 0) return

      const called = new Set<CallId>()
      const endedIds = new Set<CallId>()
      for (const event of events) {
        if (event.type === 'tool-called') called.add(event.callId)
        if (event.type === 'tool-result' || event.type === 'tool-denied') {
          endedIds.add(event.callId)
        }
        if (event.type === 'resume-marked' && event.point === EResumePoint.ToolInterrupted) {
          for (const callId of event.callIds) endedIds.add(toCallId(callId))
        }
      }

      for (const callId of [...tails.keys()]) {
        if (endedIds.has(callId) || !called.has(callId)) tails.delete(callId)
      }
    },

    clear() {
      tails.clear()
    },
  }
}
