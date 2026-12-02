export const MAX_PANE_HISTORY = 50

export function boundedHistory({ entries, index, max = MAX_PANE_HISTORY }) {
  if (entries.length <= max) return { entries, index }
  const half = Math.floor(max / 2)
  const start = Math.max(0, Math.min(index - half, entries.length - max))
  return { entries: entries.slice(start, start + max), index: index - start }
}

export function historyOf(navigationHistory) {
  const entries = navigationHistory.getAllEntries().map((entry) => entry.url)
  return boundedHistory({ entries, index: Math.max(0, navigationHistory.getActiveIndex()) })
}

export function validHistory(history) {
  if (typeof history !== 'object' || history === null) return false
  if (!Array.isArray(history.entries) || history.entries.length === 0) return false
  if (!history.entries.every((url) => typeof url === 'string' && url !== '')) return false
  return (
    Number.isInteger(history.index) && history.index >= 0 && history.index < history.entries.length
  )
}

export function restoreInto({ navigationHistory, history }) {
  return navigationHistory.restore({
    entries: history.entries.map((url) => ({ url, title: url })),
    index: history.index,
  })
}
