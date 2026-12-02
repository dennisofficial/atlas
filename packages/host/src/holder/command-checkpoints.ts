import type { CommandCheckpoints } from '@dltech/atlas-commands'
import {
  CHECKPOINTS_KEPT_PER_THREAD,
  checkpointRefPrefixOf,
  type ThreadId,
} from '@dltech/atlas-core'
import { logFieldsOf, type LogPort } from '@dltech/atlas-observability'
import { ECallStatus } from '@dltech/atlas-protocol'

import type { RemoteCalls } from '../calls/remote-calls'
import { checkpointCallOf } from './checkpoint-calls'
import type { SessionRuntime } from './ports'
import type { SessionRecord } from './record/record-adapter'
import { currentDirectoryOf } from './record/record-directory'

const REFUSAL_NO_PROJECT_DIRECTORY = 'No project directory is open, so its code cannot be rewound'

export const commandCheckpointsOf = (args: {
  remoteCalls: Pick<RemoteCalls, 'invoke' | 'ack'>
  threadId: ThreadId
  directory(): string | undefined
  log?: LogPort | undefined
}): CommandCheckpoints => ({
  list: async () => {
    const repoPath = args.directory()
    if (repoPath === undefined) return []
    const result = await checkpointCallOf({
      remoteCalls: args.remoteCalls,
      op: { op: 'git.checkpoint.list', repoPath, prefix: checkpointRefPrefixOf(args.threadId) },
    })
    if (result?.status === ECallStatus.Ok && result.op === 'git.checkpoint.list') {
      return result.value.refs
    }
    args.log?.warn({
      source: 'holder.checkpoint',
      message: `listing the code checkpoints of ${args.threadId} in ${repoPath} failed`,
      ...(result?.status === ECallStatus.Failed ? { error: result.error.message } : {}),
    })
    return []
  },
  restore: async ({ ref, backupRef }) => {
    const repoPath = args.directory()
    if (repoPath === undefined) return { ok: false, reason: REFUSAL_NO_PROJECT_DIRECTORY }
    const result = await checkpointCallOf({
      remoteCalls: args.remoteCalls,
      op: {
        op: 'git.checkpoint.restore',
        repoPath,
        ref,
        backupRef,
        keep: CHECKPOINTS_KEPT_PER_THREAD,
      },
    })
    if (result?.status === ECallStatus.Ok && result.op === 'git.checkpoint.restore') {
      return { ok: true }
    }
    const reason =
      result?.status === ECallStatus.Failed
        ? result.error.message
        : `the code checkpoint ${ref} could not be restored`
    args.log?.warn({
      source: 'holder.checkpoint',
      message: `restoring ${ref} in ${repoPath} failed`,
      ...logFieldsOf({ error: reason }),
    })
    return { ok: false, reason }
  },
})

export const threadCheckpointsOf = (args: {
  runtime: Pick<SessionRuntime, 'remoteCalls' | 'launchDirectory'>
  record: Pick<SessionRecord, 'eventCache'>
  threadId: ThreadId
  log?: LogPort | undefined
}): CommandCheckpoints =>
  commandCheckpointsOf({
    remoteCalls: args.runtime.remoteCalls,
    threadId: args.threadId,
    directory: () =>
      currentDirectoryOf({
        state: args.record.eventCache().loopState(),
        launchDirectory: args.runtime.launchDirectory,
      }),
    ...(args.log === undefined ? {} : { log: args.log }),
  })
