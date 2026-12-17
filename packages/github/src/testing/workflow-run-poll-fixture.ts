import { ERepoTracking } from '@dltech/atlas-core'

import type { GithubLogger } from '../github-log'
import type { RepoTracking } from '../github-repo-coverage'
import type { GithubWorkflow, WorkflowRunReads } from '../github-run-reads'
import type {
  GithubWorkflowRunWebhookJob,
  GithubWorkflowRunWebhookRun,
} from '../github-webhook.types'
import { noticesOf, runEventOf } from './workflow-run-fixtures'

export const REPO = 'compai/app'
export const TOKEN = 'ghu_1'

export const CI_WORKFLOW: GithubWorkflow = { id: 1, name: 'CI', path: '.github/workflows/ci.yml' }

export const quietLogger: GithubLogger = {
  log: () => undefined,
  warn: () => undefined,
  error: () => undefined,
}

export const runOf = (
  overrides: Partial<GithubWorkflowRunWebhookRun> = {},
): GithubWorkflowRunWebhookRun => ({
  id: 9001,
  name: 'ci',
  path: '.github/workflows/ci.yml',
  status: 'completed',
  conclusion: 'success',
  head_branch: 'main',
  head_sha: 'b'.repeat(40),
  html_url: `https://github.com/${REPO}/actions/runs/9001`,
  created_at: null,
  ...overrides,
})

export type ReadStub = {
  runOf?: (args: { token: string; runId: number }) => GithubWorkflowRunWebhookRun | Error
  workflows?: (args: { token: string; page: number }) => {
    workflows: GithubWorkflow[]
    totalCount: number
  }
  workflowRuns?: (args: {
    token: string
    workflowId: number
    branch: string
  }) => readonly GithubWorkflowRunWebhookRun[]
  failedJobs?: readonly GithubWorkflowRunWebhookJob[]
}

export const readsStub = (args: ReadStub): WorkflowRunReads & { calls: string[] } => {
  const calls: string[] = []
  return {
    calls,
    readRun: async (request) => {
      calls.push(`run:${request.token}:${request.runId}`)
      const answer = args.runOf?.(request) ?? new Error('github is down')
      if (answer instanceof Error) throw answer
      return answer
    },
    readFailedJobs: async (request) => {
      calls.push(`jobs:${request.token}:${request.runId}`)
      return [...(args.failedJobs ?? [])]
    },
    listWorkflows: async (request) => {
      calls.push(`workflows:${request.token}:${request.page}`)
      return (args.workflows ?? (() => ({ workflows: [CI_WORKFLOW], totalCount: 1 })))(request)
    },
    listWorkflowRuns: async (request) => {
      calls.push(`runs:${request.token}:${request.workflowId}:${request.branch}`)
      return [...(args.workflowRuns?.(request) ?? [])]
    },
  }
}

export const trackingOf = (tracking: ERepoTracking): RepoTracking => ({
  trackingOf: () => tracking,
})

export const trackingOfRepos = (map: Record<string, ERepoTracking>): RepoTracking => ({
  trackingOf: (repo) => map[repo] ?? ERepoTracking.Polled,
})

export const pollArgs = (args: {
  reads: WorkflowRunReads
  tracking?: RepoTracking | undefined
  token?: string | undefined
  findToken?: ((args: { userId: string }) => Promise<string | undefined>) | undefined
  now?: Date | undefined
}) => ({
  findToken: args.findToken ?? (async () => ('token' in args ? args.token : TOKEN)),
  reads: args.reads,
  tracking: args.tracking ?? trackingOf(ERepoTracking.Polled),
  logger: quietLogger,
  now: args.now,
})

export const firstRunNotice = async (sessionId: string) => {
  const [entry] = await noticesOf(sessionId)
  if (entry === undefined) throw new Error('no run notice')
  return runEventOf(entry)
}
