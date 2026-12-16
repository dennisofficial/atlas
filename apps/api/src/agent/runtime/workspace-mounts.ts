import { EProcessOutcome, outcomeOf, type ProcessPort } from '@dltech/atlas-core'
import { SANDBOX_HOME_PATH } from '@dltech/atlas-pods/sandbox/constants'

import {
  EFileMountTarget,
  EProjectFileState,
  fileMountTargetOf,
  type ProjectFileOutcome,
  type ScopedFileMount,
} from './project-files'
import { writeProjectFiles } from './project-file-writer'
import type { Deps } from './workspace-state'

const WORKTREE_MARKER = 'worktree '
const EXCLUDED_MARKERS = ['bare', 'prunable']

const sandboxHomeOf = async (args: { processes: ProcessPort }): Promise<string | null> => {
  const handle = args.processes.spawn({ cmd: ['sh', '-c', 'printf %s "$HOME"'], cwd: '/' })
  const [outcome, home] = await Promise.all([
    outcomeOf(handle),
    new Response(handle.stdout).text(),
    new Response(handle.stderr).text(),
  ])
  const path = home.trim()
  return outcome.kind === EProcessOutcome.Exited && outcome.code === 0 && path !== '' ? path : null
}

const isExcluded = (line: string): boolean =>
  EXCLUDED_MARKERS.some((marker) => line === marker || line.startsWith(`${marker} `))

export const parseCheckouts = (args: { output: string }): readonly string[] => {
  const checkouts: { path: string; excluded: boolean }[] = []
  for (const raw of args.output.split('\n')) {
    const line = raw.replace(/\r$/, '')
    if (line.startsWith(WORKTREE_MARKER)) {
      const path = line.slice(WORKTREE_MARKER.length).trim()
      if (path !== '') checkouts.push({ path, excluded: false })
      continue
    }
    const current = checkouts[checkouts.length - 1]
    if (current !== undefined && isExcluded(line)) current.excluded = true
  }
  return checkouts.filter((checkout) => !checkout.excluded).map((checkout) => checkout.path)
}

export const checkoutsOf = async (args: {
  processes: ProcessPort
  launchDirectory: string
  signal?: AbortSignal | undefined
}): Promise<readonly string[]> => {
  const handle = args.processes.spawn({
    cmd: ['git', 'worktree', 'list', '--porcelain'],
    cwd: args.launchDirectory,
  })
  args.signal?.addEventListener('abort', () => handle.terminate(), { once: true })
  const [outcome, stdout] = await Promise.all([
    outcomeOf(handle),
    new Response(handle.stdout).text(),
    new Response(handle.stderr).text(),
  ])
  if (outcome.kind !== EProcessOutcome.Exited || outcome.code !== 0) return [args.launchDirectory]
  const listed = parseCheckouts({ output: stdout })
  if (listed.length === 0) return [args.launchDirectory]
  return [args.launchDirectory, ...listed.filter((path) => path !== args.launchDirectory)]
}

const reportOf = (args: { deps: Deps; outcomes: readonly ProjectFileOutcome[] }): void => {
  for (const outcome of args.outcomes) {
    if (outcome.state === EProjectFileState.Written) continue
    args.deps.log?.warn({
      source: 'runtime.workspace-setup',
      message: `project file mount ${outcome.path} ended as ${outcome.state}`,
    })
  }
}

const reportWorktrees = (args: { deps: Deps; outcomes: readonly ProjectFileOutcome[] }): void => {
  for (const outcome of args.outcomes) {
    if (
      outcome.state === EProjectFileState.Written ||
      outcome.state === EProjectFileState.WrittenLocallyExcluded
    ) {
      continue
    }
    args.deps.log?.warn({
      source: 'runtime.workspace-setup',
      message: `project file mount ${outcome.path} in another checkout ended as ${outcome.state}`,
    })
  }
}

const repositoryMountsOf = (mounts: readonly ScopedFileMount[]): readonly ScopedFileMount[] =>
  mounts.filter((mount) => fileMountTargetOf(mount.path) === EFileMountTarget.Repository)

export const mountCheckoutFiles = async (args: {
  deps: Deps
  mounts: readonly ScopedFileMount[]
  directory: string
}): Promise<void> => {
  const mounts = repositoryMountsOf(args.mounts)
  if (mounts.length === 0) return
  const outcomes = await writeProjectFiles({
    mounts,
    files: args.deps.files,
    processes: args.deps.processes,
    roots: { repositoryDirs: [args.directory], home: null, atlasHome: SANDBOX_HOME_PATH },
    ...(args.deps.signal === undefined ? {} : { signal: args.deps.signal }),
  })
  reportWorktrees({ deps: args.deps, outcomes })
}

export const mountProjectFiles = async (args: {
  deps: Deps
  mounts: readonly ScopedFileMount[]
  launchDirectory: string
  onMounted?: ((outcomes: readonly ProjectFileOutcome[]) => void) | undefined
}): Promise<void> => {
  if (args.mounts.length === 0) {
    args.onMounted?.([])
    return
  }
  const { deps } = args
  const worktreeMounts = repositoryMountsOf(args.mounts)
  const [checkouts, home] = await Promise.all([
    worktreeMounts.length === 0
      ? [args.launchDirectory]
      : checkoutsOf({
          processes: deps.processes,
          launchDirectory: args.launchDirectory,
          ...(deps.signal === undefined ? {} : { signal: deps.signal }),
        }),
    sandboxHomeOf({ processes: deps.processes }),
  ])
  const [main, ...worktrees] = checkouts
  const outcomes = await writeProjectFiles({
    mounts: args.mounts,
    files: deps.files,
    processes: deps.processes,
    roots: { repositoryDirs: main === undefined ? [] : [main], home, atlasHome: SANDBOX_HOME_PATH },
    ...(deps.signal === undefined ? {} : { signal: deps.signal }),
  })
  reportOf({ deps, outcomes })
  if (worktrees.length > 0) {
    const written = await writeProjectFiles({
      mounts: worktreeMounts,
      files: deps.files,
      processes: deps.processes,
      roots: { repositoryDirs: worktrees, home, atlasHome: SANDBOX_HOME_PATH },
      ...(deps.signal === undefined ? {} : { signal: deps.signal }),
    })
    reportWorktrees({ deps, outcomes: written })
  }
  args.onMounted?.(outcomes)
}
