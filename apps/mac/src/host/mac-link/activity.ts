import type { MacClientFrame } from '@dltech/atlas-protocol/mac-link'

export const ACTIVITY_FRESH_MS = 60_000

export type OperatorActivity = { sessionId?: string | undefined }

export const activityFrameOf = ({ sessionId }: OperatorActivity): MacClientFrame => ({
  type: 'activity',
  ...(sessionId === undefined ? {} : { sessionId }),
})

export const createHeldActivity = (args: { now: () => number }) => {
  let held: { sessionId: string | undefined; at: number } | undefined

  const fresh = () =>
    held !== undefined && args.now() - held.at <= ACTIVITY_FRESH_MS ? held : undefined

  return {
    keep({ sessionId }: OperatorActivity): void {
      held = { sessionId: sessionId ?? fresh()?.sessionId, at: args.now() }
    },
    take(): OperatorActivity | undefined {
      const taken = fresh()
      held = undefined
      return taken === undefined ? undefined : { sessionId: taken.sessionId }
    },
  }
}
