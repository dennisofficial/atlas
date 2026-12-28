import type { CommandCheckpoints } from '@dltech/atlas-commands'
import { ERewindScope, REFUSAL_NO_CODE_CHECKPOINT } from '@dltech/atlas-core'
import { describe, expect, it } from 'bun:test'
import type { EventDraft, RecordBody } from '@dltech/atlas-core'

import { rewindHandler } from '../pod'
import { REFUSAL_NOT_A_MESSAGE } from '../spec'
import { eventsFrom, replied, said } from './fixture'

const CHECKPOINT_ONE = 'refs/atlas/checkpoints/thread-1/1'
const CHECKPOINT_TWO = 'refs/atlas/checkpoints/thread-1/2'
const CHECKPOINT_THREE = 'refs/atlas/checkpoints/thread-1/3'
const BACKUP_REF = 'refs/atlas/rewind-backups/thread-1/7'

const portOf = (args: {
  refs?: readonly string[] | undefined
  restore?: CommandCheckpoints['restore']
}) => {
  const calls: string[] = []
  const port: CommandCheckpoints = {
    list: async () => {
      calls.push('list')
      return args.refs ?? []
    },
    restore: async (restoreArgs) => {
      calls.push(`restore ${restoreArgs.ref} ${restoreArgs.backupRef}`)
      return args.restore === undefined ? { ok: true } : args.restore(restoreArgs)
    },
  }
  return { port, calls }
}

const run = async (args: {
  toSeq: number
  scope?: ERewindScope | undefined
  checkpoints?: CommandCheckpoints | undefined
  mainThreadId?: string | undefined
}) => {
  const appended: (EventDraft | RecordBody)[] = []
  const result = await rewindHandler({
    args: { toSeq: args.toSeq, ...(args.scope === undefined ? {} : { scope: args.scope }) },
    sessionId: 's1',
    inboxId: 7,
    visibleEvents: () =>
      eventsFrom([said('first'), replied('one'), said('second'), replied('two')]),
    logEvents: () => [],
    visibility: () => ({ spans: [] }),
    runningChildren: () => 0,
    runningAgents: () => [],
    ...(args.checkpoints === undefined ? {} : { checkpoints: args.checkpoints }),
    mainThreadId: args.mainThreadId ?? 'thread-1',
    append: async (drafts) => {
      appended.push(...drafts)
    },
    log: () => undefined,
  })
  return { appended, result }
}

describe('rewindHandler', () => {
  it('hides the picked message onward and keeps its text as the draft', async () => {
    const { appended, result } = await run({ toSeq: 3 })
    expect(result).toEqual({ kind: 'done' })
    expect(appended).toEqual([{ type: 'history-rewound', toSeq: 2, draft: 'second', inboxId: 7 }])
  })

  it('refuses without appending when the target is not a message', async () => {
    const { appended, result } = await run({ toSeq: 2 })
    expect(result).toEqual({ kind: 'refused', reason: REFUSAL_NOT_A_MESSAGE })
    expect(appended).toEqual([])
  })

  it('restores the newest checkpoint before the message and records it', async () => {
    const { port, calls } = portOf({ refs: [CHECKPOINT_ONE, CHECKPOINT_TWO, CHECKPOINT_THREE] })

    const { appended, result } = await run({
      toSeq: 3,
      scope: ERewindScope.CodeAndChat,
      checkpoints: port,
    })

    expect(result).toEqual({ kind: 'done' })
    expect(calls).toEqual(['list', `restore ${CHECKPOINT_TWO} ${BACKUP_REF}`])
    expect(appended).toEqual([
      {
        type: 'history-rewound',
        toSeq: 2,
        draft: 'second',
        inboxId: 7,
        code: { checkpointRef: CHECKPOINT_TWO, backupRef: BACKUP_REF },
      },
    ])
  })

  it('refuses and appends nothing when no checkpoint covers the message', async () => {
    const { port, calls } = portOf({ refs: [CHECKPOINT_THREE] })

    const { appended, result } = await run({
      toSeq: 3,
      scope: ERewindScope.CodeAndChat,
      checkpoints: port,
    })

    expect(result).toEqual({ kind: 'refused', reason: REFUSAL_NO_CODE_CHECKPOINT })
    expect(calls).toEqual(['list'])
    expect(appended).toEqual([])
  })

  it('refuses the whole rewind when the code cannot be restored', async () => {
    const { port } = portOf({
      refs: [CHECKPOINT_TWO],
      restore: async () => ({ ok: false, reason: 'the worktree moved' }),
    })

    const { appended, result } = await run({
      toSeq: 3,
      scope: ERewindScope.CodeAndChat,
      checkpoints: port,
    })

    expect(result).toEqual({ kind: 'refused', reason: 'the worktree moved' })
    expect(appended).toEqual([])
  })

  it('refuses a code rewind when the host has no checkpoint port', async () => {
    const { appended, result } = await run({ toSeq: 3, scope: ERewindScope.CodeAndChat })

    expect(result).toEqual({ kind: 'refused', reason: REFUSAL_NO_CODE_CHECKPOINT })
    expect(appended).toEqual([])
  })

  it('never touches the checkpoints for a chat-only rewind', async () => {
    const { port, calls } = portOf({ refs: [CHECKPOINT_TWO] })

    const { appended, result } = await run({
      toSeq: 3,
      scope: ERewindScope.ChatOnly,
      checkpoints: port,
    })

    expect(result).toEqual({ kind: 'done' })
    expect(calls).toEqual([])
    expect(appended).toEqual([{ type: 'history-rewound', toSeq: 2, draft: 'second', inboxId: 7 }])
  })
})
