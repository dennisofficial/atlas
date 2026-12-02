import { paneNativeEvents, sendPaneCommand } from './pane-client'
import { paneTargetIdOf } from './pane-target'

export function reloadNativeTabs(args: { threadId: string; tabIds: readonly string[] }): void {
  if (!paneNativeEvents()) return
  for (const tabId of new Set(args.tabIds)) {
    void sendPaneCommand({
      id: paneTargetIdOf({ threadId: args.threadId, tabId }),
      command: { kind: 'reload' },
    })
  }
}
