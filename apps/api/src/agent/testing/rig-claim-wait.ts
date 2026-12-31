import type { ControlPlane } from '@dltech/atlas-control'

import type { HostProcess } from './rig-types'

/**
 * A host holds a session only while it has work, so it can claim, finish and release a session
 * between two polls of the lease. The host's own take-over log is the durable proof that it held
 * it, and keeps the wait meaningful where a lease read would have missed the hold entirely. A
 * command-only hold never reaches a first step, so replaying a consumed command after a take-over
 * counts as the same proof once that session's epoch has moved.
 */
const takeOversOf = (args: { host: HostProcess | undefined; sessionId: string }): number =>
  args.host === undefined
    ? 0
    : args.host
        .logs()
        .filter((line) => line.includes(`take-over of ${args.sessionId} reached its first step`))
        .length

export const hasTakenOver = (args: { host: HostProcess; sessionId: string }): boolean =>
  takeOversOf(args) > 0

const replaysAfterTakeOverOf = (host: HostProcess | undefined): number =>
  host === undefined ? 0 : host.logs().filter((line) => line.includes('after takeover')).length

export const waitClaimedBy = async (args: {
  plane: ControlPlane
  labelOf: (hostId: number | null) => Promise<string | undefined>
  host: HostProcess | undefined
  sessionId: string
  label: string
  timeoutMs: number
  wake: boolean
}): Promise<void> => {
  const { host } = args
  const seen = takeOversOf({ host, sessionId: args.sessionId })
  const seenReplays = replaysAfterTakeOverOf(host)
  const epochAtStart = (await args.plane.currentLease({ sessionId: args.sessionId })).lease.epoch
  const deadline = Date.now() + args.timeoutMs
  for (;;) {
    if (args.wake) await args.plane.wake({ sessionIds: [args.sessionId] }).catch(() => undefined)
    const current = await args.plane.currentLease({ sessionId: args.sessionId })
    if (current.live && (await args.labelOf(current.lease.holderHostId)) === args.label) return
    if (takeOversOf({ host, sessionId: args.sessionId }) > seen) return
    if (current.lease.epoch > epochAtStart && replaysAfterTakeOverOf(host) > seenReplays) return
    if (Date.now() > deadline) {
      throw new Error(
        `timed out waiting for ${args.label} to take over ${args.sessionId}: ${JSON.stringify(current)}\n${args.label} logs:\n${host?.logs().join('\n') ?? 'the rig never spawned that host'}`,
      )
    }
    await new Promise((resolve) => setTimeout(resolve, 250))
  }
}
