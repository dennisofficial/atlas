import { posix, relative, sep } from 'node:path'

import type { WorkspaceFiles } from '../workspace-files'
import { createSandbox } from './handle'
import type { SandboxHandle, SandboxProvider } from './types'

const handles = new WeakMap<object, SandboxHandle>()

/** The handle shared by everything that names the same provider object. */
export const handleOf = (sandbox: SandboxProvider | SandboxHandle): SandboxHandle => {
  if ('connection' in sandbox) return sandbox
  const existing = handles.get(sandbox)
  if (existing !== undefined) return existing
  const created = createSandbox({ provider: sandbox })
  handles.set(sandbox, created)
  return created
}

const translated = (args: {
  readonly path: string
  readonly projectDirectory: string
  readonly root: string
}): string => {
  if (args.path === args.projectDirectory) return args.root
  const prefix = args.projectDirectory.endsWith(sep)
    ? args.projectDirectory
    : `${args.projectDirectory}${sep}`
  if (!args.path.startsWith(prefix)) return args.path
  return posix.join(args.root, relative(args.projectDirectory, args.path).split(sep).join('/'))
}

/** A `WorkspaceFiles` view that reads through a sandbox and maps the host project directory to its root. */
export const sandboxFiles = (args: {
  readonly sandbox: SandboxProvider | SandboxHandle
  readonly projectDirectory?: string | undefined
}): WorkspaceFiles => {
  const handle = handleOf(args.sandbox)
  const projectDirectory = args.projectDirectory ?? process.cwd()
  const target = async (path: string): Promise<string> =>
    translated({ path, projectDirectory, root: await handle.root() })
  return {
    stat: async (path) => (await handle.files()).stat(await target(path)),
    list: async (path) => (await handle.files()).list(await target(path)),
    readText: async (path) => (await handle.files()).readText(await target(path)),
  }
}
