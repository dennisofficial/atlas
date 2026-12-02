import { z } from 'zod'

import { okResultSchema } from './result'

const repoPathSchema = z.string().min(1)

export const gitBranchSchema = z
  .object({
    name: z.string().min(1),
    sha: z.string().min(1),
    pushRemote: z.string().min(1).nullable(),
  })
  .strict()

export const gitWorktreeSchema = z
  .object({
    path: z.string().min(1),
    branch: z.string().min(1).nullable(),
    sha: z.string().min(1),
    detached: z.boolean(),
  })
  .strict()

export const gitRemoteSchema = z
  .object({ name: z.string().min(1), url: z.string().min(1) })
  .strict()

export const branchSetSchema = z
  .object({
    repoPath: z.string().min(1),
    head: z.string().min(1).nullable(),
    defaultBranch: z.string().min(1).nullable().optional(),
    branches: z.array(gitBranchSchema),
    worktrees: z.array(gitWorktreeSchema),
    remotes: z.array(gitRemoteSchema),
    checkouts: z.array(z.string().min(1)),
  })
  .strict()

export const gitRepoScanSchema = z.object({ repos: z.array(z.string().min(1)) }).strict()

export type GitBranch = z.infer<typeof gitBranchSchema>
export type GitWorktree = z.infer<typeof gitWorktreeSchema>
export type GitRemote = z.infer<typeof gitRemoteSchema>
export type BranchSet = z.infer<typeof branchSetSchema>
export type GitRepoScan = z.infer<typeof gitRepoScanSchema>

export const gitWatchOpSchema = z
  .object({ op: z.literal('git.watch'), repoPath: repoPathSchema })
  .strict()

export const gitUnwatchOpSchema = z
  .object({ op: z.literal('git.unwatch'), repoPath: repoPathSchema })
  .strict()

export const gitReadOpSchema = z
  .object({ op: z.literal('git.read'), repoPath: repoPathSchema })
  .strict()

export const gitDiscoverOpSchema = z
  .object({ op: z.literal('git.discover'), root: repoPathSchema })
  .strict()

export const gitCheckpointCreateOpSchema = z
  .object({
    op: z.literal('git.checkpoint.create'),
    repoPath: repoPathSchema,
    ref: z.string().min(1),
    keep: z.number().int().min(1),
  })
  .strict()

export const gitCheckpointListOpSchema = z
  .object({
    op: z.literal('git.checkpoint.list'),
    repoPath: repoPathSchema,
    prefix: z.string().min(1),
  })
  .strict()

export const gitCheckpointRestoreOpSchema = z
  .object({
    op: z.literal('git.checkpoint.restore'),
    repoPath: repoPathSchema,
    ref: z.string().min(1),
    backupRef: z.string().min(1),
    keep: z.number().int().min(1),
  })
  .strict()

export const gitCheckpointCreatedSchema = z.discriminatedUnion('state', [
  z
    .object({
      state: z.literal('created'),
      repoPath: z.string().min(1),
      commit: z.string().min(1),
      pruned: z.array(z.string().min(1)),
    })
    .strict(),
  z.object({ state: z.literal('not-a-repo') }).strict(),
])

export const gitCheckpointListSchema = z.object({ refs: z.array(z.string().min(1)) }).strict()

export const gitCheckpointRestoredSchema = z
  .object({
    repoPath: z.string().min(1),
    backupRef: z.string().min(1),
    backupCommit: z.string().min(1),
    written: z.number().int().min(0),
    removed: z.number().int().min(0),
  })
  .strict()

export type GitCheckpointCreated = z.infer<typeof gitCheckpointCreatedSchema>
export type GitCheckpointList = z.infer<typeof gitCheckpointListSchema>
export type GitCheckpointRestored = z.infer<typeof gitCheckpointRestoredSchema>

export const gitOpSchemas = [
  gitWatchOpSchema,
  gitUnwatchOpSchema,
  gitReadOpSchema,
  gitDiscoverOpSchema,
  gitCheckpointCreateOpSchema,
  gitCheckpointListOpSchema,
  gitCheckpointRestoreOpSchema,
] as const

export const gitResultSchemas = [
  okResultSchema({ op: 'git.watch', value: branchSetSchema }),
  okResultSchema({ op: 'git.unwatch', value: z.null() }),
  okResultSchema({ op: 'git.read', value: branchSetSchema }),
  okResultSchema({ op: 'git.discover', value: gitRepoScanSchema }),
  okResultSchema({ op: 'git.checkpoint.create', value: gitCheckpointCreatedSchema }),
  okResultSchema({ op: 'git.checkpoint.list', value: gitCheckpointListSchema }),
  okResultSchema({ op: 'git.checkpoint.restore', value: gitCheckpointRestoredSchema }),
] as const

export const gitBranchesEventSchema = z
  .object({ type: z.literal('git.branches'), set: branchSetSchema })
  .strict()

export const gitRepoFoundEventSchema = z
  .object({ type: z.literal('git.repo-found'), repoPath: z.string().min(1) })
  .strict()

export const gitEventSchemas = [gitBranchesEventSchema, gitRepoFoundEventSchema] as const

export type GitWatchOp = z.infer<typeof gitWatchOpSchema>
export type GitUnwatchOp = z.infer<typeof gitUnwatchOpSchema>
export type GitReadOp = z.infer<typeof gitReadOpSchema>
export type GitDiscoverOp = z.infer<typeof gitDiscoverOpSchema>
export type GitCheckpointCreateOp = z.infer<typeof gitCheckpointCreateOpSchema>
export type GitCheckpointListOp = z.infer<typeof gitCheckpointListOpSchema>
export type GitCheckpointRestoreOp = z.infer<typeof gitCheckpointRestoreOpSchema>
export type GitBranchesEvent = z.infer<typeof gitBranchesEventSchema>
export type GitRepoFoundEvent = z.infer<typeof gitRepoFoundEventSchema>
