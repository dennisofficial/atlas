import {
  EKilledBy,
  EShellStatus,
  lostShellsOf,
  type EventDraft,
  type RecordEvent,
  type ShellLifecycle,
  type ThreadId,
} from '@dltech/atlas-core'
import { logFieldsOf } from '@dltech/atlas-observability'
import {
  ECallStatus,
  EShellRunStatus,
  LIVE_OP_TIMEOUT_MS,
  type CallOp,
  type CallResult,
} from '@dltech/atlas-protocol'

import { newKey } from '../../calls/remote-calls'
import type { HeldSessionDeps } from '../held-session-deps'
import type { SessionRuntime } from '../ports'
import type { SessionRecord } from '../record/record-adapter'

type ShellRecordEvent = Extract<
  RecordEvent,
  { type: 'background-shell-started' | 'background-shell-ended' }
>

type Log = HeldSessionDeps['log']

export type ShellInvoke = (call: {
  key: string
  op: CallOp
  signal?: AbortSignal | undefined
}) => Promise<CallResult>

export type ShellToKill = Pick<ShellLifecycle, 'shellId' | 'command' | 'description' | 'bootId'>

export type ShellKills = {
  endings: readonly EventDraft[]
  left: readonly ShellToKill[]
}

const isShellEvent = (event: RecordEvent): event is ShellRecordEvent =>
  event.type === 'background-shell-started' || event.type === 'background-shell-ended'

export const openShellsOf = async (record: SessionRecord): Promise<readonly ShellLifecycle[]> =>
  lostShellsOf((await record.eventCache().fullEvents()).filter(isShellEvent))

export const hasRecordedEnding = async (args: {
  record: SessionRecord
  shellId: string
}): Promise<boolean> =>
  (await args.record.eventCache().fullEvents()).some(
    (event) => event.type === 'background-shell-ended' && event.shellId === args.shellId,
  )

const killedEndingOf = (args: { shell: ShellToKill; killedBy: EKilledBy }): EventDraft => ({
  type: 'background-shell-ended',
  shellId: args.shell.shellId,
  command: args.shell.command,
  ...(args.shell.description === undefined ? {} : { description: args.shell.description }),
  ...(args.shell.bootId === undefined ? {} : { bootId: args.shell.bootId }),
  status: EShellStatus.Killed,
  killedBy: args.killedBy,
  output: '',
  droppedCharacters: 0,
  remainingCharacters: 0,
})

const callPod = async (args: {
  invoke: ShellInvoke
  op: CallOp
  log: Log
}): Promise<CallResult | undefined> => {
  try {
    return await args.invoke({
      key: newKey(),
      op: args.op,
      signal: AbortSignal.timeout(LIVE_OP_TIMEOUT_MS),
    })
  } catch (error) {
    args.log?.warn({
      source: 'holder.crew',
      message: `the sub-agent shell call ${args.op.op} failed`,
      ...logFieldsOf({ error }),
    })
    return undefined
  }
}

const runningShellIdsOf = async (args: {
  invoke: ShellInvoke
  log: Log
}): Promise<ReadonlySet<string> | undefined> => {
  const listed = await callPod({ invoke: args.invoke, op: { op: 'shells.list' }, log: args.log })
  if (listed?.status !== ECallStatus.Ok || listed.op !== 'shells.list') return undefined
  return new Set(
    listed.value
      .filter((info) => info.status === EShellRunStatus.Running)
      .map((info) => info.shellId),
  )
}

export const killShells = async (args: {
  invoke: ShellInvoke
  shells: readonly ShellToKill[]
  killedBy: EKilledBy
  log: Log
}): Promise<ShellKills> => {
  const answers = await Promise.all(
    args.shells.map((shell) =>
      callPod({
        invoke: args.invoke,
        op: { op: 'shells.kill', shellId: shell.shellId },
        log: args.log,
      }),
    ),
  )
  const unconfirmed = args.shells.filter((_, index) => answers[index]?.status !== ECallStatus.Ok)
  const running =
    unconfirmed.length === 0
      ? new Set<string>()
      : await runningShellIdsOf({ invoke: args.invoke, log: args.log })
  const left =
    running === undefined ? unconfirmed : unconfirmed.filter((shell) => running.has(shell.shellId))
  const ended = args.shells.filter((shell) => !left.includes(shell))
  return {
    endings: ended.map((shell) => killedEndingOf({ shell, killedBy: args.killedBy })),
    left,
  }
}

export const killOpenShells = async (args: {
  deps: Pick<HeldSessionDeps, 'ids' | 'log'>
  runtime: SessionRuntime
  record: SessionRecord
  threadId: ThreadId
  killedBy: EKilledBy
}): Promise<number> => {
  const open = await openShellsOf(args.record)
  if (open.length === 0) return 0
  const kills = await killShells({
    invoke: (call) => args.runtime.remoteCalls.invoke(call),
    shells: open,
    killedBy: args.killedBy,
    log: args.deps.log,
  })
  if (kills.endings.length > 0)
    await args.record.append({
      threadId: args.threadId,
      runId: args.deps.ids.nextRunId(),
      drafts: [...kills.endings],
    })
  return kills.left.length
}
