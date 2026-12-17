import { ERepoTracking } from '@dltech/atlas-core'
import { db, type Row } from '@dltech/atlas-db'

import type { GithubLogger } from './github-log'
import type { RepoTracking } from './github-repo-coverage'
import { WORKFLOW_RUN_KIND, runSelectorOf, type RunSelector } from './github-run-selector'
import type { WorkflowRunReads } from './github-run-reads'
import type {
  GithubWorkflowRunWebhookJob,
  GithubWorkflowRunWebhookRun,
} from './github-webhook.types'
import { deliverFinishedRun, runMatchesSelector } from './github-workflow-run-webhook'

const FAILURE_CONCLUSION = 'failure'
const LISTED_RUNS = 10

export type WorkflowRunPollDeps = {
  findToken: (args: { userId: string }) => Promise<string | undefined>
  reads: WorkflowRunReads
  tracking: RepoTracking
  logger: GithubLogger
  now?: Date | undefined
}

const failureText = (failure: unknown): string =>
  failure instanceof Error ? failure.message : String(failure)

const POLL_BATCH = 50

const liveRunRows = async (now: Date): Promise<Row<'GithubSubscription'>[]> =>
  db.orm.public.GithubSubscription.where({ kind: WORKFLOW_RUN_KIND, deliveredRunId: '' })
    .where((subscription) => subscription.threadId.neq(''))
    .where((subscription) => subscription.liveUntil.gt(now))
    .orderBy((subscription) => subscription.liveUntil.asc())
    .limit(POLL_BATCH)
    .all()

type Tokens = (userId: string) => Promise<string | undefined>

const tokenCacheOf = (findToken: WorkflowRunPollDeps['findToken']): Tokens => {
  const held = new Map<string, string | undefined>()
  return async (userId) => {
    if (!held.has(userId)) held.set(userId, await findToken({ userId }))
    return held.get(userId)
  }
}

type Reads = {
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
  runsOf: (args: {
    token: string
    repoFullName: string
    branch: string
  }) => Promise<GithubWorkflowRunWebhookRun[]>
}

const once = <T>(
  held: Map<string, Promise<T>>,
  key: string,
  read: () => Promise<T>,
): Promise<T> => {
  const cached = held.get(key) ?? read()
  held.set(key, cached)
  return cached
}

const readOnceOf = (reads: WorkflowRunReads): Reads => {
  const runs = new Map<string, Promise<GithubWorkflowRunWebhookRun>>()
  const jobs = new Map<string, Promise<GithubWorkflowRunWebhookJob[]>>()
  const lists = new Map<string, Promise<GithubWorkflowRunWebhookRun[]>>()
  return {
    runOf: (args) => once(runs, `${args.repoFullName}#${args.runId}`, () => reads.readRun(args)),
    failedJobsOf: (args) =>
      once(jobs, `${args.repoFullName}#${args.runId}`, () => reads.readFailedJobs(args)),
    runsOf: (args) =>
      once(lists, `${args.repoFullName}#${args.branch}`, () =>
        reads.listCompletedRuns({ ...args, perPage: LISTED_RUNS }),
      ),
  }
}

const withFailedJobs = async (args: {
  reads: Reads
  token: string
  repoFullName: string
  run: GithubWorkflowRunWebhookRun
}): Promise<GithubWorkflowRunWebhookRun> => {
  if (args.run.conclusion !== FAILURE_CONCLUSION) return args.run
  const jobs = await args.reads.failedJobsOf({
    token: args.token,
    repoFullName: args.repoFullName,
    runId: args.run.id,
  })
  return { ...args.run, jobs }
}

const pollRunRow = async (args: {
  row: Row<'GithubSubscription'>
  selector: Extract<RunSelector, { selector: 'run' }>
  token: string
  reads: Reads
}): Promise<number> => {
  const read = await args.reads.runOf({
    token: args.token,
    repoFullName: args.row.repoFullName,
    runId: args.selector.runId,
  })
  if (read.status !== 'completed') return 0
  const run = await withFailedJobs({
    reads: args.reads,
    token: args.token,
    repoFullName: args.row.repoFullName,
    run: read,
  })
  return deliverFinishedRun({ repoFullName: args.row.repoFullName, run })
}

const pollWorkflowRow = async (args: {
  row: Row<'GithubSubscription'>
  selector: Extract<RunSelector, { selector: 'workflow' }>
  token: string
  reads: Reads
}): Promise<number> => {
  const runs = await args.reads.runsOf({
    token: args.token,
    repoFullName: args.row.repoFullName,
    branch: args.selector.branch,
  })
  const matched = runs.find(
    (run) => run.status === 'completed' && runMatchesSelector({ selector: args.selector, run }),
  )
  if (matched === undefined) return 0
  const run = await withFailedJobs({
    reads: args.reads,
    token: args.token,
    repoFullName: args.row.repoFullName,
    run: matched,
  })
  return deliverFinishedRun({ repoFullName: args.row.repoFullName, run })
}

const pollRow = async (args: {
  row: Row<'GithubSubscription'>
  tokens: Tokens
  reads: Reads
}): Promise<number> => {
  const selector = runSelectorOf(args.row.branch)
  if (selector === null) return 0
  const token = await args.tokens(args.row.userId)
  if (token === undefined) return 0
  const shared = { row: args.row, token, reads: args.reads }
  return selector.selector === 'run'
    ? pollRunRow({ ...shared, selector })
    : pollWorkflowRow({ ...shared, selector })
}

export async function pollWorkflowRunSubscriptions(deps: WorkflowRunPollDeps): Promise<number> {
  const rows = await liveRunRows(deps.now ?? new Date())
  const polled = rows.filter(
    (row) => deps.tracking.trackingOf(row.repoFullName) === ERepoTracking.Polled,
  )
  if (polled.length === 0) return 0
  const tokens = tokenCacheOf(deps.findToken)
  const reads = readOnceOf(deps.reads)
  let notified = 0
  for (const row of polled) {
    const outcome = await pollRow({ row, tokens, reads }).catch((failure: unknown) => {
      deps.logger.warn(
        `polling the workflow run for thread ${row.threadId} of ${row.repoFullName} failed: ${failureText(failure)}`,
      )
      return 0
    })
    notified += outcome
  }
  return notified
}
