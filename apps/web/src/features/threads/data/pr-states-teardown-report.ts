import { track } from '@/lib/analytics/analytics'

export enum EPrStatesTeardown {
  Error = 'error',
  Complete = 'complete',
  Unsubscribe = 'unsubscribe',
  Silent = 'silent',
}

export const PR_STATES_STREAM_ENDED_EVENT = 'pr_states_stream_ended'

export const PR_STATES_TEARDOWN_REPORTS_PER_WINDOW = 10

export const PR_STATES_TEARDOWN_WINDOW_MS = 60_000

export type LiveStream = { openedAt: number; frames: number; reported: boolean }

type TeardownCap = { windowStartedAt: number; sentInWindow: number; suppressed: number }

const freshCap = (): TeardownCap => ({
  windowStartedAt: Number.NEGATIVE_INFINITY,
  sentInWindow: 0,
  suppressed: 0,
})

let cap = freshCap()

export const resetPrStatesTeardownReportsForTests = (): void => {
  cap = freshCap()
}

export const reportTeardown = (args: {
  stream: LiveStream
  reason: EPrStatesTeardown
  proven: boolean
}): void => {
  if (args.stream.reported) return
  args.stream.reported = true
  const now = Date.now()
  if (now - cap.windowStartedAt >= PR_STATES_TEARDOWN_WINDOW_MS) {
    cap.windowStartedAt = now
    cap.sentInWindow = 0
  }
  if (cap.sentInWindow >= PR_STATES_TEARDOWN_REPORTS_PER_WINDOW) {
    cap.suppressed += 1
    return
  }
  cap.sentInWindow += 1
  const carried = cap.suppressed
  cap.suppressed = 0
  track(PR_STATES_STREAM_ENDED_EVENT, {
    reason: args.reason,
    lifetime_ms: now - args.stream.openedAt,
    frames: args.stream.frames,
    proven: args.proven,
    ...(carried > 0 ? { suppressed: carried } : {}),
  })
}
