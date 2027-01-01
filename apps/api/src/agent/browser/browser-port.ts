import type {
  BrowserActivity,
  BrowserFile,
  BrowserInput,
  BrowserResult,
  EBrowserPlace,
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

export type BrowserRunResult = BrowserResult & {
  notice?: string | undefined
  place?: EBrowserPlace | undefined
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
