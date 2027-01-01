import { useTestDatabase } from '@dltech/atlas-db/testing'
import { describe, expect, it } from 'bun:test'

import { githubHolding, NEW, OLD, storedHead, storedPull } from './github-same-second.fixture'

const MIDDLE = 'f00d000000000000000000000000000000000000'

describe('two changes of a pull request in one second', () => {
  useTestDatabase()

  const readyOld = { action: 'ready_for_review', sha: OLD }
  const editedNew = { action: 'edited', sha: NEW }

  for (const [label, order] of [
    ['the older first', [readyOld, editedNew]],
    ['the newer first', [editedNew, readyOld]],
  ] as const) {
    it(`asks GitHub when two webhooks disagree, ${label}`, async () => {
      const held = await githubHolding({ sha: NEW })

      for (const webhook of order) await held.notify(webhook)

      expect(await storedHead()).toBe(NEW)
      expect(held.read).toHaveBeenCalledTimes(1)

      await held.runDelayedReads()

      expect(held.read).toHaveBeenCalledTimes(2)
      expect(await storedHead()).toBe(NEW)
    })
  }

  it('keeps the pushed head when the older webhook of that second arrives late', async () => {
    const held = await githubHolding({ sha: NEW })

    await held.notify({ action: 'synchronize', sha: NEW })
    await held.notify({ action: 'ready_for_review', sha: OLD })

    expect(await storedHead()).toBe(NEW)
  })

  it('takes the base of a retarget in the second of a push', async () => {
    const held = await githubHolding({ sha: NEW })
    await held.notify({ action: 'synchronize', sha: NEW })
    held.github.holds = { sha: NEW, base: 'release' }

    await held.notify({ action: 'edited', sha: NEW, base: 'release' })

    expect(await storedPull()).toMatchObject({ headSha: NEW, baseBranch: 'release' })
  })

  it('leaves draft when a push and ready_for_review share a second', async () => {
    const held = await githubHolding({ sha: NEW, draft: true })
    await held.notify({ action: 'synchronize', sha: NEW, draft: true })
    held.github.holds = { sha: NEW }

    await held.notify({ action: 'ready_for_review', sha: NEW })

    expect(await storedPull()).toMatchObject({ headSha: NEW, state: 'open' })
  })

  for (const [label, order] of [
    ['in order', [MIDDLE, NEW]],
    ['out of order', [NEW, MIDDLE]],
  ] as const) {
    it(`stores the last of two pushes of one second, delivered ${label}`, async () => {
      const held = await githubHolding({ sha: NEW })

      for (const sha of order) await held.notify({ action: 'synchronize', sha })

      expect(await storedHead()).toBe(NEW)
      await held.runDelayedReads()
      expect(await storedHead()).toBe(NEW)
    })
  }

  it('corrects a stale answer of GitHub with the later read', async () => {
    const held = await githubHolding({ sha: NEW })
    held.github.staleAnswers.push({ sha: OLD })

    await held.notify({ action: 'synchronize', sha: NEW })
    expect(await storedHead()).toBe(OLD)
    await held.runDelayedReads()

    expect(await storedHead()).toBe(NEW)
  })

  it('reads again when the webhook of the truth arrives after a stale answer', async () => {
    const held = await githubHolding({ sha: NEW })
    await held.notify({ action: 'edited', sha: NEW })
    await held.notify({ action: 'ready_for_review', sha: OLD })
    await held.runDelayedReads()
    held.github.holds = { sha: OLD }
    await held.notify({ action: 'synchronize', sha: OLD })
    expect(await storedHead()).toBe(OLD)
    held.github.holds = { sha: NEW }

    await held.notify({ action: 'edited', sha: NEW })

    expect(await storedHead()).toBe(NEW)
  })

  it('lets a force-push back in the next second land', async () => {
    const held = await githubHolding({ sha: NEW })
    await held.notify({ action: 'synchronize', sha: NEW })
    held.github.holds = { sha: OLD, after: 1 }

    await held.notify({ action: 'synchronize', sha: OLD, after: 1 })

    expect(await storedHead()).toBe(OLD)
  })

  const commented = { sha: NEW, after: 1 }
  const closed = { ...commented, closed: true }

  it('asks at once when a read from before a close lands on the closed row', async () => {
    const held = await githubHolding(commented)
    const fill = held.holdNextAnswer()
    const pushed = held.notify({ action: 'synchronize', sha: NEW })
    await fill.started
    held.github.holds = closed
    await held.notify({ action: 'closed', ...closed })

    fill.release()
    await pushed

    expect(await storedPull()).toMatchObject({ state: 'closed' })
    expect(held.read).toHaveBeenCalledTimes(2)
    await held.runDelayedReads()
    expect(await storedPull()).toMatchObject({ state: 'closed' })
    expect(held.read).toHaveBeenCalledTimes(3)
  })

  it('asks at once when the close arrives after such a read', async () => {
    const held = await githubHolding(commented)
    await held.notify({ action: 'synchronize', sha: NEW })
    held.github.holds = closed

    await held.notify({ action: 'closed', ...closed })

    expect(await storedPull()).toMatchObject({ state: 'closed' })
    expect(held.read).toHaveBeenCalledTimes(2)
    await held.runDelayedReads()
    expect(await storedPull()).toMatchObject({ state: 'closed' })
    expect(held.read).toHaveBeenCalledTimes(3)
  })
})
