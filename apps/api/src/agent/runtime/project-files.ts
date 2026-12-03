import { isAbsolute, relative, resolve, sep } from 'node:path'

const HOME_MOUNT_PREFIX = '~/'
const ATLAS_HOME_MOUNT_PREFIX = '@/'

export enum EFileMountTarget {
  Repository = 'repository',
  Home = 'home',
}

export type ScopedFileMount = { path: string; contents: string; mode: number }

export const fileMountTargetOf = (path: string): EFileMountTarget =>
  path.startsWith(HOME_MOUNT_PREFIX) || path.startsWith(ATLAS_HOME_MOUNT_PREFIX)
    ? EFileMountTarget.Home
    : EFileMountTarget.Repository

export const fileMountRelativePathOf = (path: string): string => {
  if (path.startsWith(ATLAS_HOME_MOUNT_PREFIX)) return path.slice(ATLAS_HOME_MOUNT_PREFIX.length)
  return fileMountTargetOf(path) === EFileMountTarget.Home
    ? path.slice(HOME_MOUNT_PREFIX.length)
    : path
}

export const fileMountPathProblem = (path: string): string | null => {
  const relativePath = fileMountRelativePathOf(path)
  if (relativePath.length === 0) return 'Enter a file path'
  if (relativePath.startsWith('/')) {
    return 'Use a path relative to the repository, or start it with ~/'
  }
  if (relativePath.includes('\\')) return 'Use / to separate folders'
  const segments = relativePath.split('/')
  if (segments.some((segment) => segment === '' || segment === '.' || segment === '..')) {
    return 'Remove empty, . and .. folders from the path'
  }
  if (fileMountTargetOf(path) === EFileMountTarget.Repository && segments[0] === '.git') {
    return 'Atlas cannot write inside .git'
  }
  return null
}

const isInside = (args: { root: string; target: string }): boolean => {
  const path = relative(args.root, args.target)
  const [firstSegment] = path.split(sep)
  return path === '' || (path !== '..' && firstSegment !== '..' && !isAbsolute(path))
}

export enum EProjectFileState {
  Written = 'written',
  WrittenLocallyExcluded = 'written-locally-excluded',
  WrittenNotExcluded = 'written-not-excluded',
  SkippedTracked = 'skipped-tracked',
  SkippedNoRepository = 'skipped-no-repository',
  SkippedNoHome = 'skipped-no-home',
  Failed = 'failed',
}

export type ProjectFileOutcome = { path: string; state: EProjectFileState; reason?: string }

export type ProjectFileWrite = {
  path: string
  target: string
  relativePath: string
  contents: string
  mode: number
  repository: boolean
  root: string
}

export type ProjectFileRoots = {
  repositoryDirs: readonly string[]
  home: string | null
  atlasHome: string
}

export type ProjectFilePlan = {
  writes: readonly ProjectFileWrite[]
  outcomes: readonly ProjectFileOutcome[]
}

const isAtlasHome = (path: string): boolean => path.startsWith(ATLAS_HOME_MOUNT_PREFIX)

const rootsOf = (args: { path: string; roots: ProjectFileRoots }): readonly string[] => {
  if (isAtlasHome(args.path)) return [args.roots.atlasHome]
  if (fileMountTargetOf(args.path) === EFileMountTarget.Home) {
    return args.roots.home === null ? [] : [args.roots.home]
  }
  return args.roots.repositoryDirs
}

const plannedOf = (args: {
  mount: ScopedFileMount
  roots: ProjectFileRoots
}): readonly (ProjectFileWrite | ProjectFileOutcome)[] => {
  const { path, mode } = args.mount
  const problem = fileMountPathProblem(path)
  if (problem !== null) return [{ path, state: EProjectFileState.Failed, reason: problem }]
  if (
    fileMountTargetOf(path) === EFileMountTarget.Home &&
    !isAtlasHome(path) &&
    args.roots.home === null
  ) {
    return [{ path, state: EProjectFileState.SkippedNoHome, reason: 'the sandbox home is unknown' }]
  }
  const roots = rootsOf({ path, roots: args.roots })
  if (roots.length === 0) return [{ path, state: EProjectFileState.SkippedNoRepository }]
  const relativePath = fileMountRelativePathOf(path)
  return roots.map((root): ProjectFileWrite | ProjectFileOutcome => {
    const target = resolve(root, relativePath)
    if (!isInside({ root, target })) {
      return { path, state: EProjectFileState.Failed, reason: 'the path leaves its folder' }
    }
    return {
      path,
      target,
      relativePath,
      contents: args.mount.contents,
      mode,
      repository: fileMountTargetOf(path) === EFileMountTarget.Repository,
      root,
    }
  })
}

const isWrite = (entry: ProjectFileWrite | ProjectFileOutcome): entry is ProjectFileWrite =>
  'target' in entry

const isOutcome = (entry: ProjectFileWrite | ProjectFileOutcome): entry is ProjectFileOutcome =>
  !isWrite(entry)

export const projectFilePlanOf = (args: {
  mounts: readonly ScopedFileMount[]
  roots: ProjectFileRoots
}): ProjectFilePlan => {
  const planned = args.mounts.flatMap((mount) => plannedOf({ mount, roots: args.roots }))
  return {
    writes: planned.filter(isWrite),
    outcomes: planned.filter(isOutcome),
  }
}
