import type {
  BrowserActivity,
  BrowserFile,
  BrowserInput,
  BrowserResult,
  SignInFile,
} from '@dltech/atlas-protocol/mac-link'

export type BrowserRunArgs = {
  callId: string
  input: BrowserInput
  files?: readonly BrowserFile[] | undefined
  signIns?: SignInFile | undefined
  signal: AbortSignal
  onStarted: (activity: BrowserActivity) => void
}

export type BrowserActor = {
  run(args: BrowserRunArgs): Promise<BrowserResult>
}

export type BrowserControl = {
  of(args: { sessionId: string; userId: string }): BrowserActor
}
