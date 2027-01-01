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

export type BrowserRunResult = BrowserResult & { notice?: string | undefined }

export type BrowserActor = {
  run(args: BrowserRunArgs): Promise<BrowserRunResult>
}

export type BrowserControl = {
  of(args: { sessionId: string; userId: string }): BrowserActor
}
