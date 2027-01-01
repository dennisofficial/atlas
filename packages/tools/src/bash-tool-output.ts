export type BashForegroundOutput = {
  command: string
  description: string
  exitCode: number
  stdout: string
  stderr: string
  truncated: boolean
  timedOut: boolean
  oomKilled?: true | undefined
}

export type BashStillRunningOutput = {
  command: string
  description: string
  shellId: string
  backgrounded: true
  lostContact?: true | undefined
  execKey?: string | undefined
  timedOut: boolean
  stdout: string
  stderr: string
  truncated: boolean
}

export type BashBackgroundOutput = {
  command: string
  description: string
  shellId: string
  backgrounded: true
  pid: number
  timeoutMs?: number | undefined
  input?: true | undefined
}

export type BashOutput = BashForegroundOutput | BashStillRunningOutput | BashBackgroundOutput
