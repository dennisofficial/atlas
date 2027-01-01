import { join } from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'bun:test'

import { gitIn, publishRig, REMOTE_URL, textOf, type PublishRig } from './publish-rig'

let rig: PublishRig

beforeEach(async () => {
  rig = await publishRig()
})

afterEach(async () => {
  await rig.remove()
})

const secondCommitOnMain = async () => {
  await rig.write('second.txt', 'second\n')
  await rig.commit('second')
  await rig.git('push', '--quiet', 'origin', 'main')
}

const shallowCloneOf = async (bare: string) => {
  const directory = join(rig.root, 'shallow')
  await gitIn(rig.root)('clone', '--quiet', '--depth', '1', `file://${bare}`, directory)
  const git = gitIn(directory)
  await git('remote', 'set-url', 'origin', REMOTE_URL)
  await git('config', `url.file://${bare}.insteadOf`, REMOTE_URL)
  return git
}

const commitIn = async (git: ReturnType<typeof gitIn>, name: string) => {
  await Bun.write(join(rig.root, 'shallow', `${name}.txt`), `${name}\n`)
  await git('add', '--all')
  await git('commit', '--quiet', '-m', `add ${name}`)
}

const pullRequestHead = async () => {
  await rig.git('switch', '--quiet', '-c', 'contribution')
  await rig.write('contribution.txt', 'contribution\n')
  await rig.commit('add a contribution')
  await rig.git('push', '--quiet', 'origin', 'contribution:refs/pull/1/head')
}

describe('publish_branch in a shallow clone', () => {
  it('fetches the missing history, so that no commit loses its parents', async () => {
    await secondCommitOnMain()
    await pullRequestHead()
    const git = await shallowCloneOf(rig.bare)
    await git('fetch', '--quiet', '--depth', '1', 'origin', 'refs/pull/1/head')
    await git('switch', '--quiet', '-c', 'fix', 'FETCH_HEAD')
    await commitIn(git, 'fix')

    const outcome = await rig.publish('../shallow')

    expect(textOf(outcome)).toContain('Published 2 commits')
    expect(await rig.remote('rev-list', '--count', 'fix')).toBe('4')
    expect(await rig.remote('rev-list', '--max-parents=0', '--count', 'fix')).toBe('1')
    expect(await git('rev-parse', '--is-shallow-repository')).toBe('false')
  })

  it('refuses, and creates nothing, when the history cannot be fetched', async () => {
    await secondCommitOnMain()
    const truncated = join(rig.root, 'truncated.git')
    await gitIn(rig.root)(
      'clone',
      '--quiet',
      '--bare',
      '--depth',
      '1',
      `file://${rig.bare}`,
      truncated,
    )
    const git = await shallowCloneOf(truncated)
    await git('switch', '--quiet', '-c', 'fix')
    await commitIn(git, 'fix')

    const outcome = await rig.publish('../shallow')

    expect(outcome.ok).toBe(false)
    expect(textOf(outcome)).toContain('shallow clone')
    expect(textOf(outcome)).toContain('git fetch --unshallow')
    expect(rig.api.commitsCreated()).toBe(0)
  })
})
