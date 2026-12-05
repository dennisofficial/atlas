import {
  EKilledBy,
  EShellStatus,
  lostShellsOf,
  type EventDraft,
  type RecordEvent,
  type ShellLifecycle,
  type ThreadId,
} from '@dltech/atlas-core'
import { LIVE_OP_TIMEOUT_MS } from '@dltech/atlas-protocol'

import { newKey } from '../../calls/remote-calls'
import type { HeldSessionDeps } from '../held-session-deps'
import type { SessionRuntime } from '../ports'
import type { SessionRecord } from '../record/record-adapter'
import { logFieldsOf } from '@dltech/atlas-observability'

type ShellRecordEvent = Extract<
  RecordEvent,
  { type: 'background-shell-started' | 'background-shell-ended' }
>

const isShellEvent = (event: RecordEvent): event is ShellRecordEvent =>
  event.type === 'background-shell-started' || event.type === 'background-shell-ended'

export const openShellsOf = async (record: SessionRecord): Promise<readonly ShellLifecycle[]> =>
  lostShellsOf((await record.eventCache().fullEvents()).filter(isShellEvent))

const killedEndingOf = (args: { shell: ShellLifecycle; killedBy: EKilledBy }): EventDraft => ({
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

const killOnPod = async (args: {
  runtime: SessionRuntime
  shellId: string
  deps: Pick<HeldSessionDeps, 'log'>
}): Promise<void> => {
  const timeout = AbortSignal.timeout(LIVE_OP_TIMEOUT_MS)
  try {
    await args.runtime.remoteCalls.invoke({
      key: newKey(),
      op: { op: 'shells.kill', shellId: args.shellId },
      signal: timeout,
    })
  } catch (error) {
    args.deps.log?.warn({
      source: 'holder.crew',
      message: `killing the sub-agent shell ${args.shellId} failed`,
      ...logFieldsOf({ error }),
    })
  }
}

export const killOpenShells = async (args: {
  deps: Pick<HeldSessionDeps, 'ids' | 'log'>
  runtime: SessionRuntime
  record: SessionRecord
  threadId: ThreadId
  killedBy: EKilledBy
}): Promise<void> => {
  const open = await openShellsOf(args.record)
  if (open.length === 0) return
  await Promise.all(
    open.map((shell) =>
      killOnPod({ runtime: args.runtime, shellId: shell.shellId, deps: args.deps }),
    ),
  )
  await args.record.append({
    threadId: args.threadId,
    runId: args.deps.ids.nextRunId(),
    drafts: open.map((shell) => killedEndingOf({ shell, killedBy: args.killedBy })),
  })
}
