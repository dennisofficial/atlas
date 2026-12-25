import { historyOf } from './pane-history.js'

const UNCOMMITTED_HISTORY = { entries: [], index: 0 }

export function tabIdOf(id) {
  const rest = id.startsWith('pane:') ? id.slice('pane:'.length) : id
  const last = rest.lastIndexOf(':')
  return last === -1 ? undefined : rest.slice(last + 1)
}

export function pageOf(entry) {
  try {
    const contents = entry.pane.view.webContents
    return { host: new URL(contents.getURL()).hostname, title: contents.getTitle() }
  } catch {
    return { host: '', title: '' }
  }
}

export function pendingDestinationOf({ entry, webContents }) {
  if (typeof entry.requested !== 'string') return false
  return entry.requested !== webContents.getURL()
}

export function stateEventOf({ entry }) {
  const { webContents } = entry.pane.view
  const { navigationHistory } = webContents
  const url = webContents.getURL()
  const history = historyOf(navigationHistory)
  const committed =
    !pendingDestinationOf({ entry, webContents }) && history.entries[history.index] === url
  return {
    kind: 'state',
    id: entry.id,
    url,
    title: webContents.getTitle(),
    favicon: entry.favicon ?? null,
    loading: entry.loading,
    canGoBack: committed && navigationHistory.canGoBack(),
    canGoForward: committed && navigationHistory.canGoForward(),
    history: committed ? history : UNCOMMITTED_HISTORY,
    error: entry.error,
    crashed: entry.crashed,
  }
}
