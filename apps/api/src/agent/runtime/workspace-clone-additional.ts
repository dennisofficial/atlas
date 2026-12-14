import { dirname, join } from 'node:path'

import {
  EWorkspaceRepoState,
  type FileSystemPort,
  type WorkspaceStepRepo,
} from '@dltech/atlas-core'
import type { WorkspaceConfig } from '../config/agent-host-config'
import { githubCloneUrlOf } from '@dltech/atlas-pods/sandbox/constants'

import { branchFlagsOf, CLONE_TIMEOUT_MS, run } from './workspace-git'
import { repoOfRemoteUrl, type RepoProgress } from './workspace-repos'
import { makeStagingDir, placeStagedClone } from './workspace-staging'
import {
  additionalSentinelOf,
  exists,
  fail,
  report,
  writeSentinel,
  type Deps,
} from './workspace-state'

type AdditionalRepo = WorkspaceConfig['additionalRepos'][number]

const REASON_TAIL_CHARS = 500

export const EARLIER_CLONE_FAILURE = 'not cloned: the clone failed on an earlier start'
export const PRIMARY_CLONE_FAILURE = 'stopped: the primary repo failed to clone'

const additionalRepoDirOf = (args: { launchDirectory: string; repo: string }): string =>
  join(dirname(args.launchDirectory), args.repo.split('/')[1] ?? args.repo)

const reasonOf = (detail: string): string =>
  detail.trim().slice(-REASON_TAIL_CHARS) || 'git clone failed without output'

type CloneArgs = {
  deps: Deps
  credentialFlags: readonly string[]
  launchDirectory: string
  stateDir: string
  progress: RepoProgress
  scrub: (text: string) => string
  primaryFailed: AbortSignal
}

const failRepo = (args: {
  deps: Deps
  progress: RepoProgress
  repo: string
  target: string
  detail: string
}): void => {
  const message = `additional repo ${args.repo} clone failed, so ${args.target} is missing`
  report({ deps: args.deps, message, detail: args.detail })
  fail({ deps: args.deps, message, detail: args.detail })
  args.progress.set({
    repo: args.repo,
    state: EWorkspaceRepoState.Failed,
    reason: reasonOf(args.detail),
  })
}

const cloneOne = async (args: CloneArgs & { entry: AdditionalRepo; signal: AbortSignal }) => {
  const { deps, progress } = args
  const { repo, branch } = args.entry
  const target = additionalRepoDirOf({ launchDirectory: args.launchDirectory, repo })
  const marker = additionalSentinelOf({ stateDir: args.stateDir, repo })
  const failed = (detail: string): void => failRepo({ deps, progress, repo, target, detail })
  try {
    if (await exists({ files: deps.files, path: marker })) {
      progress.set({ repo, state: EWorkspaceRepoState.Done })
      return
    }
    progress.set({ repo, state: EWorkspaceRepoState.Cloning })
    const staging = await makeStagingDir({ deps, parent: dirname(target) })
    if (staging === null) return failed('no staging directory could be created')
    const cloned = await run({
      processes: deps.processes,
      cmd: [
        'git',
        ...args.credentialFlags,
        'clone',
        '--filter=blob:none',
        ...branchFlagsOf(branch ?? null),
        '--',
        githubCloneUrlOf(repo),
        '.',
      ],
      cwd: staging,
      timeoutMs: CLONE_TIMEOUT_MS,
      signal: args.signal,
    })
    if (!cloned.ok) {
      await deps.files.removeFile({ path: staging }).catch(() => undefined)
      if (args.primaryFailed.aborted) {
        progress.set({ repo, state: EWorkspaceRepoState.Failed, reason: PRIMARY_CLONE_FAILURE })
        return
      }
      return failed(args.scrub(cloned.output))
    }
    if (!(await placeStagedClone({ files: deps.files, staging, target }))) {
      return failed(`the clone could not be moved to ${target}`)
    }
    const marked = await writeSentinel({
      deps,
      path: marker,
      message: `additional repo ${repo} marker write failed`,
    })
    progress.set({
      repo,
      state: marked ? EWorkspaceRepoState.Done : EWorkspaceRepoState.Failed,
      ...(marked ? {} : { reason: 'its clone marker could not be written' }),
    })
  } catch (error) {
    failed(args.scrub(String(error)))
  }
}

export const cloneAdditionalRepos = async (
  args: CloneArgs & { repos: WorkspaceConfig['additionalRepos'] },
): Promise<void> => {
  const signal =
    args.deps.signal === undefined
      ? args.primaryFailed
      : AbortSignal.any([args.deps.signal, args.primaryFailed])
  await Promise.all(args.repos.map((entry) => cloneOne({ ...args, entry, signal })))
}

export const replayedReposOf = async (args: {
  files: FileSystemPort
  workspace: WorkspaceConfig
  launchDirectory: string
}): Promise<WorkspaceStepRepo[]> => {
  const { workspace } = args
  const primary =
    workspace.remoteUrl === null
      ? []
      : [{ repo: repoOfRemoteUrl(workspace.remoteUrl), state: EWorkspaceRepoState.Done }]
  const additional = await Promise.all(
    workspace.additionalRepos.map(async ({ repo }): Promise<WorkspaceStepRepo> => {
      const path = additionalRepoDirOf({ launchDirectory: args.launchDirectory, repo })
      return (await exists({ files: args.files, path }))
        ? { repo, state: EWorkspaceRepoState.Done }
        : { repo, state: EWorkspaceRepoState.Failed, reason: EARLIER_CLONE_FAILURE }
    }),
  )
  return [...primary, ...additional]
}
