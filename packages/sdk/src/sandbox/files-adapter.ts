import { posix, relative, sep } from 'node:path'

import type { FileSystemPort } from '@dltech/atlas-core'

import type { WorkspaceFiles } from '../workspace-files'
import { createSandboxSession } from './handle'
import type { SandboxProvider, SandboxSession } from './types'

const sessions = new WeakMap<object, SandboxSession>()

const isSession = (value: SandboxProvider | SandboxSession): value is SandboxSession =>
  'runtime' in value

/** The session shared by everything that names the same provider object. */
export const sessionOf = (sandbox: SandboxProvider | SandboxSession): SandboxSession => {
  if (isSession(sandbox)) return sandbox
  const existing = sessions.get(sandbox)
  if (existing !== undefined) return existing
  const created = createSandboxSession({ provider: sandbox })
  sessions.set(sandbox, created)
  return created
}

const insideOf = (root: string, target: string): boolean =>
  target === root || target.startsWith(root.endsWith(sep) ? root : `${root}${sep}`)

const translated = (args: {
  readonly path: string
  readonly projectDirectory: string
  readonly root: string
}): string => {
  if (insideOf(args.root, args.path)) return args.path
  if (args.path === args.projectDirectory) return args.root
  const prefix = args.projectDirectory.endsWith(sep)
    ? args.projectDirectory
    : `${args.projectDirectory}${sep}`
  if (!args.path.startsWith(prefix)) return args.path
  return posix.join(args.root, relative(args.projectDirectory, args.path).split(sep).join('/'))
}

/** A `WorkspaceFiles` view that reads through a sandbox and maps the host project directory to its root. */
export const sandboxFiles = (args: {
  readonly sandbox: SandboxProvider | SandboxSession
  readonly projectDirectory?: string | undefined
}): WorkspaceFiles => {
  const session = sessionOf(args.sandbox)
  const projectDirectory = args.projectDirectory ?? process.cwd()
  const view = async (): Promise<{ files: FileSystemPort; root: string }> => ({
    files: await session.files(),
    root: await session.root(),
  })
  const target = async (path: string): Promise<string> => {
    const { root } = await view()
    return translated({ path, projectDirectory, root })
  }
  return {
    stat: async (path) => {
      const { files } = await view()
      const info = await files.stat({ path: await target(path) }).catch(() => undefined)
      if (info === undefined) return undefined
      return {
        kind: info.isDirectory() ? 'directory' : 'file',
        size: info.size,
      }
    },
    list: async (path) => {
      const { files } = await view()
      const entries = await files.readDirectory({ path: await target(path) })
      return entries.map((entry) => entry.name)
    },
    readText: async (path) => {
      const { files } = await view()
      return files.readFile({ path: await target(path) })
    },
  }
}
