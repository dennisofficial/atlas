import { mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { describe, expect, it } from 'bun:test'

import { ECallFailure } from '../../ops'
import type { DaemonSession } from '../client'
import {
  checkpointCreateOp,
  checkpointListOp,
  checkpointRestoreOp,
  gitText,
  makeRepo,
  runCallOp,
  runGitOp,
  tempDirs,
  writeRepoFile,
} from './git-support'
import { connectAt, failureOf, okValue, withDaemon, type DaemonConformanceTarget } from './support'

const PREFIX = 'refs/atlas/checkpoints/thread-1/'

const refOf = (seq: number): string => `${PREFIX}${String(seq)}`

const repoFor = async (args: {
  realProcesses: boolean
  session: DaemonSession
  key: string
}): Promise<string> => {
  if (args.realProcesses) return await makeRepo()
  const repoPath = '/fake/repo'
  await runGitOp({ session: args.session, key: args.key, op: 'git.watch', repoPath })
  return repoPath
}

export const describeGitCheckpointConformance = (target: DaemonConformanceTarget): void => {
  describe(`git checkpoint conformance (${target.name})`, () => {
    it('answers not-a-repo for git.checkpoint.create outside a repository', () =>
      withDaemon({
        target,
        body: async (handle) => {
          const session = await connectAt({ handle })
          const repoPath = handle.realProcesses
            ? join(tmpdir(), `atlas-checkpoint-nonrepo-${String(Date.now())}`)
            : '/fake/unwatched'
          if (handle.realProcesses) {
            mkdirSync(repoPath, { recursive: true })
            tempDirs.push(repoPath)
          }
          const result = await runCallOp({
            session,
            key: 'cp-create-nonrepo',
            op: checkpointCreateOp({ repoPath, ref: refOf(1), keep: 5 }),
          })
          expect(okValue({ result, op: 'git.checkpoint.create' }).state).toBe('not-a-repo')
        },
      }))

    it('lists no refs for a repository without checkpoints', () =>
      withDaemon({
        target,
        body: async (handle) => {
          const session = await connectAt({ handle })
          const repoPath = await repoFor({
            realProcesses: handle.realProcesses,
            session,
            key: 'cp-list-watch',
          })
          const result = await runCallOp({
            session,
            key: 'cp-list-empty',
            op: checkpointListOp({ repoPath, prefix: PREFIX }),
          })
          expect(okValue({ result, op: 'git.checkpoint.list' })).toEqual({ refs: [] })
        },
      }))

    it('creates, lists and restores one checkpoint, and keeps the first backup', () =>
      withDaemon({
        target,
        body: async (handle) => {
          const session = await connectAt({ handle })
          const repoPath = await repoFor({
            realProcesses: handle.realProcesses,
            session,
            key: 'cp-round-watch',
          })
          const created = await runCallOp({
            session,
            key: 'cp-round-create',
            op: checkpointCreateOp({ repoPath, ref: refOf(1), keep: 5 }),
          })
          const createdValue = okValue({ result: created, op: 'git.checkpoint.create' })
          if (createdValue.state !== 'created') throw new Error('the checkpoint was not created')
          expect(createdValue.commit).not.toBe('')
          const listed = await runCallOp({
            session,
            key: 'cp-round-list',
            op: checkpointListOp({ repoPath, prefix: PREFIX }),
          })
          expect(okValue({ result: listed, op: 'git.checkpoint.list' }).refs).toEqual([refOf(1)])
          const backupRef = 'refs/atlas/rewind-backups/thread-1/7'
          const restored = await runCallOp({
            session,
            key: 'cp-round-restore',
            op: checkpointRestoreOp({ repoPath, ref: refOf(1), backupRef, keep: 5 }),
          })
          const restoredValue = okValue({ result: restored, op: 'git.checkpoint.restore' })
          expect(restoredValue.backupRef).toBe(backupRef)
          expect(restoredValue.backupCommit).not.toBe('')
          expect(restoredValue.removed).toBe(0)
          const again = await runCallOp({
            session,
            key: 'cp-round-again',
            op: checkpointRestoreOp({ repoPath, ref: refOf(1), backupRef, keep: 5 }),
          })
          expect(okValue({ result: again, op: 'git.checkpoint.restore' }).backupCommit).toBe(
            restoredValue.backupCommit,
          )
        },
      }))

    it('prunes the refs beyond keep', () =>
      withDaemon({
        target,
        body: async (handle) => {
          const session = await connectAt({ handle })
          const repoPath = await repoFor({
            realProcesses: handle.realProcesses,
            session,
            key: 'cp-prune-watch',
          })
          for (const seq of [1, 2, 3]) {
            const result = await runCallOp({
              session,
              key: `cp-prune-${String(seq)}`,
              op: checkpointCreateOp({ repoPath, ref: refOf(seq), keep: 2 }),
            })
            const value = okValue({ result, op: 'git.checkpoint.create' })
            expect(value.state === 'created' ? value.pruned : []).toEqual(
              seq === 3 ? [refOf(1)] : [],
            )
          }
          const listed = await runCallOp({
            session,
            key: 'cp-prune-list',
            op: checkpointListOp({ repoPath, prefix: PREFIX }),
          })
          expect(okValue({ result: listed, op: 'git.checkpoint.list' }).refs).toEqual([
            refOf(2),
            refOf(3),
          ])
        },
      }))

    it('fails git.checkpoint.restore on a ref that does not exist', () =>
      withDaemon({
        target,
        body: async (handle) => {
          const session = await connectAt({ handle })
          const repoPath = await repoFor({
            realProcesses: handle.realProcesses,
            session,
            key: 'cp-missing-watch',
          })
          const result = await runCallOp({
            session,
            key: 'cp-missing-restore',
            op: checkpointRestoreOp({
              repoPath,
              ref: refOf(99),
              backupRef: 'refs/atlas/rewind-backups/thread-1/8',
              keep: 5,
            }),
          })
          expect(failureOf(result)).toBe(ECallFailure.NotFound)
        },
      }))

    it('fails git.checkpoint.restore outside a repository (real only)', async () => {
      const handle = await target.start()
      try {
        if (!handle.realProcesses) return
        const session = await connectAt({ handle })
        const missing = join(tmpdir(), `atlas-git-checkpoint-missing-${Date.now()}`)
        mkdirSync(missing, { recursive: true })
        const result = await runCallOp({
          session,
          key: 'cp-restore-nonrepo',
          op: checkpointRestoreOp({
            repoPath: missing,
            ref: refOf(1),
            backupRef: 'refs/atlas/rewind-backups/thread-1/9',
            keep: 5,
          }),
        })
        expect(failureOf(result)).toBe(ECallFailure.NotFound)
      } finally {
        await handle.stop()
      }
    })

    it('snapshots tracked and untracked files but not ignored ones (real only)', async () => {
      const handle = await target.start()
      try {
        if (!handle.realProcesses) return
        const repoPath = await makeRepo()
        writeRepoFile({ repoPath, path: '.gitignore', text: 'ignored.txt\n' })
        writeRepoFile({ repoPath, path: 'tracked.txt', text: 'tracked\n' })
        writeRepoFile({ repoPath, path: 'ignored.txt', text: 'ignored\n' })
        await gitText({ repoPath, argv: ['add', '.gitignore', 'tracked.txt'] })
        await gitText({ repoPath, argv: ['commit', '-m', 'seed ignore'] })
        writeRepoFile({ repoPath, path: 'tracked.txt', text: 'changed\n' })
        writeRepoFile({ repoPath, path: 'untracked.txt', text: 'fresh\n' })
        const head = await gitText({ repoPath, argv: ['rev-parse', 'HEAD'] })
        const session = await connectAt({ handle })
        const result = await runCallOp({
          session,
          key: 'cp-real-create',
          op: checkpointCreateOp({ repoPath, ref: refOf(1), keep: 5 }),
        })
        const value = okValue({ result, op: 'git.checkpoint.create' })
        if (value.state !== 'created') throw new Error('the checkpoint was not created')
        const files = (
          await gitText({ repoPath, argv: ['ls-tree', '-r', '--name-only', value.commit] })
        ).split('\n')
        expect(files).toContain('tracked.txt')
        expect(files).toContain('untracked.txt')
        expect(files).not.toContain('ignored.txt')
        expect(await gitText({ repoPath, argv: ['rev-parse', 'HEAD'] })).toBe(head)
        expect(
          (await gitText({ repoPath, argv: ['status', '--porcelain'] })).split('\n').sort(),
        ).toEqual([' M tracked.txt', '?? untracked.txt'])
      } finally {
        await handle.stop()
      }
    })
  })
}
