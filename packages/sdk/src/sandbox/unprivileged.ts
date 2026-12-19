import { AgentSandboxProvider } from '@dltech/atlas-pods/sandbox/agent-sandbox-provider'
import type {
  SandboxOpenOptions,
  SandboxRuntime,
  SandboxState,
} from '@dltech/atlas-pods/sandbox/agent-sandbox-provider'

import { LocalFileSystemPort } from './ports/local-files'
import { LocalProcessPort, type CommandPrefix } from './ports/local-process'

export type UnprivilegedSandboxOptions = {
  /** The user id every command runs as. */
  readonly uid: number
  /** The group id every command runs as. */
  readonly gid: number
  /** The directory the workspace root resolves from. Defaults to the session's workspace. */
  readonly workspaceRoot?: string | undefined
  /** Exactly the environment every command sees, on top of `PATH` and `HOME`. */
  readonly env?: Readonly<Record<string, string>> | undefined
  /** The privilege-dropping binary. Defaults to `setpriv`. */
  readonly setpriv?: string | undefined
  /** Drop privileges when this process runs as root. Defaults to true. */
  readonly isolate?: boolean | undefined
}

type UnprivilegedState = { readonly workspaceRoot?: string }

const DEFAULT_PATH = '/usr/local/bin:/usr/bin:/bin'

const isRoot = (): boolean => process.getuid?.() === 0

const prefixOf = (options: UnprivilegedSandboxOptions): CommandPrefix | undefined => {
  if ((options.isolate ?? true) === false) return undefined
  if (!isRoot()) {
    throw new Error(
      `unprivileged can only switch to uid ${options.uid} when the process runs as root. Pass isolate: false to run commands as the current user.`,
    )
  }
  const setpriv = options.setpriv ?? 'setpriv'
  return (cmd) => ({
    file: setpriv,
    argv: [
      '--reuid',
      String(options.uid),
      '--regid',
      String(options.gid),
      '--init-groups',
      '--',
      ...cmd,
    ],
  })
}

class UnprivilegedSandbox extends AgentSandboxProvider {
  readonly name = 'unprivileged'
  private readonly prefix: CommandPrefix | undefined

  constructor(private readonly options: UnprivilegedSandboxOptions) {
    super()
    this.prefix = prefixOf(options)
  }

  private runtimeOf(args: SandboxOpenOptions & { state?: UnprivilegedState }): SandboxRuntime {
    const root = args.state?.workspaceRoot ?? this.options.workspaceRoot ?? args.workspaceRoot
    return {
      sessionId: args.sessionId,
      workspaceRoot: root,
      files: new LocalFileSystemPort({
        root,
        chown: { uid: this.options.uid, gid: this.options.gid },
      }),
      processes: new LocalProcessPort({
        baseEnv: { PATH: DEFAULT_PATH, HOME: root, ...this.options.env },
        ...(this.prefix === undefined ? {} : { prefix: this.prefix }),
      }),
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
    return this.runtimeOf({ ...args, state: args.state as UnprivilegedState })
  }

  async stop(): Promise<void> {}
}

/**
 * A sandbox that runs every command as a separate uid with `setpriv`, and passes no parent
 * environment. The controller keeps its own credentials.
 */
export const unprivileged = (options: UnprivilegedSandboxOptions): AgentSandboxProvider =>
  new UnprivilegedSandbox(options)
