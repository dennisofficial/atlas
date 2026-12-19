import { AgentSandboxProvider } from '@dltech/atlas-pods/sandbox/agent-sandbox-provider'
import type {
  SandboxOpenOptions,
  SandboxRuntime,
  SandboxState,
} from '@dltech/atlas-pods/sandbox/agent-sandbox-provider'

import { LocalFileSystemPort } from './ports/local-files'
import { LocalProcessPort } from './ports/local-process'

export type LocalSandboxOptions = {
  /** The directory the workspace root resolves from. Defaults to the session's workspace. */
  readonly workspaceRoot?: string | undefined
  /** Extra roots the agent may read, never write. Each keeps the symlink escape check. */
  readonly readRoots?: readonly string[] | undefined
  /** Extra environment variables every command sees, after the process environment. */
  readonly env?: Readonly<Record<string, string>> | undefined
}

type LocalState = { readonly workspaceRoot?: string }

const processEnv = (): Record<string, string> =>
  Object.fromEntries(
    Object.entries(process.env).filter(
      (entry): entry is [string, string] => entry[1] !== undefined,
    ),
  )

class LocalSandbox extends AgentSandboxProvider {
  readonly name = 'local'

  constructor(private readonly options: LocalSandboxOptions) {
    super()
  }

  private runtimeOf(args: SandboxOpenOptions & { state?: LocalState }): SandboxRuntime {
    const root = args.state?.workspaceRoot ?? this.options.workspaceRoot ?? args.workspaceRoot
    return {
      sessionId: args.sessionId,
      workspaceRoot: root,
      files: new LocalFileSystemPort({
        root,
        ...(this.options.readRoots === undefined ? {} : { readRoots: this.options.readRoots }),
      }),
      processes: new LocalProcessPort({ baseEnv: { ...processEnv(), ...this.options.env } }),
    }
  }

  async start(args: SandboxOpenOptions): Promise<{
    readonly runtime: SandboxRuntime
    readonly state: SandboxState
  }> {
    const runtime = this.runtimeOf(args)
    return { runtime, state: { workspaceRoot: runtime.workspaceRoot } }
  }

  async resume(
    args: SandboxOpenOptions & { readonly state: SandboxState },
  ): Promise<SandboxRuntime> {
    return this.runtimeOf({ ...args, state: args.state as LocalState })
  }

  async stop(): Promise<void> {}
}

/** A sandbox that runs in the SDK's process and filesystem. This is the default. */
export const local = (options: LocalSandboxOptions = {}): AgentSandboxProvider =>
  new LocalSandbox(options)
