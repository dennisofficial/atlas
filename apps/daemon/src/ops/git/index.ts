import type { FSWatcher } from 'node:fs'
import { sep } from 'node:path'

import type { BranchSet } from '@dltech/atlas-protocol'
import { type DaemonGroupFactory, type GroupContext, defineOp } from '@dltech/atlas-protocol/engine'
import { z } from 'zod'

import { carryOf } from '../carry'
import type { DaemonOpsDeps } from '../deps'
import {
  REF_FORMAT,
  REMOTE_URL_PATTERN,
  branchSetsEqual,
  parseBranches,
  parseCheckouts,
  parseDefaultBranch,
  parseHead,
  parseRemotes,
  parseWorktrees,
  watchPathOf,
} from './branch-set'
import { createCheckpoint, listCheckpoints, restoreCheckpoint } from './checkpoint'
import { RepoDiscovery } from './discover'
import { commonGitDirOf, runGit, runGitOrEmpty } from './git'
import { readReflogs } from './reflogs'
import { guardedWatch } from '../watch/tree'

const DEBOUNCE_MS = 500

const carriedSchema = z.object({ repos: z.array(z.string()), roots: z.array(z.string()) })

type WatchedRepo = {
  repoPath: string
  gitDir: string
  watchers: FSWatcher[]
  lastPublished: BranchSet
  timer: ReturnType<typeof setTimeout> | null
  refreshing: boolean
  pending: boolean
  stopped: boolean
}

const emptySetFor = (repoPath: string): BranchSet => ({
  repoPath,
  head: null,
  defaultBranch: null,
  branches: [],
  worktrees: [],
  remotes: [],
  checkouts: [],
})

const readBranchSet = async (args: {
  deps: DaemonOpsDeps
  repoPath: string
}): Promise<BranchSet> => {
  const gitDir = await commonGitDirOf({ deps: args.deps, repoPath: args.repoPath })
  const [refs, head, defaultBranch, worktreeList, remoteConfig, reflogTexts] = await Promise.all([
    runGit({
      deps: args.deps,
      repoPath: args.repoPath,
      argv: ['for-each-ref', REF_FORMAT, 'refs/heads'],
    }),
    runGit({ deps: args.deps, repoPath: args.repoPath, argv: ['branch', '--show-current'] }),
    runGitOrEmpty({
      deps: args.deps,
      repoPath: args.repoPath,
      argv: ['symbolic-ref', '--quiet', '--short', 'refs/remotes/origin/HEAD'],
    }),
    runGit({ deps: args.deps, repoPath: args.repoPath, argv: ['worktree', 'list', '--porcelain'] }),
    runGitOrEmpty({
      deps: args.deps,
      repoPath: args.repoPath,
      argv: ['config', '--get-regexp', REMOTE_URL_PATTERN],
    }),
    readReflogs({ gitDir }),
  ])
  return {
    repoPath: args.repoPath,
    head: parseHead(head),
    defaultBranch: parseDefaultBranch(defaultBranch),
    branches: [...parseBranches(refs)],
    worktrees: [...parseWorktrees({ text: worktreeList, repoPath: args.repoPath })],
    remotes: [...parseRemotes(remoteConfig)],
    checkouts: [...parseCheckouts(reflogTexts)],
  }
}

const targetsOf = (gitDir: string): readonly string[] => [gitDir, `${gitDir}${sep}refs${sep}heads`]

export const gitGroup =
  (deps: DaemonOpsDeps): DaemonGroupFactory =>
  (ctx: GroupContext) => {
    const watched = new Map<string, WatchedRepo>()
    const discoveries = new Map<string, RepoDiscovery>()
    const arming = new Map<string, Promise<BranchSet>>()
    const carry = carryOf({ deps, name: 'git', schema: carriedSchema })

    const keep = (): void =>
      carry.write({ repos: [...watched.keys()], roots: [...discoveries.keys()] })

    const publishChanged = (repo: WatchedRepo, set: BranchSet): void => {
      if (branchSetsEqual({ a: set, b: repo.lastPublished })) return
      repo.lastPublished = set
      ctx.publish({ type: 'git.branches', set })
    }

    const refresh = async (repo: WatchedRepo): Promise<void> => {
      if (repo.refreshing) {
        repo.pending = true
        return
      }
      repo.refreshing = true
      try {
        do {
          repo.pending = false
          const set = await readBranchSet({ deps, repoPath: repo.repoPath })
          if (!repo.stopped) publishChanged(repo, set)
        } while (repo.pending && !repo.stopped)
      } catch {
        repo.pending = false
      } finally {
        repo.refreshing = false
      }
    }

    const scheduleRefresh = (repo: WatchedRepo): void => {
      if (repo.timer !== null) clearTimeout(repo.timer)
      repo.timer = setTimeout(() => {
        repo.timer = null
        void refresh(repo)
      }, DEBOUNCE_MS)
    }

    const onFsEvent = (repo: WatchedRepo, filename: string): void => {
      if (repo.stopped) return
      if (watchPathOf({ gitDir: repo.gitDir, filename }) !== null) scheduleRefresh(repo)
    }

    const watchTarget = (repo: WatchedRepo, target: string): FSWatcher | null => {
      return guardedWatch({
        path: target,
        recursive: true,
        onEvent: (filename) => {
          const name =
            filename === null || filename === ''
              ? ''
              : target === repo.gitDir
                ? `${repo.gitDir}${sep}${filename}`
                : filename
          onFsEvent(repo, name)
        },
        onError: () => scheduleRefresh(repo),
      })
    }

    const unwatchRepo = (repo: WatchedRepo): void => {
      repo.stopped = true
      if (repo.timer !== null) clearTimeout(repo.timer)
      repo.timer = null
      for (const watcher of repo.watchers) watcher.close()
      repo.watchers = []
    }

    const armRepo = async (repoPath: string): Promise<BranchSet> => {
      const gitDir = await commonGitDirOf({ deps, repoPath })
      const existing = watched.get(repoPath)
      if (existing !== undefined) return existing.lastPublished
      const repo: WatchedRepo = {
        repoPath,
        gitDir,
        watchers: [],
        lastPublished: emptySetFor(repoPath),
        timer: null,
        refreshing: false,
        pending: false,
        stopped: false,
      }
      const set = await readBranchSet({ deps, repoPath })
      repo.lastPublished = set
      for (const target of targetsOf(gitDir)) {
        const watcher = watchTarget(repo, target)
        if (watcher !== null) repo.watchers.push(watcher)
      }
      watched.set(repoPath, repo)
      return set
    }

    const watchRepo = (repoPath: string): Promise<BranchSet> => {
      const underway = arming.get(repoPath)
      if (underway !== undefined) return underway
      const armed = armRepo(repoPath).finally(() => arming.delete(repoPath))
      arming.set(repoPath, armed)
      return armed
    }

    const discover = async (root: string): Promise<{ repos: string[] }> => {
      discoveries.get(root)?.stop()
      const discovery = new RepoDiscovery({
        root,
        onFound: (repoPath) => ctx.publish({ type: 'git.repo-found', repoPath }),
      })
      discoveries.set(root, discovery)
      return { repos: [...(await discovery.start())] }
    }

    const restore = async (): Promise<readonly string[]> => {
      const carried = carry.read()
      if (carried === undefined) return []
      const repos = carried.repos.map(async (repoPath) => {
        ctx.publish({ type: 'git.branches', set: await watchRepo(repoPath) })
      })
      const found = carried.roots.map(async (root) => (await discover(root)).repos)
      await Promise.allSettled(repos)
      const settled = await Promise.allSettled(found)
      return settled.flatMap((one) => (one.status === 'fulfilled' ? one.value : []))
    }
    const restored = restore()
    let unannounced = true

    const announce = async (): Promise<void> => {
      const first = unannounced
      unannounced = false
      const found = await restored
      for (const repo of watched.values()) {
        ctx.publish({ type: 'git.branches', set: repo.lastPublished })
      }
      if (!first) return
      for (const repoPath of found) ctx.publish({ type: 'git.repo-found', repoPath })
    }

    return {
      name: 'git',
      ops: [
        defineOp({
          op: 'git.watch',
          run: async ({ op }) => {
            const set = await watchRepo(op.repoPath)
            keep()
            return set
          },
        }),
        defineOp({
          op: 'git.unwatch',
          run: async ({ op }) => {
            await arming.get(op.repoPath)?.catch(() => undefined)
            const repo = watched.get(op.repoPath)
            if (repo !== undefined) {
              unwatchRepo(repo)
              watched.delete(op.repoPath)
              keep()
            }
            return null
          },
        }),
        defineOp({
          op: 'git.read',
          run: async ({ op }) => await readBranchSet({ deps, repoPath: op.repoPath }),
        }),
        defineOp({
          op: 'git.discover',
          run: async ({ op }) => {
            const found = await discover(op.root)
            keep()
            return found
          },
        }),
        defineOp({
          op: 'git.checkpoint.create',
          run: async ({ op }) => await createCheckpoint({ deps, op }),
        }),
        defineOp({
          op: 'git.checkpoint.list',
          run: async ({ op }) => await listCheckpoints({ deps, op }),
        }),
        defineOp({
          op: 'git.checkpoint.restore',
          run: async ({ op }) => await restoreCheckpoint({ deps, op }),
        }),
      ],
      onConnect: () => void announce(),
      stop: async () => {
        for (const repo of watched.values()) unwatchRepo(repo)
        watched.clear()
        for (const discovery of discoveries.values()) discovery.stop()
        discoveries.clear()
      },
    }
  }
