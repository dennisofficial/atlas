import { ControlPlane } from '@dltech/atlas-control'
import { PostgresControlStore } from '@dltech/atlas-control/postgres'
import { createRecordEventSchema, INBOX_KIND_EVENT, inboxEventOf } from '@dltech/atlas-core'
import { db } from '@dltech/atlas-db'

import type { GithubWorkflowRunWebhookPayload } from '../github-webhook.types'
import { seedSubscription } from './github-seed'

export const USER = 'usr-1'
export const PINNED_SHA = 'a'.repeat(40)
export const OTHER_SHA = 'b'.repeat(40)
export const COMMITTED_AT = new Date('2026-11-30T10:00:00.000Z')
export const BEFORE = new Date(COMMITTED_AT.getTime() - 60_000).toISOString()
export const AFTER = new Date(COMMITTED_AT.getTime() + 60_000).toISOString()
export const PINNED_BRANCH = `#workflow:ci@main@${PINNED_SHA}@${COMMITTED_AT.getTime()}`
export const SESSION = 'ses_v2_run'
export const THREAD = 'thr_v2_run'

export const controlPlane = () =>
  new ControlPlane({
    store: new PostgresControlStore(db),
    eventSchema: createRecordEventSchema({ pluginBodies: [] }),
  })

export const seedThread = async () => {
  await controlPlane().createSession({
    sessionId: SESSION,
    userId: USER,
    projectId: 'prj_1',
    mainThreadId: THREAD,
  })
}

export const inboxEvents = async (sessionId: string) => {
  const entries = await db.orm.public.InboxEntry.where({ sessionId }).all()
  return entries.map((entry) => ({ kind: entry.kind, read: inboxEventOf(entry.payload) }))
}

export const noticesOf = async (sessionId: string) =>
  (await inboxEvents(sessionId)).filter((entry) => entry.kind === INBOX_KIND_EVENT)

export const runEventOf = (entry: Awaited<ReturnType<typeof inboxEvents>>[number]) => {
  if (!entry.read.ok) throw new Error(entry.read.reason)
  if (entry.read.event.type !== 'run-event') throw new Error(`expected a run-event`)
  return entry.read.event
}

export const payloadOf = (
  overrides: {
    action?: string
    runId?: number
    name?: string
    path?: string
    branch?: string
    status?: string
    repo?: string
    createdAt?: string
    conclusion?: string
    headSha?: string
    headTime?: string
  } = {},
): GithubWorkflowRunWebhookPayload => {
  const repo = overrides.repo ?? 'compai/app'
  const runId = overrides.runId ?? 9001
  return {
    action: overrides.action ?? 'completed',
    workflow_run: {
      id: runId,
      name: overrides.name ?? 'ci',
      path: overrides.path ?? '.github/workflows/ci.yml',
      status: overrides.status ?? 'completed',
      conclusion: overrides.conclusion ?? 'success',
      head_branch: overrides.branch ?? 'main',
      head_sha: overrides.headSha ?? OTHER_SHA,
      head_commit: overrides.headTime === undefined ? null : { timestamp: overrides.headTime },
      html_url: `https://github.com/${repo}/actions/runs/${runId}`,
      created_at: overrides.createdAt ?? null,
    },
    repository: { full_name: repo },
  }
}

export const seedRunRow = (overrides: Parameters<typeof seedSubscription>[0] = {}) =>
  seedSubscription({
    userId: USER,
    branch: '#run:9001',
    prNumber: null,
    kind: 'workflow-run',
    deliveredRunId: '',
    threadId: THREAD,
    ...overrides,
  })

export const rows = () => db.orm.public.GithubSubscription.all()
