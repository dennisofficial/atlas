import { useTestDatabase } from '@dltech/atlas-db/testing'
import { beforeEach, describe, expect, it, vi } from 'bun:test'
import { prEventRows, prStateRows, seedPrState, seedSubscription } from './testing/github-seed'
import { seedHeadChecks } from './github-pr-checks.fixture'
import {
  FILLED_PR_STATE,
  prepareDelivery,
  PULL_REQUEST_PAYLOAD,
  REST_FIELDS,
  seedHook,
  serviceWith,
} from './github-delivery.fixture'

describe('GithubDeliveryService mergeability transitions', () => {
  useTestDatabase()

  beforeEach(prepareDelivery)

  it('records a conflict straight away and not a repeated one', async () => {
    const readPullRequest = vi.fn(async () => ({
      ...REST_FIELDS,
      checksRunning: 3,
      checksPassed: 1,
      mergeable: false,
    }))
    const { service } = serviceWith({
      tokens: { 'usr-creator': 'ghu_creator' },
      readPullRequest,
    })
    await seedHook({ createdBy: 'usr-creator' })
    await seedSubscription({ userId: 'usr-a', prNumber: 42 })
    await seedPrState({
      ...FILLED_PR_STATE,
      checksRunning: 3,
      checksPassed: 1,
      mergeable: true,
    })

    await service.handle({
      event: 'pull_request',
      payload: PULL_REQUEST_PAYLOAD,
    })
    const flips = (await prEventRows()).filter((row) => row.kind === 'mergeability')
    expect(flips).toHaveLength(1)
    expect(flips[0]).toMatchObject({
      payload: {
        url: 'https://github.com/compai/app/pull/42',
        headSha: 'abc123',
        mergeable: false,
      },
      dedupeKey: 'compai/app:42:abc123:mergeability:false:usr-a',
    })
    expect((await prStateRows())[0]).toMatchObject({ mergeable: false })

    await service.handle({
      event: 'pull_request',
      payload: PULL_REQUEST_PAYLOAD,
    })
    expect((await prEventRows()).filter((row) => row.kind === 'mergeability')).toHaveLength(1)
  })

  it('says nothing when a pull request whose CI already finished turns mergeable', async () => {
    let mergeable: boolean | null = null
    const readPullRequest = vi.fn(async () => ({
      ...REST_FIELDS,
      checksRunning: 0,
      checksPassed: 3,
      checksFailed: 0,
      mergeable,
    }))
    const { service } = serviceWith({
      tokens: { 'usr-creator': 'ghu_creator' },
      readPullRequest,
    })
    await seedHook({ createdBy: 'usr-creator' })
    await seedSubscription({ userId: 'usr-a', prNumber: 42 })
    await seedHeadChecks({ headSha: 'abc123', passed: 3 })
    await seedPrState({
      ...FILLED_PR_STATE,
      checksRunning: 0,
      checksPassed: 3,
      checksFailed: 0,
      mergeable: null,
    })

    await service.handle({
      event: 'pull_request',
      payload: PULL_REQUEST_PAYLOAD,
    })
    const announced = await prEventRows()
    expect(announced.filter((row) => row.kind === 'verdict')).toHaveLength(1)

    mergeable = true
    await service.handle({
      event: 'pull_request',
      payload: PULL_REQUEST_PAYLOAD,
    })

    expect(await prEventRows()).toHaveLength(announced.length)
    expect((await prStateRows())[0]).toMatchObject({ mergeable: true })
  })

  it('records one keyed state event when the pull request merges', async () => {
    const { service } = serviceWith({ tokens: {} })
    await seedSubscription({ userId: 'usr-a', prNumber: 42 })
    await seedPrState({ ...FILLED_PR_STATE })
    const merged = {
      ...PULL_REQUEST_PAYLOAD,
      action: 'closed',
      pull_request: {
        ...PULL_REQUEST_PAYLOAD.pull_request,
        state: 'closed',
        merged_at: '2026-11-18T00:00:00Z',
        closed_at: '2026-11-18T00:00:00Z',
      },
    }

    await service.handle({ event: 'pull_request', payload: merged })
    await service.handle({ event: 'pull_request', payload: merged })

    const states = (await prEventRows()).filter((row) => row.kind === 'state')
    expect(states).toHaveLength(1)
    expect(states[0]).toMatchObject({
      payload: {
        url: 'https://github.com/compai/app/pull/42',
        headSha: 'abc123',
        state: 'merged',
      },
      dedupeKey: 'compai/app:42:abc123:state:merged:usr-a',
    })
  })

  it('records no transition events for a brand-new PR row', async () => {
    const readPullRequest = vi.fn(async () => ({ ...REST_FIELDS }))
    const { service } = serviceWith({ tokens: {}, readPullRequest })
    await seedSubscription({ userId: 'usr-a', prNumber: 42 })

    await service.handle({
      event: 'pull_request',
      payload: PULL_REQUEST_PAYLOAD,
    })

    expect(readPullRequest).not.toHaveBeenCalled()
    expect(await prStateRows()).toHaveLength(1)
    expect(await prEventRows()).toHaveLength(0)
  })
})
