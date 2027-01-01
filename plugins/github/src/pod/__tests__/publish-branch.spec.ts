import { chmod, rename, rm, symlink } from 'node:fs/promises'
import { join } from 'node:path'

import { EToolEffect } from '@dltech/atlas-core'
import { afterEach, beforeEach, describe, expect, it } from 'bun:test'

import { PublishBranchTool } from '../publish-tool'
import { publishRig, REPO, spawned, subjects, textOf, treeOf, type PublishRig } from './publish-rig'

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

const moveRemote = async (branch: string) => {
  const tree = await rig.remote('rev-parse', `${branch}^{tree}`)
  const theirs = await spawned({
    argv: ['git', 'commit-tree', tree, '-p', branch, '-m', 'someone else'],
    cwd: rig.bare,
  })
  await rig.remote('update-ref', `refs/heads/${branch}`, theirs.text.trim())
  return theirs.text.trim()
}

const buildRichHistory = async () => {
  const branch = await rig.startBranch()
  await rig.write('run.sh', '#!/bin/sh\necho run\n')
  await chmod(join(rig.work, 'run.sh'), 0o755)
  await rig.commit('add an executable\n\nwith a body\nover two lines')
  await rig.git('switch', '--quiet', '-c', 'side')
  await rig.write('side.txt', 'side\n')
  await rig.commit('add a side file')
  await rig.git('switch', '--quiet', branch)
  await symlink('README.md', join(rig.work, 'link'))
  await rm(join(rig.work, 'old.txt'))
  await rename(join(rig.work, 'name.txt'), join(rig.work, 'renamed.txt'))
  await rig.write('blob.bin', new Uint8Array([0, 255, 1, 254, 0, 10, 13]))
  await rig.commit('link, delete, rename and add a binary')
  await rig.git('merge', '--quiet', '--no-ff', '-m', 'merge side', 'side')
  return branch
}

describe('publish_branch', () => {
  it('is a write tool that claims no paths', () => {
    const tool = new PublishBranchTool({ call: rig.call, bot: rig.bot })
    expect(tool.name).toBe('publish_branch')
    expect(tool.effect).toBe(EToolEffect.Write)
  })

  it('publishes a history with a merge and keeps every file as it is', async () => {
    const branch = await buildRichHistory()
    const localHead = await rig.git('rev-parse', 'HEAD')
    const localTree = await treeOf(rig.git, 'HEAD')
    await rig.write('staged.txt', 'staged\n')
    await rig.git('add', 'staged.txt')
    await rig.write('README.md', 'widgets, edited\n')
    await rig.write('untracked.txt', 'untracked\n')
    const status = await rig.git('status', '--porcelain')

    const text = await rig.published()

    expect(text).toContain(`Published 4 commits to ${REPO}@${branch}`)
    expect(await treeOf(rig.remote, branch)).toBe(localTree)
    expect(localTree).toContain('100755 blob')
    expect(localTree).toContain('120000 blob')
    expect(await subjects(rig.remote, `main..${branch}`)).toBe(
      await subjects(rig.git, `origin/main..${localHead}`),
    )
    expect(await rig.remote('log', '--format=%an', `main..${branch}`)).toBe(
      Array(4).fill('atlas-by-dl[bot]').join('\n'),
    )
    expect(await rig.remote('rev-list', '--merges', '--count', `main..${branch}`)).toBe('1')
    expect(await rig.remote('log', '--format=%B', '--grep=executable', branch)).toContain(
      'with a body\nover two lines',
    )
    const remoteHead = await rig.remote('rev-parse', branch)
    expect(await rig.git('rev-parse', 'HEAD')).toBe(remoteHead)
    expect(remoteHead).not.toBe(localHead)
    expect(await rig.git('status', '--porcelain')).toBe(status)
    expect(await rig.git('rev-parse', '--abbrev-ref', '@{upstream}')).toBe(`origin/${branch}`)
    expect(await rig.temporaryRefs()).toBe('')
  })

  it('creates commits without an author or a committer and sends the bot token', async () => {
    await oneCommitBranch()

    await rig.published()

    const fields = rig.api.requests.flatMap((request) => request.fields.map(([key]) => key))
    expect(fields.filter((key) => key.startsWith('author') || key.startsWith('committer'))).toEqual(
      [],
    )
    expect(rig.asked).toEqual([REPO])
    const push = rig.ran.find((run) => run.argv.includes('push'))
    expect(push?.env?.['GH_TOKEN']).toBe('ghs_bot')
    expect(rig.ran.some((run) => run.argv.includes('--no-verify'))).toBe(false)
  })

  it('publishes only the new commits the next time', async () => {
    const { branch } = await oneCommitBranch()
    await rig.published()
    await addB()

    const text = await rig.published()

    expect(text).toContain('Published 1 commit to')
    expect(rig.api.commitsCreated()).toBe(2)
    expect(await subjects(rig.remote, `main..${branch}`)).toBe('add a\nadd b')
  })

  it('says so when the branch has nothing new', async () => {
    await oneCommitBranch()
    await rig.published()

    expect(await rig.published()).toContain('Nothing to publish')
    expect(rig.api.commitsCreated()).toBe(1)
  })

  it('creates a branch that has no commits of its own', async () => {
    const branch = await rig.startBranch('empty')

    const text = await rig.published()

    expect(text).toContain(`Created ${REPO}@${branch}`)
    expect(await rig.remote('rev-parse', branch)).toBe(await rig.remote('rev-parse', 'main'))
  })

  it('publishes the branch of another checkout when a directory is named', async () => {
    const other = join(rig.root, 'other')
    await rig.git('worktree', 'add', '--quiet', '-b', 'elsewhere', other)
    await Bun.write(join(other, 'c.txt'), 'c\n')
    await spawned({ argv: ['git', 'add', '--all'], cwd: other })
    await spawned({ argv: ['git', 'commit', '--quiet', '-m', 'add c'], cwd: other })

    const outcome = await rig.publish('../other')

    expect(textOf(outcome)).toContain(`${REPO}@elsewhere`)
    expect(await subjects(rig.remote, 'main..elsewhere')).toBe('add c')
  })

  describe('a branch somebody else moved', () => {
    it('is refused and nothing is overwritten', async () => {
      const { branch } = await oneCommitBranch()
      await rig.published()
      const theirs = await moveRemote(branch)
      const mine = await addB()

      const outcome = await rig.publish()

      expect(outcome.ok).toBe(false)
      expect(textOf(outcome)).toContain(`git merge origin/${branch}`)
      expect(await rig.remote('rev-parse', branch)).toBe(theirs)
      expect(await rig.git('rev-parse', 'HEAD')).toBe(mine)
      expect(await rig.temporaryRefs()).toBe('')
    })

    it('publishes after the other commits are merged', async () => {
      const { branch } = await oneCommitBranch()
      await rig.published()
      const theirs = await moveRemote(branch)
      await addB()
      await rig.git('fetch', '--quiet', 'origin')
      await rig.git('merge', '--quiet', '-m', 'merge theirs', `origin/${branch}`)

      const text = await rig.published()

      expect(text).toContain('Published 2 commits to')
      await rig.remote('merge-base', '--is-ancestor', theirs, branch)
      expect(await treeOf(rig.remote, branch)).toBe(await treeOf(rig.git, 'HEAD'))
    })

    it('is refused when it moves while the commits are being created', async () => {
      const { branch } = await oneCommitBranch()
      await rig.published()
      const mine = await addB()
      let theirs = ''
      rig.faults.beforeRefUpdate = async () => {
        theirs = await moveRemote(branch)
      }

      const outcome = await rig.publish()

      expect(textOf(outcome)).toContain('nothing was overwritten')
      expect(await rig.remote('rev-parse', branch)).toBe(theirs)
      expect(await rig.git('rev-parse', 'HEAD')).toBe(mine)
      expect(await rig.temporaryRefs()).toBe('')
    })
  })

  describe('a temporary ref an earlier publish left behind', () => {
    const leftBehind = async (sha: string) => {
      await rig.git('push', '--quiet', 'origin', `${sha}:refs/atlas-bot/${sha}`)
      expect(await rig.temporaryRefs()).toContain(`refs/atlas-bot/${sha}`)
    }

    it('is removed by the next publish', async () => {
      const { head } = await oneCommitBranch()
      await leftBehind(head)
      await addB()

      await rig.published()

      expect(await rig.temporaryRefs()).toBe('')
    })

    it('is removed even when there is nothing to publish', async () => {
      const { head } = await oneCommitBranch()
      await rig.published()
      await leftBehind(head)

      expect(await rig.published()).toContain('Nothing to publish')
      expect(await rig.temporaryRefs()).toBe('')
    })

    it('stays when this checkout does not have its commit', async () => {
      await oneCommitBranch()
      const theirs = await moveRemote('main')
      await rig.remote('update-ref', `refs/atlas-bot/${theirs}`, theirs)
      await rig.remote('update-ref', 'refs/heads/main', `${theirs}^`)

      await rig.published()

      expect(await rig.temporaryRefs()).toContain(`refs/atlas-bot/${theirs}`)
    })
  })

  describe('a retried call', () => {
    it('reuses the published commits when the local branch never moved', async () => {
      const { branch } = await oneCommitBranch()
      const before = await addB()
      await rig.published()
      await rig.git('update-ref', `refs/heads/${branch}`, before)

      await rig.published()

      expect(rig.api.commitsCreated()).toBe(2)
      expect(await subjects(rig.remote, `main..${branch}`)).toBe('add a\nadd b')
      expect(await rig.git('rev-parse', 'HEAD')).toBe(await rig.remote('rev-parse', branch))
    })

    it('keeps the reachable history free of duplicates after the ref update failed once', async () => {
      const { branch } = await oneCommitBranch()
      const head = await addB()
      rig.faults.failNextRefUpdate = 'Server Error (HTTP 502)'

      const failed = await rig.publish()
      expect(textOf(failed)).toContain('HTTP 502')
      expect(await rig.git('rev-parse', 'HEAD')).toBe(head)
      expect(await rig.temporaryRefs()).toBe('')

      await rig.published()

      const main = await rig.remote('rev-parse', 'main')
      const history = await rig.remote('log', '--format=%H %P %s', `main..${branch}`)
      const [second = [], first = []] = history.split('\n').map((line) => line.split(' '))
      expect(await rig.remote('rev-list', '--count', `main..${branch}`)).toBe('2')
      expect(first.slice(1)).toEqual([main, 'add', 'a'])
      expect(second.slice(1)).toEqual([first[0] ?? '', 'add', 'b'])
    })
  })
})
