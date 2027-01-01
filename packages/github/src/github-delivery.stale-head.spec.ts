import { db } from '@dltech/atlas-db'
import { useTestDatabase } from '@dltech/atlas-db/testing'
import { describe, expect, it } from 'bun:test'

import { checkRunPayload, seedSubscription } from './github-delivery.fixture'
import { githubHolding, NEW, OLD, secondAt, storedHead } from './github-same-second.fixture'
import { seedPrState } from './testing/github-seed'

const seedStored = (headSha: string) =>
  seedPrState({ headSha, baseBranch: 'main', pullUpdatedAt: new Date(secondAt()) })

const ledgerOf = (headSha: string) =>
  db.orm.public.GithubPrHeadCheck.create({
    repoFullName: 'compai/app',
    prNumber: 42,
    headSha,
    firstSeenRunningAt: null,
    settledAt: null,
    verdict: null,
    verdictEventId: null,
  })

const MANY = Array.from({ length: 20 }, (_, index) => index + 1)

describe('a check for a head that no pull request stores', () => {
  useTestDatabase()

  it('reads the pull request and moves it to the head GitHub holds', async () => {
    const held = await githubHolding({ sha: NEW })
    await seedStored(OLD)

    await held.check({ sha: NEW })

    expect(held.read).toHaveBeenCalledTimes(1)
    expect(await storedHead()).toBe(NEW)
  })

  it('finds the pull request by its head branch when the check names no number', async () => {
    const held = await githubHolding({ sha: NEW })
    await seedSubscription({ userId: 'usr-b', prNumber: null, branch: 'dennis/add-the-thing' })
    await seedStored(OLD)

    await held.service.handle({ event: 'check_run', payload: checkRunPayload({ head_sha: NEW }) })

    expect(await storedHead()).toBe(NEW)
  })

  it('reads twice in all for a commit with many checks', async () => {
    const held = await githubHolding({ sha: NEW })
    await seedStored(OLD)

    for (const id of MANY) await held.check({ sha: NEW, id })
    expect(held.read).toHaveBeenCalledTimes(1)
    await held.runDelayedReads()
    for (const id of MANY) await held.check({ sha: NEW, id: 100 + id })

    expect(held.read).toHaveBeenCalledTimes(2)
  })

  it('reads twice in all while GitHub keeps naming the stored head', async () => {
    const held = await githubHolding({ sha: OLD })
    await seedStored(OLD)

    for (const id of MANY) await held.check({ sha: NEW, id })
    await held.runDelayedReads()
    for (const id of MANY) await held.check({ sha: NEW, id: 100 + id })

    expect(held.read).toHaveBeenCalledTimes(2)
  })

  it('reads for a head the pull request had before, each time it comes back', async () => {
    const held = await githubHolding({ sha: NEW })
    await seedStored(OLD)
    await ledgerOf(NEW)

    await held.check({ sha: NEW })
    expect(await storedHead()).toBe(NEW)

    held.github.holds = { sha: OLD, after: 1 }
    await held.check({ sha: OLD, id: 2 })
    expect(await storedHead()).toBe(OLD)

    held.github.holds = { sha: NEW, after: 2 }
    await held.check({ sha: NEW, id: 3 })
    expect(await storedHead()).toBe(NEW)
  })

  it('reads for a row that an old instance set back after a read', async () => {
    const held = await githubHolding({ sha: NEW })
    await held.notify({ action: 'synchronize', sha: NEW })
    await db.orm.public.GithubPrState.where({ repoFullName: 'compai/app', prNumber: 42 }).update({
      headSha: OLD,
    })

    await held.check({ sha: NEW })

    expect(await storedHead()).toBe(NEW)
  })

  it('does not read for a check of the stored head', async () => {
    const held = await githubHolding({ sha: NEW })
    await seedStored(NEW)

    await held.check({ sha: NEW })

    expect(held.read).not.toHaveBeenCalled()
  })
})
