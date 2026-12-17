import { normalizedPrRepo } from '@dltech/atlas-core'

import { EGithubCallSource } from './github-call-log'
import { githubJsonGet } from './github-user-http'
import type {
  GithubWorkflowRunWebhookJob,
  GithubWorkflowRunWebhookRun,
} from './github-webhook.types'

export type WorkflowRunReads = {
  readRun(args: {
    token: string
    repoFullName: string
    runId: number
  }): Promise<GithubWorkflowRunWebhookRun>
  readFailedJobs(args: {
    token: string
    repoFullName: string
    runId: number
  }): Promise<GithubWorkflowRunWebhookJob[]>
  listCompletedRuns(args: {
    token: string
    repoFullName: string
    branch: string
    perPage: number
  }): Promise<GithubWorkflowRunWebhookRun[]>
}

export class GithubRunReads implements WorkflowRunReads {
  readRun(args: {
    token: string
    repoFullName: string
    runId: number
  }): Promise<GithubWorkflowRunWebhookRun> {
    return githubJsonGet<GithubWorkflowRunWebhookRun>({
      source: EGithubCallSource.PollSweep,
      token: args.token,
      path: `/repos/${normalizedPrRepo(args.repoFullName)}/actions/runs/${args.runId}`,
    })
  }

  async readFailedJobs(args: {
    token: string
    repoFullName: string
    runId: number
  }): Promise<GithubWorkflowRunWebhookJob[]> {
    const page = await githubJsonGet<{ jobs?: GithubWorkflowRunWebhookJob[] }>({
      source: EGithubCallSource.PollSweep,
      token: args.token,
      path: `/repos/${normalizedPrRepo(args.repoFullName)}/actions/runs/${args.runId}/jobs?filter=latest&per_page=100`,
    })
    return (page.jobs ?? []).filter((job) => job.conclusion === 'failure')
  }

  async listCompletedRuns(args: {
    token: string
    repoFullName: string
    branch: string
    perPage: number
  }): Promise<GithubWorkflowRunWebhookRun[]> {
    const page = await githubJsonGet<{ workflow_runs?: GithubWorkflowRunWebhookRun[] }>({
      source: EGithubCallSource.PollSweep,
      token: args.token,
      path: `/repos/${normalizedPrRepo(args.repoFullName)}/actions/runs?branch=${encodeURIComponent(args.branch)}&status=completed&per_page=${args.perPage}`,
    })
    return page.workflow_runs ?? []
  }
}
