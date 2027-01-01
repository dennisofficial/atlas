export enum EShellStatus {
  Running = 'running',
  Exited = 'exited',
  Killed = 'killed',
  Overflowed = 'overflowed',
}

export enum EKilledBy {
  User = 'user',
  Model = 'model',
  SessionEnd = 'session-end',
  Timeout = 'timeout',
  Rewind = 'rewind',
  ContainerSwitch = 'container-switch',
  Rotation = 'rotation',
  LostContact = 'lost-contact',
  IdlePark = 'idle-park',
  Unrecorded = 'unrecorded',
  Fault = 'fault',
  OutOfMemory = 'out-of-memory',
}

export enum EShellEndCause {
  PodRestarted = 'sandbox-stopped',
}

export type ShellEnding = {
  status: EShellStatus
  exitCode?: number | undefined
  totalCharacters?: number | undefined
  killedBy?: EKilledBy | undefined
}

export function shellFailed(ending: ShellEnding): boolean {
  if (ending.status === EShellStatus.Overflowed) return true
  if (ending.status === EShellStatus.Killed) return ending.killedBy === EKilledBy.OutOfMemory
  return ending.exitCode !== undefined && ending.exitCode !== 0
}

function killEnding(killedBy: EKilledBy | undefined): string {
  if (killedBy === EKilledBy.User) return 'was killed by the operator'
  if (killedBy === EKilledBy.Model) return 'was killed at your request'
  if (killedBy === EKilledBy.SessionEnd) return 'was killed when the sandbox went to sleep'
  if (killedBy === EKilledBy.Timeout) return 'was killed for outliving its timeout'
  if (killedBy === EKilledBy.Rewind) return 'was killed by a rewind'
  if (killedBy === EKilledBy.Rotation) return 'was killed because the sandbox was being replaced'
  if (killedBy === EKilledBy.LostContact) {
    return 'ended while atlas had lost contact with the sandbox, so its result is unknown'
  }
  if (killedBy === EKilledBy.IdlePark)
    return 'was stopped because the sandbox parked after sitting idle'
  if (killedBy === EKilledBy.Fault) return 'ended permanently on a fault it cannot recover from'
  if (killedBy === EKilledBy.OutOfMemory) return 'ran out of memory and was killed by the kernel'
  return 'was killed'
}

export function shellEnding(ending: ShellEnding): string {
  if (ending.status === EShellStatus.Killed) return killEnding(ending.killedBy)
  if (ending.status === EShellStatus.Overflowed) {
    return `was killed for printing more than ${ending.totalCharacters ?? 0} characters`
  }
  if (ending.exitCode === undefined) return 'has finished'
  if (ending.exitCode === 0) return 'finished successfully'
  return `failed with exit code ${ending.exitCode}`
}

/**
 * What a hook is told when a background shell finishes: enough to recognise the shell and to know
 * how it ended, and nothing about how the harness was reading it. The harness snapshot is a
 * superset of this, so it is assignable without conversion.
 */
export type EndedShell = {
  shellId: string
  command: string
  description?: string | undefined
  status: EShellStatus
  killedBy?: EKilledBy | undefined
  exitCode?: number | undefined
}
