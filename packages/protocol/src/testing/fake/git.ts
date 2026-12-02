import { prunedRefsOf, refPrefixOf } from '@dltech/atlas-core'

import { defineOp, type DaemonGroupFactory } from '../../engine'
import { CallFailureError, ECallFailure, type BranchSet } from '../../ops'

const emptySetFor = (repoPath: string): BranchSet => ({
  repoPath,
  head: null,
  branches: [],
  worktrees: [],
  remotes: [],
  checkouts: [],
})

export const fakeGitGroup = (): DaemonGroupFactory => {
  const repos = new Map<string, BranchSet>()
  const checkpoints = new Map<string, Map<string, string>>()
  const backups = new Map<string, string>()
  let commits = 0

  const checkpointRefsOf = (repoPath: string): Map<string, string> => {
    const existing = checkpoints.get(repoPath)
    if (existing !== undefined) return existing
    const created = new Map<string, string>()
    checkpoints.set(repoPath, created)
    return created
  }

  return () => ({
    name: 'git',
    ops: [
      defineOp({
        op: 'git.watch',
        run: async ({ op }) => {
          const set = repos.get(op.repoPath) ?? emptySetFor(op.repoPath)
          repos.set(op.repoPath, set)
          return set
        },
      }),
      defineOp({
        op: 'git.unwatch',
        run: async ({ op }) => {
          repos.delete(op.repoPath)
          return null
        },
      }),
      defineOp({
        op: 'git.read',
        run: async ({ op }) => {
          const set = repos.get(op.repoPath)
          if (set === undefined) {
            throw new CallFailureError({
              code: ECallFailure.NotFound,
              message: `not a git repository: ${op.repoPath}`,
            })
          }
          return set
        },
      }),
      defineOp({
        op: 'git.discover',
        run: async () => ({ repos: [] as string[] }),
      }),
      defineOp({
        op: 'git.checkpoint.create',
        run: async ({ op }) => {
          if (!repos.has(op.repoPath)) return { state: 'not-a-repo' as const }
          const refs = checkpointRefsOf(op.repoPath)
          commits += 1
          const commit = `checkpoint-${String(commits)}`
          refs.set(op.ref, commit)
          const prefix = refPrefixOf(op.ref)
          const pruned = prunedRefsOf({ refs: [...refs.keys()], prefix, keep: op.keep })
          for (const ref of pruned) refs.delete(ref)
          return { state: 'created' as const, repoPath: op.repoPath, commit, pruned }
        },
      }),
      defineOp({
        op: 'git.checkpoint.list',
        run: async ({ op }) => {
          const refs = [...(checkpoints.get(op.repoPath)?.keys() ?? [])]
          return { refs: refs.filter((ref) => ref.startsWith(op.prefix)).sort() }
        },
      }),
      defineOp({
        op: 'git.checkpoint.restore',
        run: async ({ op }) => {
          if (checkpoints.get(op.repoPath)?.get(op.ref) === undefined) {
            throw new CallFailureError({
              code: ECallFailure.NotFound,
              message: `no checkpoint ref: ${op.ref}`,
            })
          }
          const kept = backups.get(op.backupRef) ?? `backup-${String(backups.size + 1)}`
          backups.set(op.backupRef, kept)
          return {
            repoPath: op.repoPath,
            backupRef: op.backupRef,
            backupCommit: kept,
            written: 0,
            removed: 0,
          }
        },
      }),
    ],
  })
}
