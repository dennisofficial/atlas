import { constants } from 'node:fs'
import { lstat, open, readdir } from 'node:fs/promises'
import { isAbsolute, join, parse, relative, resolve, sep } from 'node:path'

enum EEntryKind {
  File = 'file',
  Directory = 'directory',
}

export type WorkspaceEntry = { kind: `${EEntryKind}`; size: number }

export type WorkspaceFiles = {
  stat(path: string): Promise<WorkspaceEntry | undefined>
  list(path: string): Promise<readonly string[]>
  readText(path: string): Promise<string>
}

export const localFiles: WorkspaceFiles = {
  stat: async (path) => {
    const info = await lstat(path).catch(() => undefined)
    if (info?.isDirectory()) return { kind: EEntryKind.Directory, size: info.size }
    if (info?.isFile()) return { kind: EEntryKind.File, size: info.size }
    return undefined
  },
  list: (path) => readdir(path),
  readText: async (path) => {
    const file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
    try {
      if (!(await file.stat()).isFile()) throw new Error('Not a regular file')
      return await file.readFile('utf8')
    } finally {
      await file.close()
    }
  },
}

export const workspaceEntry = async ({
  files,
  root,
  path,
}: {
  files: WorkspaceFiles
  root: string
  path: string
}): Promise<WorkspaceEntry | undefined> => {
  const suffix = relative(root, path)
  if (isAbsolute(suffix) || suffix === '..' || suffix.startsWith(`..${sep}`)) return undefined
  let current = files === localFiles ? parse(resolve(root)).root : resolve(root)
  let entry = await files.stat(current)
  for (const name of relative(current, path).split(sep)) {
    if (!name) continue
    if (entry?.kind !== EEntryKind.Directory) return undefined
    current = join(current, name)
    entry = await files.stat(current)
  }
  return entry
}
