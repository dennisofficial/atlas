import { EShellRunStatus } from '@dltech/atlas-protocol'

export const exitStatusOf = (args: {
  oom: boolean
  timedOut: boolean
  killed: boolean
  exitCode: number | null
  signal: string | null
}): EShellRunStatus => {
  if (args.oom) return EShellRunStatus.OomKilled
  if (args.timedOut) return EShellRunStatus.TimedOut
  if (args.killed) return EShellRunStatus.Killed
  if (args.exitCode === null && args.signal === null) return EShellRunStatus.Killed
  return EShellRunStatus.Exited
}
