import { db } from '@dltech/atlas-db'
import { useTestDatabase } from '@dltech/atlas-db/testing'
import { beforeEach, describe, expect, it, vi } from 'bun:test'

import {
  checkRunPayload,
  prepareDelivery,
  PULL_REQUEST_PAYLOAD,
  REST_FIELDS,
  seedHook,
  serviceWith,
} from './github-delivery.fixture'
import { observationReadOf } from './github-pr-read.fixture'
import { prStateRows, seedPrState, seedSubscription } from './testing/github-seed'

const OLD = '6958789ee0000000000000000000000000000000'
const NEW = '27114018c0000000000000000000000000000000'
const SECOND = '2026-11-18T00:00:00Z'

const pullRequest = (args: { action: string; sha: string; before?: string; after?: string }) => ({
  ...PULL_REQUEST_PAYLOAD,
  action: args.action,
  ...(args.before === undefined ? {} : { before: args.before, after: args.after }),
  pull_request: {
    ...PULL_REQUEST_PAYLOAD.pull_request,
    updated_at: SECOND,
    head: { ...PULL_REQUEST_PAYLOAD.pull_request.head, sha: args.sha },
  },
})

const readyForReview = pullRequest({ action: 'ready_for_review', sha: OLD })
const synchronize = pullRequest({ action: 'synchronize', sha: NEW, before: OLD, after: NEW })

const readOf = (sha: string) =>
  vi.fn(async (input: { number: number }) => {
    const read = observationReadOf({
      fields: { ...REST_FIELDS, headSha: sha },
      number: input.number,
    })

    return { ...read, pull: { ...read.pull, updated_at: SECOND } }
  })

const storedHead = async () => (await prStateRows())[0]?.headSha

const seedStuck = () =>
  seedPrState({ headSha: OLD, baseBranch: 'main', pullUpdatedAt: new Date(SECOND) })

const checkOf = (over: Parameters<typeof checkRunPayload>[0] = {}) => {
  const payload = checkRunPayload({ head_sha: NEW, ...over })

  return { ...payload, check_run: { ...payload.check_run, pull_requests: [{ number: 42 }] } }
}

describe('a push in the same second as another change', () => {
  useTestDatabase()

  beforeEach(async () => {
    await prepareDelivery()
    await seedSubscription({ userId: 'usr-a', prNumber: 42 })
  })

  it('stores the pushed head after the older head of that second', async () => {
    const { service } = serviceWith({})

    await service.handle({ event: 'pull_request', payload: readyForReview })
    await service.handle({ event: 'pull_request', payload: synchronize })

    expect(await storedHead()).toBe(NEW)
  })

  it('keeps the pushed head when the older head of that second arrives late', async () => {
    const { service } = serviceWith({})

    await service.handle({ event: 'pull_request', payload: synchronize })
    await service.handle({ event: 'pull_request', payload: readyForReview })

    expect(await storedHead()).toBe(NEW)
  })

  it('reads a stuck pull request once when a check names a head it does not store', async () => {
    const read = readOf(NEW)
    const { service } = serviceWith({
      tokens: { 'usr-creator': 'ghu_creator' },
      readPullRequestObservation: read,
    })
    await seedHook({ createdBy: 'usr-creator' })
    await seedStuck()

    await service.handle({ event: 'check_run', payload: checkOf() })

    expect(read).toHaveBeenCalledTimes(1)
    expect((await prStateRows())[0]).toMatchObject({ headSha: NEW, checksPassed: 1 })

    await service.handle({ event: 'pull_request', payload: readyForReview })

    expect(await storedHead()).toBe(NEW)
  })

  it('finds the stuck pull request by its head branch when the check names no number', async () => {
    const read = readOf(NEW)
    const { service } = serviceWith({
      tokens: { 'usr-creator': 'ghu_creator' },
      readPullRequestObservation: read,
    })
    await seedHook({ createdBy: 'usr-creator' })
    await seedSubscription({ userId: 'usr-b', prNumber: null, branch: 'dennis/add-the-thing' })
    await seedStuck()

    await service.handle({ event: 'check_run', payload: checkRunPayload({ head_sha: NEW }) })

    expect(await storedHead()).toBe(NEW)
  })

  it('does not ask again while the read keeps naming the stored head', async () => {
    const read = readOf(OLD)
    const { service } = serviceWith({
      tokens: { 'usr-creator': 'ghu_creator' },
      readPullRequestObservation: read,
    })
    await seedHook({ createdBy: 'usr-creator' })
    await seedStuck()

    await service.handle({ event: 'check_run', payload: checkOf() })
    await service.handle({ event: 'check_run', payload: checkOf({ id: 2, name: 'lint' }) })

    expect(read).toHaveBeenCalledTimes(1)
  })

  it('does not ask for a late check of a head the pull request already had', async () => {
    const read = readOf(NEW)
    const { service } = serviceWith({
      tokens: { 'usr-creator': 'ghu_creator' },
      readPullRequestObservation: read,
    })
    await seedHook({ createdBy: 'usr-creator' })
    await seedPrState({ headSha: NEW, baseBranch: 'main', pullUpdatedAt: new Date(SECOND) })
    await db.orm.public.GithubPrHeadCheck.create({
      repoFullName: 'compai/app',
      prNumber: 42,
      headSha: OLD,
      firstSeenRunningAt: null,
      settledAt: null,
      verdict: null,
      verdictEventId: null,
    })

    await service.handle({ event: 'check_run', payload: checkOf({ head_sha: OLD }) })

    expect(read).not.toHaveBeenCalled()
  })
})
