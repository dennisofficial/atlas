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
  OTHER_SHA,
  BEFORE,
  AFTER,
  PINNED_BRANCH,
  SESSION,
  seedThread,
  inboxEvents,
  runEventOf,
  payloadOf,
  seedRunRow,
  rows,
} from './testing/workflow-run-fixtures'
import { recordWorkflowRunFinished } from './github-workflow-run-webhook'

describe('recordWorkflowRunFinished for a pinned selector', () => {
  useTestDatabase()

  beforeEach(async () => {
    await ensureUsers(USER)
  })

  it('delivers a pinned selector the first covering run once, and ends it', async () => {
    await seedThread()
    const held = await seedRunRow({ branch: PINNED_BRANCH })
    const run = payloadOf({ runId: 9002, headSha: PINNED_SHA, headTime: AFTER })

    expect(await recordWorkflowRunFinished({ payload: run })).toBe(1)
    expect(
      await recordWorkflowRunFinished({ payload: payloadOf({ runId: 9003, headTime: AFTER }) }),
    ).toBe(0)

    const entries = await inboxEvents(SESSION)
    const [notice] = entries.filter((entry) => entry.kind === INBOX_KIND_EVENT)
    if (notice === undefined) throw new Error('no run notice')
    expect(runEventOf(notice)).toMatchObject({
      workflowRunId: 9002,
      headSha: PINNED_SHA,
      subscriptionEnded: true,
    })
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
    expect(await rows()).toEqual([])
  })

  it('skips a cancelled run of a pinned selector and delivers the next covering run', async () => {
    await seedThread()
    await seedRunRow({ branch: PINNED_BRANCH })
    const cancelled = payloadOf({
      runId: 9002,
      conclusion: 'cancelled',
      headSha: PINNED_SHA,
      headTime: AFTER,
    })
    const next = payloadOf({ runId: 9003, headTime: AFTER })

    expect(await recordWorkflowRunFinished({ payload: cancelled })).toBe(0)
    expect(await rows()).toHaveLength(1)
    expect(await recordWorkflowRunFinished({ payload: next })).toBe(1)
    expect(await rows()).toEqual([])
  })

  it('skips a cancelled run for a legacy selector row too', async () => {
    await seedThread()
    await seedRunRow({ branch: '#workflow:ci@main', lastRunCreatedAt: new Date(0) })

    expect(
      await recordWorkflowRunFinished({
        payload: payloadOf({ conclusion: 'cancelled', createdAt: AFTER }),
      }),
    ).toBe(0)
    expect(await rows()).toHaveLength(1)
  })

  it('still delivers a cancelled run to the run it names', async () => {
    await seedThread()
    await seedRunRow()

    expect(
      await recordWorkflowRunFinished({ payload: payloadOf({ conclusion: 'cancelled' }) }),
    ).toBe(1)
    expect(await rows()).toEqual([])
  })

  it('skips a run of an older commit than the pinned one', async () => {
    await seedThread()
    await seedRunRow({ branch: PINNED_BRANCH })

    expect(
      await recordWorkflowRunFinished({
        payload: payloadOf({ headSha: OTHER_SHA, headTime: BEFORE }),
      }),
    ).toBe(0)
    expect(await inboxEvents(SESSION)).toHaveLength(0)
    expect(await rows()).toHaveLength(1)
  })

  it('delivers the run of the exact pinned sha even when its head time is earlier', async () => {
    await seedThread()
    await seedRunRow({ branch: PINNED_BRANCH })

    expect(
      await recordWorkflowRunFinished({
        payload: payloadOf({ headSha: PINNED_SHA, headTime: BEFORE }),
      }),
    ).toBe(1)
  })

  it('falls back to the creation time of the run when the head commit is missing', async () => {
    await seedThread()
    await seedRunRow({ branch: PINNED_BRANCH })

    expect(await recordWorkflowRunFinished({ payload: payloadOf({ createdAt: BEFORE }) })).toBe(0)
    expect(await recordWorkflowRunFinished({ payload: payloadOf({ createdAt: AFTER }) })).toBe(1)
  })
})
