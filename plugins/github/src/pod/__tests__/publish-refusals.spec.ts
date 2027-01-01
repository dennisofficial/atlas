import { afterEach, beforeEach, describe, expect, it } from 'bun:test'

import { publishRig, REPO, textOf, treeOf, type PublishRig } from './publish-rig'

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

const addWorkflow = async () => {
  const branch = await rig.startBranch()
  await rig.write('.github/workflows/ci.yml', 'on: push\n')
  await rig.commit('add a workflow')
  return branch
}

const pushed = () => rig.ran.some((run) => run.argv.includes('push'))

describe('publish_branch refusals', () => {
  it('carries the reason of a repository the App cannot publish to', async () => {
    const { branch } = await oneCommitBranch()
    rig.refuse(`The Atlas bot cannot publish to ${REPO}: the App is not installed.`)

    const outcome = await rig.publish()

    expect(textOf(outcome)).toContain('the App is not installed')
    expect(pushed()).toBe(false)
    expect(await rig.remote('for-each-ref', `refs/heads/${branch}`)).toBe('')
  })

  it('names the workflows permission for a change to a workflow file', async () => {
    await addWorkflow()

    const outcome = await rig.publish()

    expect(textOf(outcome)).toContain('workflows: write')
    expect(textOf(outcome)).toContain('.github/workflows/ci.yml')
    expect(textOf(outcome)).toContain(REPO)
    expect(pushed()).toBe(false)
  })

  it('publishes a workflow file once the App has that permission', async () => {
    const branch = await addWorkflow()
    rig.permissions['workflows'] = 'write'

    await rig.published()

    expect(await treeOf(rig.remote, branch)).toContain('.github/workflows/ci.yml')
  })

  it('does not move the branch to a commit GitHub did not verify', async () => {
    const { branch, head } = await oneCommitBranch()
    rig.faults.unverified = true

    const outcome = await rig.publish()

    expect(textOf(outcome)).toContain('Verified')
    expect(await rig.remote('for-each-ref', `refs/heads/${branch}`)).toBe('')
    expect(await rig.git('rev-parse', 'HEAD')).toBe(head)
    expect(await rig.temporaryRefs()).toBe('')
  })

  it('needs a branch', async () => {
    await rig.git('switch', '--quiet', '--detach')

    expect(textOf(await rig.publish())).toContain('detached')
  })

  it('needs a GitHub origin', async () => {
    await rig.git('remote', 'set-url', 'origin', 'https://example.com/acme/widgets.git')

    expect(textOf(await rig.publish())).toContain('GitHub')
    expect(rig.asked).toEqual([])
  })
})
