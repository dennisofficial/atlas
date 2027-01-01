import { useTestDatabase } from '@dltech/atlas-db/testing'
import { afterEach, beforeEach, describe, expect, it, spyOn } from 'bun:test'
import {
  checkRunPayload,
  FILLED_PR_STATE,
  prepareDelivery,
  seedHook,
  serviceWith,
} from './github-delivery.fixture'
import { NEW, webhookOf } from './github-same-second.fixture'
import { GithubUserReads } from './github-user-reads'
import { prEventRows, prStateRows, seedPrState, seedSubscription } from './testing/github-seed'

const conflictNotices = async () =>
  (await prEventRows()).filter((row) => row.kind === 'mergeability')

const reopenedWebhook = webhookOf({ action: 'reopened', sha: NEW })

describe('two reads of a pull request that overlap', () => {
  useTestDatabase()

  const pullRequests: string[] = []
  let releaseEarlier = (): void => undefined
  let earlierStarted: Promise<void>
  let restore: () => void

  const pullAnswerOf = (mergeable: boolean) => ({
    ...webhookOf({ action: 'synchronize', sha: NEW }).pull_request,
    mergeable,
    mergeable_state: mergeable ? 'clean' : 'dirty',
  })

  beforeEach(async () => {
    await prepareDelivery()
    pullRequests.length = 0
    let started = (): void => undefined
    earlierStarted = new Promise<void>((resolve) => {
      started = resolve
    })
    const released = new Promise<void>((resolve) => {
      releaseEarlier = resolve
    })
    const mock = spyOn(globalThis, 'fetch').mockImplementation((async (input: URL | string) => {
      const path = new URL(String(input)).pathname
      if (path.endsWith('/check-runs')) return Response.json({ check_runs: [] })
      if (path.endsWith('/status')) return Response.json({ statuses: [] })
      if (!path.endsWith('/pulls/42')) return Response.json([])
      pullRequests.push(path)
      if (pullRequests.length > 1) return Response.json(pullAnswerOf(true))
      started()
      await released

      return Response.json(pullAnswerOf(false))
    }) as unknown as typeof fetch)
    restore = () => mock.mockRestore()
  })

  afterEach(() => restore())

  const tracked = async () => {
    const reads = new GithubUserReads()
    const { service } = serviceWith({
      tokens: { 'usr-creator': 'ghu_creator' },
      readPullRequest: (input) => reads.readPullRequest(input),
      readPullRequestObservation: (input) => reads.readPullRequestObservation(input),
    })
    await seedHook({ createdBy: 'usr-creator' })
    await seedSubscription({ userId: 'usr-a', prNumber: 42 })
    await seedPrState({
      ...FILLED_PR_STATE,
      headSha: NEW,
      mergeableHeadSha: NEW,
      checksRunning: 0,
      checksPassed: 0,
    })

    return service
  }

  for (const [label, earlierDelivery] of [
    ['the fill of a webhook', { event: 'pull_request', payload: reopenedWebhook }],
    [
      'the read at the end of CI',
      { event: 'check_run', payload: checkRunPayload({ head_sha: NEW }) },
    ],
  ] as const) {
    it(`keeps the mergeability of the later read when ${label} started first and ends last`, async () => {
      const service = await tracked()
      const earlier = service.handle(earlierDelivery)
      await earlierStarted
      await Bun.sleep(5)

      await service.handle({
        event: 'pull_request',
        payload: webhookOf({ action: 'synchronize', sha: NEW }),
      })
      releaseEarlier()
      await earlier

      expect(pullRequests).toHaveLength(2)
      expect((await prStateRows())[0]).toMatchObject({ mergeable: true })
      expect(await conflictNotices()).toHaveLength(0)
    })
  }
})
