import { execFileSync } from 'node:child_process'
import { access, mkdir, mkdtemp, readFile, rm, unlink, utimes, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import {
  CallFailureError,
  ECallFailure,
  type CallOp,
  type GitCheckpointCreated,
  type GitCheckpointList,
  type GitCheckpointRestored,
} from '@dltech/atlas-protocol'
import type { CallContext } from '@dltech/atlas-protocol/engine'
import { afterEach, beforeEach, describe, expect, it } from 'bun:test'

import { gitGroup } from '..'

const PREFIX = 'refs/atlas/checkpoints/thread-1/'

const refOf = (seq: number): string => `${PREFIX}${String(seq)}`

const git = (args: { cwd: string; argv: readonly string[] }): string =>
  execFileSync('git', args.argv, {
    cwd: args.cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  })

const exists = async (path: string): Promise<boolean> => {
  try {
    await access(path)
    return true
  } catch {
    return false
  }
}

const makeRepo = async (args: { dir: string }): Promise<string> => {
  await mkdir(args.dir, { recursive: true })
  git({ cwd: args.dir, argv: ['init', '-q', '-b', 'main'] })
  git({ cwd: args.dir, argv: ['config', 'user.email', 'spec@atlas.test'] })
  git({ cwd: args.dir, argv: ['config', 'user.name', 'spec'] })
  await writeFile(join(args.dir, '.gitignore'), 'ignored.txt\n')
  await writeFile(join(args.dir, 'file.txt'), 'one')
  await writeFile(join(args.dir, 'keep.txt'), 'keep')
  git({ cwd: args.dir, argv: ['add', '.'] })
  git({ cwd: args.dir, argv: ['commit', '-qm', 'one'] })
  return args.dir
}

const treeFilesOf = (args: { repoPath: string; commit: string }): string[] =>
  git({ cwd: args.repoPath, argv: ['ls-tree', '-r', '--name-only', args.commit] })
    .split('\n')
    .filter((line) => line !== '')

describe('git checkpoint ops', () => {
  let root = ''

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'atlas-git-checkpoint-'))
  })

  afterEach(async () => {
    await rm(root, { recursive: true, force: true })
  })

  const call = async (op: CallOp): Promise<unknown> => {
    const group = gitGroup({ env: {}, home: root })({ publish: () => undefined })
    const ctx: CallContext = {
      key: 'k',
      signal: new AbortController().signal,
      output: () => undefined,
      publish: () => undefined,
    }
    try {
      const registered = group.ops.find((candidate) => candidate.op === op.op)
      if (registered === undefined) throw new Error(`no op ${op.op}`)
      return await registered.run({ op, ctx })
    } finally {
      await group.stop?.()
    }
  }

  it('snapshots tracked and untracked files, leaves ignored ones out and touches no git state', async () => {
    const repoPath = await makeRepo({ dir: join(root, 'snapshot') })
    await writeFile(join(repoPath, 'file.txt'), 'two')
    await writeFile(join(repoPath, 'new.txt'), 'new')
    await writeFile(join(repoPath, 'ignored.txt'), 'ignored')
    const head = git({ cwd: repoPath, argv: ['rev-parse', 'HEAD'] })
    const stash = git({ cwd: repoPath, argv: ['stash', 'list'] })
    const status = git({ cwd: repoPath, argv: ['status', '--porcelain'] })
    const index = await readFile(join(repoPath, '.git', 'index'))
    const created = (await call({
      op: 'git.checkpoint.create',
      repoPath,
      ref: refOf(1),
      keep: 50,
    })) as GitCheckpointCreated
    if (created.state !== 'created') throw new Error('the checkpoint was not created')
    expect(created.repoPath).toBe(repoPath)
    expect(created.pruned).toEqual([])
    const files = treeFilesOf({ repoPath, commit: created.commit })
    expect(files).toContain('file.txt')
    expect(files).toContain('new.txt')
    expect(files).not.toContain('ignored.txt')
    expect((await readFile(join(repoPath, '.git', 'index'))).equals(index)).toBe(true)
    expect(git({ cwd: repoPath, argv: ['rev-parse', 'HEAD'] })).toBe(head)
    expect(git({ cwd: repoPath, argv: ['stash', 'list'] })).toBe(stash)
    expect(git({ cwd: repoPath, argv: ['status', '--porcelain'] })).toBe(status)
  })

  it('snapshots a file whose same-size edit the index stat cache would hide', async () => {
    const repoPath = await makeRepo({ dir: join(root, 'stat-cache') })
    git({ cwd: repoPath, argv: ['config', 'core.trustctime', 'false'] })
    const recorded = new Date(Date.now() - 10_000)
    await utimes(join(repoPath, 'file.txt'), recorded, recorded)
    git({ cwd: repoPath, argv: ['add', 'file.txt'] })
    await utimes(join(repoPath, '.git', 'index'), recorded, recorded)
    await writeFile(join(repoPath, 'file.txt'), 'two')
    await utimes(join(repoPath, 'file.txt'), recorded, recorded)
    const created = (await call({
      op: 'git.checkpoint.create',
      repoPath,
      ref: refOf(1),
      keep: 50,
    })) as GitCheckpointCreated
    if (created.state !== 'created') throw new Error('the checkpoint was not created')
    expect(git({ cwd: repoPath, argv: ['show', `${created.commit}:file.txt`] }).trim()).toBe('two')
  })

  it('creates a parentless commit in a repository with no commits', async () => {
    const repoPath = join(root, 'empty')
    await mkdir(repoPath, { recursive: true })
    git({ cwd: repoPath, argv: ['init', '-q', '-b', 'main'] })
    git({ cwd: repoPath, argv: ['config', 'user.email', 'spec@atlas.test'] })
    git({ cwd: repoPath, argv: ['config', 'user.name', 'spec'] })
    await writeFile(join(repoPath, 'first.txt'), 'first')
    const created = (await call({
      op: 'git.checkpoint.create',
      repoPath,
      ref: refOf(1),
      keep: 50,
    })) as GitCheckpointCreated
    if (created.state !== 'created') throw new Error('the checkpoint was not created')
    expect(treeFilesOf({ repoPath, commit: created.commit })).toEqual(['first.txt'])
    expect(git({ cwd: repoPath, argv: ['rev-list', '--count', created.commit] }).trim()).toBe('1')
  })

  it('answers not-a-repo outside a repository', async () => {
    const plain = join(root, 'plain')
    await mkdir(plain, { recursive: true })
    await expect(
      call({ op: 'git.checkpoint.create', repoPath: plain, ref: refOf(1), keep: 5 }),
    ).resolves.toEqual({ state: 'not-a-repo' })
    await expect(
      call({ op: 'git.checkpoint.list', repoPath: plain, prefix: PREFIX }),
    ).resolves.toEqual({ refs: [] })
  })

  it('prunes all but the newest keep checkpoints', async () => {
    const repoPath = await makeRepo({ dir: join(root, 'prune') })
    const pruned: string[][] = []
    for (const seq of [1, 2, 3]) {
      const created = (await call({
        op: 'git.checkpoint.create',
        repoPath,
        ref: refOf(seq),
        keep: 2,
      })) as GitCheckpointCreated
      pruned.push(created.state === 'created' ? created.pruned : [])
    }
    expect(pruned).toEqual([[], [], [refOf(1)]])
    const listed = (await call({
      op: 'git.checkpoint.list',
      repoPath,
      prefix: PREFIX,
    })) as GitCheckpointList
    expect(listed.refs).toEqual([refOf(2), refOf(3)])
  })

  it('restores the checkpoint tree, keeps the pre-restore state in the first backup and leaves ignored files alone', async () => {
    const repoPath = await makeRepo({ dir: join(root, 'restore') })
    const created = (await call({
      op: 'git.checkpoint.create',
      repoPath,
      ref: refOf(1),
      keep: 50,
    })) as GitCheckpointCreated
    if (created.state !== 'created') throw new Error('the checkpoint was not created')
    await writeFile(join(repoPath, 'file.txt'), 'two')
    await writeFile(join(repoPath, 'added.txt'), 'added')
    await unlink(join(repoPath, 'keep.txt'))
    await writeFile(join(repoPath, 'ignored.txt'), 'after')
    const restored = (await call({
      op: 'git.checkpoint.restore',
      repoPath,
      ref: refOf(1),
      backupRef: 'refs/atlas/rewind-backups/thread-1/7',
      keep: 50,
    })) as GitCheckpointRestored
    expect(restored.repoPath).toBe(repoPath)
    expect(restored.removed).toBe(1)
    expect(restored.written).toBe(2)
    expect(await readFile(join(repoPath, 'file.txt'), 'utf8')).toBe('one')
    expect(await readFile(join(repoPath, 'keep.txt'), 'utf8')).toBe('keep')
    expect(await exists(join(repoPath, 'added.txt'))).toBe(false)
    expect(await readFile(join(repoPath, 'ignored.txt'), 'utf8')).toBe('after')
    const backupFiles = treeFilesOf({ repoPath, commit: restored.backupCommit })
    expect(backupFiles).toContain('added.txt')
    expect(backupFiles).not.toContain('keep.txt')
    expect(git({ cwd: repoPath, argv: ['show', `${restored.backupCommit}:file.txt`] }).trim()).toBe(
      'two',
    )
    await writeFile(join(repoPath, 'file.txt'), 'three')
    const again = (await call({
      op: 'git.checkpoint.restore',
      repoPath,
      ref: refOf(1),
      backupRef: 'refs/atlas/rewind-backups/thread-1/7',
      keep: 50,
    })) as GitCheckpointRestored
    expect(again.backupCommit).toBe(restored.backupCommit)
    expect(await readFile(join(repoPath, 'file.txt'), 'utf8')).toBe('one')
  })

  it('leaves an ignored file that the checkpoint captured but the operator edited since', async () => {
    const repoPath = await makeRepo({ dir: join(root, 'ignored-since') })
    await writeFile(join(repoPath, 'scratch.txt'), 'scratch')
    const created = (await call({
      op: 'git.checkpoint.create',
      repoPath,
      ref: refOf(1),
      keep: 50,
    })) as GitCheckpointCreated
    if (created.state !== 'created') throw new Error('the checkpoint was not created')
    await writeFile(join(repoPath, '.gitignore'), 'ignored.txt\nscratch.txt\n')
    await writeFile(join(repoPath, 'scratch.txt'), 'operator edit')
    const restored = (await call({
      op: 'git.checkpoint.restore',
      repoPath,
      ref: refOf(1),
      backupRef: 'refs/atlas/rewind-backups/thread-1/7',
      keep: 50,
    })) as GitCheckpointRestored
    expect(restored.repoPath).toBe(repoPath)
    expect(await readFile(join(repoPath, 'scratch.txt'), 'utf8')).toBe('operator edit')
  })

  it('fails before touching the work tree when the work tree gained a nested repository', async () => {
    const repoPath = await makeRepo({ dir: join(root, 'nested') })
    const created = (await call({
      op: 'git.checkpoint.create',
      repoPath,
      ref: refOf(1),
      keep: 50,
    })) as GitCheckpointCreated
    if (created.state !== 'created') throw new Error('the checkpoint was not created')
    await writeFile(join(repoPath, 'file.txt'), 'two')
    await writeFile(join(repoPath, 'extra.txt'), 'extra')
    const nested = join(repoPath, 'vendor')
    await mkdir(nested, { recursive: true })
    git({ cwd: nested, argv: ['init', '-q', '-b', 'main'] })
    git({ cwd: nested, argv: ['config', 'user.email', 'spec@atlas.test'] })
    git({ cwd: nested, argv: ['config', 'user.name', 'spec'] })
    await writeFile(join(nested, 'lib.txt'), 'lib')
    git({ cwd: nested, argv: ['add', '.'] })
    git({ cwd: nested, argv: ['commit', '-qm', 'lib'] })
    const failure = await call({
      op: 'git.checkpoint.restore',
      repoPath,
      ref: refOf(1),
      backupRef: 'refs/atlas/rewind-backups/thread-1/7',
      keep: 50,
    }).catch((error: unknown) => error)
    expect(failure).toBeInstanceOf(CallFailureError)
    if (!(failure instanceof CallFailureError)) return
    expect(failure.failure.code).toBe(ECallFailure.InvalidInput)
    expect(failure.failure.message).toContain('vendor')
    expect(await readFile(join(repoPath, 'extra.txt'), 'utf8')).toBe('extra')
    expect(await readFile(join(nested, 'lib.txt'), 'utf8')).toBe('lib')
    expect(await readFile(join(repoPath, 'file.txt'), 'utf8')).toBe('two')
  })

  it('refuses a checkpoint recorded for another worktree', async () => {
    const repoPath = await makeRepo({ dir: join(root, 'elsewhere') })
    const created = (await call({
      op: 'git.checkpoint.create',
      repoPath,
      ref: refOf(1),
      keep: 50,
    })) as GitCheckpointCreated
    if (created.state !== 'created') throw new Error('the checkpoint was not created')
    const tree = git({ cwd: repoPath, argv: ['rev-parse', `${created.commit}^{tree}`] }).trim()
    const foreign = git({
      cwd: repoPath,
      argv: ['commit-tree', tree, '-m', 'atlas checkpoint\n\nworktree: /elsewhere'],
    }).trim()
    git({ cwd: repoPath, argv: ['update-ref', refOf(2), foreign] })
    const failure = await call({
      op: 'git.checkpoint.restore',
      repoPath,
      ref: refOf(2),
      backupRef: 'refs/atlas/rewind-backups/thread-1/7',
      keep: 50,
    }).catch((error: unknown) => error)
    expect(failure).toBeInstanceOf(CallFailureError)
    if (!(failure instanceof CallFailureError)) return
    expect(failure.failure.code).toBe(ECallFailure.InvalidInput)
    expect(failure.failure.message).toContain('/elsewhere')
    expect(failure.failure.message).toContain(repoPath)
  })
})
