import { sessionIdOfPane } from './pane-command.js'
import { pageOf, tabIdOf } from './pane-state.js'

export const currentUrlOf = (entry) => {
  try {
    return entry.pane.view.webContents.getURL()
  } catch {
    return undefined
  }
}

export const tabsOfSession = ({ entries, shownId, sessionId }) =>
  entries
    .filter((entry) => sessionIdOfPane(entry.id) === sessionId)
    .map((entry) => ({
      id: entry.id,
      tabId: tabIdOf(entry.id),
      ...pageOf(entry),
      presented: entry.id === shownId,
    }))

export const profileOfSession = ({ entries, sessionId }) => {
  for (const entry of entries) {
    if (sessionIdOfPane(entry.id) === sessionId) return entry.profileId
  }
  return undefined
}

export const targetEntryOf = ({ entries, shownId, isCurrent, sessionId, tabId }) => {
  for (const entry of entries) {
    if (sessionIdOfPane(entry.id) !== sessionId) continue
    if (tabIdOf(entry.id) !== tabId) continue
    return { entry, presented: entry.id === shownId, current: isCurrent(entry) }
  }
  return undefined
}
