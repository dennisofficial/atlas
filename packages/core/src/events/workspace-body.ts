import type { EExecutionLocation } from '../execution/location'

export enum EWorktreeExit {
  Keep = 'keep',
  Remove = 'remove',
}

export enum ELocationChangeCause {
  SandboxExpired = 'sandbox-expired',
}

export type WorkspaceEventBody =
  | {
      type: 'worktree-entered'
      path: string
      branch: string
      base?: string | undefined
      adopted?: boolean | undefined
    }
  | { type: 'worktree-exited'; path: string; action: EWorktreeExit; returnTo?: string | undefined }
  | {
      type: 'location-changed'
      from: EExecutionLocation
      to: EExecutionLocation
      cwd?: string | undefined
      remoteUrl?: string | null | undefined
      branch?: string | null | undefined
      cause?: ELocationChangeCause | undefined
    }
  | { type: 'directory-changed'; path: string; repo?: string | null | undefined }
  | { type: 'checkout-observed'; path: string; branch: string | null; detached: boolean }
