import { db, type Row } from '@dltech/atlas-db'

import { githubLogOf } from './github-log'
import { repoPattern } from './github-pr-identity'
import { WORKFLOW_RUN_KIND, runSelectorOf, type RunSelector } from './github-run-selector'
import type { WorkflowRunSnapshot } from './github-run-snapshot'
import { postRunNoticeSessions } from './github-run-notice'
import type {
  GithubWorkflowRunWebhookPayload,
  GithubWorkflowRunWebhookRun,
} from './github-webhook.types'

const logger = githubLogOf('GithubWorkflowRunWebhook')

const failureText = (failure: unknown): string =>
  failure instanceof Error ? failure.message : String(failure)

const basenameOf = (path: string): string => path.slice(path.lastIndexOf('/') + 1)

const WORKFLOW_EXTENSION = /\.ya?ml$/i

export const workflowKeyOf = (raw: string | null | undefined): string | null => {
  if (raw === undefined || raw === null) return null
  const base = basenameOf(raw).toLowerCase().replace(WORKFLOW_EXTENSION, '')
  return base.length === 0 ? null : base
}

export function runSnapshotOf(run: GithubWorkflowRunWebhookRun): WorkflowRunSnapshot {
  return {
    id: String(run.id),
    status: run.status ?? '',
    conclusion: run.conclusion ?? null,
    name: run.name ?? '',
    headBranch: run.head_branch ?? '',
    headSha: run.head_sha ?? '',
    url: run.html_url ?? '',
    failedJobs: (run.jobs ?? [])
      .filter((job) => job.conclusion === 'failure')
      .map((job) => job.name),
  }
}

const instantOf = (raw: string | null | undefined): Date | null => {
  if (raw === undefined || raw === null) return null
  const at = new Date(raw)
  return Number.isNaN(at.getTime()) ? null : at
}

const createdAtOf = (run: GithubWorkflowRunWebhookRun): Date | null => instantOf(run.created_at)

const headTimeOf = (run: GithubWorkflowRunWebhookRun): Date | null =>
  instantOf(run.head_commit?.timestamp) ?? createdAtOf(run)

const coversPinnedCommit = (args: {
  selector: Extract<RunSelector, { selector: 'workflow' }>
  run: GithubWorkflowRunWebhookRun
}): boolean => {
  const { selector, run } = args
  if (selector.sha === undefined || selector.committedAt === undefined) return true
  if (run.head_sha === selector.sha) return true
  const headTime = headTimeOf(run)
  return headTime === null || headTime.getTime() >= selector.committedAt.getTime()
}

export function runMatchesSelector(args: {
  selector: RunSelector | null
  run: GithubWorkflowRunWebhookRun
}): boolean {
  const { selector, run } = args
  if (selector === null) return false
  if (selector.selector === 'run') return selector.runId === run.id
  if (run.conclusion === 'cancelled') return false
  if (run.head_branch !== selector.branch) return false
  const wanted = workflowKeyOf(selector.workflow)
  if (wanted === null) return false
  if (![run.name, run.path].some((name) => workflowKeyOf(name) === wanted)) return false
  return coversPinnedCommit({ selector, run })
}

function matchesSubscription(args: {
  row: Row<'GithubSubscription'>
  run: GithubWorkflowRunWebhookRun
}): boolean {
  const { row, run } = args
  const selector = runSelectorOf(row.branch)
  if (!runMatchesSelector({ selector, run })) return false
  if (row.deliveredRunId !== '') return false
  if (selector?.selector !== 'workflow' || selector.sha !== undefined) return true
  const createdAt = createdAtOf(run)
  return createdAt === null || createdAt.getTime() > row.lastRunCreatedAt.getTime()
}

async function subscriptionsFor(args: {
  repoFullName: string
  run: GithubWorkflowRunWebhookRun
}): Promise<Row<'GithubSubscription'>[]> {
  const rows = await db.orm.public.GithubSubscription.where({ kind: WORKFLOW_RUN_KIND })
    .where((subscription) => subscription.repoFullName.ilike(repoPattern(args.repoFullName)))
    .where((subscription) => subscription.threadId.neq(''))
    .where((subscription) => subscription.liveUntil.gt(new Date()))
    .all()
  return rows.filter((row) => matchesSubscription({ row, run: args.run }))
}

function claimRun(args: {
  subscription: Row<'GithubSubscription'>
  run: WorkflowRunSnapshot
}): Promise<number> {
  return db.orm.public.GithubSubscription.where({
    id: args.subscription.id,
    deliveredRunId: '',
  }).updateAndCount({ deliveredRunId: args.run.id })
}

async function notifyOne(args: {
  subscription: Row<'GithubSubscription'>
  run: WorkflowRunSnapshot
}): Promise<boolean> {
  const claimed = await claimRun(args)
  if (claimed === 0) return false
  await db.transaction((tx) =>
    postRunNoticeSessions({ tx, subscription: args.subscription, run: args.run }),
  )
  logger.log(
    `notifying thread ${args.subscription.threadId} of the completed run ${args.run.id} of ${args.subscription.repoFullName}`,
  )
  return true
}

export async function deliverFinishedRun(args: {
  repoFullName: string
  run: GithubWorkflowRunWebhookRun
}): Promise<number> {
  if (args.run.status !== undefined && args.run.status !== 'completed') return 0
  const run = runSnapshotOf(args.run)
  const subscriptions = await subscriptionsFor({ repoFullName: args.repoFullName, run: args.run })
  let notified = 0
  for (const subscription of subscriptions) {
    const outcome = await notifyOne({ subscription, run }).catch((failure: unknown) => {
      logger.warn(
        `notifying thread ${subscription.threadId} for the completed run ${run.id} of ${subscription.repoFullName} failed: ${failureText(failure)}`,
      )
      return false
    })
    if (outcome) notified += 1
  }
  return notified
}

export async function recordWorkflowRunFinished(args: {
  payload: GithubWorkflowRunWebhookPayload
}): Promise<number> {
  if (args.payload.action !== 'completed') return 0
  if (args.payload.workflow_run.status !== 'completed') return 0
  return deliverFinishedRun({
    repoFullName: args.payload.repository.full_name,
    run: args.payload.workflow_run,
  })
}
