import {
  gitBranchSchema,
  githubRepoSummarySchema,
  type GithubRepoSummary,
} from '@dltech/atlas-core'
import { z } from 'zod'

export { githubRepoSummarySchema, type GithubRepoSummary }

export const githubRepoListSchema = z.array(githubRepoSummarySchema)

export const githubBranchListSchema = z.array(gitBranchSchema)

export const PROJECT_COMMIT_CHECKS = ['passing', 'failing', 'pending'] as const
export type ProjectCommitChecks = (typeof PROJECT_COMMIT_CHECKS)[number]

export const projectCommitSchema = z.object({
  sha: z.string(),
  subject: z.string(),
  authors: z.array(z.string()),
  committedAt: z.iso.datetime({ offset: true }),
  verified: z.boolean(),
  checks: z.enum(PROJECT_COMMIT_CHECKS).nullable(),
  url: z.string(),
})
export type ProjectCommit = z.infer<typeof projectCommitSchema>

export const projectRecentCommitsSchema = z.object({
  commits: z.array(projectCommitSchema),
  url: z.string().nullable(),
})
export type ProjectRecentCommits = z.infer<typeof projectRecentCommitsSchema>
