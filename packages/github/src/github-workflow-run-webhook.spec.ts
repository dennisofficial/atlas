import { useTestDatabase } from '@dltech/atlas-db/testing'
import {
  ESubscriptionActor,
  ESubscriptionEnd,
  INBOX_KIND_EVENT,
  INBOX_KIND_RECORD,
} from '@dltech/atlas-core'
import { beforeEach, describe, expect, it } from 'bun:test'

import { ensureUsers } from './testing/github-seed'
import {
  USER,
  PINNED_SHA,
  COMMITTED_AT,
  PINNED_BRANCH,
  SESSION,
  THREAD,
  controlPlane,
  seedThread,
  inboxEvents,
  noticesOf,
  runEventOf,
  payloadOf,
  seedRunRow,
  rows,
} from './testing/workflow-run-fixtures'
import { recordWorkflowRunFinished } from './github-workflow-run-webhook'

describe('recordWorkflowRunFinished', () => {
  useTestDatabase()

  beforeEach(async () => {
    await ensureUsers(USER)
  })

  it('posts the run notice once for a run selector, and a second delivery writes nothing', async () => {
    await seedThread()
    await seedRunRow()

    expect(await recordWorkflowRunFinished({ payload: payloadOf() })).toBe(1)
    expect(await recordWorkflowRunFinished({ payload: payloadOf() })).toBe(0)

    const [entry] = await inboxEvents(SESSION)
    if (entry === undefined) throw new Error('no inbox entry')
    expect(entry.kind).toBe(INBOX_KIND_EVENT)
    expect(runEventOf(entry)).toMatchObject({
      type: 'run-event',
      repo: 'compai/app',
      workflowRunId: 9001,
      workflow: 'ci',
      branch: 'main',
      url: 'https://github.com/compai/app/actions/runs/9001',
      status: 'completed',
      conclusion: 'success',
      failedJobs: [],
    })
    expect(await rows()).toEqual([])
  })

  it('records that the one-shot run subscription ended, and only once', async () => {
    await seedThread()
    const held = await seedRunRow()

    expect(await recordWorkflowRunFinished({ payload: payloadOf() })).toBe(1)
    expect(await recordWorkflowRunFinished({ payload: payloadOf() })).toBe(0)

    const entries = await inboxEvents(SESSION)
    const ended = entries.flatMap((entry) =>
      entry.kind === INBOX_KIND_RECORD &&
      entry.read.ok &&
      entry.read.event.type === 'subscription-ended'
        ? [entry.read.event]
        : [],
    )
    expect(ended).toEqual([
      {
        type: 'subscription-ended',
        subscriptionId: held.id,
        reason: ESubscriptionEnd.Completed,
        by: ESubscriptionActor.Provider,
      },
    ])
  })

  it('matches a workflow selector by run name and branch', async () => {
    await seedThread()
    await seedRunRow({ branch: '#workflow:ci@main' })

    expect(await recordWorkflowRunFinished({ payload: payloadOf({ name: 'ci' }) })).toBe(1)
    expect(await noticesOf(SESSION)).toHaveLength(1)
  })

  it('matches a workflow selector by the workflow path basename', async () => {
    await seedThread()
    await seedRunRow({ branch: '#workflow:ci.yml@main' })

    expect(await recordWorkflowRunFinished({ payload: payloadOf({ name: 'CI' }) })).toBe(1)
  })

  it('delivers a legacy selector row its first later run and ends it', async () => {
    await seedThread()
    const at = new Date()
    const watermark = new Date(at.getTime() - 60_000)
    await seedRunRow({ branch: '#workflow:ci@main', lastRunCreatedAt: watermark })
    const earlyRun = payloadOf({
      runId: 9001,
      createdAt: new Date(at.getTime() - 90_000).toISOString(),
    })
    const firstRun = payloadOf({ runId: 9002, createdAt: at.toISOString() })
    const laterRun = payloadOf({ runId: 9003, createdAt: at.toISOString() })

    expect(await recordWorkflowRunFinished({ payload: earlyRun })).toBe(0)
    expect(await recordWorkflowRunFinished({ payload: firstRun })).toBe(1)
    expect(await recordWorkflowRunFinished({ payload: laterRun })).toBe(0)

    expect(await noticesOf(SESSION)).toHaveLength(1)
    expect(await rows()).toEqual([])
  })

  it('notifies a selector made through the control plane once, and ends it', async () => {
    await seedThread()
    const plane = controlPlane()
    const lease = {
      repo: 'github.com/compai/app',
      subject: { kind: 'workflow-run', selector: PINNED_BRANCH.replace('ci@', 'release.yml@') },
    } as const
    await plane.subscribe({
      sessionId: SESSION,
      threadId: THREAD,
      provider: 'github.workflow-run',
      target: {
        kind: 'selector',
        repo: 'github.com/compai/app',
        workflow: 'release.yml',
        branch: 'main',
        sha: PINNED_SHA,
        committedAt: COMMITTED_AT.toISOString(),
      },
      label: 'compai/app release.yml@main aaaaaaa',
      events: [],
      lease,
      by: ESubscriptionActor.Agent,
    })
    const run = payloadOf({
      name: 'release',
      path: '.github/workflows/release.yml',
      headSha: PINNED_SHA,
    })

    expect(await recordWorkflowRunFinished({ payload: run })).toBe(1)
    expect(await recordWorkflowRunFinished({ payload: run })).toBe(0)
    expect(await noticesOf(SESSION)).toHaveLength(1)
    expect(await rows()).toEqual([])
  })

  it('matches a workflow selector regardless of the case of the run name or path', async () => {
    await seedThread()
    await seedRunRow({ branch: '#workflow:release.yml@main' })

    expect(
      await recordWorkflowRunFinished({
        payload: payloadOf({ name: 'Release', path: '.github/workflows/Release.yaml' }),
      }),
    ).toBe(1)
    expect(await noticesOf(SESSION)).toHaveLength(1)
  })

  it('posts nothing for a run created before the watermark of a workflow selector', async () => {
    await seedThread()
    const at = new Date()
    await seedRunRow({ branch: '#workflow:ci@main', lastRunCreatedAt: at })
    const earlyRun = payloadOf({ createdAt: new Date(at.getTime() - 60_000).toISOString() })

    expect(await recordWorkflowRunFinished({ payload: earlyRun })).toBe(0)
    expect(await inboxEvents(SESSION)).toHaveLength(0)
    const [row] = await rows()
    expect(row?.lastRunCreatedAt.getTime()).toBe(at.getTime())
  })

  it('leaves a workflow selector alone when the branch differs', async () => {
    await seedThread()
    await seedRunRow({ branch: '#workflow:ci.yml@release' })

    expect(await recordWorkflowRunFinished({ payload: payloadOf() })).toBe(0)
    expect(await inboxEvents(SESSION)).toHaveLength(0)
    const [row] = await rows()
    expect(row?.deliveredRunId).toBe('')
  })

  it('writes nothing for a payload that is not a completed run', async () => {
    await seedThread()
    await seedRunRow()

    expect(await recordWorkflowRunFinished({ payload: payloadOf({ action: 'requested' }) })).toBe(0)
    expect(
      await recordWorkflowRunFinished({
        payload: payloadOf({ status: 'in_progress' }),
      }),
    ).toBe(0)

    expect(await inboxEvents(SESSION)).toEqual([])
    expect(await inboxEvents(SESSION)).toHaveLength(0)
  })

  it('does not match a run of another repo', async () => {
    await seedThread()
    await seedRunRow()

    expect(await recordWorkflowRunFinished({ payload: payloadOf({ repo: 'compai/other' }) })).toBe(
      0,
    )
    expect(await inboxEvents(SESSION)).toHaveLength(0)
    const [row] = await rows()
    expect(row?.deliveredRunId).toBe('')
  })

  it('skips a subscription whose thread is gone and one whose liveness expired', async () => {
    await seedRunRow({ threadId: '' })
    await seedRunRow({
      threadId: 'thr_expired',
      branch: '#run:9001',
      liveUntil: new Date(Date.now() - 1),
    })

    expect(await recordWorkflowRunFinished({ payload: payloadOf() })).toBe(0)
    expect(await inboxEvents(SESSION)).toHaveLength(0)
  })
})
