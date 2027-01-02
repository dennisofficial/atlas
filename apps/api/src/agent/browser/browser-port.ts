import type {
  BrowserActivity,
  BrowserFile,
  BrowserInput,
  BrowserPlacement,
  BrowserResult,
  SignInFile,
} from '@dltech/atlas-protocol/mac-link'

export type BrowserRunArgs = {
  callId: string
  input: BrowserInput
  files?: readonly BrowserFile[] | undefined
  signIns?: SignInFile | undefined
  reachWithinMs?: number | undefined
  signal: AbortSignal
  onStarted: (activity: BrowserActivity) => void
  onSandboxStarted?: (() => void) | undefined
}

export type BrowserRunResult = BrowserResult &
  BrowserPlacement & {
    notice?: string | undefined
    unreached?: boolean | undefined
  }

export type BrowserActor = {
  run(args: BrowserRunArgs): Promise<BrowserRunResult>
}

export type SandboxActor = BrowserActor & {
  isAvailable(args: { signal: AbortSignal }): Promise<boolean>
}

export type BrowserControl = {
  of(args: { sessionId: string; userId: string }): BrowserActor
}
