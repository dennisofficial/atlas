import { sweepIdleWorkloadBoxes } from '@dltech/atlas-sandbox'

export const BOX_SWEEP_INTERVAL_MS = 5 * 60_000

export type BoxSweeper = { stop(): void }

export const startBoxSweeper = (args: {
  root: string
  intervalMs?: number | undefined
  minAgeMs?: number | undefined
}): BoxSweeper => {
  const sweep = (): void =>
    sweepIdleWorkloadBoxes({
      root: args.root,
      ...(args.minAgeMs === undefined ? {} : { minAgeMs: args.minAgeMs }),
    })
  sweep()
  const timer = setInterval(sweep, args.intervalMs ?? BOX_SWEEP_INTERVAL_MS)
  timer.unref()
  return { stop: () => clearInterval(timer) }
}
