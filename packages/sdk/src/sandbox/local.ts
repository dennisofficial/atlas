import { resolve } from 'node:path'

import { defineSandboxProvider } from './define'
import { hostFiles, hostProcess, readHostBytes, removeHostPath, writeHostFiles } from './host'
import type { SandboxConnection, SandboxFiles } from './types'

export type LocalSandboxOptions = {
  /** The directory the workspace root resolves from. Defaults to the project directory. */
  readonly workspaceRoot?: string | undefined
  /** Extra environment variables every command sees, after the process environment. */
  readonly env?: Readonly<Record<string, string>> | undefined
  /** The shell every command runs in. Defaults to `bash`. */
  readonly shell?: string | undefined
  /** A filesystem for listings and reads. Defaults to `node:fs`. */
  readonly files?: SandboxFiles | undefined
}

export type LocalSandboxState = { readonly workspaceRoot: string }

const envOf = (extra: Readonly<Record<string, string>>): Record<string, string> => {
  const base = Object.fromEntries(
    Object.entries(process.env).filter(
      (entry): entry is [string, string] => entry[1] !== undefined,
    ),
  )
  return { ...base, ...extra }
}

export const localConnection = (args: {
  readonly root: string
  readonly env: Readonly<Record<string, string>>
  readonly shell: string
  readonly files: SandboxFiles
}): SandboxConnection => ({
  workspaceRoot: args.root,
  spawn: async (options) =>
    hostProcess({
      file: args.shell,
      argv: ['-lc', options.command],
      cwd: options.workingDirectory,
      env: { ...envOf(args.env), ...options.env },
      detached: true,
      signal: options.signal,
      stdin: options.stdin,
    }),
  readFile: (options) => readHostBytes(options.path),
  writeFiles: (options) => writeHostFiles(options.files),
  removePath: (options) =>
    removeHostPath({ path: options.path, force: options.force, recursive: options.recursive }),
  stop: async () => undefined,
  close: async () => undefined,
  extensions: { files: args.files },
})

/** A sandbox that runs in the current process and filesystem. This is the default behaviour. */
export const local = (options: LocalSandboxOptions = {}) =>
  defineSandboxProvider<LocalSandboxOptions>({
    name: 'local',
    environment: (environmentOptions) => {
      const merged = { ...options, ...environmentOptions }
      const connectionOf = (root: string) =>
        localConnection({
          root,
          env: merged.env ?? {},
          shell: merged.shell ?? 'bash',
          files: merged.files ?? hostFiles(),
        })
      const rootOf = (ctx: { resolveProjectPath(path: string): string }): string =>
        merged.workspaceRoot === undefined
          ? resolve(ctx.resolveProjectPath('.'))
          : resolve(merged.workspaceRoot)
      return {
        prepare: async (ctx) => ({ workspaceRoot: rootOf(ctx) }),
        start: async (ctx, _options, artifact) => {
          const artifactRoot = (artifact as { workspaceRoot?: string }).workspaceRoot ?? ''
          const root = artifactRoot === '' ? rootOf(ctx) : artifactRoot
          return { connection: connectionOf(root), state: { workspaceRoot: root } }
        },
        resume: async (ctx, _artifact, state) => {
          const stateRoot = (state as { workspaceRoot?: string }).workspaceRoot ?? ''
          return connectionOf(stateRoot === '' ? rootOf(ctx) : stateRoot)
        },
        onSessionEnd: async () => undefined,
      }
    },
  })
