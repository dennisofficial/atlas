import { ERepoTracking } from '@dltech/atlas-core'
import { db, type Row } from '@dltech/atlas-db'

import type { GithubLogger } from './github-log'
import type { RepoTracking } from './github-repo-coverage'
import { credentialFingerprint, isGithubBudgetParked } from './github-request-budget'
import { WORKFLOW_RUN_KIND, runSelectorOf, type RunSelector } from './github-run-selector'
import type { GithubWorkflow, WorkflowRunReads } from './github-run-reads'
import type { GithubWorkflowRunWebhookRun } from './github-webhook.types'
import { readOnceOf, type Reads } from './github-workflow-run-poll-reads'
import {
  deliverFinishedRun,
  runMatchesSelector,
  workflowKeyOf,
} from './github-workflow-run-webhook'

const FAILURE_CONCLUSION = 'failure'
const POLL_BATCH = 50
const SWEEP_MS = 60_000

export type WorkflowRunPollDeps = {
  findToken: (args: { userId: string }) => Promise<string | undefined>
  reads: WorkflowRunReads
  tracking: RepoTracking
  logger: GithubLogger
  now?: Date | undefined
}

const failureText = (failure: unknown): string =>
  failure instanceof Error ? failure.message : String(failure)

const liveRunRows = async (now: Date): Promise<Row<'GithubSubscription'>[]> => {
  const held = db.orm.public.GithubSubscription.where({
    kind: WORKFLOW_RUN_KIND,
    deliveredRunId: '',
  })
    .where((subscription) => subscription.threadId.neq(''))
    .where((subscription) => subscription.liveUntil.gt(now))
    .orderBy((subscription) => subscription.id.asc())
  return await held.all()
}

const sweepIndex = (now: Date): number => Math.floor(now.getTime() / SWEEP_MS)

const rotate = <T>(args: { items: readonly T[]; start: number; count: number }): T[] => {
  const { items, count } = args
  if (items.length <= count) return [...items]
  const from = ((args.start % items.length) + items.length) % items.length
  const picked: T[] = []
  for (let offset = 0; offset < count; offset += 1) {
    const item = items[(from + offset) % items.length]
    if (item !== undefined) picked.push(item)
  }
  return picked
}

type Tokens = (userId: string) => Promise<string | undefined>

const tokenCacheOf = (findToken: WorkflowRunPollDeps['findToken']): Tokens => {
  const held = new Map<string, string | undefined>()
  return async (userId) => {
    if (!held.has(userId)) held.set(userId, await findToken({ userId }))
    return held.get(userId)
  }
}

const workflowIdOf = (args: {
  workflows: readonly GithubWorkflow[]
  workflow: string
}): number | null => {
  const wanted = workflowKeyOf(args.workflow)
  if (wanted === null) return null
  const matched = args.workflows.find(
    (workflow) =>
      workflowKeyOf(workflow.name) === wanted || workflowKeyOf(workflow.path) === wanted,
  )
  return matched?.id ?? null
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
  warnUnresolved: (key: string) => void
}): Promise<number> => {
  const workflows = await args.reads.workflowsOf({
    token: args.token,
    repoFullName: args.row.repoFullName,
  })
  const workflowId = workflowIdOf({ workflows, workflow: args.selector.workflow })
  if (workflowId === null) {
    args.warnUnresolved(`${args.row.repoFullName}#${args.selector.workflow}`)
    return 0
  }
  const runs = await args.reads.runsOf({
    token: args.token,
    repoFullName: args.row.repoFullName,
    workflowId,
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
  token: string
  reads: Reads
  warnUnresolved: (key: string) => void
}): Promise<number> => {
  const selector = runSelectorOf(args.row.branch)
  if (selector === null) return 0
  const shared = {
    row: args.row,
    token: args.token,
    reads: args.reads,
    warnUnresolved: args.warnUnresolved,
  }
  return selector.selector === 'run'
    ? pollRunRow({ row: args.row, selector, token: args.token, reads: args.reads })
    : pollWorkflowRow({ ...shared, selector })
}

export async function pollWorkflowRunSubscriptions(deps: WorkflowRunPollDeps): Promise<number> {
  const now = deps.now ?? new Date()
  const rows = await liveRunRows(now)
  const polled = rows.filter(
    (row) => deps.tracking.trackingOf(row.repoFullName) === ERepoTracking.Polled,
  )
  if (polled.length === 0) return 0
  const batch = rotate({ items: polled, start: sweepIndex(now), count: POLL_BATCH })
  const tokens = tokenCacheOf(deps.findToken)
  const reads = readOnceOf(deps.reads)
  const warned = new Set<string>()
  const warnUnresolved = (key: string): void => {
    if (warned.has(key)) return
    warned.add(key)
    deps.logger.warn(`cannot resolve the workflow ${key}; skipping its polled rows this sweep`)
  }
  let notified = 0
  const parked = new Set<string>()
  for (const row of batch) {
    let credential: string | undefined
    try {
      const token = await tokens(row.userId)
      if (token === undefined) continue
      credential = credentialFingerprint(token)
      if (parked.has(credential)) continue
      notified += await pollRow({ row, token, reads, warnUnresolved })
    } catch (failure) {
      if (isGithubBudgetParked(failure) && credential !== undefined) {
        parked.add(credential)
        deps.logger.warn(
          `GitHub budget refused the workflow-run poll; pausing this credential for the rest of the sweep: ${failureText(failure)}`,
        )
        continue
      }
      deps.logger.warn(
        `polling the workflow run for thread ${row.threadId} of ${row.repoFullName} failed: ${failureText(failure)}`,
      )
    }
  }
  return notified
}
