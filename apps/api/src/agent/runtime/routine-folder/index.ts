import { join } from 'node:path'

import {
  ROUTINE_DIRECTORY_NAME,
  type HookRegistrations,
  type PromptFragment,
  type ThreadId,
} from '@dltech/atlas-core'
import { invoke, outsideCallScope, type RemoteCalls, type WorkspaceGate } from '@dltech/atlas-host'
import type { LogPort } from '@dltech/atlas-observability'
import type { FolderAccess, FolderSyncResult } from '@dltech/atlas-protocol'

import type { RoutineRun } from '../../config/agent-host-config'
import { RoutineFolderFragment } from '../prompt-fragments/routine-folder'
import { routineFolderHooksOf } from './hooks'
import { RoutineFolder, type FolderCall } from './routine-folder'

const ANSWER_GRACE_MS = 5_000

export type RoutineFolderAccess = (args: {
  routineId: string
  readOnly?: boolean | undefined
}) => FolderAccess

export type SessionRoutineFolder = {
  root: string
  pull: RoutineFolder['pull']
  hooks: (args: { gate: WorkspaceGate }) => HookRegistrations
  prompts: readonly PromptFragment[]
}

export const sessionRoutineFolderOf = (args: {
  run: RoutineRun | undefined
  accessOf: RoutineFolderAccess | undefined
  home: string
  threadId: ThreadId
  calls: RemoteCalls
  now: () => number
  log?: LogPort | undefined
}): SessionRoutineFolder | undefined => {
  const { run, accessOf, calls } = args
  if (run === undefined || accessOf === undefined) return undefined
  const { routineId, snapshot } = run
  const root = join(args.home, ROUTINE_DIRECTORY_NAME)
  const ask = (call: FolderCall): Promise<FolderSyncResult> =>
    outsideCallScope(() =>
      invoke({
        calls,
        op: { op: 'folder.sync', root, access: accessOf({ routineId }), snapshot, ...call },
        signal: AbortSignal.timeout(call.waitMs + ANSWER_GRACE_MS),
      }),
    )
  const folder = new RoutineFolder({ routineId, ask, now: args.now, log: args.log })
  calls.onReady(({ restart }) => {
    if (restart) void folder.pull()
  })
  return {
    root,
    pull: () => folder.pull(),
    hooks: ({ gate }) =>
      routineFolderHooksOf({
        folder,
        mainThreadId: args.threadId,
        podReady: () => gate.settled === 'prepared' && calls.linked(),
      }),
    prompts: [new RoutineFolderFragment()],
  }
}
