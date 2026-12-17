import { ERepoTracking } from '@dltech/atlas-core'
import { useTestDatabase } from '@dltech/atlas-db/testing'
import { beforeEach, describe, expect, it } from 'bun:test'

import { pollWorkflowRunSubscriptions } from './github-workflow-run-poll'
import { recordWorkflowRunFinished } from './github-workflow-run-webhook'
import { ensureUsers } from './testing/github-seed'
import {
  CI_WORKFLOW,
  REPO,
  firstRunNotice,
  pollArgs,
  readsStub,
  runOf,
  trackingOf,
} from './testing/workflow-run-poll-fixture'
import {
  SESSION,
  USER,
  inboxEvents,
  noticesOf,
  payloadOf,
  rows,
  seedRunRow,
  seedThread,
} from './testing/workflow-run-fixtures'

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
    expect(reads.calls).toEqual(['run:ghu_1:9001', 'jobs:ghu_1:9001'])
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

  it('delivers a selector row from the completed runs of its resolved workflow', async () => {
    await seedThread()
    await seedRunRow({ branch: '#workflow:ci.yml@main', lastRunCreatedAt: new Date(0) })
    const reads = readsStub({ workflowRuns: () => [runOf({ id: 9100 }), runOf()] })

    expect(await pollWorkflowRunSubscriptions(pollArgs({ reads }))).toBe(1)
    expect(reads.calls).toEqual(['workflows:ghu_1:1', 'runs:ghu_1:1:main'])
    expect(await firstRunNotice(SESSION)).toMatchObject({ workflowRunId: 9100 })
  })

  it('delivers the matching run even when newer runs of other workflows exist', async () => {
    await seedThread()
    await seedRunRow({ branch: '#workflow:ci.yml@main', lastRunCreatedAt: new Date(0) })
    const newerOthers = Array.from({ length: 12 }, (_unused, index) =>
      runOf({ id: 9800 + index, name: 'deploy', path: '.github/workflows/deploy.yml' }),
    )
    const reads = readsStub({
      workflows: () => ({
        workflows: [{ id: 2, name: 'Deploy', path: '.github/workflows/deploy.yml' }, CI_WORKFLOW],
        totalCount: 2,
      }),
      workflowRuns: ({ workflowId }) => (workflowId === 1 ? [runOf({ id: 9100 })] : newerOthers),
    })

    expect(await pollWorkflowRunSubscriptions(pollArgs({ reads }))).toBe(1)
    expect(reads.calls).toContain('runs:ghu_1:1:main')
    expect(reads.calls).not.toContain('runs:ghu_1:2:main')
    expect(await firstRunNotice(SESSION)).toMatchObject({ workflowRunId: 9100 })
  })

  it('pages through the workflow list to resolve a workflow on a later page', async () => {
    await seedThread()
    await seedRunRow({ branch: '#workflow:ci.yml@main', lastRunCreatedAt: new Date(0) })
    const reads = readsStub({
      workflows: ({ page }) =>
        page === 1
          ? {
              workflows: [{ id: 3, name: 'Other', path: '.github/workflows/other.yml' }],
              totalCount: 2,
            }
          : { workflows: [CI_WORKFLOW], totalCount: 2 },
      workflowRuns: ({ workflowId }) => (workflowId === 1 ? [runOf({ id: 9100 })] : []),
    })

    expect(await pollWorkflowRunSubscriptions(pollArgs({ reads }))).toBe(1)
    expect(reads.calls).toContain('workflows:ghu_1:2')
    expect(await firstRunNotice(SESSION)).toMatchObject({ workflowRunId: 9100 })
  })

  it('skips a selector row whose workflow the repository does not have', async () => {
    await seedThread()
    await seedRunRow({ branch: '#workflow:missing.yml@main', lastRunCreatedAt: new Date(0) })
    const reads = readsStub({ workflows: () => ({ workflows: [CI_WORKFLOW], totalCount: 1 }) })

    expect(await pollWorkflowRunSubscriptions(pollArgs({ reads }))).toBe(0)
    expect(reads.calls).not.toContain('runs:ghu_1:1:main')
  })

  it('keeps polling the other rows when one of them fails', async () => {
    await seedThread()
    await seedRunRow({ branch: '#run:9001' })
    await seedRunRow({ branch: '#run:9002' })
    const reads = readsStub({
      runOf: ({ runId }) => (runId === 9002 ? new Error('boom') : runOf({ id: runId })),
    })

    expect(await pollWorkflowRunSubscriptions(pollArgs({ reads }))).toBe(1)
    const held = await rows()
    expect(held.map((row) => row.branch)).toEqual(['#run:9002'])
  })
})
