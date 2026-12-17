import { ERepoTracking } from '@dltech/atlas-core'
import { useTestDatabase } from '@dltech/atlas-db/testing'
import { beforeEach, describe, expect, it } from 'bun:test'

import type { GithubLogger } from './github-log'
import type { RepoTracking } from './github-repo-coverage'
import type { WorkflowRunReads } from './github-run-reads'
import type {
  GithubWorkflowRunWebhookJob,
  GithubWorkflowRunWebhookRun,
} from './github-webhook.types'
import { pollWorkflowRunSubscriptions } from './github-workflow-run-poll'
import { recordWorkflowRunFinished } from './github-workflow-run-webhook'
import { ensureUsers } from './testing/github-seed'
import {
  SESSION,
  USER,
  inboxEvents,
  noticesOf,
  payloadOf,
  rows,
  runEventOf,
  seedRunRow,
  seedThread,
} from './testing/workflow-run-fixtures'

const REPO = 'compai/app'
const TOKEN = 'ghu_1'

const quietLogger: GithubLogger = {
  log: () => undefined,
  warn: () => undefined,
  error: () => undefined,
}

const runOf = (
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

type ReadStub = {
  runOf?: (runId: number) => GithubWorkflowRunWebhookRun | Error
  runs?: readonly GithubWorkflowRunWebhookRun[]
  failedJobs?: readonly GithubWorkflowRunWebhookJob[]
}

const readsStub = (args: ReadStub): WorkflowRunReads & { calls: string[] } => {
  const calls: string[] = []
  return {
    calls,
    readRun: async (request) => {
      calls.push(`run:${request.runId}`)
      const answer = args.runOf?.(request.runId) ?? new Error('github is down')
      if (answer instanceof Error) throw answer
      return answer
    },
    readFailedJobs: async (request) => {
      calls.push(`jobs:${request.runId}`)
      return [...(args.failedJobs ?? [])]
    },
    listCompletedRuns: async (request) => {
      calls.push(`list:${request.branch}`)
      if (args.runs === undefined) throw new Error('github is down')
      return [...args.runs]
    },
  }
}

const trackingOf = (tracking: ERepoTracking): RepoTracking => ({ trackingOf: () => tracking })

const pollArgs = (args: {
  reads: WorkflowRunReads
  tracking?: RepoTracking | undefined
  token?: string | undefined
}) => ({
  findToken: async () => ('token' in args ? args.token : TOKEN),
  reads: args.reads,
  tracking: args.tracking ?? trackingOf(ERepoTracking.Polled),
  logger: quietLogger,
})

const firstRunNotice = async (sessionId: string) => {
  const [entry] = await noticesOf(sessionId)
  if (entry === undefined) throw new Error('no run notice')
  return runEventOf(entry)
}

describe('pollWorkflowRunSubscriptions', () => {
  useTestDatabase()

  beforeEach(async () => {
    await ensureUsers(USER)
  })

  it('delivers a completed run-id row of a polled repo exactly once', async () => {
    await seedThread()
    await seedRunRow()
    const reads = readsStub({ runOf: () => runOf() })

    expect(await pollWorkflowRunSubscriptions(pollArgs({ reads }))).toBe(1)
    expect(await firstRunNotice(SESSION)).toMatchObject({
      type: 'run-event',
      repo: REPO,
      workflowRunId: 9001,
      workflow: 'ci',
      branch: 'main',
      conclusion: 'success',
      failedJobs: [],
    })
    expect(await rows()).toEqual([])

    expect(await pollWorkflowRunSubscriptions(pollArgs({ reads }))).toBe(0)
    expect(await noticesOf(SESSION)).toHaveLength(1)
  })

  it('does not deliver the same run again when its webhook arrives after the poll', async () => {
    await seedThread()
    await seedRunRow()
    const reads = readsStub({ runOf: () => runOf() })

    expect(await pollWorkflowRunSubscriptions(pollArgs({ reads }))).toBe(1)
    expect(await recordWorkflowRunFinished({ payload: payloadOf() })).toBe(0)
    expect(await noticesOf(SESSION)).toHaveLength(1)
  })

  it('leaves a run that has not completed for the next sweep', async () => {
    await seedThread()
    await seedRunRow()
    const reads = readsStub({ runOf: () => runOf({ status: 'in_progress', conclusion: null }) })

    expect(await pollWorkflowRunSubscriptions(pollArgs({ reads }))).toBe(0)
    expect(await noticesOf(SESSION)).toHaveLength(0)
    expect(await rows()).toHaveLength(1)
  })

  it('reads the failed jobs of a failed run', async () => {
    await seedThread()
    await seedRunRow()
    const reads = readsStub({
      runOf: () => runOf({ conclusion: 'failure' }),
      failedJobs: [{ name: 'build (18)', conclusion: 'failure' }],
    })

    expect(await pollWorkflowRunSubscriptions(pollArgs({ reads }))).toBe(1)
    expect(await firstRunNotice(SESSION)).toMatchObject({
      conclusion: 'failure',
      failedJobs: ['build (18)'],
    })
    expect(reads.calls).toEqual(['run:9001', 'jobs:9001'])
  })

  it('does not poll a repo the App or a personal hook covers', async () => {
    await seedThread()
    await seedRunRow()
    const reads = readsStub({ runOf: () => runOf() })

    for (const tracking of [ERepoTracking.App, ERepoTracking.User]) {
      expect(
        await pollWorkflowRunSubscriptions(pollArgs({ reads, tracking: trackingOf(tracking) })),
      ).toBe(0)
    }
    expect(reads.calls).toEqual([])
  })

  it('skips a row whose subscribing user has no token', async () => {
    await seedThread()
    await seedRunRow()
    const reads = readsStub({ runOf: () => runOf() })

    expect(await pollWorkflowRunSubscriptions(pollArgs({ reads, token: undefined }))).toBe(0)
    expect(reads.calls).toEqual([])
    expect(await inboxEvents(SESSION)).toHaveLength(0)
  })

  it('delivers a selector row from the completed runs of its branch', async () => {
    await seedThread()
    await seedRunRow({ branch: '#workflow:ci.yml@main', lastRunCreatedAt: new Date(0) })
    const reads = readsStub({ runs: [runOf({ id: 9100 }), runOf()] })

    expect(await pollWorkflowRunSubscriptions(pollArgs({ reads }))).toBe(1)
    expect(reads.calls).toEqual(['list:main'])
    expect(await firstRunNotice(SESSION)).toMatchObject({ workflowRunId: 9100 })
  })

  it('keeps polling the other rows when one of them fails', async () => {
    await seedThread()
    await seedRunRow({ branch: '#run:9001' })
    await seedRunRow({ branch: '#run:9002' })
    const reads = readsStub({
      runOf: (runId) => (runId === 9002 ? new Error('boom') : runOf({ id: runId })),
    })

    expect(await pollWorkflowRunSubscriptions(pollArgs({ reads }))).toBe(1)
    const held = await rows()
    expect(held.map((row) => row.branch)).toEqual(['#run:9002'])
  })
})
