import { historyOf } from './pane-history.js'

const UNCOMMITTED_HISTORY = { entries: [], index: 0 }

export function pendingDestinationOf({ entry, webContents }) {
  if (typeof entry.requested !== 'string') return false
  return entry.requested !== webContents.getURL()
}

export function stateEventOf({ entry }) {
  const { webContents } = entry.pane.view
  const { navigationHistory } = webContents
  const committed = !pendingDestinationOf({ entry, webContents })
  return {
    kind: 'state',
    id: entry.id,
    url: webContents.getURL(),
    title: webContents.getTitle(),
    loading: entry.loading,
    canGoBack: committed && navigationHistory.canGoBack(),
    canGoForward: committed && navigationHistory.canGoForward(),
    history: committed ? historyOf(navigationHistory) : UNCOMMITTED_HISTORY,
    error: entry.error,
    crashed: entry.crashed,
  }
}
