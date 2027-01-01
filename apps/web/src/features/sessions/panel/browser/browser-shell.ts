'use client'

import type { PaneCommand } from '@/features/threads/panel/preview/desktop/pane-command'
import {
  paneNativeEvents,
  sendPaneCommand,
} from '@/features/threads/panel/preview/desktop/pane-client'
import {
  usePaneState,
  type PaneStateRecord,
} from '@/features/threads/panel/preview/desktop/pane-state'
import { paneTargetIdOf } from '@/features/threads/panel/preview/desktop/pane-target'
import { EPaneMode, usePaneMode } from '@/features/threads/panel/preview/desktop/use-pane-mode'

export const closeShellTab = (args: { sessionId: string; tabId: string }): void => {
  const id = paneTargetIdOf({ threadId: args.sessionId, tabId: args.tabId })
  void sendPaneCommand({ id, command: { kind: 'close' } })
}

export type ShellPane = {
  shell: boolean
  nativeEvents: boolean
  native: PaneStateRecord | undefined
  run: (command: PaneCommand) => Promise<boolean>
}

export function useShellPane(args: { sessionId: string; tabId: string }): ShellPane {
  const paneMode = usePaneMode()
  const id = paneTargetIdOf({ threadId: args.sessionId, tabId: args.tabId })
  const native = usePaneState(id)
  return {
    shell: paneMode === EPaneMode.Shell,
    nativeEvents: paneNativeEvents(),
    native,
    run: (command) => sendPaneCommand({ id, command: { ...command, byOperator: true } }),
  }
}
