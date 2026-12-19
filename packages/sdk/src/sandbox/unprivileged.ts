import { chown } from 'node:fs/promises'
import { resolve } from 'node:path'

import { defineSandboxProvider } from './define'
import { hostFiles, hostProcess, readHostBytes, removeHostPath, writeHostFiles } from './host'
import type { SandboxConnection, SandboxFiles } from './types'

export type UnprivilegedSandboxOptions = {
  /** The user id every command runs as. */
  readonly uid: number
  /** The group id every command runs as. */
  readonly gid: number
  /** The directory the workspace root resolves from. Defaults to the project directory. */
  readonly workspaceRoot?: string | undefined
  /** Exactly the environment every command sees, on top of `PATH` and `HOME`. */
  readonly env?: Readonly<Record<string, string>> | undefined
  /** The shell every command runs in. Defaults to `bash`. */
  readonly shell?: string | undefined
  /** The privilege-dropping binary. Defaults to `setpriv`. */
  readonly setpriv?: string | undefined
  /** Drop privileges when this process runs as root. Defaults to true. */
  readonly isolate?: boolean | undefined
  /** A filesystem for listings and reads. Defaults to `node:fs`. */
  readonly files?: SandboxFiles | undefined
}

type UnprivilegedState = { readonly workspaceRoot: string }

const DEFAULT_PATH = '/usr/local/bin:/usr/bin:/bin'

const isRoot = (): boolean => process.getuid?.() === 0

const explicitEnvOf = (args: {
  readonly env: Readonly<Record<string, string>>
  readonly root: string
}): Record<string, string> => ({
  PATH: DEFAULT_PATH,
  HOME: args.root,
  ...args.env,
})

const commandOf = (args: {
  readonly options: UnprivilegedSandboxOptions
  readonly command: string
}): { file: string; argv: readonly string[] } => {
  const shell = args.options.shell ?? 'bash'
  const drops = (args.options.isolate ?? true) && isRoot()
  if (!drops) return { file: shell, argv: ['-lc', args.command] }
  return {
    file: args.options.setpriv ?? 'setpriv',
    argv: [
      '--reuid',
      String(args.options.uid),
      '--regid',
      String(args.options.gid),
      '--init-groups',
      '--',
      shell,
      '-lc',
      args.command,
    ],
  }
}

const ownedWrite = async (args: {
  readonly files: readonly { readonly path: string; readonly content: Uint8Array }[]
  readonly uid: number
  readonly gid: number
}): Promise<void> => {
  await writeHostFiles(args.files)
  if (!isRoot()) return
  for (const file of args.files) await chown(file.path, args.uid, args.gid)
}

export const unprivilegedConnection = (args: {
  readonly options: UnprivilegedSandboxOptions
  readonly root: string
}): SandboxConnection => ({
  workspaceRoot: args.root,
  spawn: async (options) => {
    const command = commandOf({ options: args.options, command: options.command })
    return hostProcess({
      file: command.file,
      argv: command.argv,
      cwd: options.workingDirectory,
      env: { ...explicitEnvOf({ env: args.options.env ?? {}, root: args.root }), ...options.env },
      detached: true,
      signal: options.signal,
      stdin: options.stdin,
    })
  },
  readFile: (options) => readHostBytes(options.path),
  writeFiles: (options) =>
    ownedWrite({ files: options.files, uid: args.options.uid, gid: args.options.gid }),
  removePath: (options) =>
    removeHostPath({ path: options.path, force: options.force, recursive: options.recursive }),
  stop: async () => undefined,
  close: async () => undefined,
  extensions: { files: args.options.files ?? hostFiles() },
})

/**
 * A sandbox that drops to a separate uid for every command with `setpriv`, and passes no parent
 * environment. File tools stay confined to the workspace.
 */
export const unprivileged = (options: UnprivilegedSandboxOptions) =>
  defineSandboxProvider<UnprivilegedSandboxOptions>({
    name: 'unprivileged',
    environment: (environmentOptions) => {
      const merged = { ...options, ...environmentOptions }
      const rootOf = (ctx: { resolveProjectPath(path: string): string }): string =>
        merged.workspaceRoot === undefined
          ? resolve(ctx.resolveProjectPath('.'))
          : resolve(merged.workspaceRoot)
      return {
        prepare: async (ctx) => ({ workspaceRoot: rootOf(ctx) }),
        start: async (ctx, _options, artifact) => {
          const artifactRoot = (artifact as { workspaceRoot?: string }).workspaceRoot ?? ''
          const root = artifactRoot === '' ? rootOf(ctx) : artifactRoot
          return {
            connection: unprivilegedConnection({ options: merged, root }),
            state: { workspaceRoot: root } satisfies UnprivilegedState,
          }
        },
        resume: async (ctx, _artifact, state) => {
          const stateRoot = (state as { workspaceRoot?: string }).workspaceRoot ?? ''
          return unprivilegedConnection({
            options: merged,
            root: stateRoot === '' ? rootOf(ctx) : stateRoot,
          })
        },
        onSessionEnd: async () => undefined,
      }
    },
  })
