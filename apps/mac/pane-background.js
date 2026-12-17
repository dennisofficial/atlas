import { loadInto } from './pane-load.js'
import { tabIdOf } from './pane-state.js'

export const openBackgroundPane = ({
  sessionId,
  url,
  profileId,
  create,
  adopt,
  emit,
  publish,
  isCurrent,
  warmEntry,
}) => {
  const id = `pane:${sessionId}:tab-${crypto.randomUUID()}`
  const entry = adopt({ id, pane: create({ id, profileId }), profileId })
  const warm = warmEntry(entry)
  entry.requested = url
  loadInto({ entry, url, publish, isCurrent: () => isCurrent(entry) })
  emit({ kind: 'opened', id, url })
  return { id, tabId: tabIdOf(id), warm }
}
