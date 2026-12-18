import { credentialFingerprint } from './github-request-budget'
import type { GithubWorkflow, WorkflowRunReads } from './github-run-reads'
import type {
  GithubWorkflowRunWebhookJob,
  GithubWorkflowRunWebhookRun,
} from './github-webhook.types'

const MAX_WORKFLOW_PAGES = 20
const LISTED_RUNS = 10

export type Reads = {
  runOf: (args: {
    token: string
    repoFullName: string
    runId: number
  }) => Promise<GithubWorkflowRunWebhookRun>
  failedJobsOf: (args: {
    token: string
    repoFullName: string
    runId: number
  }) => Promise<GithubWorkflowRunWebhookJob[]>
  workflowsOf: (args: { token: string; repoFullName: string }) => Promise<readonly GithubWorkflow[]>
  runsOf: (args: {
    token: string
    repoFullName: string
    workflowId: number
    branch: string
  }) => Promise<GithubWorkflowRunWebhookRun[]>
}

const once = <T>(args: {
  held: Map<string, Promise<T>>
  key: string
  read: () => Promise<T>
}): Promise<T> => {
  const cached = args.held.get(args.key)
  if (cached !== undefined) return cached
  const fresh = args.read().catch((failure: unknown) => {
    args.held.delete(args.key)
    throw failure
  })
  args.held.set(args.key, fresh)
  return fresh
}

const readWorkflows = async (args: {
  source: WorkflowRunReads
  token: string
  repoFullName: string
}): Promise<readonly GithubWorkflow[]> => {
  const held: GithubWorkflow[] = []
  for (let page = 1; page <= MAX_WORKFLOW_PAGES; page += 1) {
    const answer = await args.source.listWorkflows({
      token: args.token,
      repoFullName: args.repoFullName,
      page,
    })
    held.push(...answer.workflows)
    if (answer.workflows.length === 0 || held.length >= answer.totalCount) break
  }
  return held
}

export const readOnceOf = (source: WorkflowRunReads): Reads => {
  const runs = new Map<string, Promise<GithubWorkflowRunWebhookRun>>()
  const jobs = new Map<string, Promise<GithubWorkflowRunWebhookJob[]>>()
  const workflows = new Map<string, Promise<readonly GithubWorkflow[]>>()
  const lists = new Map<string, Promise<GithubWorkflowRunWebhookRun[]>>()
  const keyOf = (args: { token: string; repoFullName: string }): string =>
    `${credentialFingerprint(args.token)}#${args.repoFullName}`
  return {
    runOf: (args) =>
      once({
        held: runs,
        key: `${keyOf(args)}#${args.runId}`,
        read: () => source.readRun(args),
      }),
    failedJobsOf: (args) =>
      once({
        held: jobs,
        key: `${keyOf(args)}#${args.runId}`,
        read: () => source.readFailedJobs(args),
      }),
    workflowsOf: (args) =>
      once({
        held: workflows,
        key: `${keyOf(args)}#workflows`,
        read: () => readWorkflows({ source, token: args.token, repoFullName: args.repoFullName }),
      }),
    runsOf: (args) =>
      once({
        held: lists,
        key: `${keyOf(args)}#${args.workflowId}#${args.branch}`,
        read: () => source.listWorkflowRuns({ ...args, perPage: LISTED_RUNS }),
      }),
  }
}
