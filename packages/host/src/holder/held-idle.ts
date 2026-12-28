import type { SessionRuntime } from './ports'

export const idleReleaseDue = (args: {
  turnRunning: boolean
  runtime: SessionRuntime | undefined
  pendingInput: boolean
  runningShells: number
  runningChildren: number
  terminalStreams: number
  panelHolds: number
  summaryRunning: boolean
}): boolean => {
  if (args.turnRunning || args.runtime === undefined) return false
  if (args.terminalStreams > 0 || args.panelHolds > 0) return false
  if (args.summaryRunning) return false
  return !args.pendingInput && args.runningShells === 0 && args.runningChildren === 0
}
