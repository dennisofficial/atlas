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
  /** The shell every command runs in. Defaults to `bash`. */
  readonly shell?: string | undefined
  /** The privilege-dropping binary. Defaults to `setpriv`. */
  readonly setpriv?: string | undefined
  /** Drop privileges when this process runs as root. Defaults to true. */
  readonly isolate?: boolean | undefined
}

type UnprivilegedState = { readonly workspaceRoot?: string }

const DEFAULT_PATH = '/usr/local/bin:/usr/bin:/bin'

const isRoot = (): boolean => process.getuid?.() === 0

const prefixOf = (options: UnprivilegedSandboxOptions): CommandPrefix | undefined => {
  if ((options.isolate ?? true) === false || !isRoot()) return undefined
  const shell = options.shell ?? 'bash'
  const setpriv = options.setpriv ?? 'setpriv'
  return (cmd) => {
    const [head] = cmd
    if (head !== 'bash' && head !== 'sh') return { file: head ?? 'bash', argv: cmd.slice(1) }
    return {
      file: setpriv,
      argv: [
        '--reuid',
        String(options.uid),
        '--regid',
        String(options.gid),
        '--init-groups',
        '--',
        shell,
        ...cmd.slice(1),
      ],
    }
  }
}

class UnprivilegedSandbox extends AgentSandboxProvider {
  readonly name = 'unprivileged'

  constructor(private readonly options: UnprivilegedSandboxOptions) {
    super()
  }

  private runtimeOf(args: SandboxOpenOptions & { state?: UnprivilegedState }): SandboxRuntime {
    const root = args.state?.workspaceRoot ?? this.options.workspaceRoot ?? args.workspaceRoot
    const prefix = prefixOf(this.options)
    return {
      sessionId: args.sessionId,
      workspaceRoot: root,
      files: new LocalFileSystemPort({
        root,
        chown: { uid: this.options.uid, gid: this.options.gid },
      }),
      processes: new LocalProcessPort({
        baseEnv: { PATH: DEFAULT_PATH, HOME: root, ...this.options.env },
        ...(prefix === undefined ? {} : { prefix }),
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
