import { ERepoTracking } from '@dltech/atlas-core'
import { useTestDatabase } from '@dltech/atlas-db/testing'
import { GithubHttpBudgetUnavailable } from '@dltech/atlas-github'
import { beforeEach, describe, expect, it } from 'bun:test'

import { pollWorkflowRunSubscriptions } from './github-workflow-run-poll'
import { ensureUsers } from './testing/github-seed'
import {
  pollArgs,
  readsStub,
  runOf,
  TOKEN,
  trackingOfRepos,
} from './testing/workflow-run-poll-fixture'
import { USER, controlPlane, seedRunRow, seedThread } from './testing/workflow-run-fixtures'

const COVERED_REPO = 'compai/covered'
const MINUTE_MS = 60_000
const BASE = new Date('2026-12-17T00:00:00.000Z')
const HOUR_MS = 60 * MINUTE_MS

const live = (from: Date): Date => new Date(from.getTime() + HOUR_MS)

const runIdsPolled = (calls: readonly string[]): number[] =>
  calls
    .filter((call) => call.startsWith('run:'))
    .map((call) => Number(call.slice(call.lastIndexOf(':') + 1)))

describe('pollWorkflowRunSubscriptions fairness', () => {
  useTestDatabase()

  beforeEach(async () => {
    await ensureUsers(USER)
  })

  it('polls the one live row of a polled repo even behind many covered rows', async () => {
    await seedThread()
    for (let index = 0; index < 51; index += 1) {
      await seedRunRow({
        repoFullName: COVERED_REPO,
        threadId: `thr_cov_${index}`,
        branch: '#run:1',
      })
    }
    await seedRunRow()
    const reads = readsStub({ runOf: () => runOf() })

    expect(
      await pollWorkflowRunSubscriptions(
        pollArgs({ reads, tracking: trackingOfRepos({ [COVERED_REPO]: ERepoTracking.App }) }),
      ),
    ).toBe(1)
    expect(reads.calls).toEqual(['run:ghu_1:9001'])
  })

  it('rotates through every polled row across consecutive sweeps beyond the batch cap', async () => {
    for (let index = 0; index < 51; index += 1) {
      await seedRunRow({
        threadId: `thr_rot_${index}`,
        branch: `#run:${1000 + index}`,
        liveUntil: live(BASE),
      })
    }
    const reads = readsStub({
      runOf: () => runOf({ status: 'in_progress', conclusion: null }),
    })

    for (let sweep = 0; sweep < 51; sweep += 1) {
      await pollWorkflowRunSubscriptions(
        pollArgs({ reads, now: new Date(BASE.getTime() + sweep * MINUTE_MS) }),
      )
    }

    const seen = new Set(runIdsPolled(reads.calls))
    const expected = Array.from({ length: 51 }, (_unused, index) => 1000 + index)
    expect([...seen].sort((a, b) => a - b)).toEqual(expected)
  })

  it('stops the sweep on the first budget refusal and logs once', async () => {
    for (let index = 0; index < 3; index += 1)
      await seedRunRow({
        threadId: `thr_ref_${index}`,
        branch: `#run:${2000 + index}`,
        liveUntil: live(BASE),
      })
    const reads = readsStub({ runOf: () => new GithubHttpBudgetUnavailable() })
    const warns: string[] = []

    const notified = await pollWorkflowRunSubscriptions({
      findToken: async () => TOKEN,
      reads,
      tracking: trackingOfRepos({}),
      logger: {
        log: () => undefined,
        error: () => undefined,
        warn: (message: string) => warns.push(message),
      },
      now: BASE,
    })

    expect(notified).toBe(0)
    expect(warns).toHaveLength(1)
    expect(reads.calls).toHaveLength(1)
  })

  it('reads a shared run again for a second user instead of reusing a failed read', async () => {
    await seedThread()
    await controlPlane().createSession({
      sessionId: 'ses_v2_run_2',
      userId: 'usr-2',
      projectId: 'prj_1',
      mainThreadId: 'thr_v2_run_2',
    })
    await seedRunRow({ branch: '#run:9001' })
    await seedRunRow({ branch: '#run:9001', userId: 'usr-2', threadId: 'thr_v2_run_2' })
    const reads = readsStub({
      runOf: ({ token }) => (token === 'ghu_1' ? new Error('forbidden') : runOf()),
    })

    const notified = await pollWorkflowRunSubscriptions(
      pollArgs({
        reads,
        findToken: async ({ userId }) => (userId === USER ? 'ghu_1' : 'ghu_2'),
      }),
    )

    expect(notified).toBe(2)
    expect(reads.calls).toContain('run:ghu_1:9001')
    expect(reads.calls).toContain('run:ghu_2:9001')
  })

  it('pauses only the refused credential instead of the whole sweep', async () => {
    await seedRunRow({ id: 'a', userId: USER, branch: '#run:9001' })
    await seedRunRow({ id: 'b', userId: 'usr-2', threadId: 'thr_other', branch: '#run:9002' })
    await ensureUsers('usr-2')
    const reads = readsStub({
      runOf: ({ token }) =>
        token === 'ghu_1'
          ? new GithubHttpBudgetUnavailable()
          : runOf({ status: 'in_progress', conclusion: null }),
    })
    const warns: string[] = []

    const notified = await pollWorkflowRunSubscriptions({
      findToken: async ({ userId }) => (userId === USER ? 'ghu_1' : 'ghu_2'),
      reads,
      tracking: trackingOfRepos({}),
      logger: {
        log: () => undefined,
        error: () => undefined,
        warn: (message: string) => warns.push(message),
      },
      now: new Date(0),
    })

    expect(notified).toBe(0)
    expect(reads.calls).toContain('run:ghu_2:9002')
    expect(warns).toHaveLength(1)
  })
})
