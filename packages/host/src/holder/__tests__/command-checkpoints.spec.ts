import { CHECKPOINTS_KEPT_PER_THREAD, toThreadId } from '@dltech/atlas-core'
import { LogPort, type LogEntry } from '@dltech/atlas-observability'
import { ECallFailure, ECallStatus, type CallOp, type CallResult } from '@dltech/atlas-protocol'
import { describe, expect, it } from 'bun:test'

import { commandCheckpointsOf } from '../command-checkpoints'

const THREAD = toThreadId('thread-1')
const PREFIX = 'refs/atlas/checkpoints/thread-1/'
const REF = `${PREFIX}4`
const BACKUP_REF = 'refs/atlas/rewind-backups/thread-1/9'

class Calls {
  readonly ops: CallOp[] = []
  acked = 0
  result: CallResult | 'throw' = listing([])

  invoke(args: { key: string; op: CallOp }): Promise<CallResult> {
    this.ops.push(args.op)
    if (this.result === 'throw') return Promise.reject(new Error('the daemon link is gone'))
    return Promise.resolve(this.result)
  }

  ack(): Promise<void> {
    this.acked += 1
    return Promise.resolve()
  }
}

class CollectingLog extends LogPort {
  readonly entries: LogEntry[] = []

  record(entry: LogEntry): void {
    this.entries.push(entry)
  }
}

const portOf = (args: {
  calls: Calls
  directory?: string | undefined
  log?: CollectingLog | undefined
}) =>
  commandCheckpointsOf({
    remoteCalls: args.calls,
    threadId: THREAD,
    directory: () => args.directory,
    ...(args.log === undefined ? {} : { log: args.log }),
  })

const listing = (refs: readonly string[]): CallResult => ({
  status: ECallStatus.Ok,
  op: 'git.checkpoint.list',
  value: { refs: [...refs] },
})

const restored: CallResult = {
  status: ECallStatus.Ok,
  op: 'git.checkpoint.restore',
  value: {
    repoPath: '/work',
    backupRef: BACKUP_REF,
    backupCommit: 'abc123',
    written: 2,
    removed: 1,
  },
}

describe('the code checkpoints a command reaches', () => {
  it('lists the refs under the thread prefix in the current directory', async () => {
    const calls = new Calls()
    calls.result = listing([REF])

    const refs = await portOf({ calls, directory: '/work' }).list()

    expect(refs).toEqual([REF])
    expect(calls.ops).toEqual([{ op: 'git.checkpoint.list', repoPath: '/work', prefix: PREFIX }])
    expect(calls.acked).toBe(1)
  })

  it('lists nothing and calls nothing without a project directory', async () => {
    const calls = new Calls()

    const refs = await portOf({ calls, directory: undefined }).list()

    expect(refs).toEqual([])
    expect(calls.ops).toEqual([])
  })

  it('lists nothing and warns when the daemon refuses the list', async () => {
    const calls = new Calls()
    calls.result = {
      status: ECallStatus.Failed,
      op: 'git.checkpoint.list',
      error: { code: ECallFailure.Internal, message: 'the index is locked' },
    }
    const log = new CollectingLog()

    const refs = await portOf({ calls, directory: '/work', log }).list()

    expect(refs).toEqual([])
    expect(log.entries[0]?.source).toBe('holder.checkpoint')
    expect(log.entries[0]?.error).toBe('the index is locked')
  })

  it('restores a checkpoint with its backup ref', async () => {
    const calls = new Calls()
    calls.result = restored

    const outcome = await portOf({ calls, directory: '/work' }).restore({
      ref: REF,
      backupRef: BACKUP_REF,
    })

    expect(outcome).toEqual({ ok: true })
    expect(calls.ops).toEqual([
      {
        op: 'git.checkpoint.restore',
        repoPath: '/work',
        ref: REF,
        backupRef: BACKUP_REF,
        keep: CHECKPOINTS_KEPT_PER_THREAD,
      },
    ])
    expect(calls.acked).toBe(1)
  })

  it('refuses with the daemon message when the restore fails', async () => {
    const calls = new Calls()
    calls.result = {
      status: ECallStatus.Failed,
      op: 'git.checkpoint.restore',
      error: { code: ECallFailure.Internal, message: 'the worktree moved' },
    }

    const outcome = await portOf({ calls, directory: '/work' }).restore({
      ref: REF,
      backupRef: BACKUP_REF,
    })

    expect(outcome).toEqual({ ok: false, reason: 'the worktree moved' })
  })

  it('refuses to restore without a project directory', async () => {
    const calls = new Calls()

    const outcome = await portOf({ calls, directory: undefined }).restore({
      ref: REF,
      backupRef: BACKUP_REF,
    })

    expect(outcome.ok).toBe(false)
    expect(calls.ops).toEqual([])
  })

  it('refuses when the daemon link is gone', async () => {
    const calls = new Calls()
    calls.result = 'throw'

    const outcome = await portOf({ calls, directory: '/work' }).restore({
      ref: REF,
      backupRef: BACKUP_REF,
    })

    expect(outcome.ok).toBe(false)
    expect(calls.acked).toBe(1)
  })
})
