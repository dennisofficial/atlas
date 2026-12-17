import { dirname, join, relative, resolve, sep } from 'node:path'

import { workspaceEntry, type WorkspaceFiles } from '../workspace-files'

export const INSTRUCTION_FILE = 'AGENTS.md'

export const MAX_INSTRUCTION_BYTES = 100 * 1024

const GIT_MARK = '.git'

const PATH_FIELDS = ['path', 'file_path', 'workdir'] as const

const insideOf = (root: string, target: string): boolean =>
  target === root || target.startsWith(`${root}${sep}`)

const chainFrom = (args: { root: string; path: string }): readonly string[] => {
  if (args.path === args.root || !insideOf(args.root, args.path)) return []
  const directories: string[] = []
  let current = args.root
  for (const segment of relative(args.root, args.path).split(sep)) {
    current = join(current, segment)
    directories.push(current)
  }
  return directories
}

const gitRootOf = async (args: { files: WorkspaceFiles; directory: string }): Promise<string> => {
  let current = args.directory
  for (;;) {
    const mark = await args.files.stat(join(current, GIT_MARK))
    if (mark !== undefined) return current
    const parent = dirname(current)
    if (parent === current) return args.directory
    current = parent
  }
}

export type InstructionsBoundary = { root: string; directory: string }

export const boundaryOf = async (args: {
  files: WorkspaceFiles
  directory: string
  root: string | undefined
}): Promise<InstructionsBoundary> => {
  const directory = resolve(args.directory)
  return {
    root:
      args.root === undefined
        ? await gitRootOf({ files: args.files, directory })
        : resolve(directory, args.root),
    directory,
  }
}

export const descentDirectoriesOf = (boundary: InstructionsBoundary): readonly string[] => [
  boundary.root,
  ...chainFrom({ root: boundary.root, path: boundary.directory }),
]

const depthOf = (root: string, path: string): number => relative(root, path).split(sep).length

export const nestedDirectoriesOf = (args: {
  root: string
  covered: readonly string[]
  touched: readonly string[]
}): readonly string[] => {
  const taken = new Set(args.covered)
  const candidates = new Set<string>()
  for (const touched of args.touched) {
    for (const directory of chainFrom({ root: args.root, path: touched })) {
      if (!taken.has(directory)) candidates.add(directory)
    }
  }
  return [...candidates].sort(
    (left, right) =>
      depthOf(args.root, left) - depthOf(args.root, right) || (left < right ? -1 : 1),
  )
}

export const touchedPathsOf = (args: {
  input: unknown
  projectDirectory: string
  root: string
}): readonly string[] => {
  if (typeof args.input !== 'object' || args.input === null) return []
  const record = args.input as Record<string, unknown>
  const paths = new Set<string>()
  for (const field of PATH_FIELDS) {
    const value = record[field]
    if (typeof value !== 'string' || value === '') continue
    const target = resolve(args.projectDirectory, value)
    if (!insideOf(args.root, target)) continue
    paths.add(target)
    const parent = dirname(target)
    if (insideOf(args.root, parent)) paths.add(parent)
  }
  return [...paths]
}

export type InstructionFile = { path: string; content: string }

export const instructionFileOf = async (args: {
  files: WorkspaceFiles
  root: string
  directory: string
}): Promise<InstructionFile | undefined> => {
  const path = join(args.directory, INSTRUCTION_FILE)
  const entry = await workspaceEntry({ files: args.files, root: args.root, path }).catch(
    () => undefined,
  )
  if (entry === undefined || entry.kind !== 'file' || entry.size > MAX_INSTRUCTION_BYTES) {
    return undefined
  }
  const content = await args.files.readText(path).catch(() => undefined)
  return content === undefined ? undefined : { path, content }
}
