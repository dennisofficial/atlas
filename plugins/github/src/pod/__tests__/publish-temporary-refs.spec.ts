import { afterEach, beforeEach, describe, expect, it } from 'bun:test'

import { publishRig, spawned, type PublishRig } from './publish-rig'

const MINUTE_MS = 60_000
const OWN_REF = /^refs\/atlas-bot\/\d+-[0-9a-f]{8,}$/

let rig: PublishRig

beforeEach(async () => {
  rig = await publishRig()
})

afterEach(async () => {
  await rig.remove()
})

const oneCommitBranch = async () => {
  const branch = await rig.startBranch()
  await rig.write('a.txt', 'a\n')
  return { branch, head: await rig.commit('add a') }
}

const addB = async () => {
  await rig.write('b.txt', 'b\n')
  return await rig.commit('add b')
}

const refMadeAgo = (ms: number) =>
  `refs/atlas-bot/${Math.floor((Date.now() - ms) / 1000)}-0123456789abcdef`

const leftBehind = async (args: { ref: string; sha: string }) => {
  await rig.git('push', '--quiet', 'origin', `${args.sha}:${args.ref}`)
  expect(await rig.temporaryRefs()).toContain(args.ref)
}

const pushedRefs = () =>
  rig.ran
    .filter((run) => run.argv.includes('push'))
    .flatMap((run) => run.argv)
    .filter((arg) => arg.includes('refs/atlas-bot/'))

const uploadedRefs = () =>
  pushedRefs()
    .filter((arg) => !arg.startsWith(':'))
    .map((arg) => arg.slice(arg.indexOf(':') + 1))

const deletedRefs = () =>
  pushedRefs()
    .filter((arg) => arg.startsWith(':'))
    .map((arg) => arg.slice(1))

describe('the temporary ref of a publish', () => {
  it('is its own for every attempt on the same commit, and an attempt deletes only its own', async () => {
    await oneCommitBranch()
    rig.faults.failNextRefUpdate = 'Server Error (HTTP 502)'
    await rig.publish()

    await rig.published()

    const uploaded = uploadedRefs()
    expect(uploaded).toHaveLength(2)
    expect(uploaded[0]).toMatch(OWN_REF)
    expect(uploaded[1]).toMatch(OWN_REF)
    expect(uploaded[0]).not.toBe(uploaded[1])
    expect(deletedRefs()).toEqual(uploaded)
    expect(await rig.temporaryRefs()).toBe('')
  })

  it('stays while the attempt that made it may still be running', async () => {
    const { head } = await oneCommitBranch()
    const theirs = refMadeAgo(59 * MINUTE_MS)
    await leftBehind({ ref: theirs, sha: head })
    await addB()

    await rig.published()

    expect(await rig.temporaryRefs()).toContain(theirs)
    expect(deletedRefs()).not.toContain(theirs)
  })

  describe('left behind more than an hour ago', () => {
    it('is removed by the next publish', async () => {
      const { head } = await oneCommitBranch()
      await leftBehind({ ref: refMadeAgo(61 * MINUTE_MS), sha: head })
      await addB()

      await rig.published()

      expect(await rig.temporaryRefs()).toBe('')
    })

    it('is removed even when there is nothing to publish', async () => {
      const { head } = await oneCommitBranch()
      await rig.published()
      await leftBehind({ ref: refMadeAgo(61 * MINUTE_MS), sha: head })

      expect(await rig.published()).toContain('Nothing to publish')
      expect(await rig.temporaryRefs()).toBe('')
    })

    it('is removed when this checkout does not have its commit', async () => {
      await oneCommitBranch()
      const tree = await rig.remote('rev-parse', 'main^{tree}')
      const theirs = await spawned({
        argv: ['git', 'commit-tree', tree, '-p', 'main', '-m', 'someone else'],
        cwd: rig.bare,
      })
      await rig.remote('update-ref', refMadeAgo(61 * MINUTE_MS), theirs.text.trim())

      await rig.published()

      expect(await rig.temporaryRefs()).toBe('')
    })
  })

  it('is left alone when it is named by a commit, the old form', async () => {
    const { head } = await oneCommitBranch()
    await rig.published()
    const old = `refs/atlas-bot/${head}`
    await leftBehind({ ref: old, sha: head })

    await rig.published()

    expect(await rig.temporaryRefs()).toContain(old)
  })
})
