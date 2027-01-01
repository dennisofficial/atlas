import { DRAIN_STREAM_ABORT_CAP_MS, systemTimers, type HostTimers } from '@dltech/atlas-host'

export const rigHolderTimersOf = (args: {
  draining(): boolean
  drainAbortCapMs: number
}): HostTimers => ({
  now: () => Date.now(),
  ...systemTimers,
  setTimeout: (handler, ms) =>
    systemTimers.setTimeout(
      handler,
      args.draining() && ms === DRAIN_STREAM_ABORT_CAP_MS ? args.drainAbortCapMs : ms,
    ),
})
